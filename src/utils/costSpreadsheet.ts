import * as XLSX from 'xlsx';
import {
  Factory,
  FactoryReportPriceEntry,
  PriceListEntry,
  SapOrderPriceEntry,
  ShipmentInvoiceCheckEntry,
} from '../types/planning';

export const MODEL_BASE_PRICES: Record<string, number> = {
  Boreal: 195,
  Horizonte: 175,
  'Vértice Urbano': 185,
  Brisa: 168,
  'Pampa Malha': 210,
  Duna: 225,
  'Senda Leve': 215,
  'Cume Camurça': 295,
  Alvorada: 160,
  Mirante: 265,
  'Trilha Eco': 235,
  Solstício: 205,
};

function normalizeHeader(h: string): string {
  return String(h || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function parsePtNumber(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  const str = String(raw ?? '').trim();
  if (!str) return 0;
  // Remove currency symbols & spaces
  const cleaned = str.replace(/[R$USDEUR\s]/gi, '');
  if (!cleaned) return 0;
  // Brazilian format: 1.250,45 -> 1250.45
  if (cleaned.includes(',') && cleaned.includes('.')) {
    const lastComma = cleaned.lastIndexOf(',');
    const lastDot = cleaned.lastIndexOf('.');
    if (lastComma > lastDot) {
      return Number(cleaned.replace(/\./g, '').replace(',', '.')) || 0;
    }
    return Number(cleaned.replace(/,/g, '')) || 0;
  }
  if (cleaned.includes(',')) {
    return Number(cleaned.replace(',', '.')) || 0;
  }
  return Number(cleaned) || 0;
}

function normalizeCurrency(raw: unknown): 'BRL' | 'USD' | 'EUR' {
  const s = String(raw ?? '')
    .trim()
    .toUpperCase();
  if (s === 'USD' || s === 'US$') return 'USD';
  if (s === 'EUR' || s === '€') return 'EUR';
  return 'BRL';
}

function isNotListedValue(raw: unknown): boolean {
  const norm = normalizeHeader(String(raw ?? ''));
  if (!norm) return true;
  return (
    norm === 'nao listado' ||
    norm === 'n listado' ||
    norm === 'na' ||
    norm === 'n a' ||
    norm === 'nd' ||
    norm === 'n d' ||
    norm === '-'
  );
}

export function resolveFactoryCode(
  raw: unknown,
  factories: Factory[]
): string {
  const clean = String(raw ?? '').trim();
  if (!clean) return '';
  const upper = clean.toUpperCase();

  const exact = factories.find((f) => f.code.toUpperCase() === upper);
  if (exact) return exact.code;

  const byName = factories.find(
    (f) =>
      f.name.toUpperCase() === upper || f.shortName.toUpperCase() === upper
  );
  if (byName) return byName.code;

  return upper;
}

async function readSpreadsheetRows(file: File): Promise<Record<string, unknown>[]> {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (ext === 'csv' || ext === 'txt' || ext === 'tsv') {
    const rawText = await file.text();
    const text = rawText.replace(/^\uFEFF/, '');
    const firstLine = text.split(/\r?\n/)[0] || '';
    const delimiter = firstLine.includes(';')
      ? ';'
      : firstLine.includes('\t')
      ? '\t'
      : ',';
    const wb = XLSX.read(text, { type: 'string', FS: delimiter, raw: true });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    return XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
      defval: '',
    });
  }

  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: '',
  });
}

function findColumnKey(
  keys: string[],
  candidates: string[]
): string | undefined {
  const normalizedKeys = keys.map((k) => ({
    raw: k,
    norm: normalizeHeader(k),
  }));

  for (const cand of candidates) {
    const found = normalizedKeys.find((k) => k.norm === cand);
    if (found) return found.raw;
  }
  for (const cand of candidates) {
    const found = normalizedKeys.find((k) => k.norm.includes(cand));
    if (found) return found.raw;
  }
  return undefined;
}

