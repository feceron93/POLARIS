import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Lock,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { usePlanning } from '../context/PlanningContext';
import {
  FactoryCode,
  PurchaseOrder,
  PurchaseOrderSku,
  Shipment,
  ShipmentAllocation,
  ShipmentInvoiceCheckEntry,
} from '../types/planning';
import {
  downloadWorkbookXlsx,
  parseInvoiceFile,
} from '../utils/costSpreadsheet';
import { formatCurrency, formatDateTimeBR } from '../utils/formatters';

interface GroupedPoAllocationSlim {
  order: PurchaseOrder;
  items: {
    allocation: ShipmentAllocation;
    sku: PurchaseOrderSku;
    allocatedValue: number;
  }[];
}

interface ShipmentInvoiceCheckPanelProps {
  shipment: Shipment;
  shipmentVendors: FactoryCode[];
  groupedPoAllocations: GroupedPoAllocationSlim[];
  expanded: boolean;
  onToggleExpanded: () => void;
}

type InvoiceComparisonMode = 'LIST_VS_INVOICE' | 'THREE_WAY';
type InvoiceDiscrepancyCategory =
  | 'CONFORME'
  | 'BOTH_DIFF'
  | 'SAP_ONLY'
  | 'INVOICE_ONLY'
  | 'MISSING_LIST_1'
  | 'MISSING_PO_2';

const PAGE_SIZE = 30;

export const ShipmentInvoiceCheckPanel: React.FC<
  ShipmentInvoiceCheckPanelProps
