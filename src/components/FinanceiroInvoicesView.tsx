import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  Edit3,
  Filter,
  Landmark,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { usePlanning } from '../context/PlanningContext';
import {
  FactoryCode,
  FactoryCreditInsuranceConfig,
  InvoicePaymentStatus,
  PurchaseOrder,
  VejaSubsidiary,
} from '../types/planning';
import { exportToCsv, formatCurrency, formatDateBR } from '../utils/formatters';

function getLocalTodayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDaysISO(isoDate: string, days: number): string {
  const clean = isoDate.slice(0, 10);
  const parts = clean.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return '';
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 12, 0, 0));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

interface InvoiceShipmentRef {
  shipmentId: string;
  vejaReference: string;
  freightBooking?: string;
  destinationFacility: string;
  destinationCity: string;
  shipmentStatus: string;
}

interface FinanceInvoiceRow {
  rowKey: string;
  targets: { shipmentId: string; factoryCode: FactoryCode }[];
  shipmentRefs: InvoiceShipmentRef[];
  vejaReference: string;
  freightBooking?: string;
  destinationFacility: string;
  destinationCity: string;
  shipmentStatus: string;
  factoryCode: FactoryCode;
  factoryCodes: FactoryCode[];
  factoryShortName: string;
  invoiceNumber?: string;
  confirmedEtd?: string;
  dueDate?: string;
  daysToDue?: number;
  isOverdue: boolean;
  invoiceCurrency: 'USD' | 'EUR';
  ptaxRate?: number;
  ptaxEstimated: boolean;
  totalAmount: number;
  totalPairs: number;
  amountByFactory: Record<string, { usd: number; eur: number }>;
  subsidiaryIds: string[];
  subsidiaryNames: string;
  paymentStatus: InvoicePaymentStatus;
  paidAt?: string;
  paidBy?: string;
  bankReference: string;
  paymentUpdatedAt?: string;
  paymentUpdatedBy?: string;
  poBreakdown: {
    poId: string;
    poNumber: string;
    vendor: string;
    seasonDrop: string;
    segment: string;
    pairs: number;
    amountConverted: number;
  }[];
}

type StatusFilter =
  | 'Todos'
  | 'Em Aberto'
  | 'Em Atraso'
  | 'Pendente'
  | 'Em Processamento'
  | 'Pago'
  | 'Aguardando ETD';