export async function parsePriceListFile(
  file: File,
  factories: Factory[]
): Promise<{
  entries: Omit<PriceListEntry, 'id' | 'updatedAt' | 'sourceFileName'>[];
  skippedRows: number;
  notListedCount: number;
  detectedFactories: string[];
}> {
  const rows = await readSpreadsheetRows(file);
  if (rows.length === 0) {
    return {
      entries: [],
      skippedRows: 0,
      notListedCount: 0,
      detectedFactories: [],
    };
  }

  const keys = Object.keys(rows[0]);
  const factoryKey = findColumnKey(keys, [
    'fabrica',
    'codigo fabrica',
    'cod fabrica',
    'vendor',
    'fornecedor',
    'factory',
    'plant',
  ]);
  const dropKey = findColumnKey(keys, [
    'drop',
    'season drop',
    'seasondrop',
    'colecao',
  ]);
  const sapRefKey = findColumnKey(keys, [
    'sap reference',
    'sap ref',
    'referencia sap',
    'sku',
    'referencia',
    'ref',
    'material',
    'materialcode',
    'codigo material',
    'cod material',
    'artigo',
  ]);
  const genericKey = findColumnKey(keys, [
    'generic',
    'referencia generica',
    'ref generica',
    'generico',
    'modelo',
    'model',
    'descricao',
  ]);
  const targetKey = findColumnKey(keys, [
    'target',
    'genero',
    'gender',
    'departamento',
    'department',
  ]);
  const priceKey = findColumnKey(keys, [
    'preco unitario',
    'preco lista',
    'preco tabela',
    'preco',
    'valor unitario',
    'unit price',
    'price',
    'vlr unit',
  ]);
  const currencyKey = findColumnKey(keys, ['moeda', 'currency', 'waers']);

  const entries: Omit<PriceListEntry, 'id' | 'updatedAt' | 'sourceFileName'>[] =
    [];
  let skippedRows = 0;
  let notListedCount = 0;
  const detectedFactoriesSet = new Set<string>();

  // Layout matricial padrão: SAP Reference | Generic | Target | [Fábrica 1] | [Fábrica 2] ...
  const isMatrixLayout = !factoryKey && !priceKey && Boolean(sapRefKey || genericKey);

  if (isMatrixLayout) {
    const reservedKeys = new Set<string>(
      [sapRefKey, genericKey, targetKey, dropKey, currencyKey].filter(
        Boolean
      ) as string[]
    );
    const factoryColumnKeys = keys.filter(
      (k) =>
        !reservedKeys.has(k) &&
        !k.startsWith('__EMPTY') &&
        normalizeHeader(k).length > 0
    );

    rows.forEach((row) => {
      const sapReference = String(sapRefKey ? row[sapRefKey] : '')
        .trim()
        .toUpperCase();
      const genericRef = String(genericKey ? row[genericKey] : '')
        .trim()
        .toUpperCase();
      const target = String(targetKey ? row[targetKey] : '')
        .trim()
        .toUpperCase();
      const drop = String(dropKey ? row[dropKey] : '')
        .trim()
        .toUpperCase();
      const skuCode = sapReference || genericRef;

      if (!skuCode) {
        skippedRows += 1;
        return;
      }

      let producedInAnyFactory = false;
      factoryColumnKeys.forEach((colKey) => {
        const rawCell = row[colKey];
        if (isNotListedValue(rawCell)) {
          notListedCount += 1;
          return;
        }
        const unitPrice = parsePtNumber(rawCell);
        if (unitPrice <= 0) {
          notListedCount += 1;
          return;
        }

        const factoryCode = resolveFactoryCode(colKey, factories);
        if (!factoryCode) return;

        detectedFactoriesSet.add(factoryCode);
        producedInAnyFactory = true;
        entries.push({
          factoryCode,
          drop: drop || 'GERAL',
          skuCode,
          sapReference: sapReference || skuCode,
          genericRef: genericRef || undefined,
          target: target || undefined,
          model: genericRef || undefined,
          unitPrice: Number(unitPrice.toFixed(2)),
          currency: normalizeCurrency(currencyKey ? row[currencyKey] : 'BRL'),
        });
      });

      if (!producedInAnyFactory) {
        skippedRows += 1;
      }
    });

    return {
      entries,
      skippedRows,
      notListedCount,
      detectedFactories: Array.from(detectedFactoriesSet),
    };
  }

  // Fallback para layout tabular tradicional (Fábrica | Drop | SKU | Preço)
  rows.forEach((row) => {
    const factoryCode = resolveFactoryCode(
      factoryKey ? row[factoryKey] : '',
      factories
    );
    const drop = String(dropKey ? row[dropKey] : '')
      .trim()
      .toUpperCase();
    const skuCode = String(sapRefKey ? row[sapRefKey] : '')
      .trim()
      .toUpperCase();
    const genericRef = String(genericKey ? row[genericKey] : '')
      .trim()
      .toUpperCase();
    const target = String(targetKey ? row[targetKey] : '')
      .trim()
      .toUpperCase();
    const unitPrice = parsePtNumber(priceKey ? row[priceKey] : 0);

    if (!factoryCode || !skuCode || unitPrice <= 0) {
      skippedRows += 1;
      return;
    }

    detectedFactoriesSet.add(factoryCode);
    entries.push({
      factoryCode,
      drop: drop || 'GERAL',
      skuCode,
      sapReference: skuCode,
      genericRef: genericRef || undefined,
      target: target || undefined,
      model: genericRef || undefined,
      unitPrice: Number(unitPrice.toFixed(2)),
      currency: normalizeCurrency(currencyKey ? row[currencyKey] : 'BRL'),
    });
  });

  return {
    entries,
    skippedRows,
    notListedCount,
    detectedFactories: Array.from(detectedFactoriesSet),
  };
}