> = ({
  shipment,
  shipmentVendors,
  groupedPoAllocations,
  expanded,
  onToggleExpanded,
}) => {
  const {
    currentUser,
    factories,
    priceList,
    updateShipmentDetails,
  } = usePlanning();

  const canCheckInvoice =
    currentUser.permissions.canManageShipments ||
    currentUser.permissions.canRunCostAnalysis;
  const canExport =
    currentUser.permissions.canExportShipments ||
    currentUser.permissions.canExportReports ||
    currentUser.permissions.canRunCostAnalysis;

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [comparisonMode, setComparisonMode] =
    useState<InvoiceComparisonMode>('THREE_WAY');
  const [targetFactory, setTargetFactory] = useState<string>(
    () => shipment.invoiceCheck?.targetFactory || 'ALL'
  );
  const [showOnlyDifferences, setShowOnlyDifferences] = useState<boolean>(true);
  const [diffTypeFilter, setDiffTypeFilter] = useState<
    'ALL' | InvoiceDiscrepancyCategory
  >('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [applyPtaxConversion, setApplyPtaxConversion] = useState<boolean>(true);
  const [page, setPage] = useState<number>(1);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    setTargetFactory(shipment.invoiceCheck?.targetFactory || 'ALL');
    setPage(1);
    setDiffTypeFilter('ALL');
    setSearchQuery('');
    setFeedback(null);
  }, [shipment.id, shipment.invoiceCheck?.uploadedAt]);

  useEffect(() => {
    setPage(1);
  }, [
    comparisonMode,
    targetFactory,
    showOnlyDifferences,
    diffTypeFilter,
    searchQuery,
    applyPtaxConversion,
  ]);

  const invoiceEntries = shipment.invoiceCheck?.entries || null;

  // Índices da Lista de Preços Oficial (1)
  const priceListLookup = useMemo(() => {
    const exactMap = new Map<string, (typeof priceList)[number]>();
    const byFactorySkuMap = new Map<string, (typeof priceList)[number]>();
    const byFactoryGenericMap = new Map<string, (typeof priceList)[number]>();
    priceList.forEach((p) => {
      const f = p.factoryCode.toUpperCase();
      const d = p.drop.toUpperCase();
      const s = (p.sapReference || p.skuCode).toUpperCase();
      exactMap.set(`${f}::${d}::${s}`, p);
      if (!byFactorySkuMap.has(`${f}::${s}`)) {
        byFactorySkuMap.set(`${f}::${s}`, p);
      }
      if (p.genericRef) {
        const g = p.genericRef.toUpperCase();
        if (!byFactoryGenericMap.has(`${f}::${g}`)) {
          byFactoryGenericMap.set(`${f}::${g}`, p);
        }
      }
    });
    return { exactMap, byFactorySkuMap, byFactoryGenericMap };
  }, [priceList]);

  // Índices dos Pedidos Alocados neste Embarque (2)
  const shipmentPoLookup = useMemo(() => {
    interface PoSkuHint {
      poNumber: string;
      factoryCode: string;
      drop: string;
      skuCode: string;
      model: string;
      pairs: number;
      unitPrice: number;
      currency: 'BRL' | 'USD' | 'EUR';
    }
    const byPoFactorySku = new Map<string, PoSkuHint>();
    const byPoSku = new Map<string, PoSkuHint>();
    const byFactorySku = new Map<string, PoSkuHint>();

    groupedPoAllocations.forEach(({ order, items }) => {
      items.forEach(({ allocation, sku }) => {
        const unitPrice =
          sku.pairs > 0 ? Number((sku.amount / sku.pairs).toFixed(2)) : 0;
        const hint: PoSkuHint = {
          poNumber: order.poNumber,
          factoryCode: order.vendor,
          drop: order.seasonDrop,
          skuCode: sku.materialCode,
          model: sku.model,
          pairs: allocation.allocatedPairs,
          unitPrice,
          currency: order.currency,
        };
        const poU = order.poNumber.toUpperCase();
        const facU = order.vendor.toUpperCase();
        const skuU = sku.materialCode.toUpperCase();

        byPoFactorySku.set(`${poU}::${facU}::${skuU}`, hint);
        if (!byPoSku.has(`${poU}::${skuU}`)) {
          byPoSku.set(`${poU}::${skuU}`, hint);
        }
        if (!byFactorySku.has(`${facU}::${skuU}`)) {
          byFactorySku.set(`${facU}::${skuU}`, hint);
        }
      });
    });

    return { byPoFactorySku, byPoSku, byFactorySku };
  }, [groupedPoAllocations]);

  // Helper para obter taxa PTAX cadastrada para a fábrica caso a invoice venha em USD/EUR
  const getFactoryPtax = (factoryUpper: string): number => {
    const facInv = shipment.factoryInvoices?.[factoryUpper];
    if (facInv?.ptaxRate && facInv.ptaxRate > 0) return facInv.ptaxRate;
    if (shipment.ptaxRate && shipment.ptaxRate > 0) return shipment.ptaxRate;
    return 0;
  };

  // Comparação unificada (Lista 1 × Pedido Embarque 2 × Invoice 3)
  const comparisonData = useMemo(() => {
    if (!invoiceEntries || invoiceEntries.length === 0) return null;

    interface CheckedInvoiceRow {
      key: string;
      poNumber: string;
      factoryCode: string;
      drop: string;
      skuCode: string;
      model: string;
      pairs: number;
      currency: 'BRL' | 'USD' | 'EUR';
      rawInvoiceCurrency?: string;
      rawInvoicePrice: number;
      ptaxApplied?: number;
      price1: number | null; // Lista Oficial
      price2: number | null; // Pedido do Embarque
      price3: number; // Preço da Invoice (comparado na moeda base)
      poDiffFrom1: number | null;
      invoiceDiffFrom1: number | null;
      poDiffers: boolean;
      invoiceDiffers: boolean;
      category: InvoiceDiscrepancyCategory;
      hasDifferenceListVsInv: boolean;
      hasDifferenceThreeWay: boolean;
      impactPo: number;
      impactInvoice: number;
    }

    const q = searchQuery.trim().toLowerCase();
    const allRows: CheckedInvoiceRow[] = [];

    let conformThreeWay = 0;
    let conformListVsInv = 0;
    let sapOnlyCount = 0;
    let invoiceOnlyCount = 0;
    let bothDiffCount = 0;
    let missingListCount = 0;
    let missingPoCount = 0;
    let totalImpactInvoice = 0;
    let totalImpactPo = 0;
    const affectedPos = new Set<string>();

    invoiceEntries.forEach((row3: ShipmentInvoiceCheckEntry, idx: number) => {
      const poUpper = (row3.poNumber || '').toUpperCase();
      const skuUpper = row3.skuCode.toUpperCase();
      let factoryUpper = (row3.factoryCode || '').toUpperCase();

      const poHint =
        (poUpper &&
          factoryUpper &&
          shipmentPoLookup.byPoFactorySku.get(
            `${poUpper}::${factoryUpper}::${skuUpper}`
          )) ||
        (poUpper
          ? shipmentPoLookup.byPoSku.get(`${poUpper}::${skuUpper}`)
          : undefined) ||
        (factoryUpper
          ? shipmentPoLookup.byFactorySku.get(`${factoryUpper}::${skuUpper}`)
          : undefined);

      if (!factoryUpper && poHint) {
        factoryUpper = poHint.factoryCode.toUpperCase();
      }
      if (!factoryUpper && targetFactory !== 'ALL') {
        factoryUpper = targetFactory.toUpperCase();
      }
      if (!factoryUpper && shipmentVendors.length === 1) {
        factoryUpper = shipmentVendors[0].toUpperCase();
      }
      const effectiveFactory = factoryUpper || 'N/D';

      if (
        targetFactory !== 'ALL' &&
        effectiveFactory !== targetFactory.toUpperCase()
      ) {
        return;
      }

      const effectiveDrop = (
        row3.drop ||
        poHint?.drop ||
        'D01'
      ).toUpperCase();

      const listItem =
        priceListLookup.exactMap.get(
          `${effectiveFactory}::${effectiveDrop}::${skuUpper}`
        ) ||
        priceListLookup.byFactorySkuMap.get(`${effectiveFactory}::${skuUpper}`) ||
        priceListLookup.byFactoryGenericMap.get(
          `${effectiveFactory}::${skuUpper}`
        );

      const baseCurrency: 'BRL' | 'USD' | 'EUR' =
        listItem?.currency ||
        poHint?.currency ||
        (effectiveFactory === 'LUSITANA' ? 'EUR' : 'BRL');

      const rawInvCurr = (row3.currency || baseCurrency).toUpperCase();
      const ptax = getFactoryPtax(effectiveFactory);
      const needsPtaxConvert =
        applyPtaxConversion &&
        baseCurrency === 'BRL' &&
        (rawInvCurr === 'USD' || rawInvCurr === 'EUR') &&
        ptax > 0;

      const price3 = needsPtaxConvert
        ? Number((row3.unitPrice * ptax).toFixed(2))
        : row3.unitPrice;
      const price1 = listItem ? listItem.unitPrice : null;
      const price2 = poHint ? poHint.unitPrice : null;
      const pairs = row3.pairs ?? poHint?.pairs ?? 1;

      const poDiffFrom1 =
        price1 !== null && price2 !== null
          ? Number((price2 - price1).toFixed(2))
          : null;
      const invoiceDiffFrom1 =
        price1 !== null ? Number((price3 - price1).toFixed(2)) : null;

      const poDiffers = poDiffFrom1 !== null && Math.abs(poDiffFrom1) > 0.01;
      const invoiceDiffers =
        invoiceDiffFrom1 !== null && Math.abs(invoiceDiffFrom1) > 0.01;
      const poVsInvDiffers =
        price2 !== null && Math.abs(price3 - price2) > 0.01;

      if (price1 !== null && !invoiceDiffers) {
        conformListVsInv += 1;
      }

      let category: InvoiceDiscrepancyCategory = 'CONFORME';
      if (price1 === null) {
        category = 'MISSING_LIST_1';
        missingListCount += 1;
      } else if (price2 === null) {
        category = 'MISSING_PO_2';
        missingPoCount += 1;
      } else if (poDiffers && invoiceDiffers) {
        category = 'BOTH_DIFF';
        bothDiffCount += 1;
      } else if (poDiffers) {
        category = 'SAP_ONLY';
        sapOnlyCount += 1;
      } else if (invoiceDiffers) {
        category = 'INVOICE_ONLY';
        invoiceOnlyCount += 1;
      } else {
        category = 'CONFORME';
        conformThreeWay += 1;
      }

      if (
        (invoiceDiffers || poDiffers || price1 === null) &&
        (row3.poNumber || poHint?.poNumber)
      ) {
        affectedPos.add(row3.poNumber || poHint!.poNumber);
      }

      const impactPo =
        poDiffFrom1 !== null ? Number((poDiffFrom1 * pairs).toFixed(2)) : 0;
      const impactInvoice =
        invoiceDiffFrom1 !== null
          ? Number((invoiceDiffFrom1 * pairs).toFixed(2))
          : 0;

      totalImpactPo += impactPo;
      totalImpactInvoice += impactInvoice;

      const hasDifferenceListVsInv = price1 === null || invoiceDiffers;
      const hasDifferenceThreeWay =
        category !== 'CONFORME' || poVsInvDiffers || invoiceDiffers;

      allRows.push({
        key: `inv-${poUpper}-${effectiveFactory}-${skuUpper}-${idx}`,
        poNumber: row3.poNumber || poHint?.poNumber || '—',
        factoryCode: effectiveFactory,
        drop: effectiveDrop,
        skuCode: row3.skuCode,
        model: row3.model || listItem?.model || poHint?.model || '—',
        pairs,
        currency: baseCurrency,
        rawInvoiceCurrency:
          rawInvCurr !== baseCurrency ? rawInvCurr : undefined,
        rawInvoicePrice: row3.unitPrice,
        ptaxApplied: needsPtaxConvert ? ptax : undefined,
        price1,
        price2,
        price3,
        poDiffFrom1,
        invoiceDiffFrom1,
        poDiffers,
        invoiceDiffers,
        category,
        hasDifferenceListVsInv,
        hasDifferenceThreeWay,
        impactPo,
        impactInvoice,
      });
    });

    const filteredRows = allRows.filter((r) => {
      const isDiff =
        comparisonMode === 'LIST_VS_INVOICE'
          ? r.hasDifferenceListVsInv
          : r.hasDifferenceThreeWay;
      if (showOnlyDifferences && !isDiff) return false;
      if (
        comparisonMode === 'THREE_WAY' &&
        diffTypeFilter !== 'ALL' &&
        r.category !== diffTypeFilter
      ) {
        return false;
      }
      if (q) {
        const hit =
          r.poNumber.toLowerCase().includes(q) ||
          r.factoryCode.toLowerCase().includes(q) ||
          r.drop.toLowerCase().includes(q) ||
          r.skuCode.toLowerCase().includes(q) ||
          r.model.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });

    const listVsInvDifferencesCount = allRows.filter(
      (r) => r.hasDifferenceListVsInv
    ).length;
    const threeWayDifferencesCount =
      sapOnlyCount +
      invoiceOnlyCount +
      bothDiffCount +
      missingListCount +
      missingPoCount;

    return {
      totalAnalyzed: allRows.length,
      conformListVsInv,
      conformThreeWay,
      listVsInvDifferencesCount,
      threeWayDifferencesCount,
      invoiceDifferentCount: invoiceOnlyCount + bothDiffCount,
      poDifferentCount: sapOnlyCount + bothDiffCount,
      sapOnlyCount,
      invoiceOnlyCount,
      bothDiffCount,
      missingListCount,
      missingPoCount,
      affectedPoCount: affectedPos.size,
      totalImpactInvoice,
      totalImpactPo,
      filteredRows,
    };
  }, [
    invoiceEntries,
    shipmentPoLookup,
    priceListLookup,
    targetFactory,
    shipmentVendors,
    applyPtaxConversion,
    shipment.factoryInvoices,
    shipment.ptaxRate,
    comparisonMode,
    showOnlyDifferences,
    diffTypeFilter,
    searchQuery,
  ]);

  const totalPages = comparisonData
    ? Math.max(1, Math.ceil(comparisonData.filteredRows.length / PAGE_SIZE))
    : 1;
  const safePage = Math.min(page, totalPages);
  const paginatedRows = useMemo(() => {
    if (!comparisonData) return [];
    const start = (safePage - 1) * PAGE_SIZE;
    return comparisonData.filteredRows.slice(start, start + PAGE_SIZE);
  }, [comparisonData, safePage]);

  const handleInvoiceUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const defaultFactory =
        targetFactory !== 'ALL'
          ? targetFactory
          : shipmentVendors.length === 1
          ? shipmentVendors[0]
          : undefined;

      const { entries, skippedRows } = await parseInvoiceFile(
        file,
        factories,
        defaultFactory
      );
      if (entries.length === 0) {
        setFeedback({
          type: 'error',
          message:
            'Nenhum item válido encontrado na planilha da Invoice. Verifique as colunas SKU / SAP Reference e Preço Unitário.',
        });
        return;
      }

      updateShipmentDetails(shipment.id, {
        invoiceCheck: {
          fileName: file.name,
          uploadedAt: new Date().toISOString(),
          uploadedBy: currentUser.name,
          targetFactory,
          entries,
        },
      });
      setShowOnlyDifferences(true);
      setDiffTypeFilter('ALL');
      setFeedback({
        type: 'success',
        message: `Invoice "${file.name}" carregada para conferência: ${entries.length} item(ns) comparado(s)${
          skippedRows > 0 ? ` (${skippedRows} linha(s) ignorada(s))` : ''
        }.`,
      });
      if (!expanded) {
        onToggleExpanded();
      }
    } catch {
      setFeedback({
        type: 'error',
        message:
          'Erro ao ler o arquivo da Invoice. Utilize formato .csv, .xlsx ou .xls.',
      });
    }
  };

  const handleDownloadShipmentInvoiceTemplate = () => {
    const rows: (string | number)[][] = [];
    let rowIdx = 0;

    groupedPoAllocations.forEach(({ order, items }) => {
      if (
        targetFactory !== 'ALL' &&
        order.vendor.toUpperCase() !== targetFactory.toUpperCase()
      ) {
        return;
      }
      const invNum =
        shipment.factoryInvoices?.[order.vendor]?.invoiceNumber ||
        shipment.invoiceNumber ||
        `INV-${order.vendor}-${shipment.vejaReference.replace(/\s+/g, '')}`;

      items.forEach(({ allocation, sku }) => {
        const listItem =
          priceListLookup.exactMap.get(
            `${order.vendor.toUpperCase()}::${order.seasonDrop.toUpperCase()}::${sku.materialCode.toUpperCase()}`
          ) ||
          priceListLookup.byFactorySkuMap.get(
            `${order.vendor.toUpperCase()}::${sku.materialCode.toUpperCase()}`
          );
        const orderUnitPrice =
          sku.pairs > 0 ? Number((sku.amount / sku.pairs).toFixed(2)) : 0;
        const basePrice = listItem ? listItem.unitPrice : orderUnitPrice;

        // Simula pequena divergência no 1º item para demonstrar o conferente de invoice
        const demoPrice =
          rowIdx === 0 && basePrice > 0
            ? Number((basePrice + 4.5).toFixed(2))
            : basePrice;
        rowIdx += 1;

        rows.push([
          invNum,
          order.poNumber,
          order.vendor,
          order.seasonDrop,
          sku.materialCode,
          sku.model,
          allocation.allocatedPairs,
          demoPrice,
          order.currency,
        ]);
      });
    });

    downloadWorkbookXlsx(
      `modelo_invoice_${shipment.vejaReference.replace(/\s+/g, '_')}.xlsx`,
      'Invoice_Fabrica',
      [
        'Numero Invoice',
        'PO',
        'Fabrica',
        'Drop',
        'Referencia Completa',
        'Modelo',
        'Pares',
        'Preco Invoice',
        'Moeda',
      ],
      rows
    );
  };

  const handleExportComparison = () => {
    if (!comparisonData) return;
    if (comparisonMode === 'LIST_VS_INVOICE') {
      downloadWorkbookXlsx(
        `conferencia_invoice_${shipment.vejaReference.replace(/\s+/g, '_')}.xlsx`,
        'Lista_vs_Invoice',
        [
          'Embarque',
          'PO',
          'Fabrica',
          'Drop',
          'SKU',
          'Modelo',
          'Pares',
          '1. Lista Oficial',
          '3. Preco Invoice',
          'Diferenca Unitaria',
          'Diagnostico',
          'Impacto Total',
          'Moeda',
        ],
        comparisonData.filteredRows.map((r) => [
          shipment.vejaReference,
          r.poNumber,
          r.factoryCode,
          r.drop,
          r.skuCode,
          r.model,
          r.pairs,
          r.price1 !== null ? r.price1 : 'Sem cadastro',
          r.price3,
          r.invoiceDiffFrom1 !== null ? r.invoiceDiffFrom1 : '—',
          r.price1 === null
            ? 'Sem Lista Oficial (1)'
            : r.invoiceDiffers
            ? 'Invoice diferente da Lista (1)'
            : 'Conforme (1 = Invoice)',
          r.impactInvoice,
          r.currency,
        ])
      );
      return;
    }

    downloadWorkbookXlsx(
      `conferencia_3fontes_invoice_${shipment.vejaReference.replace(/\s+/g, '_')}.xlsx`,
      '3_Fontes_Invoice',
      [
        'Embarque',
        'PO',
        'Fabrica',
        'Drop',
        'SKU',
        'Modelo',
        'Pares',
        '1. Lista Oficial',
        '2. Pedido Embarque',
        '3. Invoice Fabrica',
        'Diff Pedido vs Lista',
        'Diff Invoice vs Lista',
        'Diagnostico',
        'Impacto Invoice',
        'Moeda',
      ],
      comparisonData.filteredRows.map((r) => [
        shipment.vejaReference,
        r.poNumber,
        r.factoryCode,
        r.drop,
        r.skuCode,
        r.model,
        r.pairs,
        r.price1 !== null ? r.price1 : 'Sem cadastro',
        r.price2 !== null ? r.price2 : 'Fora do embarque',
        r.price3,
        r.poDiffFrom1 !== null ? r.poDiffFrom1 : '—',
        r.invoiceDiffFrom1 !== null ? r.invoiceDiffFrom1 : '—',
        r.category,
        r.impactInvoice,
        r.currency,
      ])
    );
  };

  const activeDiffCount = comparisonData
    ? comparisonMode === 'LIST_VS_INVOICE'
      ? comparisonData.listVsInvDifferencesCount
      : comparisonData.threeWayDifferencesCount
    : 0;

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,.xlsx,.xls"
        onChange={handleInvoiceUpload}
        className="hidden"
      />

      {/* Header Retrátil */}
      <div
        role="button"
        tabIndex={0}
        onClick={onToggleExpanded}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onToggleExpanded();
          }
        }}
        className="w-full px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors cursor-pointer"
      >
        <div className="flex flex-wrap items-center gap-2">
          {expanded ? (
            <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
          ) : (
            <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
          )}
          <FileSpreadsheet className="w-4 h-4 text-indigo-600 shrink-0" />
          <span className="text-xs font-semibold text-slate-800">
            Conferência de Preços da Invoice
          </span>

          {comparisonData ? (
            activeDiffCount === 0 ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                <CheckCircle2 className="w-3 h-3" />
                <span>
                  Invoice Conforme ({comparisonData.totalAnalyzed} item(ns))
                </span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                <AlertTriangle className="w-3 h-3" />
                <span>
                  {activeDiffCount} divergência(s) na Invoice
                </span>
              </span>
            )
          ) : (
            <span className="text-[11px] text-slate-500">
              Anexe a planilha da Invoice da fábrica para validar preços contra a Lista Oficial
            </span>
          )}
        </div>

        <div
          className="flex flex-wrap items-center gap-2"
          onClick={(e) => e.stopPropagation()}
        >
          {canCheckInvoice ? (
            <>
              <button
                type="button"
                onClick={handleDownloadShipmentInvoiceTemplate}
                title="Baixar planilha modelo preenchida com os itens deste embarque (.xlsx)"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Modelo Invoice</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>
                  {invoiceEntries ? 'Atualizar Invoice' : 'Upload Invoice (.csv / .xlsx)'}
                </span>
              </button>
            </>
          ) : (
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 px-2 py-1 rounded bg-slate-100">
              <Lock className="w-3 h-3" />
              <span>Somente leitura</span>
            </span>
          )}
        </div>
      </div>

      {expanded && (
        <div className="px-4 pb-5 pt-3 border-t border-slate-200 space-y-4">
          {feedback && (
            <div
              className={`rounded-lg border px-3.5 py-2.5 text-xs flex items-center justify-between gap-2 ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              <span>{feedback.message}</span>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                className="text-[11px] font-medium underline"
              >
                Fechar
              </button>
            </div>
          )}

          {priceList.length === 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-amber-950">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                A <strong>Lista de Preços Oficial (1)</strong> está zerada. Importe a lista em{' '}
                <strong>Relatórios &gt; Custos</strong> para que os preços da Invoice sejam comparados com a tabela oficial.
              </span>
            </div>
          )}

          {/* Barra de Controle: Upload + Fábrica (consolidado) + PTAX */}
          <div className="rounded-lg border border-dashed border-indigo-200 bg-slate-50/60 p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="text-xs font-semibold text-slate-900">
                {shipment.invoiceCheck
                  ? `Arquivo carregado: ${shipment.invoiceCheck.fileName} (${shipment.invoiceCheck.entries.length} linha(s)) · por ${shipment.invoiceCheck.uploadedBy} em ${formatDateTimeBR(shipment.invoiceCheck.uploadedAt)}`
                  : 'Faça upload da Invoice enviada pela fábrica para conferir os preços antes de faturar/pagar'}
              </div>
              <p className="text-[11px] text-slate-500">
                Colunas aceitas: PO/Pedido, Fábrica, Drop, Referência Completa / SAP Reference / SKU, Pares, Preço Invoice (ou Valor Total) e Moeda.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {shipmentVendors.length > 1 && (
                <select
                  value={targetFactory}
                  onChange={(e) => setTargetFactory(e.target.value)}
                  className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
                >
                  <option value="ALL">
                    Todas as Fábricas ({shipmentVendors.join(' + ')})
                  </option>
                  {shipmentVendors.map((v) => (
                    <option key={v} value={v}>
                      Somente {v}
                    </option>
                  ))}
                </select>
              )}

              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={applyPtaxConversion}
                  onChange={(e) => setApplyPtaxConversion(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Converter USD/EUR via PTAX</span>
              </label>

              {shipment.invoiceCheck && canCheckInvoice && (
                <button
                  type="button"
                  onClick={() =>
                    updateShipmentDetails(shipment.id, { invoiceCheck: undefined })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:bg-slate-100"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Limpar</span>
                </button>
              )}
            </div>
          </div>

          {comparisonData && (
            <>
              {/* Seletor dos 2 Modos de Conferência da Invoice */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setComparisonMode('LIST_VS_INVOICE');
                    setDiffTypeFilter('ALL');
                  }}
                  className={`text-left p-3 rounded-lg border transition-all ${
                    comparisonMode === 'LIST_VS_INVOICE'
                      ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                      : 'bg-white text-slate-800 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="text-xs font-semibold">
                    1 · Lista Oficial × Invoice da Fábrica
                  </div>
                  <div
                    className={`text-[11px] mt-0.5 ${
                      comparisonMode === 'LIST_VS_INVOICE'
                        ? 'text-slate-300'
                        : 'text-slate-500'
                    }`}
                  >
                    Confronta os itens presentes na Invoice diretamente com a Lista de Preços Oficial gravada (1).
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setComparisonMode('THREE_WAY');
                    setDiffTypeFilter('ALL');
                  }}
                  className={`text-left p-3 rounded-lg border transition-all ${
                    comparisonMode === 'THREE_WAY'
                      ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                      : 'bg-white text-slate-800 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="text-xs font-semibold">
                    2 · 3 Fontes do Embarque (Lista 1 × Pedido 2 × Invoice 3)
                  </div>
                  <div
                    className={`text-[11px] mt-0.5 ${
                      comparisonMode === 'THREE_WAY'
                        ? 'text-slate-300'
                        : 'text-slate-500'
                    }`}
                  >
                    Cruza Lista Oficial (1), Preço do Pedido alocado no embarque (2) e Preço da Invoice (3) lado a lado.
                  </div>
                </button>
              </div>

              {/* Banner de Diagnóstico */}
              {activeDiffCount === 0 ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-emerald-900">
                  <div className="flex items-center gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      <strong>Nenhuma divergência encontrada!</strong> Todos os{' '}
                      {comparisonData.totalAnalyzed} item(ns) da Invoice estão 100% alinhados com a referência oficial.
                    </span>
                  </div>
                  {canExport && (
                    <button
                      type="button"
                      onClick={handleExportComparison}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-emerald-300 text-xs font-semibold text-emerald-900 hover:bg-emerald-100/60"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Exportar (.xlsx)</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950">
                  <div className="flex items-center gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                      <strong>
                        Foram encontradas {activeDiffCount} divergência(s)
                      </strong>{' '}
                      em {comparisonData.affectedPoCount} pedido(s) deste embarque frente à Lista Oficial (1).
                    </span>
                  </div>
                  {canExport && (
                    <button
                      type="button"
                      onClick={handleExportComparison}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-xs font-semibold text-amber-900 hover:bg-amber-100/60"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Exportar Divergências (.xlsx)</span>
                    </button>
                  )}
                </div>
              )}

              {/* 4 KPI Cards (mesma leitura visual de Relatórios > Custos) */}
              {comparisonMode === 'LIST_VS_INVOICE' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="text-[11px] text-slate-500 font-medium">
                      Itens na Invoice
                    </div>
                    <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
                      {comparisonData.totalAnalyzed}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {comparisonData.conformListVsInv} conforme(s) (1 = Inv)
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="text-[11px] text-slate-500 font-medium">
                      Invoice (3) ≠ Lista Oficial (1)
                    </div>
                    <div className="text-lg font-semibold font-mono tabular-nums text-red-600 mt-0.5">
                      {comparisonData.invoiceDifferentCount}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {comparisonData.affectedPoCount} pedido(s) com diferença
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="text-[11px] text-slate-500 font-medium">
                      Sem Cadastro na Lista (1)
                    </div>
                    <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
                      {comparisonData.missingListCount}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Referências sem preço oficial
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="text-[11px] text-slate-500 font-medium">
                      Impacto Invoice vs Lista (1)
                    </div>
                    <div
                      className={`text-lg font-semibold font-mono tabular-nums mt-0.5 ${
                        comparisonData.totalImpactInvoice > 0.01
                          ? 'text-red-600'
                          : comparisonData.totalImpactInvoice < -0.01
                          ? 'text-sky-700'
                          : 'text-slate-900'
                      }`}
                    >
                      {comparisonData.totalImpactInvoice >= 0 ? '+' : ''}
                      {formatCurrency(
                        comparisonData.totalImpactInvoice,
                        shipmentVendors.length === 1 &&
                          shipmentVendors[0] === 'LUSITANA'
                          ? 'EUR'
                          : 'BRL'
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Diferença acumulada nos itens
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="text-[11px] text-slate-500 font-medium">
                      Itens Analisados (3 Fontes)
                    </div>
                    <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
                      {comparisonData.totalAnalyzed}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {comparisonData.conformThreeWay} conforme(s) (1 = 2 = 3)
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="text-[11px] text-slate-500 font-medium">
                      Pedido (2) ≠ Lista (1)
                    </div>
                    <div className="text-lg font-semibold font-mono tabular-nums text-amber-700 mt-0.5">
                      {comparisonData.poDifferentCount}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                      Impacto Pedido:{' '}
                      {comparisonData.totalImpactPo >= 0 ? '+' : ''}
                      {formatCurrency(
                        comparisonData.totalImpactPo,
                        shipmentVendors.length === 1 &&
                          shipmentVendors[0] === 'LUSITANA'
                          ? 'EUR'
                          : 'BRL'
                      )}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="text-[11px] text-slate-500 font-medium">
                      Invoice (3) ≠ Lista (1)
                    </div>
                    <div className="text-lg font-semibold font-mono tabular-nums text-red-600 mt-0.5">
                      {comparisonData.invoiceDifferentCount}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                      Impacto Invoice:{' '}
                      {comparisonData.totalImpactInvoice >= 0 ? '+' : ''}
                      {formatCurrency(
                        comparisonData.totalImpactInvoice,
                        shipmentVendors.length === 1 &&
                          shipmentVendors[0] === 'LUSITANA'
                          ? 'EUR'
                          : 'BRL'
                      )}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="text-[11px] text-slate-500 font-medium">
                      Sem Vínculo (Lista 1 / PO 2)
                    </div>
                    <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
                      {comparisonData.missingListCount +
                        comparisonData.missingPoCount}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {comparisonData.missingListCount} sem Lista (1) ·{' '}
                      {comparisonData.missingPoCount} fora do embarque
                    </div>
                  </div>
                </div>
              )}

              {/* Filtros & Paginação */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowOnlyDifferences(true)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      showOnlyDifferences
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    Somente Diferenças ({activeDiffCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowOnlyDifferences(false)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      !showOnlyDifferences
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    Todos os Itens ({comparisonData.totalAnalyzed})
                  </button>

                  {comparisonMode === 'THREE_WAY' && (
                    <select
                      value={diffTypeFilter}
                      onChange={(e) =>
                        setDiffTypeFilter(
                          e.target.value as 'ALL' | InvoiceDiscrepancyCategory
                        )
                      }
                      className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
                    >
                      <option value="ALL">Todos os Diagnósticos</option>
                      <option value="INVOICE_ONLY">
                        Somente Invoice (3) diferente ({comparisonData.invoiceOnlyCount})
                      </option>
                      <option value="SAP_ONLY">
                        Somente Pedido (2) diferente ({comparisonData.sapOnlyCount})
                      </option>
                      <option value="BOTH_DIFF">
                        Pedido (2) e Invoice (3) diferentes ({comparisonData.bothDiffCount})
                      </option>
                      <option value="MISSING_LIST_1">
                        Sem Lista Oficial (1) ({comparisonData.missingListCount})
                      </option>
                      <option value="MISSING_PO_2">
                        Fora do Embarque (2) ({comparisonData.missingPoCount})
                      </option>
                    </select>
                  )}

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Buscar PO, SKU, modelo..."
                      className="pl-7 pr-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-800 w-48"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-1.5 text-xs text-slate-600 font-mono tabular-nums">
                  <span>
                    Pág. {safePage}/{totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="p-1.5 rounded border border-slate-200 bg-white disabled:opacity-40 hover:bg-slate-50"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="p-1.5 rounded border border-slate-200 bg-white disabled:opacity-40 hover:bg-slate-50"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Tabela de Comparação (Idêntica à de Relatórios > Custos) */}
              <div className="border border-slate-200 rounded-lg overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[900px]">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                      <th className="py-2.5 px-3.5">PO · Fábrica · Drop</th>
                      <th className="py-2.5 px-3.5">SKU · Modelo</th>
                      <th className="py-2.5 px-3.5 text-right">Pares</th>
                      <th className="py-2.5 px-3.5 text-right">
                        1. Lista Oficial (Correta)
                      </th>
                      {comparisonMode === 'THREE_WAY' && (
                        <th className="py-2.5 px-3.5 text-right">
                          2. Pedido no Embarque
                        </th>
                      )}
                      <th className="py-2.5 px-3.5 text-right">
                        3. Preço Invoice
                      </th>
                      <th className="py-2.5 px-3.5">Diagnóstico</th>
                      <th className="py-2.5 px-3.5 text-right">
                        Impacto Invoice
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs">
                    {paginatedRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={comparisonMode === 'THREE_WAY' ? 8 : 7}
                          className="py-8 text-center text-sm text-slate-500"
                        >
                          Nenhum item encontrado para os filtros selecionados.
                        </td>
                      </tr>
                    ) : (
                      paginatedRows.map((row) => (
                        <tr key={row.key} className="hover:bg-slate-50">
                          <td className="py-3 px-3.5">
                            <div className="font-mono font-semibold text-slate-900">
                              {row.poNumber}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {row.factoryCode} · {row.drop}
                            </div>
                          </td>
                          <td className="py-3 px-3.5">
                            <div className="font-mono font-medium text-slate-900">
                              {row.skuCode}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {row.model}
                            </div>
                          </td>
                          <td className="py-3 px-3.5 text-right font-mono tabular-nums text-slate-700">
                            {row.pairs.toLocaleString('pt-BR')}
                          </td>
                          <td className="py-3 px-3.5 text-right font-mono tabular-nums font-semibold text-emerald-700">
                            {row.price1 !== null
                              ? formatCurrency(row.price1, row.currency)
                              : 'Sem cadastro'}
                          </td>

                          {comparisonMode === 'THREE_WAY' && (
                            <td className="py-3 px-3.5 text-right font-mono tabular-nums">
                              {row.price2 !== null ? (
                                <div>
                                  <div
                                    className={
                                      row.poDiffers
                                        ? 'font-semibold text-amber-700'
                                        : 'text-slate-800'
                                    }
                                  >
                                    {formatCurrency(row.price2, row.currency)}
                                  </div>
                                  {row.poDiffFrom1 !== null && (
                                    <div
                                      className={`text-[11px] ${
                                        row.poDiffers
                                          ? 'text-amber-700 font-semibold'
                                          : 'text-emerald-600'
                                      }`}
                                    >
                                      {row.poDiffers
                                        ? `${
                                            row.poDiffFrom1 >= 0 ? '+' : ''
                                          }${formatCurrency(
                                            row.poDiffFrom1,
                                            row.currency
                                          )}`
                                        : 'Igual à 1'}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <span className="text-slate-400">
                                  Fora do embarque
                                </span>
                              )}
                            </td>
                          )}

                          <td className="py-3 px-3.5 text-right font-mono tabular-nums">
                            <div
                              className={
                                row.invoiceDiffers
                                  ? 'font-semibold text-red-600'
                                  : 'text-slate-800'
                              }
                            >
                              {formatCurrency(row.price3, row.currency)}
                            </div>
                            {row.rawInvoiceCurrency && (
                              <div className="text-[10px] text-slate-400">
                                Orig: {formatCurrency(
                                  row.rawInvoicePrice,
                                  row.rawInvoiceCurrency as 'USD' | 'EUR' | 'BRL'
                                )}
                                {row.ptaxApplied
                                  ? ` × ${row.ptaxApplied.toFixed(2)}`
                                  : ''}
                              </div>
                            )}
                            {row.invoiceDiffFrom1 !== null && (
                              <div
                                className={`text-[11px] ${
                                  row.invoiceDiffers
                                    ? 'text-red-600 font-semibold'
                                    : 'text-emerald-600'
                                }`}
                              >
                                {row.invoiceDiffers
                                  ? `${
                                      row.invoiceDiffFrom1 >= 0 ? '+' : ''
                                    }${formatCurrency(
                                      row.invoiceDiffFrom1,
                                      row.currency
                                    )}`
                                  : 'Igual à 1'}
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-3.5">
                            {comparisonMode === 'LIST_VS_INVOICE' ? (
                              row.price1 === null ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-300">
                                  Sem Lista (1)
                                </span>
                              ) : row.invoiceDiffers ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-red-50 text-red-700 border border-red-200">
                                  Invoice ≠ Lista (1)
                                </span>
                              ) : (
                                <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                                  Conforme (1 = Inv)
                                </span>
                              )
                            ) : (
                              <>
                                {row.category === 'CONFORME' && (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                                    Conforme (1 = 2 = 3)
                                  </span>
                                )}
                                {row.category === 'SAP_ONLY' && (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200">
                                    Pedido (2) diferente
                                  </span>
                                )}
                                {row.category === 'INVOICE_ONLY' && (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-red-50 text-red-700 border border-red-200">
                                    Invoice (3) diferente
                                  </span>
                                )}
                                {row.category === 'BOTH_DIFF' && (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-purple-50 text-purple-800 border border-purple-200">
                                    Pedido (2) e Invoice (3) diferentes
                                  </span>
                                )}
                                {row.category === 'MISSING_LIST_1' && (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-300">
                                    Sem Lista (1)
                                  </span>
                                )}
                                {row.category === 'MISSING_PO_2' && (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-sky-50 text-sky-800 border border-sky-200">
                                    Fora do Embarque (2)
                                    {row.invoiceDiffers ? ' · Inv ≠ 1' : ''}
                                  </span>
                                )}
                              </>
                            )}
                          </td>

                          <td
                            className={`py-3 px-3.5 text-right font-mono tabular-nums font-semibold ${
                              row.impactInvoice > 0.01
                                ? 'text-red-600'
                                : row.impactInvoice < -0.01
                                ? 'text-sky-700'
                                : 'text-slate-500'
                            }`}
                          >
                            {row.invoiceDiffFrom1 !== null
                              ? `${
                                  row.impactInvoice >= 0 ? '+' : ''
                                }${formatCurrency(
                                  row.impactInvoice,
                                  row.currency
                                )}`
                              : '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