export const FinanceiroInvoicesView: React.FC = () => {
  const {
    shipments,
    orders,
    registries,
    creditInsuranceConfigs,
    updateCreditInsuranceConfig,
    updateMasterInvoicePayment,
  } = usePlanning();

  const todayIso = getLocalTodayISO();

  // Filters
  const [subsidiaryFilter, setSubsidiaryFilter] = useState<string>('Todas');
  const [factoryFilter, setFactoryFilter] = useState<string>('Todas');
  const [currencyFilter, setCurrencyFilter] = useState<'Todas' | 'USD' | 'EUR'>(
    'Todas'
  );
  const [dueDateStart, setDueDateStart] = useState<string>('');
  const [dueDateEnd, setDueDateEnd] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('Todos');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Table UI state
  const [expandedRowKeys, setExpandedRowKeys] = useState<Set<string>>(new Set());
  const [draftBankRefs, setDraftBankRefs] = useState<Record<string, string>>({});
  const [savedFlashKey, setSavedFlashKey] = useState<string | null>(null);

  // Credit insurance inline edit state
  const [editingInsuranceFactory, setEditingInsuranceFactory] = useState<
    'LIGEIRINHO' | 'PORSCHE' | null
  >(null);
  const [draftLimit, setDraftLimit] = useState<string>('');
  const [draftCurrency, setDraftCurrency] = useState<'USD' | 'EUR'>('USD');
  const [draftRate, setDraftRate] = useState<string>('1.08');

  const triggerSavedFlash = (key: string) => {
    setSavedFlashKey(key);
    window.setTimeout(() => {
      setSavedFlashKey((prev) => (prev === key ? null : prev));
    }, 1800);
  };

  const orderMap = useMemo(() => {
    const m = new Map<string, PurchaseOrder>();
    orders.forEach((o) => m.set(o.id, o));
    return m;
  }, [orders]);

  const factoryMap = useMemo(() => {
    const m = new Map<string, string>();
    registries.factories.forEach((f) =>
      m.set(f.code.toUpperCase(), f.shortName || f.name)
    );
    return m;
  }, [registries.factories]);

  const subsidiaryByPlant = useMemo(() => {
    const m = new Map<string, VejaSubsidiary>();
    registries.subsidiaries.forEach((sub) => {
      sub.plantCodes.forEach((pc) => {
        m.set(pc.trim().toUpperCase(), sub);
      });
    });
    return m;
  }, [registries.subsidiaries]);

  const eurToUsdRate = useMemo(() => {
    const cfg = creditInsuranceConfigs.find((c) => c.eurToUsdRate > 0);
    return cfg?.eurToUsdRate || 1.08;
  }, [creditInsuranceConfigs]);

  const allInvoiceRows = useMemo<FinanceInvoiceRow[]>(() => {
    interface MasterBucket {
      rowKey: string;
      invoiceNumber?: string;
      targetsMap: Map<string, { shipmentId: string; factoryCode: FactoryCode }>;
      shipmentRefsMap: Map<string, InvoiceShipmentRef>;
      factoryCodesSet: Set<string>;
      primaryFactoryCode: string;
      invoiceCurrency: 'USD' | 'EUR';
      ptaxRates: number[];
      ptaxEstimated: boolean;
      confirmedEtds: string[];
      totalAmount: number;
      totalPairs: number;
      amountByFactory: Record<string, { usd: number; eur: number }>;
      matchedSubs: Map<string, VejaSubsidiary>;
      poBreakdownMap: Map<
        string,
        {
          poId: string;
          poNumber: string;
          vendor: string;
          seasonDrop: string;
          segment: string;
          pairs: number;
          amountConverted: number;
        }
      >;
      statuses: InvoicePaymentStatus[];
      paidDates: string[];
      paidByNames: string[];
      bankReferences: string[];
      updatedMeta: { at: string; by: string }[];
    }

    const buckets = new Map<string, MasterBucket>();

    shipments.forEach((shipment) => {
      const vendorOrderList: { key: string; raw: string }[] = [];
      const seenVendors = new Set<string>();

      shipment.allocations.forEach((alloc) => {
        const order = orderMap.get(alloc.poId);
        if (!order) return;
        const vKey = order.vendor.trim().toUpperCase();
        if (vKey && !seenVendors.has(vKey)) {
          seenVendors.add(vKey);
          vendorOrderList.push({ key: vKey, raw: order.vendor.trim() });
        }
      });

      const factoryInvoicesByUpper = new Map<
        string,
        { rawKey: string; entry: NonNullable<typeof shipment.factoryInvoices>[string] }
      >();
      if (shipment.factoryInvoices) {
        Object.entries(shipment.factoryInvoices).forEach(([vk, entry]) => {
          const upper = vk.trim().toUpperCase();
          if (!upper) return;
          if (!factoryInvoicesByUpper.has(upper)) {
            factoryInvoicesByUpper.set(upper, { rawKey: vk, entry });
          }
          if (!seenVendors.has(upper)) {
            seenVendors.add(upper);
            vendorOrderList.push({ key: upper, raw: vk.trim() });
          }
        });
      }

      const defaultCurr: 'USD' | 'EUR' =
        shipment.destinationFacility === 'CLOG' ||
        shipment.destinationFacility === 'LOGIN' ||
        shipment.destinationFacility === 'SDB UK'
          ? 'EUR'
          : 'USD';

      vendorOrderList.forEach(({ key: vendorUpper, raw: vendorRaw }, vIdx) => {
        const matchedFi = factoryInvoicesByUpper.get(vendorUpper);
        const fi = matchedFi?.entry;
        const targetFactoryCode = matchedFi?.rawKey || vendorRaw;

        const legacyInv =
          vIdx === 0 ? shipment.invoiceNumber : undefined;
        const legacyPtax =
          vIdx === 0 ? shipment.ptaxRate : undefined;
        const legacyCurr =
          vIdx === 0 ? shipment.invoiceCurrency : undefined;

        const invoiceNumber = fi?.invoiceNumber?.trim() || legacyInv?.trim();
        const savedPtax =
          fi?.ptaxRate && fi.ptaxRate > 0
            ? fi.ptaxRate
            : legacyPtax && legacyPtax > 0
              ? legacyPtax
              : undefined;
        const invoiceCurrency: 'USD' | 'EUR' =
          fi?.invoiceCurrency ||
          legacyCurr ||
          (vendorUpper === 'LUSITANA' ? 'EUR' : defaultCurr);

        const confirmedEtd = shipment.departureActualDate?.slice(0, 10);

        const hasInvoiceData =
          Boolean(invoiceNumber) ||
          Boolean(savedPtax) ||
          Boolean(confirmedEtd) ||
          Boolean(fi?.paymentStatus) ||
          Boolean(fi?.bankReference);

        if (!hasInvoiceData) return;

        // Umbrella / Master key: numbered invoices NEVER repeat regardless of POs or shipments
        const masterKey = invoiceNumber
          ? `inv::${invoiceNumber.toUpperCase()}`
          : `draft::${shipment.id}::${vendorUpper}`;

        let bucket = buckets.get(masterKey);
        if (!bucket) {
          bucket = {
            rowKey: masterKey,
            invoiceNumber: invoiceNumber || undefined,
            targetsMap: new Map(),
            shipmentRefsMap: new Map(),
            factoryCodesSet: new Set(),
            primaryFactoryCode: vendorUpper,
            invoiceCurrency,
            ptaxRates: [],
            ptaxEstimated: false,
            confirmedEtds: [],
            totalAmount: 0,
            totalPairs: 0,
            amountByFactory: {},
            matchedSubs: new Map(),
            poBreakdownMap: new Map(),
            statuses: [],
            paidDates: [],
            paidByNames: [],
            bankReferences: [],
            updatedMeta: [],
          };
          buckets.set(masterKey, bucket);
        }

        const targetKey = `${shipment.id}::${targetFactoryCode}`;
        bucket.targetsMap.set(targetKey, {
          shipmentId: shipment.id,
          factoryCode: targetFactoryCode,
        });

        bucket.shipmentRefsMap.set(shipment.id, {
          shipmentId: shipment.id,
          vejaReference: shipment.vejaReference,
          freightBooking: shipment.freightBooking,
          destinationFacility: shipment.destinationFacility,
          destinationCity: shipment.destinationCity,
          shipmentStatus: shipment.status,
        });

        bucket.factoryCodesSet.add(vendorUpper);
        if (savedPtax) bucket.ptaxRates.push(savedPtax);
        if (confirmedEtd) bucket.confirmedEtds.push(confirmedEtd);

        bucket.statuses.push(fi?.paymentStatus || 'Pendente');
        if (fi?.paidAt) bucket.paidDates.push(fi.paidAt);
        if (fi?.paidBy) bucket.paidByNames.push(fi.paidBy);
        if (fi?.bankReference?.trim()) {
          bucket.bankReferences.push(fi.bankReference.trim());
        }
        if (fi?.paymentUpdatedAt && fi?.paymentUpdatedBy) {
          bucket.updatedMeta.push({
            at: fi.paymentUpdatedAt,
            by: fi.paymentUpdatedBy,
          });
        }

        const fallbackPtax = bucket.invoiceCurrency === 'EUR' ? 6.12 : 5.75;

        shipment.allocations.forEach((alloc) => {
          const order = orderMap.get(alloc.poId);
          if (!order || order.vendor.trim().toUpperCase() !== vendorUpper) {
            return;
          }
          const sku = order.skus.find((s) => s.id === alloc.skuId);
          if (!sku) return;

          const ratio = sku.pairs > 0 ? alloc.allocatedPairs / sku.pairs : 0;
          const originalAmount = sku.amount * ratio;

          let convertedAmount = originalAmount;
          if (order.currency === bucket!.invoiceCurrency) {
            convertedAmount = originalAmount;
          } else if (order.currency === 'BRL') {
            const divisor = savedPtax || fallbackPtax;
            if (!savedPtax) bucket!.ptaxEstimated = true;
            convertedAmount = divisor > 0 ? originalAmount / divisor : 0;
          } else if (
            order.currency === 'EUR' &&
            bucket!.invoiceCurrency === 'USD'
          ) {
            convertedAmount = originalAmount * eurToUsdRate;
          } else if (
            order.currency === 'USD' &&
            bucket!.invoiceCurrency === 'EUR'
          ) {
            convertedAmount =
              eurToUsdRate > 0 ? originalAmount / eurToUsdRate : originalAmount;
          }

          bucket!.totalPairs += alloc.allocatedPairs;
          bucket!.totalAmount += convertedAmount;

          if (!bucket!.amountByFactory[vendorUpper]) {
            bucket!.amountByFactory[vendorUpper] = { usd: 0, eur: 0 };
          }
          if (bucket!.invoiceCurrency === 'USD') {
            bucket!.amountByFactory[vendorUpper].usd += convertedAmount;
          } else {
            bucket!.amountByFactory[vendorUpper].eur += convertedAmount;
          }

          const segKey = order.segment.trim().toUpperCase();
          const matchedSub = subsidiaryByPlant.get(segKey);
          if (matchedSub) {
            bucket!.matchedSubs.set(matchedSub.id, matchedSub);
          }

          const existingPo = bucket!.poBreakdownMap.get(order.id);
          if (existingPo) {
            existingPo.pairs += alloc.allocatedPairs;
            existingPo.amountConverted += convertedAmount;
          } else {
            bucket!.poBreakdownMap.set(order.id, {
              poId: order.id,
              poNumber: order.poNumber,
              vendor: order.vendor,
              seasonDrop: order.seasonDrop,
              segment: order.segment,
              pairs: alloc.allocatedPairs,
              amountConverted: convertedAmount,
            });
          }
        });
      });
    });

    const rows: FinanceInvoiceRow[] = Array.from(buckets.values()).map(
      (b) => {
        const shipmentRefs = Array.from(b.shipmentRefsMap.values());
        const primaryRef = shipmentRefs[0];
        const sortedEtds = [...b.confirmedEtds].sort();
        const confirmedEtd = sortedEtds[0];

        const dueDate = confirmedEtd ? addDaysISO(confirmedEtd, 90) : undefined;
        let daysToDue: number | undefined;
        if (dueDate) {
          const dueMs = new Date(`${dueDate}T12:00:00Z`).getTime();
          const todayMs = new Date(`${todayIso}T12:00:00Z`).getTime();
          daysToDue = Math.round((dueMs - todayMs) / (1000 * 60 * 60 * 24));
        }

        const paymentStatus: InvoicePaymentStatus = b.statuses.every(
          (s) => s === 'Pago'
        )
          ? 'Pago'
          : b.statuses.some((s) => s === 'Em Processamento')
            ? 'Em Processamento'
            : 'Pendente';

        const isOverdue = Boolean(
          dueDate && paymentStatus !== 'Pago' && dueDate < todayIso
        );

        const subList = Array.from(b.matchedSubs.values());
        const factoryCodes = Array.from(b.factoryCodesSet);
        const primaryFactory = factoryCodes[0] || b.primaryFactoryCode;
        const latestUpdate = [...b.updatedMeta].sort((x, y) =>
          y.at.localeCompare(x.at)
        )[0];

        return {
          rowKey: b.rowKey,
          targets: Array.from(b.targetsMap.values()),
          shipmentRefs,
          vejaReference:
            shipmentRefs.length > 1
              ? `${primaryRef.vejaReference} (+${shipmentRefs.length - 1})`
              : primaryRef.vejaReference,
          freightBooking:
            shipmentRefs
              .map((r) => r.freightBooking)
              .filter(Boolean)
              .join(', ') || undefined,
          destinationFacility: Array.from(
            new Set(shipmentRefs.map((r) => r.destinationFacility))
          ).join(' / '),
          destinationCity: primaryRef.destinationCity,
          shipmentStatus: Array.from(
            new Set(shipmentRefs.map((r) => r.shipmentStatus))
          ).join(' / '),
          factoryCode:
            factoryCodes.length > 1
              ? factoryCodes.join(' + ')
              : primaryFactory,
          factoryCodes,
          factoryShortName:
            factoryMap.get(primaryFactory.toUpperCase()) || primaryFactory,
          invoiceNumber: b.invoiceNumber,
          confirmedEtd,
          dueDate,
          daysToDue,
          isOverdue,
          invoiceCurrency: b.invoiceCurrency,
          ptaxRate: b.ptaxRates[0],
          ptaxEstimated: b.ptaxEstimated,
          totalAmount: b.totalAmount,
          totalPairs: b.totalPairs,
          amountByFactory: b.amountByFactory,
          subsidiaryIds: subList.map((s) => s.id),
          subsidiaryNames:
            subList.length > 0
              ? subList.map((s) => s.name).join(' / ')
              : primaryRef.destinationFacility,
          paymentStatus,
          paidAt: [...b.paidDates].sort().slice(-1)[0],
          paidBy: b.paidByNames[0],
          bankReference: b.bankReferences[0] || '',
          paymentUpdatedAt: latestUpdate?.at,
          paymentUpdatedBy: latestUpdate?.by,
          poBreakdown: Array.from(b.poBreakdownMap.values()).sort((a, c) =>
            a.poNumber.localeCompare(c.poNumber)
          ),
        };
      }
    );

    // Sort: Overdue unpaid first, then upcoming due date ascending, then awaiting ETD, then Paid
    return rows.sort((a, b) => {
      const rank = (r: FinanceInvoiceRow) => {
        if (r.paymentStatus === 'Pago') return 4;
        if (r.isOverdue) return 0;
        if (r.dueDate) return 1;
        return 2;
      };
      const rDiff = rank(a) - rank(b);
      if (rDiff !== 0) return rDiff;
      if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      if (a.dueDate) return -1;
      if (b.dueDate) return 1;
      return (a.invoiceNumber || a.vejaReference).localeCompare(
        b.invoiceNumber || b.vejaReference
      );
    });
  }, [
    shipments,
    orderMap,
    factoryMap,
    subsidiaryByPlant,
    eurToUsdRate,
    todayIso,
  ]);

  const availableFactories = useMemo(() => {
    return Array.from(
      new Set(allInvoiceRows.flatMap((r) => r.factoryCodes))
    ).sort();
  }, [allInvoiceRows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allInvoiceRows.filter((row) => {
      if (
        subsidiaryFilter !== 'Todas' &&
        !row.subsidiaryIds.includes(subsidiaryFilter)
      ) {
        return false;
      }
      if (
        factoryFilter !== 'Todas' &&
        !row.factoryCodes.includes(factoryFilter)
      ) {
        return false;
      }
      if (
        currencyFilter !== 'Todas' &&
        row.invoiceCurrency !== currencyFilter
      ) {
        return false;
      }
      if (dueDateStart) {
        if (!row.dueDate || row.dueDate < dueDateStart) return false;
      }
      if (dueDateEnd) {
        if (!row.dueDate || row.dueDate > dueDateEnd) return false;
      }
      if (statusFilter === 'Em Aberto' && row.paymentStatus === 'Pago') {
        return false;
      }
      if (statusFilter === 'Em Atraso' && !row.isOverdue) {
        return false;
      }
      if (
        (statusFilter === 'Pendente' ||
          statusFilter === 'Em Processamento' ||
          statusFilter === 'Pago') &&
        row.paymentStatus !== statusFilter
      ) {
        return false;
      }
      if (statusFilter === 'Aguardando ETD' && row.confirmedEtd) {
        return false;
      }
      if (q) {
        const matches =
          (row.invoiceNumber || '').toLowerCase().includes(q) ||
          row.vejaReference.toLowerCase().includes(q) ||
          row.shipmentRefs.some(
            (sr) =>
              sr.vejaReference.toLowerCase().includes(q) ||
              (sr.freightBooking || '').toLowerCase().includes(q)
          ) ||
          row.factoryCode.toLowerCase().includes(q) ||
          row.subsidiaryNames.toLowerCase().includes(q) ||
          row.bankReference.toLowerCase().includes(q) ||
          row.poBreakdown.some((po) => po.poNumber.toLowerCase().includes(q));
        if (!matches) return false;
      }
      return true;
    });
  }, [
    allInvoiceRows,
    subsidiaryFilter,
    factoryFilter,
    currencyFilter,
    dueDateStart,
    dueDateEnd,
    statusFilter,
    searchQuery,
  ]);

  const summaryMetrics = useMemo(() => {
    let openUsd = 0;
    let openEur = 0;
    let totalUsd = 0;
    let totalEur = 0;
    let overdueUsd = 0;
    let overdueEur = 0;
    let overdueCount = 0;
    let openCount = 0;
    let paidCount = 0;

    filteredRows.forEach((row) => {
      if (row.invoiceCurrency === 'USD') {
        totalUsd += row.totalAmount;
        if (row.paymentStatus !== 'Pago') openUsd += row.totalAmount;
        if (row.isOverdue) overdueUsd += row.totalAmount;
      } else {
        totalEur += row.totalAmount;
        if (row.paymentStatus !== 'Pago') openEur += row.totalAmount;
        if (row.isOverdue) overdueEur += row.totalAmount;
      }

      if (row.paymentStatus === 'Pago') paidCount += 1;
      else openCount += 1;
      if (row.isOverdue) overdueCount += 1;
    });

    return {
      openUsd,
      openEur,
      totalUsd,
      totalEur,
      overdueUsd,
      overdueEur,
      overdueCount,
      openCount,
      paidCount,
    };
  }, [filteredRows]);

  const creditExposureCards = useMemo(() => {
    const targetFactories: ('LIGEIRINHO' | 'PORSCHE')[] = [
      'LIGEIRINHO',
      'PORSCHE',
    ];

    return targetFactories.map((factoryCode) => {
      const cfg: FactoryCreditInsuranceConfig =
        creditInsuranceConfigs.find((c) => c.factoryCode === factoryCode) || {
          factoryCode,
          limitAmount: factoryCode === 'LIGEIRINHO' ? 500000 : 650000,
          currency: 'USD',
          eurToUsdRate: 1.08,
        };

      const factoryRows = allInvoiceRows.filter((r) =>
        r.factoryCodes.includes(factoryCode)
      );

      // Giro 90d exposure: unpaid invoices with confirmed ETD
      const exposedRows = factoryRows.filter(
        (r) => r.paymentStatus !== 'Pago' && Boolean(r.confirmedEtd)
      );
      const preEtdUnpaidRows = factoryRows.filter(
        (r) => r.paymentStatus !== 'Pago' && !r.confirmedEtd
      );
      const paidRows = factoryRows.filter((r) => r.paymentStatus === 'Pago');

      let exposedUsd = 0;
      let exposedEur = 0;
      let overdueCount = 0;

      exposedRows.forEach((r) => {
        const portion = r.amountByFactory[factoryCode];
        if (portion) {
          exposedUsd += portion.usd;
          exposedEur += portion.eur;
        } else if (r.invoiceCurrency === 'USD') {
          exposedUsd += r.totalAmount;
        } else {
          exposedEur += r.totalAmount;
        }
        if (r.isOverdue) overdueCount += 1;
      });

      const preEtdUsd = preEtdUnpaidRows.reduce(
        (s, r) => s + (r.amountByFactory[factoryCode]?.usd || 0),
        0
      );
      const preEtdEur = preEtdUnpaidRows.reduce(
        (s, r) => s + (r.amountByFactory[factoryCode]?.eur || 0),
        0
      );

      const rate = cfg.eurToUsdRate > 0 ? cfg.eurToUsdRate : 1.08;
      const exposedInLimitCurrency =
        cfg.currency === 'USD'
          ? exposedUsd + exposedEur * rate
          : exposedEur + exposedUsd / rate;

      const availableCredit = Math.max(
        0,
        cfg.limitAmount - exposedInLimitCurrency
      );
      const utilizationPct =
        cfg.limitAmount > 0
          ? Math.min(100, (exposedInLimitCurrency / cfg.limitAmount) * 100)
          : 0;
      const isOverLimit =
        cfg.limitAmount > 0 && exposedInLimitCurrency > cfg.limitAmount;

      return {
        factoryCode,
        cfg,
        exposedUsd,
        exposedEur,
        exposedInLimitCurrency,
        availableCredit,
        utilizationPct,
        isOverLimit,
        exposedCount: exposedRows.length,
        overdueCount,
        paidCount: paidRows.length,
        preEtdCount: preEtdUnpaidRows.length,
        preEtdUsd,
        preEtdEur,
      };
    });
  }, [allInvoiceRows, creditInsuranceConfigs]);

  const hasActiveFilters =
    subsidiaryFilter !== 'Todas' ||
    factoryFilter !== 'Todas' ||
    currencyFilter !== 'Todas' ||
    dueDateStart !== '' ||
    dueDateEnd !== '' ||
    statusFilter !== 'Todos' ||
    searchQuery.trim() !== '';

  const clearFilters = () => {
    setSubsidiaryFilter('Todas');
    setFactoryFilter('Todas');
    setCurrencyFilter('Todas');
    setDueDateStart('');
    setDueDateEnd('');
    setStatusFilter('Todos');
    setSearchQuery('');
  };

  const toggleExpandRow = (key: string) => {
    setExpandedRowKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleSaveBankRef = (row: FinanceInvoiceRow) => {
    const draftValue =
      draftBankRefs[row.rowKey] !== undefined
        ? draftBankRefs[row.rowKey]
        : row.bankReference;
    updateMasterInvoicePayment(
      row.targets,
      {
        bankReference: draftValue,
      },
      row.invoiceNumber || row.vejaReference
    );
    triggerSavedFlash(row.rowKey);
  };

  const handleExportCsv = () => {
    const headers = [
      'Invoice',
      'Fábrica',
      'Qtd Pedidos (POs)',
      'Pedidos (POs)',
      'Referência Embarque',
      'Freight Booking',
      'Destino',
      'ETD Confirmado',
      'Moeda',
      'Valor Total',
      'Subsidiária',
      'Data de Pagamento (90d)',
      'Status de Pagamento',
      'Data Baixa',
      'Comentário / Ref. Banco',
    ];
    const rows = filteredRows.map((r) => [
      r.invoiceNumber || 'Pendente',
      r.factoryCode,
      r.poBreakdown.length,
      r.poBreakdown.map((p) => p.poNumber).join(', '),
      r.shipmentRefs.map((sr) => sr.vejaReference).join(', '),
      r.freightBooking || '',
      r.destinationFacility,
      r.confirmedEtd ? formatDateBR(r.confirmedEtd) : 'Aguardando ETD',
      r.invoiceCurrency,
      r.totalAmount.toFixed(2),
      r.subsidiaryNames,
      r.dueDate ? formatDateBR(r.dueDate) : 'Aguardando ETD',
      r.isOverdue ? `${r.paymentStatus} (Em Atraso)` : r.paymentStatus,
      r.paidAt ? formatDateBR(r.paidAt) : '',
      r.bankReference || '',
    ]);
    exportToCsv(`veja_financeiro_invoices_${todayIso}.csv`, headers, rows);
  };

  return (
    <div className="space-y-6">
      {/* Page Title & Action Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#0F4C5C]">
            Portal Financeiro VEJA · Contas a Pagar Fábricas
          </div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight mt-0.5">
            Invoices de Fábricas &amp; Giro 90 Dias
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Controle de faturas de exportação, vencimentos automáticos (ETD confirmado + 90 dias), baixas bancárias e exposição de Seguro de Crédito.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredRows.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportar CSV</span>
          </button>
        </div>
      </div>

      {/* 4 Summary & Credit Insurance Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Card 1: Montante de Valor por Moeda */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Montante por Moeda (Filtro)
              </span>
              <Landmark className="w-4 h-4 text-[#0F4C5C] shrink-0" />
            </div>
            <div className="mt-3 space-y-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <span className="text-[11px] font-semibold text-slate-500 uppercase">
                    USD · Em Aberto
                  </span>
                  <div className="text-[10px] text-slate-400 font-mono tabular-nums">
                    Total geral: {formatCurrency(summaryMetrics.totalUsd, 'USD')}
                  </div>
                </div>
                <span className="text-lg font-bold font-mono tabular-nums text-slate-900">
                  {formatCurrency(summaryMetrics.openUsd, 'USD')}
                </span>
              </div>

              <div className="pt-2 border-t border-slate-100 flex items-baseline justify-between gap-2">
                <div>
                  <span className="text-[11px] font-semibold text-slate-500 uppercase">
                    EUR · Em Aberto
                  </span>
                  <div className="text-[10px] text-slate-400 font-mono tabular-nums">
                    Total geral: {formatCurrency(summaryMetrics.totalEur, 'EUR')}
                  </div>
                </div>
                <span className="text-lg font-bold font-mono tabular-nums text-slate-900">
                  {formatCurrency(summaryMetrics.openEur, 'EUR')}
                </span>
              </div>
            </div>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500 font-mono tabular-nums">
            <span>{summaryMetrics.openCount} em aberto</span>
            <span className="text-emerald-700 font-medium">
              {summaryMetrics.paidCount} paga(s)
            </span>
          </div>
        </div>

        {/* Card 2: Montante em Atraso */}
        <div
          className={`bg-white border rounded-xl p-4 flex flex-col justify-between ${
            summaryMetrics.overdueCount > 0
              ? 'border-red-200 bg-red-50/20'
              : 'border-slate-200'
          }`}
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Montante em Atraso (&gt; 90d)
              </span>
              <AlertTriangle
                className={`w-4 h-4 shrink-0 ${
                  summaryMetrics.overdueCount > 0
                    ? 'text-red-600'
                    : 'text-slate-400'
                }`}
              />
            </div>

            <div className="mt-3 space-y-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-500 uppercase">
                  USD Vencido
                </span>
                <span
                  className={`text-lg font-bold font-mono tabular-nums ${
                    summaryMetrics.overdueUsd > 0
                      ? 'text-red-700'
                      : 'text-slate-700'
                  }`}
                >
                  {formatCurrency(summaryMetrics.overdueUsd, 'USD')}
                </span>
              </div>

              <div className="pt-2 border-t border-slate-100 flex items-baseline justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-500 uppercase">
                  EUR Vencido
                </span>
                <span
                  className={`text-lg font-bold font-mono tabular-nums ${
                    summaryMetrics.overdueEur > 0
                      ? 'text-red-700'
                      : 'text-slate-700'
                  }`}
                >
                  {formatCurrency(summaryMetrics.overdueEur, 'EUR')}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px]">
            <span
              className={`font-medium font-mono tabular-nums ${
                summaryMetrics.overdueCount > 0
                  ? 'text-red-700'
                  : 'text-emerald-700'
              }`}
            >
              {summaryMetrics.overdueCount > 0
                ? `${summaryMetrics.overdueCount} invoice(s) vencida(s)`
                : 'Nenhuma invoice vencida'}
            </span>
            {summaryMetrics.overdueCount > 0 && statusFilter !== 'Em Atraso' && (
              <button
                type="button"
                onClick={() => setStatusFilter('Em Atraso')}
                className="text-[11px] font-semibold text-red-700 hover:underline whitespace-nowrap"
              >
                Filtrar atrasos
              </button>
            )}
          </div>
        </div>

        {/* Cards 3 & 4: Seguro de Crédito 90d - LIGEIRINHO & PORSCHE */}
        {creditExposureCards.map((card) => {
          const isEditing = editingInsuranceFactory === card.factoryCode;
          return (
            <div
              key={card.factoryCode}
              className={`bg-white border rounded-xl p-4 flex flex-col justify-between ${
                card.isOverLimit
                  ? 'border-red-300 bg-red-50/20'
                  : 'border-slate-200'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <ShieldCheck
                        className={`w-4 h-4 shrink-0 ${
                          card.isOverLimit
                            ? 'text-red-600'
                            : 'text-[#0D5C56]'
                        }`}
                      />
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 truncate">
                        Seguro Crédito · {card.factoryCode}
                      </span>
                    </div>
                  </div>
                  {!isEditing ? (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingInsuranceFactory(card.factoryCode);
                        setDraftLimit(String(card.cfg.limitAmount));
                        setDraftCurrency(card.cfg.currency);
                        setDraftRate(String(card.cfg.eurToUsdRate));
                      }}
                      title="Editar limite da apólice de Seguro de Crédito"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 bg-slate-50 text-[10px] font-medium text-slate-600 hover:bg-slate-100 whitespace-nowrap shrink-0"
                    >
                      <Edit3 className="w-2.5 h-2.5" />
                      <span>Apólice</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setEditingInsuranceFactory(null)}
                      className="p-1 text-slate-400 hover:text-slate-700"
                      title="Cancelar edição"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {isEditing ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const parsedLimit = Number(
                        draftLimit.replace(/\./g, '').replace(',', '.')
                      );
                      const parsedRate = Number(draftRate.replace(',', '.'));
                      updateCreditInsuranceConfig(card.factoryCode, {
                        limitAmount:
                          Number.isFinite(parsedLimit) && parsedLimit >= 0
                            ? parsedLimit
                            : card.cfg.limitAmount,
                        currency: draftCurrency,
                        eurToUsdRate:
                          Number.isFinite(parsedRate) && parsedRate > 0
                            ? parsedRate
                            : card.cfg.eurToUsdRate,
                      });
                      setEditingInsuranceFactory(null);
                    }}
                    className="mt-2.5 space-y-2 bg-slate-50 border border-slate-200 rounded-lg p-2.5"
                  >
                    <div className="grid grid-cols-3 gap-1.5">
                      <div className="col-span-2">
                        <label className="block text-[10px] font-medium text-slate-600 mb-0.5">
                          Limite Coberto (90d)
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="1000"
                          value={draftLimit}
                          onChange={(e) => setDraftLimit(e.target.value)}
                          className="w-full px-2 py-1 text-xs font-mono border border-slate-300 rounded bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-medium text-slate-600 mb-0.5">
                          Moeda
                        </label>
                        <select
                          value={draftCurrency}
                          onChange={(e) =>
                            setDraftCurrency(e.target.value as 'USD' | 'EUR')
                          }
                          className="w-full px-1.5 py-1 text-xs border border-slate-300 rounded bg-white"
                        >
                          <option value="USD">USD</option>
                          <option value="EUR">EUR</option>
                        </select>
                      </div>
                    </div>
                    <div className="flex items-end justify-between gap-2">
                      <div className="w-28">
                        <label className="block text-[10px] font-medium text-slate-600 mb-0.5">
                          EUR → USD
                        </label>
                        <input
                          type="number"
                          min={0.5}
                          step="0.01"
                          value={draftRate}
                          onChange={(e) => setDraftRate(e.target.value)}
                          className="w-full px-2 py-1 text-xs font-mono border border-slate-300 rounded bg-white"
                        />
                      </div>
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0F4C5C] text-white text-[11px] font-medium hover:bg-[#0B3A47] whitespace-nowrap"
                      >
                        <Check className="w-3 h-3" />
                        <span>Salvar</span>
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="mt-2.5 space-y-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <div>
                        <div className="text-[10px] font-medium text-slate-500">
                          Exposto Giro 90d ({card.exposedCount} inv.)
                        </div>
                        <div
                          className={`text-lg font-bold font-mono tabular-nums ${
                            card.isOverLimit ? 'text-red-700' : 'text-slate-900'
                          }`}
                        >
                          {formatCurrency(
                            card.exposedInLimitCurrency,
                            card.cfg.currency
                          )}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] font-medium text-slate-500">
                          Limite Apólice
                        </div>
                        <div className="text-xs font-semibold font-mono tabular-nums text-slate-700">
                          {formatCurrency(card.cfg.limitAmount, card.cfg.currency)}
                        </div>
                      </div>
                    </div>

                    {/* Progress bar */}
                    <div>
                      <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            card.isOverLimit
                              ? 'bg-red-600'
                              : card.utilizationPct >= 80
                                ? 'bg-amber-500'
                                : 'bg-[#0D5C56]'
                          }`}
                          style={{ width: `${card.utilizationPct}%` }}
                        />
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-500">
                        <span>
                          Uso: {card.utilizationPct.toFixed(1)}%
                        </span>
                        <span
                          className={
                            card.isOverLimit
                              ? 'text-red-700 font-semibold'
                              : 'text-emerald-700 font-medium'
                          }
                        >
                          {card.isOverLimit
                            ? 'Acima do limite'
                            : `Disponível: ${formatCurrency(card.availableCredit, card.cfg.currency)}`}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-2.5 pt-2 border-t border-slate-100 text-[10px] font-mono tabular-nums text-slate-500 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                <span>
                  USD {formatCurrency(card.exposedUsd, 'USD')} · EUR{' '}
                  {formatCurrency(card.exposedEur, 'EUR')}
                </span>
                {card.preEtdCount > 0 && (
                  <span className="text-slate-400">
                    +{card.preEtdCount} pré-ETD
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
            <Filter className="w-3.5 h-3.5 text-[#0F4C5C]" />
            <span>Filtros Financeiros</span>
            <span className="text-[11px] font-normal font-mono text-slate-500">
              ({filteredRows.length} de {allInvoiceRows.length} invoice(s))
            </span>
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="text-xs font-medium text-[#0F4C5C] hover:underline whitespace-nowrap"
            >
              Limpar Filtros
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          {/* Subsidiária */}
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Subsidiária
            </label>
            <select
              value={subsidiaryFilter}
              onChange={(e) => setSubsidiaryFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-800"
            >
              <option value="Todas">Todas as subsidiárias</option>
              {registries.subsidiaries.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {sub.name}
                </option>
              ))}
            </select>
          </div>

          {/* Fábrica */}
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Fábrica
            </label>
            <select
              value={factoryFilter}
              onChange={(e) => setFactoryFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-800"
            >
              <option value="Todas">Todas as fábricas</option>
              {availableFactories.map((fc) => (
                <option key={fc} value={fc}>
                  {fc}
                </option>
              ))}
            </select>
          </div>

          {/* Moeda */}
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Moeda
            </label>
            <select
              value={currencyFilter}
              onChange={(e) =>
                setCurrencyFilter(e.target.value as 'Todas' | 'USD' | 'EUR')
              }
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-800"
            >
              <option value="Todas">USD e EUR</option>
              <option value="USD">USD (Dólar)</option>
              <option value="EUR">EUR (Euro)</option>
            </select>
          </div>

          {/* Período de Vencimento Inicial */}
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Vencimento Inicial
            </label>
            <div className="relative">
              <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="date"
                value={dueDateStart}
                onChange={(e) => setDueDateStart(e.target.value)}
                className="w-full pl-8 pr-2 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white text-slate-800"
              />
            </div>
          </div>

          {/* Período de Vencimento Final */}
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Vencimento Final
            </label>
            <div className="relative">
              <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="date"
                value={dueDateEnd}
                onChange={(e) => setDueDateEnd(e.target.value)}
                className="w-full pl-8 pr-2 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white text-slate-800"
              />
            </div>
          </div>

          {/* Status & Busca */}
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Status Pagamento
            </label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-800"
            >
              <option value="Todos">Todos os status</option>
              <option value="Em Aberto">Em Aberto (Não Pago)</option>
              <option value="Em Atraso">Em Atraso (Vencido)</option>
              <option value="Pendente">Pendente</option>
              <option value="Em Processamento">Em Processamento</option>
              <option value="Pago">Pago</option>
              <option value="Aguardando ETD">Aguardando ETD Confirmado</option>
            </select>
          </div>
        </div>

        {/* Search box row */}
        <div className="pt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="relative w-full sm:max-w-md">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por nº Invoice, embarque, PO, fábrica ou ref. bancária..."
              className="w-full pl-8 pr-8 py-1.5 text-xs border border-slate-300 rounded-lg bg-slate-50/60 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="text-[11px] text-slate-500">
            Regra de giro: <strong className="text-slate-700">Data de Pagamento = ETD Confirmado + 90 dias</strong>. Ao marcar como <strong className="text-emerald-700">Pago</strong>, o valor é liberado automaticamente do Seguro de Crédito.
          </div>
        </div>
      </div>

      {/* Main Factory Invoices Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs min-w-[1220px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                <th className="py-3 px-3.5">Invoice / Fábrica</th>
                <th className="py-3 px-3">Referente Embarque</th>
                <th className="py-3 px-3 whitespace-nowrap">
                  ETD Confirmado
                </th>
                <th className="py-3 px-2.5 text-center">Moeda</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">
                  Valor Total
                </th>
                <th className="py-3 px-3">Subsidiária</th>
                <th className="py-3 px-3 whitespace-nowrap">
                  Data Pagamento (90d)
                </th>
                <th className="py-3 px-3">Status de Pagamento</th>
                <th className="py-3 px-3.5 min-w-[230px]">
                  Comentário / Ref. Banco
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="py-12 px-4 text-center text-sm text-slate-500"
                  >
                    Nenhuma invoice encontrada para os filtros selecionados.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => {
                  const isExpanded = expandedRowKeys.has(row.rowKey);
                  const currentDraftBankRef =
                    draftBankRefs[row.rowKey] !== undefined
                      ? draftBankRefs[row.rowKey]
                      : row.bankReference;
                  const isBankRefDirty =
                    currentDraftBankRef.trim() !== row.bankReference.trim();
                  const justSaved = savedFlashKey === row.rowKey;

                  return (
                    <React.Fragment key={row.rowKey}>
                      <tr
                        className={`transition-colors ${
                          row.isOverdue
                            ? 'bg-red-50/35 hover:bg-red-50/60'
                            : row.paymentStatus === 'Pago'
                              ? 'bg-emerald-50/20 hover:bg-slate-50'
                              : 'hover:bg-slate-50'
                        }`}
                      >
                        {/* Invoice & Fábrica */}
                        <td className="py-3 px-3.5 align-top">
                          <div className="flex items-start gap-1.5">
                            <button
                              type="button"
                              onClick={() => toggleExpandRow(row.rowKey)}
                              title="Ver pedidos (POs) desta invoice"
                              className="mt-0.5 p-0.5 rounded text-slate-400 hover:text-slate-800 hover:bg-slate-100 shrink-0"
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <div className="min-w-0">
                              <div className="font-mono font-semibold text-slate-900">
                                {row.invoiceNumber || (
                                  <span className="text-amber-700 font-sans font-medium">
                                    Invoice S/N
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] font-medium text-[#0F4C5C] mt-0.5">
                                {row.factoryCode}
                              </div>
                              <div className="text-[10px] text-slate-400 font-mono tabular-nums">
                                {row.totalPairs.toLocaleString('pt-BR')} pares ·{' '}
                                {row.poBreakdown.length} PO(s)
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Referente Embarque */}
                        <td className="py-3 px-3 align-top">
                          <div className="font-mono font-semibold text-slate-900">
                            {row.shipmentRefs.length > 1
                              ? row.shipmentRefs
                                  .map((sr) => sr.vejaReference)
                                  .join(', ')
                              : row.vejaReference}
                          </div>
                          {row.freightBooking && (
                            <div className="text-[11px] font-mono text-slate-500">
                              FB {row.freightBooking}
                            </div>
                          )}
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            {row.destinationFacility} · {row.shipmentStatus}
                          </div>
                        </td>

                        {/* ETD Confirmado */}
                        <td className="py-3 px-3 align-top whitespace-nowrap">
                          {row.confirmedEtd ? (
                            <span className="font-mono tabular-nums font-medium text-slate-800">
                              {formatDateBR(row.confirmedEtd)}
                            </span>
                          ) : (
                            <span className="text-[11px] text-amber-700 font-medium">
                              Aguardando ETD
                            </span>
                          )}
                        </td>

                        {/* Moeda */}
                        <td className="py-3 px-2.5 align-top text-center">
                          <span className="inline-block px-2 py-0.5 rounded border border-slate-200 bg-slate-50 font-mono font-semibold text-[11px] text-slate-700">
                            {row.invoiceCurrency}
                          </span>
                        </td>

                        {/* Valor Total */}
                        <td className="py-3 px-3 align-top text-right whitespace-nowrap">
                          <div className="font-mono tabular-nums font-semibold text-slate-900">
                            {formatCurrency(
                              row.totalAmount,
                              row.invoiceCurrency
                            )}
                          </div>
                          {row.ptaxRate ? (
                            <div className="text-[10px] font-mono tabular-nums text-slate-400">
                              PTAX {row.ptaxRate.toFixed(2)}
                            </div>
                          ) : row.ptaxEstimated ? (
                            <div className="text-[10px] text-amber-700">
                              PTAX est.
                            </div>
                          ) : null}
                        </td>

                        {/* Subsidiária */}
                        <td className="py-3 px-3 align-top max-w-[200px]">
                          <div className="text-xs font-medium text-slate-800 leading-snug">
                            {row.subsidiaryNames}
                          </div>
                          {row.poBreakdown.length > 0 && (
                            <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                              {Array.from(
                                new Set(row.poBreakdown.map((p) => p.segment))
                              ).join(' · ')}
                            </div>
                          )}
                        </td>

                        {/* Data Pagamento (90 dias após ETD) */}
                        <td className="py-3 px-3 align-top whitespace-nowrap">
                          {row.dueDate ? (
                            <div>
                              <div
                                className={`font-mono tabular-nums font-semibold ${
                                  row.isOverdue
                                    ? 'text-red-700'
                                    : row.paymentStatus === 'Pago'
                                      ? 'text-emerald-700'
                                      : 'text-slate-800'
                                }`}
                              >
                                {formatDateBR(row.dueDate)}
                              </div>
                              <div
                                className={`text-[10px] font-mono tabular-nums mt-0.5 ${
                                  row.isOverdue
                                    ? 'text-red-600 font-semibold'
                                    : row.paymentStatus === 'Pago'
                                      ? 'text-emerald-700'
                                      : row.daysToDue !== undefined &&
                                          row.daysToDue <= 15
                                        ? 'text-amber-700 font-medium'
                                        : 'text-slate-400'
                                }`}
                              >
                                {row.paymentStatus === 'Pago'
                                  ? row.paidAt
                                    ? `Pago em ${formatDateBR(row.paidAt)}`
                                    : 'Liquidado'
                                  : row.isOverdue
                                    ? `${Math.abs(row.daysToDue || 0)}d em atraso`
                                    : row.daysToDue === 0
                                      ? 'Vence hoje'
                                      : `Em ${row.daysToDue}d`}
                              </div>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">
                              +90d após ETD
                            </span>
                          )}
                        </td>

                        {/* Status de Pagamento (Editável) */}
                        <td className="py-3 px-3 align-top whitespace-nowrap">
                          <div className="space-y-1">
                            <select
                              value={row.paymentStatus}
                              aria-label={`Status de pagamento ${row.invoiceNumber || row.vejaReference}`}
                              onChange={(e) => {
                                const nextStatus = e.target
                                  .value as InvoicePaymentStatus;
                                updateMasterInvoicePayment(
                                  row.targets,
                                  {
                                    paymentStatus: nextStatus,
                                    paidAt:
                                      nextStatus === 'Pago'
                                        ? todayIso
                                        : undefined,
                                  },
                                  row.invoiceNumber || row.vejaReference
                                );
                                triggerSavedFlash(row.rowKey);
                              }}
                              className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                                row.paymentStatus === 'Pago'
                                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                  : row.isOverdue
                                    ? 'border-red-300 bg-red-50 text-red-800'
                                    : row.paymentStatus === 'Em Processamento'
                                      ? 'border-blue-300 bg-blue-50 text-blue-800'
                                      : 'border-amber-300 bg-amber-50 text-amber-900'
                              }`}
                            >
                              <option value="Pendente">Pendente</option>
                              <option value="Em Processamento">
                                Em Processamento
                              </option>
                              <option value="Pago">Pago</option>
                            </select>
                            {row.isOverdue && (
                              <div className="text-[10px] font-semibold text-red-700">
                                Vencimento ultrapassado
                              </div>
                            )}
                          </div>
                        </td>

                        {/* Comentário / Referência do Banco */}
                        <td className="py-3 px-3.5 align-top">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={currentDraftBankRef}
                              onChange={(e) =>
                                setDraftBankRefs((prev) => ({
                                  ...prev,
                                  [row.rowKey]: e.target.value,
                                }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleSaveBankRef(row);
                                }
                              }}
                              placeholder="Ref. banco / SWIFT / câmbio..."
                              className="w-full min-w-[165px] px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveBankRef(row)}
                              disabled={!isBankRefDirty}
                              title="Salvar referência bancária"
                              className={`inline-flex items-center justify-center px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                                justSaved
                                  ? 'bg-emerald-600 text-white'
                                  : isBankRefDirty
                                    ? 'bg-[#0F4C5C] text-white hover:bg-[#0B3A47]'
                                    : 'border border-slate-200 bg-slate-50 text-slate-400 cursor-default'
                              }`}
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          {row.paymentUpdatedBy && row.paymentUpdatedAt && (
                            <div className="text-[10px] text-slate-400 mt-1">
                              Atualizado por {row.paymentUpdatedBy} em{' '}
                              <span className="font-mono">
                                {formatDateBR(row.paymentUpdatedAt)}
                              </span>
                            </div>
                          )}
                        </td>
                      </tr>

                      {/* Expanded PO details inside invoice */}
                      {isExpanded && (
                        <tr className="bg-slate-50/80">
                          <td colSpan={9} className="px-10 py-3 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="text-[11px] font-semibold text-slate-700">
                                Pedidos (POs) vinculados à invoice{' '}
                                <span className="font-mono">
                                  {row.invoiceNumber || 'S/N'}
                                </span>{' '}
                                ({row.factoryCode}) · {row.poBreakdown.length}{' '}
                                pedido(s) · Total{' '}
                                <span className="font-mono">
                                  {formatCurrency(
                                    row.totalAmount,
                                    row.invoiceCurrency
                                  )}
                                </span>
                              </div>
                              {row.shipmentRefs.length > 1 && (
                                <div className="text-[11px] font-mono text-slate-500">
                                  Embarques consolidados:{' '}
                                  {row.shipmentRefs
                                    .map((sr) => sr.vejaReference)
                                    .join(' · ')}
                                </div>
                              )}
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                              {row.poBreakdown.map((po) => (
                                <div
                                  key={po.poId}
                                  className="bg-white border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between gap-2 text-xs"
                                >
                                  <div>
                                    <span className="font-mono font-semibold text-slate-900">
                                      PO {po.poNumber}
                                    </span>
                                    <span className="text-slate-400 mx-1.5">
                                      ·
                                    </span>
                                    <span className="font-mono text-[11px] text-slate-600">
                                      {po.seasonDrop} · {po.segment}
                                    </span>
                                    <div className="text-[10px] text-slate-500 font-mono tabular-nums">
                                      {po.pairs.toLocaleString('pt-BR')} pares
                                    </div>
                                  </div>
                                  <div className="font-mono tabular-nums font-semibold text-slate-900">
                                    {formatCurrency(
                                      po.amountConverted,
                                      row.invoiceCurrency
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