export async function parseSapReportFile(
  file: File,
  factories: Factory[]
): Promise<{
  entries: Omit<SapOrderPriceEntry, 'id' | 'updatedAt' | 'sourceFileName'>[];
  skippedRows: number;
}> {
  const rows = await readSpreadsheetRows(file);
  if (rows.length === 0) {
    return { entries: [], skippedRows: 0 };
  }

  const keys = Object.keys(rows[0]);
  const poKey = findColumnKey(keys, [
    'po',
    'pedido',
    'numero pedido',
    'num pedido',
    'n pedido',
    'ponumber',
    'ebeln',
    'ordem',
    'documento',
  ]);
  const factoryKey = findColumnKey(keys, [
    'fabrica',
    'vendor',
    'fornecedor',
    'factory',
    'codigo fabrica',
    'plant',
  ]);
  const dropKey = findColumnKey(keys, [
    'drop',
    'season drop',
    'seasondrop',
    'colecao',
  ]);
  const skuKey = findColumnKey(keys, [
    'referencia completa',
    'sap reference',
    'sap ref',
    'sku',
    'referencia',
    'ref',
    'material',
    'materialcode',
    'codigo material',
    'artigo',
  ]);
  const modelKey = findColumnKey(keys, ['modelo', 'model', 'descricao']);
  const pairsKey = findColumnKey(keys, [
    'pares',
    'pairs',
    'qtd',
    'quantidade',
    'qty',
    'menge',
  ]);
  const priceKey = findColumnKey(keys, [
    'preco unitario',
    'preco sap',
    'preco',
    'valor unitario',
    'unit price',
    'price',
    'netpr',
    'vlr unit',
  ]);
  const totalKey = findColumnKey(keys, [
    'valor total da linha',
    'valor total',
    'total',
    'amount',
    'netwr',
    'vlr total',
  ]);
  const currencyKey = findColumnKey(keys, ['moeda', 'currency', 'waers']);

  const entries: Omit<
    SapOrderPriceEntry,
    'id' | 'updatedAt' | 'sourceFileName'
  >[] = [];
  let skippedRows = 0;

  rows.forEach((row) => {
    const poNumber = String(poKey ? row[poKey] : '').trim();
    const factoryCode = resolveFactoryCode(
      factoryKey ? row[factoryKey] : '',
      factories
    );
    const drop = String(dropKey ? row[dropKey] : '')
      .trim()
      .toUpperCase();
    const skuCode = String(skuKey ? row[skuKey] : '')
      .trim()
      .toUpperCase();
    const pairs = Math.max(0, Math.round(parsePtNumber(pairsKey ? row[pairsKey] : 0)));
    let unitPrice = parsePtNumber(priceKey ? row[priceKey] : 0);
    let totalAmount = parsePtNumber(totalKey ? row[totalKey] : 0);

    if (unitPrice <= 0 && totalAmount > 0 && pairs > 0) {
      unitPrice = totalAmount / pairs;
    }
    if (totalAmount <= 0 && unitPrice > 0 && pairs > 0) {
      totalAmount = unitPrice * pairs;
    }

    if (!poNumber || !skuCode || unitPrice <= 0) {
      skippedRows += 1;
      return;
    }

    entries.push({
      poNumber,
      factoryCode: factoryCode || 'N/D',
      drop: drop || 'D01',
      skuCode,
      model: modelKey ? String(row[modelKey] ?? '').trim() : undefined,
      pairs: pairs || 1,
      unitPrice: Number(unitPrice.toFixed(2)),
      totalAmount: Number(totalAmount.toFixed(2)),
      currency: normalizeCurrency(currencyKey ? row[currencyKey] : 'BRL'),
    });
  });

  return { entries, skippedRows };
}

export async function parseFactoryReportFile(
  file: File,
  factories: Factory[]
): Promise<{
  entries: FactoryReportPriceEntry[];
  skippedRows: number;
}> {
  const rows = await readSpreadsheetRows(file);
  if (rows.length === 0) {
    return { entries: [], skippedRows: 0 };
  }

  const keys = Object.keys(rows[0]);
  const poKey = findColumnKey(keys, [
    'po',
    'pedido',
    'numero pedido',
    'num pedido',
    'n pedido',
    'ponumber',
    'ebeln',
    'ordem',
  ]);
  const factoryKey = findColumnKey(keys, [
    'fabrica',
    'vendor',
    'fornecedor',
    'factory',
    'codigo fabrica',
  ]);
  const dropKey = findColumnKey(keys, ['drop', 'season drop', 'seasondrop']);
  const skuKey = findColumnKey(keys, [
    'referencia completa',
    'sap reference',
    'sap ref',
    'sku',
    'referencia',
    'ref',
    'material',
    'materialcode',
    'codigo material',
    'artigo',
  ]);
  const modelKey = findColumnKey(keys, ['modelo', 'model', 'descricao']);
  const pairsKey = findColumnKey(keys, [
    'pares',
    'pairs',
    'qtd',
    'quantidade',
    'qty',
  ]);
  const priceKey = findColumnKey(keys, [
    'preco fabrica',
    'preco unitario',
    'preco',
    'valor unitario',
    'unit price',
    'price',
    'vlr unit',
  ]);
  const totalKey = findColumnKey(keys, [
    'valor total da linha',
    'valor total',
    'total',
    'amount',
    'vlr total',
  ]);
  const currencyKey = findColumnKey(keys, ['moeda', 'currency']);

  const entries: FactoryReportPriceEntry[] = [];
  let skippedRows = 0;

  rows.forEach((row) => {
    const poNumber = String(poKey ? row[poKey] : '').trim();
    const factoryCode = resolveFactoryCode(
      factoryKey ? row[factoryKey] : '',
      factories
    );
    const drop = String(dropKey ? row[dropKey] : '')
      .trim()
      .toUpperCase();
    const skuCode = String(skuKey ? row[skuKey] : '')
      .trim()
      .toUpperCase();
    const pairsRaw = parsePtNumber(pairsKey ? row[pairsKey] : 0);
    let unitPrice = parsePtNumber(priceKey ? row[priceKey] : 0);
    const totalAmount = parsePtNumber(totalKey ? row[totalKey] : 0);
    if (unitPrice <= 0 && totalAmount > 0 && pairsRaw > 0) {
      unitPrice = totalAmount / pairsRaw;
    }

    if (!skuCode || unitPrice <= 0 || (!poNumber && !factoryCode)) {
      skippedRows += 1;
      return;
    }

    entries.push({
      poNumber,
      factoryCode,
      drop: drop || undefined,
      skuCode,
      model: modelKey ? String(row[modelKey] ?? '').trim() : undefined,
      pairs: pairsRaw > 0 ? Math.round(pairsRaw) : undefined,
      unitPrice: Number(unitPrice.toFixed(2)),
      currency: currencyKey ? String(row[currencyKey] ?? '').trim() : 'BRL',
    });
  });

  return { entries, skippedRows };
}

export async function parseInvoiceFile(
  file: File,
  factories: Factory[],
  defaultFactoryCode?: string
): Promise<{
  entries: ShipmentInvoiceCheckEntry[];
  skippedRows: number;
}> {
  const rows = await readSpreadsheetRows(file);
  if (rows.length === 0) {
    return { entries: [], skippedRows: 0 };
  }

  const keys = Object.keys(rows[0]);
  const poKey = findColumnKey(keys, [
    'po',
    'pedido',
    'numero pedido',
    'num pedido',
    'n pedido',
    'ponumber',
    'po number',
    'ebeln',
    'ordem',
    'documento',
  ]);
  const factoryKey = findColumnKey(keys, [
    'fabrica',
    'vendor',
    'fornecedor',
    'factory',
    'codigo fabrica',
    'plant',
  ]);
  const dropKey = findColumnKey(keys, ['drop', 'season drop', 'seasondrop']);
  const skuKey = findColumnKey(keys, [
    'referencia completa',
    'sap reference',
    'sap ref',
    'sku',
    'referencia',
    'ref',
    'material',
    'materialcode',
    'codigo material',
    'artigo',
  ]);
  const modelKey = findColumnKey(keys, ['modelo', 'model', 'descricao']);
  const pairsKey = findColumnKey(keys, [
    'pares',
    'pairs',
    'qtd',
    'quantidade',
    'qty',
  ]);
  const priceKey = findColumnKey(keys, [
    'preco invoice',
    'valor unitario invoice',
    'preco unitario',
    'unit price',
    'preco fabrica',
    'preco',
    'valor unitario',
    'price',
    'vlr unit',
  ]);
  const totalKey = findColumnKey(keys, [
    'valor total da linha',
    'valor total',
    'total invoice',
    'total',
    'amount',
    'vlr total',
  ]);
  const currencyKey = findColumnKey(keys, ['moeda', 'currency']);
  const invoiceNumKey = findColumnKey(keys, [
    'numero invoice',
    'num invoice',
    'invoice',
    'invoice no',
    'invoice number',
    'nota fiscal',
    'nf',
  ]);

  const entries: ShipmentInvoiceCheckEntry[] = [];
  let skippedRows = 0;
  const fallbackFactory =
    defaultFactoryCode && defaultFactoryCode !== 'ALL'
      ? resolveFactoryCode(defaultFactoryCode, factories)
      : '';

  rows.forEach((row) => {
    const poNumber = String(poKey ? row[poKey] : '').trim();
    const resolvedFactory = resolveFactoryCode(
      factoryKey ? row[factoryKey] : '',
      factories
    );
    const factoryCode = resolvedFactory || fallbackFactory;
    const drop = String(dropKey ? row[dropKey] : '')
      .trim()
      .toUpperCase();
    const skuCode = String(skuKey ? row[skuKey] : '')
      .trim()
      .toUpperCase();
    const pairsRaw = parsePtNumber(pairsKey ? row[pairsKey] : 0);
    let unitPrice = parsePtNumber(priceKey ? row[priceKey] : 0);
    const totalAmount = parsePtNumber(totalKey ? row[totalKey] : 0);
    if (unitPrice <= 0 && totalAmount > 0 && pairsRaw > 0) {
      unitPrice = totalAmount / pairsRaw;
    }

    if (!skuCode || unitPrice <= 0) {
      skippedRows += 1;
      return;
    }

    entries.push({
      poNumber,
      factoryCode,
      drop: drop || undefined,
      skuCode,
      model: modelKey ? String(row[modelKey] ?? '').trim() : undefined,
      pairs: pairsRaw > 0 ? Math.round(pairsRaw) : undefined,
      unitPrice: Number(unitPrice.toFixed(2)),
      currency: currencyKey ? String(row[currencyKey] ?? '').trim() : undefined,
      invoiceNumber: invoiceNumKey
        ? String(row[invoiceNumKey] ?? '').trim() || undefined
        : undefined,
    });
  });

  return { entries, skippedRows };
}

export function downloadWorkbookXlsx(
  filename: string,
  sheetName: string,
  headers: string[],
  rows: (string | number)[][]
) {
  const aoa = [headers, ...rows];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, filename);
}
