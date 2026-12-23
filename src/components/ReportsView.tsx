import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FileSpreadsheet,
  Lock,
  Package,
  Play,
  RotateCcw,
  Search,
  Ship,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react';
import { usePlanning } from '../context/PlanningContext';
import { ProductionReportsPanel } from './ProductionReportsPanel';
import {
  EquipmentType,
  FactoryReportPriceEntry,
  PriceListEntry,
  ReportsSubTab,
  ShipmentStatus,
  TransportModalType,
} from '../types/planning';
import {
  downloadWorkbookXlsx,
  parseFactoryReportFile,
  parsePriceListFile,
  parseSapReportFile,
} from '../utils/costSpreadsheet';
import {
  calculateQuoteTotals,
  diffDays,
  exportToCsv,
  formatCurrency,
  formatDateBR,
  formatDateTimeBR,
  getOrderAggregates,
  getShipmentMetrics,
} from '../utils/formatters';

interface ReportsViewProps {
  subTab: ReportsSubTab;
  onChangeSubTab?: (sub: ReportsSubTab) => void;
}

const CUSTOS_PAGE_SIZE = 30;

const AVAILABLE_PRICE_DROPS = Array.from(
  { length: 13 },
  (_, idx) => `D${String(idx + 1).padStart(2, '0')}`
);

type DiscrepancyCategory =
  | 'CONFORME'
  | 'BOTH_DIFF'
  | 'SAP_ONLY'
  | 'FACTORY_ONLY'
  | 'MISSING_LIST_1'
  | 'MISSING_SAP_2';

type PriceComparisonMode = 'LIST_VS_ORDERS' | 'LIST_VS_FACTORY' | 'THREE_WAY';

const SHIPMENT_STATUS_ORDER: ShipmentStatus[] = [
  'Planejado',
  'Instrução Enviada',
  'Booking Confirmado',
  'Em Trânsito',
  'No Destino',
  'Entregue no CD',
];

const SHIPMENT_STATUS_META: Record<
  ShipmentStatus,
  { label: string; shortLabel: string; hex: string; bgClass: string; dotClass: string }
> = {
  Planejado: {
    label: 'Planejado',
    shortLabel: 'Planejado',
    hex: '#94a3b8',
    bgClass: 'bg-slate-400',
    dotClass: 'bg-slate-400',
  },
  'Instrução Enviada': {
    label: 'Instrução Enviada',
    shortLabel: 'Inst. Env.',
    hex: '#38bdf8',
    bgClass: 'bg-sky-400',
    dotClass: 'bg-sky-400',
  },
  'Booking Confirmado': {
    label: 'Booking Confirmado',
    shortLabel: 'Booking',
    hex: '#6366f1',
    bgClass: 'bg-indigo-500',
    dotClass: 'bg-indigo-500',
  },
  'Em Trânsito': {
    label: 'Em Trânsito',
    shortLabel: 'Trânsito',
    hex: '#2563eb',
    bgClass: 'bg-blue-600',
    dotClass: 'bg-blue-600',
  },
  'No Destino': {
    label: 'No Destino',
    shortLabel: 'Destino',
    hex: '#14b8a6',
    bgClass: 'bg-teal-500',
    dotClass: 'bg-teal-500',
  },
  'Entregue no CD': {
    label: 'Entregue no CD',
    shortLabel: 'Entregue',
    hex: '#10b981',
    bgClass: 'bg-emerald-500',
    dotClass: 'bg-emerald-500',
  },
};

function getEquipmentUnitCapacityM3(eqType: EquipmentType): number {
  switch (eqType) {
    case "20' Standard":
      return 25;
    case "40' High Cube":
      return 66;
    case "40' Standard":
      return 55;
    case 'Carreta Baú':
      return 66;
    case 'Aéreo ULD':
      return 15;
    case 'LCL Consolidado':
      return 25;
    default:
      return 66;
  }
}

function formatEquipmentShortLabel(eqType: EquipmentType): string {
  switch (eqType) {
    case "20' Standard":
      return "20ST (20' Standard)";
    case "40' High Cube":
      return "40HC (40' High Cube)";
    case "40' Standard":
      return "40ST (40' Standard)";
    default:
      return eqType;
  }
}

interface DonutSlice {
  key: string;
  label: string;
  sublabel?: string;
  value: number;
  pct: number;
  color: string;
}

const SvgDonutChart: React.FC<{
  slices: DonutSlice[];
  centerValue: string;
  centerLabel: string;
  unitSuffix?: string;
  emptyText?: string;
}> = ({ slices, centerValue, centerLabel, unitSuffix = '', emptyText = 'Sem dados no filtro atual.' }) => {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const nonZeroSlices = slices.filter((s) => s.value > 0);
  const total = nonZeroSlices.reduce((sum, s) => sum + s.value, 0);

  if (total <= 0) {
    return (
      <div className="py-10 text-center text-xs text-slate-500">
        {emptyText}
      </div>
    );
  }

  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  let cumulative = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-5">
      <div className="relative w-44 h-44 shrink-0">
        <svg viewBox="0 0 180 180" className="w-full h-full -rotate-90">
          <circle
            cx="90"
            cy="90"
            r={radius}
            fill="transparent"
            stroke="#f1f5f9"
            strokeWidth="24"
          />
          {nonZeroSlices.map((slice) => {
            const fraction = slice.value / total;
            const dashLength = fraction * circumference;
            const dashOffset = -cumulative * circumference;
            cumulative += fraction;
            const isHovered = hoveredKey === slice.key;
            const isDimmed = hoveredKey !== null && !isHovered;

            return (
              <circle
                key={slice.key}
                cx="90"
                cy="90"
                r={radius}
                fill="transparent"
                stroke={slice.color}
                strokeWidth={isHovered ? 28 : 24}
                strokeDasharray={`${dashLength} ${circumference}`}
                strokeDashoffset={dashOffset}
                className="transition-all duration-200 cursor-pointer"
                style={{ opacity: isDimmed ? 0.35 : 1 }}
                onMouseEnter={() => setHoveredKey(slice.key)}
                onMouseLeave={() => setHoveredKey(null)}
              >
                <title>
                  {`${slice.label}: ${slice.value.toLocaleString('pt-BR')}${unitSuffix ? ` ${unitSuffix}` : ''} (${slice.pct}%)`}
                </title>
              </circle>
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-4">
          <span className="text-lg font-bold font-mono tabular-nums text-slate-900 leading-tight">
            {centerValue}
          </span>
          <span className="text-[11px] text-slate-500 leading-tight mt-0.5">
            {centerLabel}
          </span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-1.5 min-w-0">
        {slices.map((slice) => {
          const isHovered = hoveredKey === slice.key;
          return (
            <div
              key={slice.key}
              onMouseEnter={() => setHoveredKey(slice.key)}
              onMouseLeave={() => setHoveredKey(null)}
              className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-xs transition-colors ${
                isHovered ? 'bg-slate-100' : 'hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-sm shrink-0"
                  style={{ backgroundColor: slice.color }}
                />
                <div className="min-w-0">
                  <div className="font-medium text-slate-800 truncate">
                    {slice.label}
                  </div>
                  {slice.sublabel && (
                    <div className="text-[11px] text-slate-400 truncate">
                      {slice.sublabel}
                    </div>
                  )}
                </div>
              </div>
              <div className="font-mono tabular-nums text-right shrink-0">
                <span className="font-semibold text-slate-900">
                  {slice.value.toLocaleString('pt-BR')}
                  {unitSuffix ? ` ${unitSuffix}` : ''}
                </span>
                <span className="text-slate-500 ml-1.5">({slice.pct}%)</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const ReportsView: React.FC<ReportsViewProps> = ({ subTab }) => {
  const {
    currentUser,
    factories,
    orders,
    shipments,
    priceList,
    priceListMeta,
    sapOrders,
    sapOrdersMeta,
    uploadPriceList,
    resetPriceList,
    uploadSapReport,
    resetSapReport,
  } = usePlanning();

  const canExportFreight =
    currentUser.permissions.canExportReports ||
    currentUser.permissions.canExportShipments;
  const canExportCosts =
    currentUser.permissions.canExportReports ||
    currentUser.permissions.canExportProduction ||
    Boolean(currentUser.isAdmin) ||
    currentUser.id === 'fernando';
  const canEditPriceList = currentUser.permissions.canEditPriceList;
  const canRunCostAnalysis = currentUser.permissions.canRunCostAnalysis;

  const orderMap = useMemo(
    () => new Map(orders.map((o) => [o.id, o])),
    [orders]
  );

  const dropOptions = useMemo(() => {
    const set = new Set<string>();
    orders.forEach((o) => {
      if (o.seasonDrop) set.add(o.seasonDrop);
    });
    priceList.forEach((p) => {
      if (p.drop) set.add(p.drop);
    });
    return Array.from(set).sort();
  }, [orders, priceList]);

  // =====================================================
  // SUB-TELA 2: LOGÍSTICA (Relatórios e KPIs)
  // =====================================================
  const [logModalFilter, setLogModalFilter] = useState<
    'ALL' | TransportModalType
  >('ALL');
  const [logOriginFilter, setLogOriginFilter] = useState<string>('ALL');
  const [logDestFilter, setLogDestFilter] = useState<string>('ALL');
  const [logForwarderFilter, setLogForwarderFilter] = useState<string>('ALL');
  const [logCarrierFilter, setLogCarrierFilter] = useState<string>('ALL');
  const [logStatusFilter, setLogStatusFilter] = useState<
    'ALL' | ShipmentStatus
  >('ALL');
  const [costAnalysisDimension, setCostAnalysisDimension] = useState<
    'geral' | 'rota' | 'agente' | 'cia'
  >('geral');

  const logOriginOptions = useMemo(() => {
    const set = new Set<string>();
    shipments.forEach((s) => {
      if (s.originCode) set.add(s.originCode);
    });
    return Array.from(set).sort();
  }, [shipments]);

  const logDestinationOptions = useMemo(() => {
    const set = new Set<string>();
    shipments.forEach((s) => {
      if (s.destinationFacility) set.add(s.destinationFacility);
    });
    return Array.from(set).sort();
  }, [shipments]);

  const logForwarderOptions = useMemo(() => {
    const set = new Set<string>();
    shipments.forEach((s) => {
      const fwd =
        s.freightForwarder?.trim() || s.freightQuote?.forwarder?.trim();
      if (fwd) set.add(fwd);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [shipments]);

  const logCarrierOptions = useMemo(() => {
    const set = new Set<string>();
    shipments.forEach((s) => {
      const carrier =
        s.shippingLine?.trim() ||
        (s.modalType === 'Rodoviário' ? s.carrierName?.trim() : '');
      if (carrier) set.add(carrier);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [shipments]);

  const hasLogFilters =
    logModalFilter !== 'ALL' ||
    logOriginFilter !== 'ALL' ||
    logDestFilter !== 'ALL' ||
    logForwarderFilter !== 'ALL' ||
    logCarrierFilter !== 'ALL' ||
    logStatusFilter !== 'ALL';

  const shipmentCostRows = useMemo(() => {
    return shipments
      .filter((s) => {
        if (logModalFilter !== 'ALL' && s.modalType !== logModalFilter) {
          return false;
        }
        if (logOriginFilter !== 'ALL' && s.originCode !== logOriginFilter) {
          return false;
        }
        if (
          logDestFilter !== 'ALL' &&
          s.destinationFacility !== logDestFilter
        ) {
          return false;
        }
        if (logForwarderFilter !== 'ALL') {
          const fwd =
            s.freightForwarder?.trim() ||
            s.freightQuote?.forwarder?.trim() ||
            'A definir';
          if (fwd !== logForwarderFilter) return false;
        }
        if (logCarrierFilter !== 'ALL') {
          const carrier =
            s.shippingLine?.trim() ||
            (s.modalType === 'Rodoviário' ? s.carrierName?.trim() : '') ||
            'Não informada';
          if (carrier !== logCarrierFilter) return false;
        }
        if (logStatusFilter !== 'ALL' && s.status !== logStatusFilter) {
          return false;
        }
        return true;
      })
      .map((s) => {
        const metrics = getShipmentMetrics(s, orders, orderMap);
        const totals = calculateQuoteTotals(s.freightQuote);
        const hasFreight = Boolean(s.freightQuote && totals.totalUsd > 0);
        const cppUsd =
          metrics.totalPairs > 0 ? totals.totalUsd / metrics.totalPairs : 0;
        const transitDays =
          s.etdDate && s.etaDate
            ? Math.max(0, diffDays(s.etdDate, s.etaDate))
            : null;
        return {
          shipment: s,
          metrics,
          totals,
          hasFreight,
          cppUsd,
          transitDays,
        };
      });
  }, [
    shipments,
    orders,
    orderMap,
    logModalFilter,
    logOriginFilter,
    logDestFilter,
    logForwarderFilter,
    logCarrierFilter,
    logStatusFilter,
  ]);

  const logisticsSummary = useMemo(() => {
    let totalPairs = 0;
    let totalCubage = 0;
    let quotingCount = 0;
    let deliveredCount = 0;

    let transitSum = 0;
    let transitCount = 0;

    let quotedBookingsCount = 0;
    let aggregateFreightUsd = 0;
    let aggregateQuotedPairs = 0;

    const byDestinationMap = new Map<
      string,
      {
        destination: string;
        city: string;
        shipmentsCount: number;
        pairs: number;
        cubage: number;
        transitSum: number;
        transitCount: number;
        freightUsd: number;
        quotedPairs: number;
      }
    >();

    shipmentCostRows.forEach((r) => {
      totalPairs += r.metrics.totalPairs;
      totalCubage += r.metrics.totalCubage;
      if (r.shipment.instructionQuoting || !r.shipment.freightForwarder) {
        quotingCount += 1;
      }
      if (r.shipment.status === 'Entregue no CD') {
        deliveredCount += 1;
      }
      if (r.transitDays !== null) {
        transitSum += r.transitDays;
        transitCount += 1;
      }
      if (r.hasFreight && r.metrics.totalPairs > 0) {
        quotedBookingsCount += 1;
        aggregateFreightUsd += r.totals.totalUsd;
        aggregateQuotedPairs += r.metrics.totalPairs;
      }

      const destKey = r.shipment.destinationFacility || 'Não definido';
      let dEntry = byDestinationMap.get(destKey);
      if (!dEntry) {
        dEntry = {
          destination: destKey,
          city: r.shipment.destinationCity,
          shipmentsCount: 0,
          pairs: 0,
          cubage: 0,
          transitSum: 0,
          transitCount: 0,
          freightUsd: 0,
          quotedPairs: 0,
        };
        byDestinationMap.set(destKey, dEntry);
      }
      dEntry.shipmentsCount += 1;
      dEntry.pairs += r.metrics.totalPairs;
      dEntry.cubage += r.metrics.totalCubage;
      if (r.transitDays !== null) {
        dEntry.transitSum += r.transitDays;
        dEntry.transitCount += 1;
      }
      if (r.hasFreight && r.metrics.totalPairs > 0) {
        dEntry.freightUsd += r.totals.totalUsd;
        dEntry.quotedPairs += r.metrics.totalPairs;
      }
    });

    const avgTransitDays =
      transitCount > 0 ? Number((transitSum / transitCount).toFixed(1)) : 0;
    const avgCubagePerShipment =
      shipmentCostRows.length > 0
        ? Number((totalCubage / shipmentCostRows.length).toFixed(1))
        : 0;
    const avgCppUsd =
      aggregateQuotedPairs > 0 ? aggregateFreightUsd / aggregateQuotedPairs : 0;

    const byDestination = Array.from(byDestinationMap.values())
      .map((d) => ({
        ...d,
        avgTransit:
          d.transitCount > 0
            ? Number((d.transitSum / d.transitCount).toFixed(1))
            : null,
        avgCppUsd: d.quotedPairs > 0 ? d.freightUsd / d.quotedPairs : 0,
      }))
      .sort((a, b) => b.pairs - a.pairs);

    return {
      shipmentsCount: shipmentCostRows.length,
      totalPairs,
      totalCubage,
      quotingCount,
      deliveredCount,
      avgTransitDays,
      transitCount,
      avgCubagePerShipment,
      quotedBookingsCount,
      aggregateFreightUsd,
      aggregateQuotedPairs,
      avgCppUsd,
      byDestination,
    };
  }, [shipmentCostRows]);

  const logisticsCharts = useMemo(() => {
    // 1. Soma de pares por fábrica com cores por status de embarque
    const factoryStatusMap = new Map<
      string,
      Record<ShipmentStatus, number> & { total: number }
    >();
    factories.forEach((f) => {
      factoryStatusMap.set(f.code, {
        Planejado: 0,
        'Instrução Enviada': 0,
        'Booking Confirmado': 0,
        'Em Trânsito': 0,
        'No Destino': 0,
        'Entregue no CD': 0,
        total: 0,
      });
    });

    // 2. Total de pares por status de embarque (embarques filtrados)
    const statusTotalsMap = new Map<
      ShipmentStatus,
      { pairs: number; shipments: number }
    >();
    SHIPMENT_STATUS_ORDER.forEach((st) =>
      statusTotalsMap.set(st, { pairs: 0, shipments: 0 })
    );

    // 4. Média de aproveitamento de container x destino
    const destUtilMap = new Map<
      string,
      {
        destination: string;
        utilSum: number;
        shipmentsCount: number;
        totalCubage: number;
        totalCapacity: number;
      }
    >();

    // 5. Soma de equipamentos (20ST, 40HC, etc.)
    const equipmentCountMap = new Map<EquipmentType, number>();

    // 6. Quantidade de embarques por origem
    const originCountMap = new Map<
      string,
      { originCode: string; originName: string; count: number }
    >();

    // 7. Pares por modal de embarque
    const modalPairsMap = new Map<TransportModalType, number>([
      ['Marítimo', 0],
      ['Aéreo', 0],
      ['Rodoviário', 0],
    ]);

    shipmentCostRows.forEach(({ shipment, metrics }) => {
      // Status totals
      const stEntry = statusTotalsMap.get(shipment.status);
      if (stEntry) {
        stEntry.pairs += metrics.totalPairs;
        stEntry.shipments += 1;
      }

      // Factory x Status pairs (precisely aggregated from allocations)
      shipment.allocations.forEach((alloc) => {
        const ord = orderMap.get(alloc.poId);
        const vendor = ord?.vendor || 'OUTRO';
        let fEntry = factoryStatusMap.get(vendor);
        if (!fEntry) {
          fEntry = {
            Planejado: 0,
            'Instrução Enviada': 0,
            'Booking Confirmado': 0,
            'Em Trânsito': 0,
            'No Destino': 0,
            'Entregue no CD': 0,
            total: 0,
          };
          factoryStatusMap.set(vendor, fEntry);
        }
        fEntry[shipment.status] += alloc.allocatedPairs;
        fEntry.total += alloc.allocatedPairs;
      });

      // Container utilization by destination — ONLY Marítimo shipments
      // (Aéreo = 100% sem cubagem base; Rodoviário não considerado)
      const count = Math.max(1, shipment.equipmentCount || 1);
      if (shipment.modalType === 'Marítimo') {
        const unitCap = getEquipmentUnitCapacityM3(shipment.equipmentType);
        const capacity = unitCap * count;
        const utilPct =
          capacity > 0 ? (metrics.totalCubage / capacity) * 100 : 0;
        const destKey = shipment.destinationFacility || 'Não definido';
        const dUtil = destUtilMap.get(destKey) || {
          destination: destKey,
          utilSum: 0,
          shipmentsCount: 0,
          totalCubage: 0,
          totalCapacity: 0,
        };
        dUtil.utilSum += utilPct;
        dUtil.shipmentsCount += 1;
        dUtil.totalCubage += metrics.totalCubage;
        dUtil.totalCapacity += capacity;
        destUtilMap.set(destKey, dUtil);
      }

      // Equipment sum
      equipmentCountMap.set(
        shipment.equipmentType,
        (equipmentCountMap.get(shipment.equipmentType) || 0) + count
      );

      // Origin shipment count
      const origKey = shipment.originCode || 'N/D';
      const oEntry = originCountMap.get(origKey) || {
        originCode: origKey,
        originName: shipment.originName || origKey,
        count: 0,
      };
      oEntry.count += 1;
      originCountMap.set(origKey, oEntry);

      // Modal pairs
      modalPairsMap.set(
        shipment.modalType,
        (modalPairsMap.get(shipment.modalType) || 0) + metrics.totalPairs
      );
    });

    // 1. Factory columns formatted
    const factoryRows = Array.from(factoryStatusMap.entries()).map(
      ([factoryCode, data]) => ({
        factoryCode,
        total: data.total,
        segments: SHIPMENT_STATUS_ORDER.map((st) => ({
          status: st,
          pairs: data[st],
          pct: data.total > 0 ? (data[st] / data.total) * 100 : 0,
          meta: SHIPMENT_STATUS_META[st],
        })).filter((seg) => seg.pairs > 0),
      })
    );
    const maxFactoryPairs = Math.max(...factoryRows.map((r) => r.total), 1);
    const factoryStep = Math.pow(10, Math.floor(Math.log10(maxFactoryPairs)));
    const factoryYMax = Math.max(
      100,
      Math.ceil((maxFactoryPairs * 1.12) / (factoryStep / 2)) *
        (factoryStep / 2)
    );

    // 2. Status columns formatted
    const totalFilteredPairs = Array.from(statusTotalsMap.values()).reduce(
      (s, v) => s + v.pairs,
      0
    );
    const statusRows = SHIPMENT_STATUS_ORDER.map((st) => {
      const entry = statusTotalsMap.get(st) || { pairs: 0, shipments: 0 };
      return {
        status: st,
        pairs: entry.pairs,
        shipments: entry.shipments,
        pct:
          totalFilteredPairs > 0
            ? Math.round((entry.pairs / totalFilteredPairs) * 100)
            : 0,
        meta: SHIPMENT_STATUS_META[st],
      };
    });
    const maxStatusPairs = Math.max(...statusRows.map((r) => r.pairs), 1);
    const statusStep = Math.pow(10, Math.floor(Math.log10(maxStatusPairs)));
    const statusYMax = Math.max(
      100,
      Math.ceil((maxStatusPairs * 1.12) / (statusStep / 2)) * (statusStep / 2)
    );

    // 3. General Status Donut (including pairs not yet instructed)
    const generalOrdersScope =
      logDestFilter === 'ALL'
        ? orders
        : orders.filter((o) => o.destinationHub === logDestFilter);
    const generalShipmentsScope =
      logDestFilter === 'ALL'
        ? shipments
        : shipments.filter((s) => s.destinationFacility === logDestFilter);

    const generalOrderPairs = generalOrdersScope.reduce(
      (s, o) => s + getOrderAggregates(o).totalPairs,
      0
    );
    const generalStatusPairs = new Map<ShipmentStatus, number>();
    SHIPMENT_STATUS_ORDER.forEach((st) => generalStatusPairs.set(st, 0));
    let generalAllocatedTotal = 0;
    let plannedPendingInstructionPairs = 0;

    generalShipmentsScope.forEach((s) => {
      const shPairs = s.allocations.reduce((sum, a) => sum + a.allocatedPairs, 0);
      generalAllocatedTotal += shPairs;
      generalStatusPairs.set(
        s.status,
        (generalStatusPairs.get(s.status) || 0) + shPairs
      );
      if (s.status === 'Planejado' && s.instructionStatus === 'Pendente') {
        plannedPendingInstructionPairs += shPairs;
      }
    });

    const unallocatedBacklogPairs = Math.max(
      0,
      generalOrderPairs - generalAllocatedTotal
    );
    const totalPendingInstructionPairs =
      unallocatedBacklogPairs + plannedPendingInstructionPairs;
    const generalDonutDenom =
      generalOrderPairs > 0 ? generalOrderPairs : generalAllocatedTotal;

    const generalStatusSlices: DonutSlice[] = [
      {
        key: 'FALTA_INSTRUIR',
        label: 'Falta Instruir (Sem Embarque)',
        sublabel: 'Saldo livre na fábrica aguardando alocação/instrução',
        value: unallocatedBacklogPairs,
        pct:
          generalDonutDenom > 0
            ? Math.round((unallocatedBacklogPairs / generalDonutDenom) * 100)
            : 0,
        color: '#f59e0b',
      },
      ...SHIPMENT_STATUS_ORDER.map((st) => {
        const val = generalStatusPairs.get(st) || 0;
        return {
          key: st,
          label: st,
          sublabel:
            st === 'Planejado'
              ? 'Embarque criado aguardando envio de instrução'
              : undefined,
          value: val,
          pct:
            generalDonutDenom > 0
              ? Math.round((val / generalDonutDenom) * 100)
              : 0,
          color: SHIPMENT_STATUS_META[st].hex,
        };
      }),
    ];

    // 4. Container utilization x destination
    const utilizationByDest = Array.from(destUtilMap.values())
      .map((d) => ({
        destination: d.destination,
        avgPct:
          d.shipmentsCount > 0
            ? Math.round(d.utilSum / d.shipmentsCount)
            : 0,
        shipmentsCount: d.shipmentsCount,
        totalCubage: d.totalCubage,
        totalCapacity: d.totalCapacity,
      }))
      .sort((a, b) => b.avgPct - a.avgPct);
    const maxUtilPct = Math.max(
      100,
      ...utilizationByDest.map((d) => d.avgPct)
    );
    const utilYMax = Math.ceil(maxUtilPct / 20) * 20;

    // 5. Equipment count donut (20ST, 40HC, etc.)
    const EQ_COLORS: Record<string, string> = {
      "40' High Cube": '#2563eb',
      "20' Standard": '#0ea5e9',
      "40' Standard": '#6366f1',
      'Carreta Baú': '#14b8a6',
      'Aéreo ULD': '#8b5cf6',
      'LCL Consolidado': '#f59e0b',
    };
    const totalEquipments = Array.from(equipmentCountMap.values()).reduce(
      (s, v) => s + v,
      0
    );
    const equipmentSlices: DonutSlice[] = Array.from(
      equipmentCountMap.entries()
    )
      .sort((a, b) => b[1] - a[1])
      .map(([eqType, count]) => ({
        key: eqType,
        label: formatEquipmentShortLabel(eqType),
        sublabel: `Capacidade: ${getEquipmentUnitCapacityM3(eqType)} m³/un`,
        value: count,
        pct: totalEquipments > 0 ? Math.round((count / totalEquipments) * 100) : 0,
        color: EQ_COLORS[eqType] || '#64748b',
      }));

    // 6. Shipments by origin donut
    const ORIGIN_PALETTE = [
      '#2563eb',
      '#0d9488',
      '#6366f1',
      '#f59e0b',
      '#e11d48',
      '#0ea5e9',
    ];
    const totalShipmentsForOrigin = Array.from(originCountMap.values()).reduce(
      (s, o) => s + o.count,
      0
    );
    const originSlices: DonutSlice[] = Array.from(originCountMap.values())
      .sort((a, b) => b.count - a.count)
      .map((o, idx) => ({
        key: o.originCode,
        label: o.originCode,
        sublabel: o.originName,
        value: o.count,
        pct:
          totalShipmentsForOrigin > 0
            ? Math.round((o.count / totalShipmentsForOrigin) * 100)
            : 0,
        color: ORIGIN_PALETTE[idx % ORIGIN_PALETTE.length],
      }));

    // 7. Pairs by modal donut
    const MODAL_COLORS: Record<TransportModalType, string> = {
      Marítimo: '#2563eb',
      Aéreo: '#0ea5e9',
      Rodoviário: '#10b981',
    };
    const totalModalPairs = Array.from(modalPairsMap.values()).reduce(
      (s, v) => s + v,
      0
    );
    const modalSlices: DonutSlice[] = (
      ['Marítimo', 'Aéreo', 'Rodoviário'] as TransportModalType[]
    ).map((m) => {
      const val = modalPairsMap.get(m) || 0;
      return {
        key: m,
        label: m,
        value: val,
        pct: totalModalPairs > 0 ? Math.round((val / totalModalPairs) * 100) : 0,
        color: MODAL_COLORS[m],
      };
    });

    // 8. Custo / Par de Frete por Destino (USD)
    const costPerPairByDest = logisticsSummary.byDestination
      .filter((d) => d.quotedPairs > 0 && d.avgCppUsd > 0)
      .map((d) => ({
        destination: d.destination,
        city: d.city,
        avgCppUsd: d.avgCppUsd,
        freightUsd: d.freightUsd,
        quotedPairs: d.quotedPairs,
        shipmentsCount: d.shipmentsCount,
      }))
      .sort((a, b) => b.avgCppUsd - a.avgCppUsd);
    const maxDestCostUsd = Math.max(
      ...costPerPairByDest.map((d) => d.avgCppUsd),
      1
    );
    const destCostYMax = Math.max(
      1,
      Math.ceil(maxDestCostUsd * 1.15 * 2) / 2
    );

    return {
      factoryRows,
      factoryYMax,
      statusRows,
      statusYMax,
      totalFilteredPairs,
      generalStatusSlices,
      generalDonutDenom,
      totalPendingInstructionPairs,
      utilizationByDest,
      utilYMax,
      equipmentSlices,
      totalEquipments,
      originSlices,
      totalShipmentsForOrigin,
      modalSlices,
      totalModalPairs,
      costPerPairByDest,
      destCostYMax,
    };
  }, [
    factories,
    shipmentCostRows,
    logisticsSummary.byDestination,
    orderMap,
    orders,
    shipments,
    logDestFilter,
  ]);

  const freightCostAnalysis = useMemo(() => {
    const quotedRows = shipmentCostRows.filter(
      (r) => r.hasFreight && r.metrics.totalPairs > 0
    );

    const totalFreightUsd = quotedRows.reduce(
      (s, r) => s + r.totals.totalUsd,
      0
    );
    const totalQuotedPairs = quotedRows.reduce(
      (s, r) => s + r.metrics.totalPairs,
      0
    );

    const avgCppUsd =
      totalQuotedPairs > 0 ? totalFreightUsd / totalQuotedPairs : 0;

    const sortedByCpp = [...quotedRows].sort((a, b) => a.cppUsd - b.cppUsd);
    const lowestRow = sortedByCpp[0] || null;
    const highestRow = sortedByCpp[sortedByCpp.length - 1] || null;

    // Por Modal (dentro da visão Geral)
    const modalMap = new Map<
      TransportModalType,
      {
        modal: TransportModalType;
        shipmentsCount: number;
        pairs: number;
        totalUsd: number;
      }
    >();
    quotedRows.forEach((r) => {
      const m = r.shipment.modalType;
      const entry = modalMap.get(m) || {
        modal: m,
        shipmentsCount: 0,
        pairs: 0,
        totalUsd: 0,
      };
      entry.shipmentsCount += 1;
      entry.pairs += r.metrics.totalPairs;
      entry.totalUsd += r.totals.totalUsd;
      modalMap.set(m, entry);
    });
    const byModal = Array.from(modalMap.values())
      .map((m) => ({
        ...m,
        avgCppUsd: m.pairs > 0 ? m.totalUsd / m.pairs : 0,
      }))
      .sort((a, b) => b.avgCppUsd - a.avgCppUsd);

    // Por Origem e Destino
    const routeMap = new Map<
      string,
      {
        key: string;
        originCode: string;
        originName: string;
        destinationFacility: string;
        destinationCity: string;
        totalShipments: number;
        quotedShipments: number;
        pairs: number;
        totalUsd: number;
        transitSum: number;
        transitCount: number;
      }
    >();
    shipmentCostRows.forEach((r) => {
      const origin = r.shipment.originCode || 'N/D';
      const dest = r.shipment.destinationFacility || 'Não definido';
      const key = `${origin}::${dest}`;
      const entry = routeMap.get(key) || {
        key,
        originCode: origin,
        originName: r.shipment.originName || origin,
        destinationFacility: dest,
        destinationCity: r.shipment.destinationCity || '',
        totalShipments: 0,
        quotedShipments: 0,
        pairs: 0,
        totalUsd: 0,
        transitSum: 0,
        transitCount: 0,
      };
      entry.totalShipments += 1;
      if (r.transitDays !== null) {
        entry.transitSum += r.transitDays;
        entry.transitCount += 1;
      }
      if (r.hasFreight && r.metrics.totalPairs > 0) {
        entry.quotedShipments += 1;
        entry.pairs += r.metrics.totalPairs;
        entry.totalUsd += r.totals.totalUsd;
      }
      routeMap.set(key, entry);
    });
    const byRoute = Array.from(routeMap.values())
      .filter((x) => x.quotedShipments > 0)
      .map((x) => {
        const cppUsd = x.pairs > 0 ? x.totalUsd / x.pairs : 0;
        const deltaPct =
          avgCppUsd > 0
            ? Number((((cppUsd - avgCppUsd) / avgCppUsd) * 100).toFixed(1))
            : 0;
        return {
          ...x,
          label: `${x.originCode} → ${x.destinationFacility}`,
          avgTransit:
            x.transitCount > 0
              ? Number((x.transitSum / x.transitCount).toFixed(1))
              : null,
          cppUsd,
          deltaPct,
        };
      })
      .sort((a, b) => b.cppUsd - a.cppUsd);

    // Por Agente de Cargas
    const forwarderMap = new Map<
      string,
      {
        forwarder: string;
        modals: Set<TransportModalType>;
        totalShipments: number;
        quotedShipments: number;
        pairs: number;
        totalUsd: number;
      }
    >();
    shipmentCostRows.forEach((r) => {
      const fwd =
        r.shipment.freightForwarder?.trim() ||
        r.shipment.freightQuote?.forwarder?.trim() ||
        'A definir';
      const entry = forwarderMap.get(fwd) || {
        forwarder: fwd,
        modals: new Set<TransportModalType>(),
        totalShipments: 0,
        quotedShipments: 0,
        pairs: 0,
        totalUsd: 0,
      };
      entry.totalShipments += 1;
      entry.modals.add(r.shipment.modalType);
      if (r.hasFreight && r.metrics.totalPairs > 0) {
        entry.quotedShipments += 1;
        entry.pairs += r.metrics.totalPairs;
        entry.totalUsd += r.totals.totalUsd;
      }
      forwarderMap.set(fwd, entry);
    });
    const byForwarder = Array.from(forwarderMap.values())
      .filter((x) => x.quotedShipments > 0)
      .map((x) => {
        const cppUsd = x.pairs > 0 ? x.totalUsd / x.pairs : 0;
        const deltaPct =
          avgCppUsd > 0
            ? Number((((cppUsd - avgCppUsd) / avgCppUsd) * 100).toFixed(1))
            : 0;
        return {
          ...x,
          modalsLabel: Array.from(x.modals).join(' · '),
          cppUsd,
          deltaPct,
        };
      })
      .sort((a, b) => b.cppUsd - a.cppUsd);

    // Por Cia Marítima / Aérea / Transportador
    const carrierMap = new Map<
      string,
      {
        carrier: string;
        modals: Set<TransportModalType>;
        routes: Set<string>;
        totalShipments: number;
        quotedShipments: number;
        pairs: number;
        totalUsd: number;
      }
    >();
    shipmentCostRows.forEach((r) => {
      const carrier =
        r.shipment.shippingLine?.trim() ||
        (r.shipment.modalType === 'Rodoviário'
          ? r.shipment.carrierName?.trim()
          : '') ||
        'Não informada';
      const entry = carrierMap.get(carrier) || {
        carrier,
        modals: new Set<TransportModalType>(),
        routes: new Set<string>(),
        totalShipments: 0,
        quotedShipments: 0,
        pairs: 0,
        totalUsd: 0,
      };
      entry.totalShipments += 1;
      entry.modals.add(r.shipment.modalType);
      entry.routes.add(
        `${r.shipment.originCode}→${r.shipment.destinationFacility}`
      );
      if (r.hasFreight && r.metrics.totalPairs > 0) {
        entry.quotedShipments += 1;
        entry.pairs += r.metrics.totalPairs;
        entry.totalUsd += r.totals.totalUsd;
      }
      carrierMap.set(carrier, entry);
    });
    const byCarrier = Array.from(carrierMap.values())
      .filter((x) => x.quotedShipments > 0)
      .map((x) => {
        const cppUsd = x.pairs > 0 ? x.totalUsd / x.pairs : 0;
        const deltaPct =
          avgCppUsd > 0
            ? Number((((cppUsd - avgCppUsd) / avgCppUsd) * 100).toFixed(1))
            : 0;
        return {
          ...x,
          modalsLabel: Array.from(x.modals).join(' · '),
          routesCount: x.routes.size,
          cppUsd,
          deltaPct,
        };
      })
      .sort((a, b) => b.cppUsd - a.cppUsd);

    return {
      totalShipments: shipmentCostRows.length,
      quotedShipments: quotedRows.length,
      totalQuotedPairs,
      totalFreightUsd,
      avgCppUsd,
      lowestRow,
      highestRow,
      byModal,
      byRoute,
      byForwarder,
      byCarrier,
      quotedRowsDesc: [...quotedRows].sort((a, b) => b.cppUsd - a.cppUsd),
    };
  }, [shipmentCostRows]);

  const handleExportFreightReport = () => {
    const headers = [
      'Freight Booking',
      'Veja Reference',
      'Modal',
      'Status',
      'Origem',
      'Destino',
      'Cargo',
      'Agente',
      'Cia Maritima/Aerea',
      'Fabricas',
      'Pares',
      'Cubagem (m3)',
      'Transit Time (dias)',
      'Frete Internacional (USD)',
      'Custo/Par (USD)',
    ];
    const rows = shipmentCostRows.map((r) => [
      r.shipment.freightBooking || 'A definir',
      r.shipment.vejaReference,
      r.shipment.modalType,
      r.shipment.status,
      r.shipment.originCode,
      r.shipment.destinationFacility,
      r.metrics.equipmentLabel,
      r.shipment.freightForwarder || 'A definir (Em Cotação)',
      r.shipment.shippingLine || r.shipment.carrierName || 'Não informada',
      r.metrics.vendors.join('+'),
      r.metrics.totalPairs,
      r.metrics.totalCubage.toFixed(1),
      r.transitDays !== null ? r.transitDays : '—',
      r.totals.totalUsd.toFixed(2),
      r.cppUsd.toFixed(2),
    ]);
    exportToCsv(`relatorio_logistica_kpi.csv`, headers, rows);
  };

  // =====================================================
  // SUB-TELA 3: CUSTOS (Lista de Preços 1 + SAP 2 + Fábrica 3 sem gravação)
  // =====================================================
  const [costFactoryFilter, setCostFactoryFilter] = useState<string>('ALL');
  const [priceListSearch, setPriceListSearch] = useState<string>('');
  const [priceListDropFilter, setPriceListDropFilter] = useState<string>('ALL');
  const [priceListPage, setPriceListPage] = useState<number>(1);

  const [priceUploadMode, setPriceUploadMode] = useState<'merge' | 'replace'>(
    'merge'
  );
  const [sapUploadMode, setSapUploadMode] = useState<'merge' | 'replace'>(
    'merge'
  );
  const [uploadFeedback, setUploadFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [pendingPriceUpload, setPendingPriceUpload] = useState<{
    fileName: string;
    entries: Omit<PriceListEntry, 'id' | 'updatedAt' | 'sourceFileName'>[];
    skippedRows: number;
    notListedCount: number;
    detectedFactories: string[];
  } | null>(null);
  const [selectedUploadDrops, setSelectedUploadDrops] = useState<string[]>([]);

  const priceListInputRef = useRef<HTMLInputElement | null>(null);
  const sapInputRef = useRef<HTMLInputElement | null>(null);
  const factoryInputRef = useRef<HTMLInputElement | null>(null);

  // Painel de Análise Comparativa (3 Opções de Conferência de Preços)
  const [isAnalysisOpen, setIsAnalysisOpen] = useState<boolean>(false);
  const [comparisonMode, setComparisonMode] =
    useState<PriceComparisonMode>('LIST_VS_ORDERS');
  const [analysisSearch, setAnalysisSearch] = useState<string>('');
  const [analysisDropFilter, setAnalysisDropFilter] = useState<string>('ALL');
  const [factoryFileName, setFactoryFileName] = useState<string>('');
  const [factoryReportRows, setFactoryReportRows] = useState<
    FactoryReportPriceEntry[] | null
  >(null);
  const [showOnlyDifferences, setShowOnlyDifferences] = useState<boolean>(true);
  const [diffTypeFilter, setDiffTypeFilter] = useState<
    'ALL' | DiscrepancyCategory
  >('ALL');
  const [analysisPage, setAnalysisPage] = useState<number>(1);

  useEffect(() => {
    setPriceListPage(1);
  }, [costFactoryFilter, priceListSearch, priceListDropFilter]);

  useEffect(() => {
    setAnalysisPage(1);
  }, [
    costFactoryFilter,
    comparisonMode,
    analysisSearch,
    analysisDropFilter,
    showOnlyDifferences,
    diffTypeFilter,
    factoryReportRows,
  ]);

  const costFactoryOptions = useMemo(() => {
    const map = new Map<string, { code: string; title: string }>();
    factories.forEach((f) => {
      map.set(f.code.toUpperCase(), {
        code: f.code,
        title: `${f.name} · ${f.city}/${f.state}`,
      });
    });
    priceList.forEach((p) => {
      const code = p.factoryCode.toUpperCase();
      if (!map.has(code)) {
        map.set(code, { code, title: code });
      }
    });
    sapOrders.forEach((s) => {
      const code = s.factoryCode.toUpperCase();
      if (code && code !== 'N/D' && !map.has(code)) {
        map.set(code, { code, title: code });
      }
    });
    (factoryReportRows || []).forEach((r) => {
      const code = r.factoryCode.toUpperCase();
      if (code && code !== 'N/D' && !map.has(code)) {
        map.set(code, { code, title: code });
      }
    });
    return Array.from(map.values());
  }, [factories, priceList, sapOrders, factoryReportRows]);

  // Busca SKU, Generic, Target e Fábrica na Lista de Preços Vigente (1)
  const filteredPriceList = useMemo(() => {
    const q = priceListSearch.trim().toLowerCase();
    return priceList.filter((item) => {
      if (costFactoryFilter !== 'ALL' && item.factoryCode !== costFactoryFilter) {
        return false;
      }
      if (priceListDropFilter !== 'ALL' && item.drop !== priceListDropFilter) {
        return false;
      }
      if (q) {
        const matchesSku = item.skuCode.toLowerCase().includes(q);
        const matchesSapRef = (item.sapReference || '')
          .toLowerCase()
          .includes(q);
        const matchesGeneric = (item.genericRef || '')
          .toLowerCase()
          .includes(q);
        const matchesTarget = (item.target || '').toLowerCase().includes(q);
        const matchesModel = (item.model || '').toLowerCase().includes(q);
        const matchesFactory = item.factoryCode.toLowerCase().includes(q);
        if (
          !matchesSku &&
          !matchesSapRef &&
          !matchesGeneric &&
          !matchesTarget &&
          !matchesModel &&
          !matchesFactory
        ) {
          return false;
        }
      }
      return true;
    });
  }, [priceList, costFactoryFilter, priceListDropFilter, priceListSearch]);

  const totalPriceListPages = Math.max(
    1,
    Math.ceil(filteredPriceList.length / CUSTOS_PAGE_SIZE)
  );
  const safePriceListPage = Math.min(priceListPage, totalPriceListPages);
  const paginatedPriceList = useMemo(() => {
    const start = (safePriceListPage - 1) * CUSTOS_PAGE_SIZE;
    return filteredPriceList.slice(start, start + CUSTOS_PAGE_SIZE);
  }, [filteredPriceList, safePriceListPage]);

  // Índices de Lookup Rápido para Comparativo 1 vs 2 vs 3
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

  const sapLookup = useMemo(() => {
    const byPoFactorySku = new Map<string, (typeof sapOrders)[number]>();
    const byPoSku = new Map<string, (typeof sapOrders)[number]>();
    sapOrders.forEach((s) => {
      const po = s.poNumber.toUpperCase();
      const f = s.factoryCode.toUpperCase();
      const sku = s.skuCode.toUpperCase();
      byPoFactorySku.set(`${po}::${f}::${sku}`, s);
      if (!byPoSku.has(`${po}::${sku}`)) {
        byPoSku.set(`${po}::${sku}`, s);
      }
    });
    return { byPoFactorySku, byPoSku };
  }, [sapOrders]);

  // Opção 1: Comparativo Lista Oficial (1) × Carteira de Pedidos (2)
  const listVsOrdersComparison = useMemo(() => {
    interface OrderPriceCheckRow {
      key: string;
      poNumber: string;
      factoryCode: string;
      drop: string;
      skuCode: string;
      model: string;
      pairs: number;
      currency: 'BRL' | 'USD' | 'EUR';
      price1: number | null;
      price2: number;
      diffFrom1: number | null;
      impactTotal: number;
      category: 'CONFORME' | 'SAP_ONLY' | 'MISSING_LIST_1';
      hasDifference: boolean;
    }

    const q = analysisSearch.trim().toLowerCase();
    const allRows: OrderPriceCheckRow[] = [];
    let conformCount = 0;
    let divergentCount = 0;
    let missingListCount = 0;
    let totalImpact = 0;
    const affectedPos = new Set<string>();

    sapOrders.forEach((sapItem, idx) => {
      const factoryUpper = sapItem.factoryCode.toUpperCase();
      const dropUpper = sapItem.drop.toUpperCase();
      const skuUpper = sapItem.skuCode.toUpperCase();

      if (
        costFactoryFilter !== 'ALL' &&
        factoryUpper !== costFactoryFilter.toUpperCase()
      ) {
        return;
      }
      if (
        analysisDropFilter !== 'ALL' &&
        dropUpper !== analysisDropFilter.toUpperCase()
      ) {
        return;
      }

      const listItem =
        priceListLookup.exactMap.get(
          `${factoryUpper}::${dropUpper}::${skuUpper}`
        ) ||
        priceListLookup.byFactorySkuMap.get(`${factoryUpper}::${skuUpper}`) ||
        priceListLookup.byFactoryGenericMap.get(`${factoryUpper}::${skuUpper}`);

      const price1 = listItem ? listItem.unitPrice : null;
      const price2 = sapItem.unitPrice;
      const diffFrom1 =
        price1 !== null ? Number((price2 - price1).toFixed(2)) : null;
      const differs = diffFrom1 !== null && Math.abs(diffFrom1) > 0.01;

      let category: OrderPriceCheckRow['category'] = 'CONFORME';
      if (price1 === null) {
        category = 'MISSING_LIST_1';
        missingListCount += 1;
      } else if (differs) {
        category = 'SAP_ONLY';
        divergentCount += 1;
        affectedPos.add(sapItem.poNumber);
      } else {
        conformCount += 1;
      }

      const impactTotal =
        diffFrom1 !== null
          ? Number((diffFrom1 * sapItem.pairs).toFixed(2))
          : 0;
      totalImpact += impactTotal;

      allRows.push({
        key: `ord-${sapItem.poNumber}-${factoryUpper}-${skuUpper}-${idx}`,
        poNumber: sapItem.poNumber,
        factoryCode: factoryUpper,
        drop: dropUpper,
        skuCode: sapItem.skuCode,
        model: sapItem.model || listItem?.model || '—',
        pairs: sapItem.pairs,
        currency: sapItem.currency,
        price1,
        price2,
        diffFrom1,
        impactTotal,
        category,
        hasDifference: category !== 'CONFORME',
      });
    });

    const filteredRows = allRows.filter((r) => {
      if (showOnlyDifferences && !r.hasDifference) return false;
      if (diffTypeFilter !== 'ALL' && r.category !== diffTypeFilter) {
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

    return {
      totalAnalyzed: allRows.length,
      totalDifferencesCount: divergentCount + missingListCount,
      conformCount,
      divergentCount,
      missingListCount,
      affectedPoCount: affectedPos.size,
      totalImpact,
      filteredRows,
    };
  }, [
    sapOrders,
    priceListLookup,
    costFactoryFilter,
    analysisDropFilter,
    analysisSearch,
    showOnlyDifferences,
    diffTypeFilter,
  ]);

  // Opção 2: Comparativo Lista Oficial (1) × Relatório da Fábrica (3) — somente itens presentes no arquivo CSV/XLSX
  const listVsFactoryComparison = useMemo(() => {
    if (!factoryReportRows) return null;

    interface FactoryOnlyCheckRow {
      key: string;
      poNumber: string;
      factoryCode: string;
      drop: string;
      skuCode: string;
      model: string;
      pairs: number;
      currency: 'BRL' | 'USD' | 'EUR';
      price1: number | null;
      price3: number;
      diffFrom1: number | null;
      impactTotal: number;
      category: 'CONFORME' | 'FACTORY_ONLY' | 'MISSING_LIST_1';
      hasDifference: boolean;
    }

    const q = analysisSearch.trim().toLowerCase();
    const allRows: FactoryOnlyCheckRow[] = [];
    let conformCount = 0;
    let divergentCount = 0;
    let missingListCount = 0;
    let totalImpact = 0;
    const affectedPos = new Set<string>();

    factoryReportRows.forEach((row3, idx) => {
      const poUpper = row3.poNumber.toUpperCase();
      const skuUpper = row3.skuCode.toUpperCase();
      let factoryUpper = row3.factoryCode.toUpperCase();

      const sapHint =
        (factoryUpper &&
          sapLookup.byPoFactorySku.get(
            `${poUpper}::${factoryUpper}::${skuUpper}`
          )) ||
        (poUpper ? sapLookup.byPoSku.get(`${poUpper}::${skuUpper}`) : undefined);

      if (!factoryUpper && sapHint) {
        factoryUpper = sapHint.factoryCode.toUpperCase();
      }
      if (!factoryUpper && costFactoryFilter !== 'ALL') {
        factoryUpper = costFactoryFilter.toUpperCase();
      }
      const effectiveFactory = factoryUpper || 'N/D';
      const effectiveDrop = (
        row3.drop ||
        sapHint?.drop ||
        'D01'
      ).toUpperCase();

      if (
        costFactoryFilter !== 'ALL' &&
        effectiveFactory !== costFactoryFilter.toUpperCase()
      ) {
        return;
      }
      if (
        analysisDropFilter !== 'ALL' &&
        effectiveDrop !== analysisDropFilter.toUpperCase()
      ) {
        return;
      }

      const listItem =
        priceListLookup.exactMap.get(
          `${effectiveFactory}::${effectiveDrop}::${skuUpper}`
        ) ||
        priceListLookup.byFactorySkuMap.get(`${effectiveFactory}::${skuUpper}`) ||
        priceListLookup.byFactoryGenericMap.get(
          `${effectiveFactory}::${skuUpper}`
        );

      const price1 = listItem ? listItem.unitPrice : null;
      const price3 = row3.unitPrice;
      const pairs = row3.pairs ?? sapHint?.pairs ?? 1;
      const diffFrom1 =
        price1 !== null ? Number((price3 - price1).toFixed(2)) : null;
      const differs = diffFrom1 !== null && Math.abs(diffFrom1) > 0.01;

      let category: FactoryOnlyCheckRow['category'] = 'CONFORME';
      if (price1 === null) {
        category = 'MISSING_LIST_1';
        missingListCount += 1;
      } else if (differs) {
        category = 'FACTORY_ONLY';
        divergentCount += 1;
        if (row3.poNumber) affectedPos.add(row3.poNumber);
      } else {
        conformCount += 1;
      }

      const impactTotal =
        diffFrom1 !== null ? Number((diffFrom1 * pairs).toFixed(2)) : 0;
      totalImpact += impactTotal;

      const resolvedCurrency: 'BRL' | 'USD' | 'EUR' =
        effectiveFactory === 'LUSITANA' || row3.currency?.toUpperCase() === 'EUR'
          ? 'EUR'
          : row3.currency?.toUpperCase() === 'USD'
          ? 'USD'
          : sapHint?.currency || 'BRL';

      allRows.push({
        key: `fac-${poUpper}-${effectiveFactory}-${skuUpper}-${idx}`,
        poNumber: row3.poNumber || '—',
        factoryCode: effectiveFactory,
        drop: effectiveDrop,
        skuCode: row3.skuCode,
        model: row3.model || listItem?.model || sapHint?.model || '—',
        pairs,
        currency: resolvedCurrency,
        price1,
        price3,
        diffFrom1,
        impactTotal,
        category,
        hasDifference: category !== 'CONFORME',
      });
    });

    const filteredRows = allRows.filter((r) => {
      if (showOnlyDifferences && !r.hasDifference) return false;
      if (diffTypeFilter !== 'ALL' && r.category !== diffTypeFilter) {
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

    return {
      totalAnalyzed: allRows.length,
      totalDifferencesCount: divergentCount + missingListCount,
      conformCount,
      divergentCount,
      missingListCount,
      affectedPoCount: affectedPos.size,
      totalImpact,
      filteredRows,
    };
  }, [
    factoryReportRows,
    sapLookup,
    priceListLookup,
    costFactoryFilter,
    analysisDropFilter,
    analysisSearch,
    showOnlyDifferences,
    diffTypeFilter,
  ]);

  // Opção 3: Comparativo dos 3 Relatórios (1 = Lista Oficial correta | 2 = Carteira / SAP | 3 = Fábrica)
  const threeWayComparison = useMemo(() => {
    if (!factoryReportRows) return null;

    interface ComparisonRow {
      key: string;
      poNumber: string;
      factoryCode: string;
      drop: string;
      skuCode: string;
      model: string;
      pairs: number;
      currency: 'BRL' | 'USD' | 'EUR';
      price1: number | null; // Lista de Preços (Correta)
      price2: number | null; // Carteira / SAP
      price3: number; // Fábrica
      sapDiffFrom1: number | null;
      factoryDiffFrom1: number | null;
      sapDiffers: boolean;
      factoryDiffers: boolean;
      category: DiscrepancyCategory;
      hasAnyDifference: boolean;
      impactSapBrl: number;
      impactFactoryBrl: number;
    }

    const q = analysisSearch.trim().toLowerCase();
    const allRows: ComparisonRow[] = [];
    let conformCount = 0;
    let sapOnlyCount = 0;
    let factoryOnlyCount = 0;
    let bothDiffCount = 0;
    let missingListCount = 0;
    let missingSapCount = 0;
    let totalImpactFactoryBrl = 0;
    let totalImpactSapBrl = 0;

    factoryReportRows.forEach((row3, idx) => {
      const poUpper = row3.poNumber.toUpperCase();
      const skuUpper = row3.skuCode.toUpperCase();
      let factoryUpper = row3.factoryCode.toUpperCase();

      // Lookup na Carteira / SAP (2)
      const sapItem =
        (factoryUpper &&
          sapLookup.byPoFactorySku.get(
            `${poUpper}::${factoryUpper}::${skuUpper}`
          )) ||
        sapLookup.byPoSku.get(`${poUpper}::${skuUpper}`);

      if (!factoryUpper && sapItem) {
        factoryUpper = sapItem.factoryCode.toUpperCase();
      }
      if (!factoryUpper && costFactoryFilter !== 'ALL') {
        factoryUpper = costFactoryFilter.toUpperCase();
      }
      const effectiveFactory = factoryUpper || 'N/D';

      if (
        costFactoryFilter !== 'ALL' &&
        effectiveFactory !== costFactoryFilter.toUpperCase()
      ) {
        return;
      }

      const effectiveDrop = (
        row3.drop ||
        sapItem?.drop ||
        'D01'
      ).toUpperCase();

      if (
        analysisDropFilter !== 'ALL' &&
        effectiveDrop !== analysisDropFilter.toUpperCase()
      ) {
        return;
      }

      // Lookup na Lista de Preços (1) - Referência Correta
      const listItem =
        priceListLookup.exactMap.get(
          `${effectiveFactory}::${effectiveDrop}::${skuUpper}`
        ) ||
        priceListLookup.byFactorySkuMap.get(`${effectiveFactory}::${skuUpper}`) ||
        priceListLookup.byFactoryGenericMap.get(
          `${effectiveFactory}::${skuUpper}`
        );

      const price1 = listItem ? listItem.unitPrice : null;
      const price2 = sapItem ? sapItem.unitPrice : null;
      const price3 = row3.unitPrice;
      const pairs = row3.pairs ?? sapItem?.pairs ?? 1;

      const sapDiffFrom1 =
        price1 !== null && price2 !== null
          ? Number((price2 - price1).toFixed(2))
          : null;
      const factoryDiffFrom1 =
        price1 !== null ? Number((price3 - price1).toFixed(2)) : null;

      const sapDiffers =
        sapDiffFrom1 !== null && Math.abs(sapDiffFrom1) > 0.01;
      const factoryDiffers =
        factoryDiffFrom1 !== null && Math.abs(factoryDiffFrom1) > 0.01;
      const sapVsFactoryDiffers =
        price2 !== null && Math.abs(price3 - price2) > 0.01;

      let category: DiscrepancyCategory = 'CONFORME';
      if (price1 === null) {
        category = 'MISSING_LIST_1';
        missingListCount += 1;
      } else if (price2 === null) {
        category = 'MISSING_SAP_2';
        missingSapCount += 1;
      } else if (sapDiffers && factoryDiffers) {
        category = 'BOTH_DIFF';
        bothDiffCount += 1;
      } else if (sapDiffers) {
        category = 'SAP_ONLY';
        sapOnlyCount += 1;
      } else if (factoryDiffers) {
        category = 'FACTORY_ONLY';
        factoryOnlyCount += 1;
      } else {
        category = 'CONFORME';
        conformCount += 1;
      }

      const hasAnyDifference =
        category !== 'CONFORME' || sapVsFactoryDiffers || factoryDiffers;

      const impactSapBrl =
        sapDiffFrom1 !== null ? Number((sapDiffFrom1 * pairs).toFixed(2)) : 0;
      const impactFactoryBrl =
        factoryDiffFrom1 !== null
          ? Number((factoryDiffFrom1 * pairs).toFixed(2))
          : 0;

      totalImpactSapBrl += impactSapBrl;
      totalImpactFactoryBrl += impactFactoryBrl;

      const resolvedCurrency: 'BRL' | 'USD' | 'EUR' =
        sapItem?.currency ||
        (effectiveFactory === 'LUSITANA' ? 'EUR' : 'BRL');

      allRows.push({
        key: `${poUpper}-${effectiveFactory}-${skuUpper}-${idx}`,
        poNumber: row3.poNumber || sapItem?.poNumber || '—',
        factoryCode: effectiveFactory,
        drop: effectiveDrop,
        skuCode: row3.skuCode,
        model: row3.model || listItem?.model || sapItem?.model || '—',
        pairs,
        currency: resolvedCurrency,
        price1,
        price2,
        price3,
        sapDiffFrom1,
        factoryDiffFrom1,
        sapDiffers,
        factoryDiffers,
        category,
        hasAnyDifference,
        impactSapBrl,
        impactFactoryBrl,
      });
    });

    const filteredRows = allRows.filter((r) => {
      if (showOnlyDifferences && !r.hasAnyDifference) return false;
      if (diffTypeFilter !== 'ALL' && r.category !== diffTypeFilter) {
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

    const totalDifferencesCount =
      sapOnlyCount +
      factoryOnlyCount +
      bothDiffCount +
      missingListCount +
      missingSapCount;

    return {
      totalAnalyzed: allRows.length,
      totalDifferencesCount,
      conformCount,
      sapDifferentCount: sapOnlyCount + bothDiffCount,
      factoryDifferentCount: factoryOnlyCount + bothDiffCount,
      bothDiffCount,
      sapOnlyCount,
      factoryOnlyCount,
      missingListCount,
      missingSapCount,
      totalImpactSapBrl,
      totalImpactFactoryBrl,
      filteredRows,
    };
  }, [
    factoryReportRows,
    sapLookup,
    priceListLookup,
    costFactoryFilter,
    analysisDropFilter,
    analysisSearch,
    showOnlyDifferences,
    diffTypeFilter,
  ]);

  const activeAnalysisCount =
    comparisonMode === 'LIST_VS_ORDERS'
      ? listVsOrdersComparison.filteredRows.length
      : comparisonMode === 'LIST_VS_FACTORY'
      ? listVsFactoryComparison?.filteredRows.length || 0
      : threeWayComparison?.filteredRows.length || 0;

  const totalAnalysisPages = Math.max(
    1,
    Math.ceil(activeAnalysisCount / CUSTOS_PAGE_SIZE)
  );
  const safeAnalysisPage = Math.min(analysisPage, totalAnalysisPages);

  const paginatedOrdersCheckRows = useMemo(() => {
    const start = (safeAnalysisPage - 1) * CUSTOS_PAGE_SIZE;
    return listVsOrdersComparison.filteredRows.slice(
      start,
      start + CUSTOS_PAGE_SIZE
    );
  }, [listVsOrdersComparison, safeAnalysisPage]);

  const paginatedFactoryCheckRows = useMemo(() => {
    if (!listVsFactoryComparison) return [];
    const start = (safeAnalysisPage - 1) * CUSTOS_PAGE_SIZE;
    return listVsFactoryComparison.filteredRows.slice(
      start,
      start + CUSTOS_PAGE_SIZE
    );
  }, [listVsFactoryComparison, safeAnalysisPage]);

  const paginatedAnalysisRows = useMemo(() => {
    if (!threeWayComparison) return [];
    const start = (safeAnalysisPage - 1) * CUSTOS_PAGE_SIZE;
    return threeWayComparison.filteredRows.slice(start, start + CUSTOS_PAGE_SIZE);
  }, [threeWayComparison, safeAnalysisPage]);

  // Handlers de Upload
  const handlePriceListUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const { entries, skippedRows, notListedCount, detectedFactories } =
        await parsePriceListFile(file, factories);
      if (entries.length === 0) {
        setUploadFeedback({
          type: 'error',
          message:
            'Nenhuma referência válida encontrada na Lista de Preços. Verifique as colunas SAP Reference, Generic, Target e as colunas das fábricas.',
        });
        return;
      }
      const detectedDrops = Array.from(
        new Set(
          entries
            .map((item) => item.drop.toUpperCase())
            .filter((d) => AVAILABLE_PRICE_DROPS.includes(d))
        )
      ).sort();
      setSelectedUploadDrops(detectedDrops);
      setPendingPriceUpload({
        fileName: file.name,
        entries,
        skippedRows,
        notListedCount,
        detectedFactories,
      });
    } catch {
      setUploadFeedback({
        type: 'error',
        message:
          'Erro ao ler o arquivo da Lista de Preços. Utilize formato .csv, .xlsx ou .xls.',
      });
    }
  };

  const toggleUploadDrop = (drop: string) => {
    setSelectedUploadDrops((prev) => {
      const next = prev.includes(drop)
        ? prev.filter((d) => d !== drop)
        : [...prev, drop];
      return AVAILABLE_PRICE_DROPS.filter((d) => next.includes(d));
    });
  };

  const handleConfirmPriceListUpload = () => {
    if (!pendingPriceUpload || selectedUploadDrops.length === 0) return;

    const orderedDrops = AVAILABLE_PRICE_DROPS.filter((d) =>
      selectedUploadDrops.includes(d)
    );
    const expandedEntries = orderedDrops.flatMap((drop) =>
      pendingPriceUpload.entries.map((entry) => ({
        ...entry,
        drop,
      }))
    );

    uploadPriceList(
      expandedEntries,
      priceUploadMode,
      pendingPriceUpload.fileName
    );
    setUploadFeedback({
      type: 'success',
      message: `Lista de Preços (1) gravada para ${orderedDrops.join(', ')}: ${
        pendingPriceUpload.entries.length
      } preço(s) × ${orderedDrops.length} DROP(s) = ${
        expandedEntries.length
      } registro(s) em ${
        pendingPriceUpload.detectedFactories.length
      } fábrica(s) (${pendingPriceUpload.detectedFactories.join(', ')}) de "${
        pendingPriceUpload.fileName
      }"${
        pendingPriceUpload.notListedCount > 0
          ? ` · ${pendingPriceUpload.notListedCount} célula(s) NÃO LISTADO ignorada(s)`
          : ''
      }${
        pendingPriceUpload.skippedRows > 0
          ? ` · ${pendingPriceUpload.skippedRows} linha(s) sem preço`
          : ''
      }.`,
    });
    setPendingPriceUpload(null);
    setSelectedUploadDrops([]);
  };

  const handleSapReportUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const { entries, skippedRows } = await parseSapReportFile(file, factories);
      if (entries.length === 0) {
        setUploadFeedback({
          type: 'error',
          message:
            'Nenhuma linha válida encontrada no Relatório SAP. Verifique as colunas PO, Fábrica, SKU e Preço Unitário.',
        });
        return;
      }
      uploadSapReport(entries, sapUploadMode, file.name);
      setUploadFeedback({
        type: 'success',
        message: `Relatório SAP (2) gravado: ${entries.length} item(ns) importado(s) de "${file.name}"${
          skippedRows > 0 ? ` (${skippedRows} linha(s) ignorada(s))` : ''
        }.`,
      });
    } catch {
      setUploadFeedback({
        type: 'error',
        message:
          'Erro ao ler o arquivo do Relatório SAP. Utilize formato .xlsx, .xls ou .csv.',
      });
    }
  };

  const handleFactoryReportUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const { entries, skippedRows } = await parseFactoryReportFile(
        file,
        factories
      );
      if (entries.length === 0) {
        setUploadFeedback({
          type: 'error',
          message:
            'Nenhuma linha válida encontrada no Relatório da Fábrica. Verifique as colunas PO, SKU e Preço.',
        });
        return;
      }
      setFactoryFileName(file.name);
      setFactoryReportRows(entries);
      setShowOnlyDifferences(true);
      setDiffTypeFilter('ALL');
      setUploadFeedback({
        type: 'success',
        message: `Relatório da Fábrica (3) carregado para análise (sem gravação): ${entries.length} item(ns) comparado(s) contra Lista (1) e SAP (2)${
          skippedRows > 0 ? ` (${skippedRows} linha(s) ignorada(s))` : ''
        }.`,
      });
    } catch {
      setUploadFeedback({
        type: 'error',
        message:
          'Erro ao ler o Relatório da Fábrica. Utilize formato .xlsx, .xls ou .csv.',
      });
    }
  };

  // Templates de exemplo em XLSX para facilitar uso e testes
  const handleDownloadTemplatePriceList = () => {
    const defaultCols = [
      'PORSCHE',
      'LIGEIRINHO',
      'BORRACHUDA',
      'PLANKTON',
      'LUSITANA',
    ];
    if (priceList.length === 0) {
      downloadWorkbookXlsx(
        'modelo_1_lista_precos_matriz.xlsx',
        'Lista_Precos',
        ['SAP Reference', 'Generic', 'Target', ...defaultCols],
        [
          [
            'EXEMPLO001A',
            'EXEMPLO001A',
            'WOMAN',
            150.0,
            'NÃO LISTADO',
            'NÃO LISTADO',
            'NÃO LISTADO',
            'NÃO LISTADO',
          ],
        ]
      );
      return;
    }

    const activeFactories = Array.from(
      new Set([
        ...defaultCols,
        ...priceList.map((p) => p.factoryCode.toUpperCase()),
      ])
    );
    const pivotMap = new Map<
      string,
      {
        sapReference: string;
        genericRef: string;
        target: string;
        prices: Map<string, number>;
      }
    >();
    priceList.forEach((p) => {
      const sap = p.sapReference || p.skuCode;
      const existing = pivotMap.get(sap) || {
        sapReference: sap,
        genericRef: p.genericRef || p.model || sap,
        target: p.target || '',
        prices: new Map<string, number>(),
      };
      existing.prices.set(p.factoryCode.toUpperCase(), p.unitPrice);
      pivotMap.set(sap, existing);
    });

    const rows = Array.from(pivotMap.values())
      .slice(0, 120)
      .map((item) => [
        item.sapReference,
        item.genericRef,
        item.target,
        ...activeFactories.map((fc) => {
          const val = item.prices.get(fc);
          return val !== undefined ? val : 'NÃO LISTADO';
        }),
      ]);

    downloadWorkbookXlsx(
      'modelo_1_lista_precos_matriz.xlsx',
      'Lista_Precos',
      ['SAP Reference', 'Generic', 'Target', ...activeFactories],
      rows
    );
  };

  const handleDownloadTemplateSap = () => {
    const sample = sapOrders
      .filter(
        (s) =>
          costFactoryFilter === 'ALL' || s.factoryCode === costFactoryFilter
      )
      .slice(0, 60);
    downloadWorkbookXlsx(
      'modelo_2_relatorio_sap.xlsx',
      'Pedidos_SAP',
      ['PO', 'Fabrica', 'Drop', 'SKU', 'Modelo', 'Pares', 'Preco Unitario', 'Moeda'],
      sample.map((s) => [
        s.poNumber,
        s.factoryCode,
        s.drop,
        s.skuCode,
        s.model || '',
        s.pairs,
        s.unitPrice,
        s.currency,
      ])
    );
  };

  const handleDownloadTemplateFactory = () => {
    const targetSap = sapOrders
      .filter(
        (s) =>
          costFactoryFilter === 'ALL' || s.factoryCode === costFactoryFilter
      )
      .slice(0, 40);

    const rows = targetSap.map((s, idx) => {
      const listItem =
        priceListLookup.exactMap.get(
          `${s.factoryCode.toUpperCase()}::${s.drop.toUpperCase()}::${s.skuCode.toUpperCase()}`
        ) ||
        priceListLookup.byFactorySkuMap.get(
          `${s.factoryCode.toUpperCase()}::${s.skuCode.toUpperCase()}`
        );
      const basePrice = listItem ? listItem.unitPrice : s.unitPrice;
      // Cria variação realista em alguns itens para demonstrar conferência
      const factoryPrice =
        idx % 4 === 0
          ? Number((basePrice + 14).toFixed(2))
          : idx % 7 === 0
          ? Number((basePrice - 8).toFixed(2))
          : basePrice;

      return [
        s.poNumber,
        s.factoryCode,
        s.drop,
        s.skuCode,
        s.model || '',
        s.pairs,
        factoryPrice,
        s.currency,
      ];
    });

    downloadWorkbookXlsx(
      'modelo_3_relatorio_fabrica.xlsx',
      'Relatorio_Fabrica',
      ['PO', 'Fabrica', 'Drop', 'SKU', 'Modelo', 'Pares', 'Preco Fabrica', 'Moeda'],
      rows
    );
  };

  const handleExportComparisonXlsx = () => {
    if (comparisonMode === 'LIST_VS_ORDERS') {
      downloadWorkbookXlsx(
        'conferencia_lista_oficial_vs_carteira.xlsx',
        'Lista_vs_Carteira',
        [
          'PO',
          'Fabrica',
          'Drop',
          'SKU',
          'Modelo',
          'Pares',
          '1. Lista Oficial',
          '2. Carteira Pedidos',
          'Diferenca Unitaria',
          'Diagnostico',
          'Impacto Total',
          'Moeda',
        ],
        listVsOrdersComparison.filteredRows.map((r) => [
          r.poNumber,
          r.factoryCode,
          r.drop,
          r.skuCode,
          r.model,
          r.pairs,
          r.price1 !== null ? r.price1 : 'Sem cadastro',
          r.price2,
          r.diffFrom1 !== null ? r.diffFrom1 : '—',
          r.category === 'CONFORME'
            ? 'Conforme (1 = 2)'
            : r.category === 'SAP_ONLY'
            ? 'Divergente na Carteira (2 != 1)'
            : 'Sem cadastro na Lista (1)',
          r.impactTotal,
          r.currency,
        ])
      );
      return;
    }

    if (comparisonMode === 'LIST_VS_FACTORY') {
      if (!listVsFactoryComparison) return;
      downloadWorkbookXlsx(
        'conferencia_lista_oficial_vs_fabrica.xlsx',
        'Lista_vs_Fabrica',
        [
          'PO',
          'Fabrica',
          'Drop',
          'SKU',
          'Modelo',
          'Pares',
          '1. Lista Oficial',
          '3. Relatorio Fabrica',
          'Diferenca Unitaria',
          'Diagnostico',
          'Impacto Fabrica',
          'Moeda',
        ],
        listVsFactoryComparison.filteredRows.map((r) => [
          r.poNumber,
          r.factoryCode,
          r.drop,
          r.skuCode,
          r.model,
          r.pairs,
          r.price1 !== null ? r.price1 : 'Sem cadastro',
          r.price3,
          r.diffFrom1 !== null ? r.diffFrom1 : '—',
          r.category === 'CONFORME'
            ? 'Conforme (1 = 3)'
            : r.category === 'FACTORY_ONLY'
            ? 'Divergente na Fabrica (3 != 1)'
            : 'Sem cadastro na Lista (1)',
          r.impactTotal,
          r.currency,
        ])
      );
      return;
    }

    if (!threeWayComparison) return;
    downloadWorkbookXlsx(
      'analise_comparativa_precos_1_2_3.xlsx',
      'Comparativo_Precos',
      [
        'PO',
        'Fabrica',
        'Drop',
        'SKU',
        'Modelo',
        'Pares',
        '1. Lista Precos (Correta)',
        '2. Carteira / SAP',
        '3. Fabrica',
        'Dif Carteira vs Lista 1',
        'Dif Fabrica vs Lista 1',
        'Diagnostico',
        'Impacto Fabrica',
        'Moeda',
      ],
      threeWayComparison.filteredRows.map((r) => [
        r.poNumber,
        r.factoryCode,
        r.drop,
        r.skuCode,
        r.model,
        r.pairs,
        r.price1 !== null ? r.price1 : 'Sem cadastro',
        r.price2 !== null ? r.price2 : 'Sem Carteira/SAP',
        r.price3,
        r.sapDiffFrom1 !== null ? r.sapDiffFrom1 : '—',
        r.factoryDiffFrom1 !== null ? r.factoryDiffFrom1 : '—',
        r.category === 'CONFORME'
          ? 'Conforme (1 = 2 = 3)'
          : r.category === 'SAP_ONLY'
          ? 'Somente Carteira/SAP (2) diferente'
          : r.category === 'FACTORY_ONLY'
          ? 'Somente Fabrica (3) diferente'
          : r.category === 'BOTH_DIFF'
          ? 'Carteira (2) e Fabrica (3) diferentes'
          : r.category === 'MISSING_LIST_1'
          ? 'Sem cadastro na Lista (1)'
          : 'Nao encontrado na Carteira (2)',
        r.impactFactoryBrl,
        r.currency,
      ])
    );
  };

  // =====================================================
  // RENDER: 1 - PRODUÇÃO
  // =====================================================
  if (subTab === 'producao') {
    return <ProductionReportsPanel />;
  }

  // =====================================================
  // SUB-TELA 2: LOGÍSTICA
  // =====================================================
  if (subTab === 'logistica') {
    return (
      <div className="space-y-6">
        <section className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 flex-1 min-w-[260px]">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Modal de Transporte
                </label>
                <select
                  value={logModalFilter}
                  onChange={(e) =>
                    setLogModalFilter(
                      e.target.value as 'ALL' | TransportModalType
                    )
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-800"
                >
                  <option value="ALL">Todos os Modais</option>
                  <option value="Marítimo">Marítimo</option>
                  <option value="Aéreo">Aéreo</option>
                  <option value="Rodoviário">Rodoviário</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Origem
                </label>
                <select
                  value={logOriginFilter}
                  onChange={(e) => setLogOriginFilter(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-800"
                >
                  <option value="ALL">Todas Origens</option>
                  {logOriginOptions.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Warehouse Destino
                </label>
                <select
                  value={logDestFilter}
                  onChange={(e) => setLogDestFilter(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-800"
                >
                  <option value="ALL">Todos os Destinos</option>
                  {logDestinationOptions.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Agente de Cargas
                </label>
                <select
                  value={logForwarderFilter}
                  onChange={(e) => setLogForwarderFilter(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-800"
                >
                  <option value="ALL">Todos Agentes</option>
                  {logForwarderOptions.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Cia Marítima / Aérea
                </label>
                <select
                  value={logCarrierFilter}
                  onChange={(e) => setLogCarrierFilter(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-800"
                >
                  <option value="ALL">Todas Cias</option>
                  {logCarrierOptions.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Etapa do Embarque
                </label>
                <select
                  value={logStatusFilter}
                  onChange={(e) =>
                    setLogStatusFilter(e.target.value as 'ALL' | ShipmentStatus)
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-800"
                >
                  <option value="ALL">Todas as Etapas</option>
                  <option value="Planejado">Planejado</option>
                  <option value="Instrução Enviada">Instrução Enviada</option>
                  <option value="Booking Confirmado">Booking Confirmado</option>
                  <option value="Em Trânsito">Em Trânsito</option>
                  <option value="No Destino">No Destino</option>
                  <option value="Entregue no CD">Entregue no CD</option>
                </select>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {hasLogFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setLogModalFilter('ALL');
                    setLogOriginFilter('ALL');
                    setLogDestFilter('ALL');
                    setLogForwarderFilter('ALL');
                    setLogCarrierFilter('ALL');
                    setLogStatusFilter('ALL');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Limpar Filtros</span>
                </button>
              )}
              {canExportFreight && (
                <button
                  type="button"
                  onClick={handleExportFreightReport}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Exportar CSV Logística</span>
                </button>
              )}
            </div>
          </div>
        </section>

        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Quantidade de Embarques</span>
              <Ship className="w-4 h-4 text-blue-600" />
            </div>
            <div className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {logisticsSummary.shipmentsCount.toLocaleString('pt-BR')}
            </div>
            <div className="text-xs text-slate-500 font-mono tabular-nums">
              {logisticsSummary.deliveredCount} entregue(s) ·{' '}
              {logisticsSummary.quotingCount} em cotação
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Quantidade de Pares</span>
              <Package className="w-4 h-4 text-indigo-600" />
            </div>
            <div className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {logisticsSummary.totalPairs.toLocaleString('pt-BR')}
            </div>
            <div className="text-xs text-slate-500 font-mono tabular-nums">
              {logisticsSummary.totalCubage.toFixed(1)} m³ · média{' '}
              {logisticsSummary.avgCubagePerShipment} m³/emb.
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Transit Time Médio</span>
              <Clock className="w-4 h-4 text-sky-600" />
            </div>
            <div className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {logisticsSummary.transitCount > 0
                ? `${logisticsSummary.avgTransitDays} dias`
                : '—'}
            </div>
            <div className="text-xs text-slate-500 font-mono tabular-nums">
              ETD → ETA em {logisticsSummary.transitCount} embarque(s)
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Custo Médio / Par (USD)</span>
              <TrendingUp className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {formatCurrency(logisticsSummary.avgCppUsd, 'USD')}
            </div>
            <div className="text-xs text-slate-500 font-mono tabular-nums">
              Frete Total {formatCurrency(logisticsSummary.aggregateFreightUsd, 'USD')} ·{' '}
              {logisticsSummary.quotedBookingsCount} emb.
            </div>
          </div>
        </section>

        {/* Linha 1 de Gráficos: Pares por Fábrica (cores por Status) + Total de Pares por Status */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Gráfico 1: Soma de pares por fábrica com cores por status de embarque */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Soma de Pares por Fábrica (por Status de Embarque)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Distribuição do volume alocado por fabricante detalhado pela etapa logística
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-slate-600">
              {SHIPMENT_STATUS_ORDER.map((st) => (
                <span key={st} className="inline-flex items-center gap-1.5">
                  <span
                    className={`w-2.5 h-2.5 rounded-sm ${SHIPMENT_STATUS_META[st].dotClass}`}
                  />
                  <span>{st}</span>
                </span>
              ))}
            </div>

            {logisticsCharts.factoryRows.every((r) => r.total === 0) ? (
              <div className="py-10 text-center text-xs text-slate-500">
                Sem pares alocados para os filtros selecionados.
              </div>
            ) : (
              <div className="pl-14 pr-2 pt-4">
                <div className="relative h-56 border-b border-l border-slate-200">
                  {[1, 0.75, 0.5, 0.25, 0].map((ratio) => {
                    const tickVal = Math.round(
                      logisticsCharts.factoryYMax * ratio
                    );
                    return (
                      <div
                        key={ratio}
                        className="absolute left-0 right-0 flex items-center pointer-events-none"
                        style={{ bottom: `${ratio * 100}%` }}
                      >
                        <span className="-ml-14 w-12 pr-2 text-right text-[10px] font-mono tabular-nums text-slate-400">
                          {tickVal.toLocaleString('pt-BR')}
                        </span>
                        {ratio > 0 && (
                          <div className="w-full border-t border-dashed border-slate-200" />
                        )}
                      </div>
                    );
                  })}

                  <div className="relative z-10 h-full flex items-end justify-around gap-3 px-3">
                    {logisticsCharts.factoryRows.map((row) => {
                      const heightPct = Math.min(
                        100,
                        (row.total / logisticsCharts.factoryYMax) * 100
                      );
                      const tooltip = `${row.factoryCode}: ${row.total.toLocaleString(
                        'pt-BR'
                      )} pares\n${row.segments
                        .map(
                          (s) =>
                            `• ${s.status}: ${s.pairs.toLocaleString('pt-BR')}p`
                        )
                        .join('\n')}`;

                      return (
                        <div
                          key={row.factoryCode}
                          title={tooltip}
                          className="flex-1 max-w-[90px] h-full flex flex-col items-center justify-end"
                        >
                          <span className="mb-1 text-[11px] font-mono tabular-nums font-semibold text-slate-800">
                            {row.total.toLocaleString('pt-BR')}
                          </span>
                          <div
                            className="w-full max-w-[54px] rounded-t overflow-hidden flex flex-col justify-end border border-slate-300/70"
                            style={{
                              height: `${Math.max(
                                row.total > 0 ? 4 : 0,
                                heightPct
                              )}%`,
                            }}
                          >
                            {row.segments.map((seg) => (
                              <div
                                key={seg.status}
                                title={`${row.factoryCode} · ${seg.status}: ${seg.pairs.toLocaleString(
                                  'pt-BR'
                                )} pares`}
                                className={`w-full ${seg.meta.bgClass} border-b border-white/25 last:border-b-0`}
                                style={{ height: `${seg.pct}%` }}
                              />
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
                <div className="flex justify-around gap-3 px-3 pt-2">
                  {logisticsCharts.factoryRows.map((row) => (
                    <div
                      key={row.factoryCode}
                      className="flex-1 max-w-[90px] text-center text-[11px] font-semibold text-slate-700 truncate"
                    >
                      {row.factoryCode}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Gráfico 2: Colunas com total de pares por status de embarque */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Total de Pares por Status de Embarque
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Volume alocado e quantidade de embarques por etapa nos filtros aplicados
              </p>
            </div>

            {logisticsCharts.totalFilteredPairs === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                Sem embarques com pares para os filtros selecionados.
              </div>
            ) : (
              <div className="pl-14 pr-2 pt-4">
                <div className="relative h-56 border-b border-l border-slate-200">
                  {[1, 0.75, 0.5, 0.25, 0].map((ratio) => {
                    const tickVal = Math.round(
                      logisticsCharts.statusYMax * ratio
                    );
                    return (
                      <div
                        key={ratio}
                        className="absolute left-0 right-0 flex items-center pointer-events-none"
                        style={{ bottom: `${ratio * 100}%` }}
                      >
                        <span className="-ml-14 w-12 pr-2 text-right text-[10px] font-mono tabular-nums text-slate-400">
                          {tickVal.toLocaleString('pt-BR')}
                        </span>
                        {ratio > 0 && (
                          <div className="w-full border-t border-dashed border-slate-200" />
                        )}
                      </div>
                    );
                  })}

                  <div className="relative z-10 h-full flex items-end justify-around gap-2 px-2">
                    {logisticsCharts.statusRows.map((row) => {
                      const heightPct = Math.min(
                        100,
                        (row.pairs / logisticsCharts.statusYMax) * 100
                      );
                      return (
                        <div
                          key={row.status}
                          title={`${row.status}: ${row.pairs.toLocaleString(
                            'pt-BR'
                          )} pares (${row.shipments} embarque(s) · ${row.pct}%)`}
                          className="flex-1 max-w-[88px] h-full flex flex-col items-center justify-end"
                        >
                          <span className="mb-1 text-[11px] font-mono tabular-nums font-semibold text-slate-800">
                            {row.pairs.toLocaleString('pt-BR')}
                          </span>
                          <div
                            className={`w-full max-w-[48px] rounded-t ${row.meta.bgClass} transition-all duration-300`}
                            style={{
                              height: `${Math.max(
                                row.pairs > 0 ? 4 : 0,
                                heightPct
                              )}%`,
                            }}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
                <div className="flex justify-around gap-2 px-2 pt-2">
                  {logisticsCharts.statusRows.map((row) => (
                    <div
                      key={row.status}
                      className="flex-1 max-w-[88px] text-center"
                    >
                      <div className="text-[11px] font-semibold text-slate-800 leading-tight">
                        {row.meta.shortLabel}
                      </div>
                      <div className="text-[10px] font-mono tabular-nums text-slate-500 mt-0.5">
                        {row.shipments} emb. · {row.pct}%
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Linha 2 de Gráficos: Donut Status Geral (+ Faltam Instruir) + Média Aproveitamento Container x Destino */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Gráfico 3: Donut Status de Embarque (Geral) incluindo pares que faltam instruir */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Status de Embarque Geral (incluindo Pares a Instruir)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Visão completa da carteira: pares ainda sem embarque/instrução e pares distribuídos por status
                </p>
              </div>
              <div className="text-right text-xs font-mono tabular-nums">
                <div className="font-semibold text-amber-700">
                  {logisticsCharts.totalPendingInstructionPairs.toLocaleString(
                    'pt-BR'
                  )}{' '}
                  pares faltam instruir
                </div>
                <div className="text-[11px] text-slate-500">
                  Sem embarque + Planejado pendente
                </div>
              </div>
            </div>

            <SvgDonutChart
              slices={logisticsCharts.generalStatusSlices}
              centerValue={logisticsCharts.generalDonutDenom.toLocaleString(
                'pt-BR'
              )}
              centerLabel="Pares Totais"
              unitSuffix="p"
            />
          </div>

          {/* Gráfico 4: Colunas Média de Aproveitamento de Container x Destino (Somente Marítimo) */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Média de Aproveitamento de Container × Destino (Marítimo)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Exclusivo para embarques marítimos (20ST = 25 m³ · 40HC = 66 m³) — Aéreo 100% sem cubagem base · Rodoviário desconsiderado
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
                  ≥85%
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" />
                  60–84%
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-red-500" />
                  &lt;60%
                </span>
              </div>
            </div>

            {logisticsCharts.utilizationByDest.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500 px-4">
                O percentual de aproveitamento de container é exibido somente para embarques marítimos (Aéreo = 100% sem cubagem base; Rodoviário desconsiderado).
              </div>
            ) : (
              <div className="pl-11 pr-2 pt-4">
                <div className="relative h-56 border-b border-l border-slate-200">
                  {[1, 0.75, 0.5, 0.25, 0].map((ratio) => {
                    const tickVal = Math.round(
                      logisticsCharts.utilYMax * ratio
                    );
                    return (
                      <div
                        key={ratio}
                        className="absolute left-0 right-0 flex items-center pointer-events-none"
                        style={{ bottom: `${ratio * 100}%` }}
                      >
                        <span className="-ml-11 w-9 pr-1.5 text-right text-[10px] font-mono tabular-nums text-slate-400">
                          {tickVal}%
                        </span>
                        {ratio > 0 && (
                          <div className="w-full border-t border-dashed border-slate-200" />
                        )}
                      </div>
                    );
                  })}

                  <div className="relative z-10 h-full flex items-end justify-around gap-2 px-2">
                    {logisticsCharts.utilizationByDest.map((d) => {
                      const heightPct = Math.min(
                        100,
                        (d.avgPct / logisticsCharts.utilYMax) * 100
                      );
                      const barColor =
                        d.avgPct >= 85
                          ? 'bg-emerald-500'
                          : d.avgPct >= 60
                          ? 'bg-amber-500'
                          : 'bg-red-500';
                      const labelColor =
                        d.avgPct >= 85
                          ? 'text-emerald-700'
                          : d.avgPct >= 60
                          ? 'text-amber-700'
                          : 'text-red-600';

                      return (
                        <div
                          key={d.destination}
                          title={`${d.destination}: ${d.avgPct}% de aproveitamento médio (${d.totalCubage.toFixed(1)} m³ / ${d.totalCapacity} m³ em ${d.shipmentsCount} emb.)`}
                          className="flex-1 max-w-[76px] h-full flex flex-col items-center justify-end"
                        >
                          <span
                            className={`mb-1 text-[11px] font-mono tabular-nums font-semibold ${labelColor}`}
                          >
                            {d.avgPct}%
                          </span>
                          <div
                            className={`w-full max-w-[40px] rounded-t ${barColor} transition-all duration-300`}
                            style={{
                              height: `${Math.max(
                                d.avgPct > 0 ? 4 : 0,
                                heightPct
                              )}%`,
                            }}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
                <div className="flex justify-around gap-2 px-2 pt-2">
                  {logisticsCharts.utilizationByDest.map((d) => (
                    <div
                      key={d.destination}
                      className="flex-1 max-w-[76px] text-center"
                    >
                      <div className="text-[11px] font-semibold text-slate-800 truncate">
                        {d.destination}
                      </div>
                      <div className="text-[10px] font-mono tabular-nums text-slate-500">
                        {d.shipmentsCount} emb.
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Linha 3 de Gráficos: 3 Donuts (Equipamentos 20ST/40HC, Embarques por Origem, Pares por Modal) */}
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Gráfico 5: Donut Soma de Equipamentos (20ST / 40HC) */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Soma de Equipamentos (20ST / 40HC)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Quantidade total de unidades por tipo de equipamento
              </p>
            </div>
            <SvgDonutChart
              slices={logisticsCharts.equipmentSlices}
              centerValue={logisticsCharts.totalEquipments.toLocaleString(
                'pt-BR'
              )}
              centerLabel="Equipamentos"
              unitSuffix="un"
            />
          </div>

          {/* Gráfico 6: Donut Quantidade de Embarques (e %) por Origem */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Embarques por Origem (%)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Participação de embarques por porto/terminal de origem
              </p>
            </div>
            <SvgDonutChart
              slices={logisticsCharts.originSlices}
              centerValue={logisticsCharts.totalShipmentsForOrigin.toLocaleString(
                'pt-BR'
              )}
              centerLabel="Embarques"
              unitSuffix="emb."
            />
          </div>

          {/* Gráfico 7: Donut Pares por Modal de Embarque */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Pares por Modal de Embarque
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Volume alocado dividido entre Marítimo, Aéreo e Rodoviário
              </p>
            </div>
            <SvgDonutChart
              slices={logisticsCharts.modalSlices}
              centerValue={logisticsCharts.totalModalPairs.toLocaleString(
                'pt-BR'
              )}
              centerLabel="Pares"
              unitSuffix="p"
            />
          </div>
        </section>

        {/* Linha 4 de Gráficos: Colunas de Custo / Par de Frete por Destino (USD) */}
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Custo / Par de Frete por Destino (USD)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Comparativo em colunas ordenado do destino mais caro ao mais barato (valores exclusivamente em USD)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-rose-500" />
                Acima da média (&gt;10%)
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-blue-600" />
                Na faixa média
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
                Abaixo da média (&lt;-10%)
              </span>
              {freightCostAnalysis.avgCppUsd > 0 && (
                <span className="font-mono font-semibold text-slate-800 pl-2 border-l border-slate-200">
                  Média geral: {formatCurrency(freightCostAnalysis.avgCppUsd, 'USD')}/par
                </span>
              )}
            </div>
          </div>

          {logisticsCharts.costPerPairByDest.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Nenhum embarque com frete em USD lançado para os filtros selecionados.
            </div>
          ) : (
            <div className="pl-16 pr-2 pt-4">
              <div className="relative h-60 border-b border-l border-slate-200">
                {[1, 0.75, 0.5, 0.25, 0].map((ratio) => {
                  const tickVal = logisticsCharts.destCostYMax * ratio;
                  return (
                    <div
                      key={ratio}
                      className="absolute left-0 right-0 flex items-center pointer-events-none"
                      style={{ bottom: `${ratio * 100}%` }}
                    >
                      <span className="-ml-16 w-14 pr-2 text-right text-[10px] font-mono tabular-nums text-slate-400">
                        ${tickVal.toFixed(2)}
                      </span>
                      {ratio > 0 && (
                        <div className="w-full border-t border-dashed border-slate-200" />
                      )}
                    </div>
                  );
                })}

                {/* Linha horizontal de referência da média geral */}
                {freightCostAnalysis.avgCppUsd > 0 &&
                  freightCostAnalysis.avgCppUsd <= logisticsCharts.destCostYMax && (
                    <div
                      className="absolute left-0 right-0 border-t-2 border-dashed border-slate-400/70 pointer-events-none z-0"
                      style={{
                        bottom: `${Math.min(
                          100,
                          (freightCostAnalysis.avgCppUsd /
                            logisticsCharts.destCostYMax) *
                            100
                        )}%`,
                      }}
                    />
                  )}

                <div className="relative z-10 h-full flex items-end justify-around gap-3 px-3">
                  {logisticsCharts.costPerPairByDest.map((d) => {
                    const heightPct = Math.min(
                      100,
                      (d.avgCppUsd / logisticsCharts.destCostYMax) * 100
                    );
                    const deltaRatio =
                      freightCostAnalysis.avgCppUsd > 0
                        ? (d.avgCppUsd - freightCostAnalysis.avgCppUsd) /
                          freightCostAnalysis.avgCppUsd
                        : 0;
                    const barColor =
                      deltaRatio > 0.1
                        ? 'bg-rose-500'
                        : deltaRatio < -0.1
                        ? 'bg-emerald-500'
                        : 'bg-blue-600';
                    const valueColor =
                      deltaRatio > 0.1
                        ? 'text-rose-700'
                        : deltaRatio < -0.1
                        ? 'text-emerald-700'
                        : 'text-blue-700';

                    return (
                      <div
                        key={d.destination}
                        title={`${d.destination} (${d.city}): ${formatCurrency(
                          d.avgCppUsd,
                          'USD'
                        )}/par · Total ${formatCurrency(
                          d.freightUsd,
                          'USD'
                        )} em ${d.quotedPairs.toLocaleString('pt-BR')} pares (${
                          d.shipmentsCount
                        } emb.)`}
                        className="flex-1 max-w-[110px] h-full flex flex-col items-center justify-end"
                      >
                        <span
                          className={`mb-1 text-[11px] font-mono tabular-nums font-semibold ${valueColor}`}
                        >
                          {formatCurrency(d.avgCppUsd, 'USD')}
                        </span>
                        <div
                          className={`w-full max-w-[54px] rounded-t ${barColor} transition-all duration-300`}
                          style={{
                            height: `${Math.max(
                              d.avgCppUsd > 0 ? 4 : 0,
                              heightPct
                            )}%`,
                          }}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
              <div className="flex justify-around gap-3 px-3 pt-2">
                {logisticsCharts.costPerPairByDest.map((d) => (
                  <div
                    key={d.destination}
                    className="flex-1 max-w-[110px] text-center"
                  >
                    <div className="text-[11px] font-semibold text-slate-800 truncate">
                      {d.destination}
                    </div>
                    <div className="text-[10px] font-mono tabular-nums text-slate-500 truncate">
                      {d.shipmentsCount} emb. ·{' '}
                      {d.quotedPairs.toLocaleString('pt-BR')}p
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Análise Detalhada de Custo Médio / Par em USD (Geral, Origem & Destino, Agente de Cargas, Cia) */}
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-slate-900">
                  Análise de Custo Médio / Par (Frete Internacional em USD)
                </h2>
                <span className="px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-[11px] font-mono font-medium text-blue-700">
                  {freightCostAnalysis.quotedShipments} de{' '}
                  {freightCostAnalysis.totalShipments} embarque(s) com frete USD
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Compare o custo médio por par em USD geral, por rota (Origem → Destino), por agente de cargas ou por companhia marítima/aérea
              </p>
            </div>

            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg overflow-x-auto">
              {(
                [
                  { id: 'geral', label: 'Geral' },
                  { id: 'rota', label: 'Origem & Destino' },
                  { id: 'agente', label: 'Agente de Cargas' },
                  { id: 'cia', label: 'Cia Marítima / Aérea' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCostAnalysisDimension(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    costAnalysisDimension === tab.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="p-6 space-y-5">
            {freightCostAnalysis.quotedShipments === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                Nenhum embarque nos filtros aplicados possui frete internacional lançado. Abra um embarque para informar o valor do frete em USD.
              </div>
            ) : costAnalysisDimension === 'geral' ? (
              <div className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-1">
                    <div className="text-[11px] font-medium text-slate-500">
                      Custo Médio / Par (USD)
                    </div>
                    <div className="text-xl font-bold font-mono tabular-nums text-blue-700">
                      {formatCurrency(freightCostAnalysis.avgCppUsd, 'USD')}
                    </div>
                    <div className="text-xs font-mono tabular-nums text-slate-600">
                      {freightCostAnalysis.totalQuotedPairs.toLocaleString(
                        'pt-BR'
                      )}{' '}
                      pares com frete lançado
                    </div>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-1">
                    <div className="text-[11px] font-medium text-slate-500">
                      Frete Internacional Total (USD)
                    </div>
                    <div className="text-xl font-bold font-mono tabular-nums text-slate-900">
                      {formatCurrency(
                        freightCostAnalysis.totalFreightUsd,
                        'USD'
                      )}
                    </div>
                    <div className="text-xs font-mono tabular-nums text-slate-600">
                      {freightCostAnalysis.quotedShipments} embarque(s)
                      consolidados
                    </div>
                  </div>

                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-4 space-y-1">
                    <div className="text-[11px] font-medium text-emerald-800">
                      Menor Custo / Par (USD)
                    </div>
                    <div className="text-xl font-bold font-mono tabular-nums text-emerald-700">
                      {freightCostAnalysis.lowestRow
                        ? formatCurrency(
                            freightCostAnalysis.lowestRow.cppUsd,
                            'USD'
                          )
                        : '—'}
                    </div>
                    <div className="text-xs font-mono text-emerald-800 truncate">
                      {freightCostAnalysis.lowestRow
                        ? `${freightCostAnalysis.lowestRow.shipment.vejaReference} (${freightCostAnalysis.lowestRow.shipment.originCode}→${freightCostAnalysis.lowestRow.shipment.destinationFacility})`
                        : '—'}
                    </div>
                  </div>

                  <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-4 space-y-1">
                    <div className="text-[11px] font-medium text-amber-800">
                      Maior Custo / Par (USD)
                    </div>
                    <div className="text-xl font-bold font-mono tabular-nums text-amber-700">
                      {freightCostAnalysis.highestRow
                        ? formatCurrency(
                            freightCostAnalysis.highestRow.cppUsd,
                            'USD'
                          )
                        : '—'}
                    </div>
                    <div className="text-xs font-mono text-amber-800 truncate">
                      {freightCostAnalysis.highestRow
                        ? `${freightCostAnalysis.highestRow.shipment.vejaReference} (${freightCostAnalysis.highestRow.shipment.originCode}→${freightCostAnalysis.highestRow.shipment.destinationFacility})`
                        : '—'}
                    </div>
                  </div>
                </div>

                {/* Quebra por Modal + Comparativo por Embarque */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                  <div className="border border-slate-200 rounded-lg p-4 space-y-3">
                    <h3 className="text-xs font-semibold text-slate-800 uppercase tracking-wide">
                      Custo Médio / Par por Modal (USD)
                    </h3>
                    <div className="space-y-3">
                      {freightCostAnalysis.byModal.map((m) => {
                        const maxModalCpp = Math.max(
                          ...freightCostAnalysis.byModal.map(
                            (x) => x.avgCppUsd
                          ),
                          1
                        );
                        const barW = Math.min(
                          100,
                          (m.avgCppUsd / maxModalCpp) * 100
                        );
                        return (
                          <div key={m.modal} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-slate-800">
                                {m.modal}{' '}
                                <span className="font-normal text-slate-500">
                                  ({m.shipmentsCount} emb. ·{' '}
                                  {m.pairs.toLocaleString('pt-BR')}p)
                                </span>
                              </span>
                              <span className="font-mono tabular-nums font-semibold text-blue-700">
                                {formatCurrency(m.avgCppUsd, 'USD')}/par
                              </span>
                            </div>
                            <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-blue-600"
                                style={{ width: `${barW}%` }}
                              />
                            </div>
                            <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-500">
                              <span>
                                Frete Total:{' '}
                                {formatCurrency(m.totalUsd, 'USD')}
                              </span>
                              <span>
                                {formatCurrency(m.avgCppUsd, 'USD')}/par
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="lg:col-span-2 border border-slate-200 rounded-lg overflow-hidden">
                    <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-800">
                        Comparativo por Embarque (do maior ao menor custo / par)
                      </span>
                      <span className="text-[11px] font-mono text-slate-500">
                        Média geral:{' '}
                        {formatCurrency(freightCostAnalysis.avgCppUsd, 'USD')}/par
                      </span>
                    </div>
                    <div className="overflow-x-auto max-h-72">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="sticky top-0 bg-white border-b border-slate-200 text-slate-500">
                          <tr>
                            <th className="py-2 px-3">Embarque</th>
                            <th className="py-2 px-3">Rota · Modal</th>
                            <th className="py-2 px-3">Agente / Cia</th>
                            <th className="py-2 px-3 text-right">Pares</th>
                            <th className="py-2 px-3 text-right">
                              Frete (USD)
                            </th>
                            <th className="py-2 px-3 text-right">
                              Custo / Par (USD)
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {freightCostAnalysis.quotedRowsDesc.map((r) => {
                            const diffPct =
                              freightCostAnalysis.avgCppUsd > 0
                                ? Math.round(
                                    ((r.cppUsd -
                                      freightCostAnalysis.avgCppUsd) /
                                      freightCostAnalysis.avgCppUsd) *
                                      100
                                  )
                                : 0;
                            return (
                              <tr
                                key={r.shipment.id}
                                className="hover:bg-slate-50"
                              >
                                <td className="py-2 px-3 font-mono font-semibold text-slate-900">
                                  {r.shipment.vejaReference}
                                </td>
                                <td className="py-2 px-3">
                                  <span className="font-medium text-slate-800">
                                    {r.shipment.originCode} →{' '}
                                    {r.shipment.destinationFacility}
                                  </span>
                                  <span className="text-slate-500">
                                    {' '}
                                    · {r.shipment.modalType}
                                  </span>
                                </td>
                                <td className="py-2 px-3 text-slate-600">
                                  {r.shipment.freightForwarder || 'A definir'}
                                  {r.shipment.shippingLine
                                    ? ` · ${r.shipment.shippingLine}`
                                    : ''}
                                </td>
                                <td className="py-2 px-3 text-right font-mono tabular-nums">
                                  {r.metrics.totalPairs.toLocaleString('pt-BR')}
                                </td>
                                <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                                  {formatCurrency(r.totals.totalUsd, 'USD')}
                                </td>
                                <td className="py-2 px-3 text-right font-mono tabular-nums">
                                  <span className="font-semibold text-blue-700">
                                    {formatCurrency(r.cppUsd, 'USD')}
                                  </span>
                                  <span
                                    className={`ml-1.5 text-[10px] ${
                                      diffPct > 5
                                        ? 'text-red-600'
                                        : diffPct < -5
                                        ? 'text-emerald-700'
                                        : 'text-slate-400'
                                    }`}
                                  >
                                    {diffPct > 0 ? `+${diffPct}%` : `${diffPct}%`}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            ) : costAnalysisDimension === 'rota' ? (
              <div className="space-y-5">
                {(() => {
                  const maxRouteCpp = Math.max(
                    ...freightCostAnalysis.byRoute.map((r) => r.cppUsd),
                    1
                  );
                  return (
                    <>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {freightCostAnalysis.byRoute.map((r) => (
                          <div
                            key={r.key}
                            className="border border-slate-200 rounded-lg p-3 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <div>
                                <span className="font-mono font-semibold text-slate-900">
                                  {r.label}
                                </span>
                                <span className="text-slate-500 ml-1.5">
                                  ({r.quotedShipments} emb. ·{' '}
                                  {r.pairs.toLocaleString('pt-BR')}p)
                                </span>
                              </div>
                              <div className="font-mono tabular-nums font-semibold text-blue-700">
                                {formatCurrency(r.cppUsd, 'USD')}/par
                              </div>
                            </div>
                            <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-blue-600"
                                style={{
                                  width: `${Math.min(
                                    100,
                                    (r.cppUsd / maxRouteCpp) * 100
                                  )}%`,
                                }}
                              />
                            </div>
                            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
                              <span>
                                Frete Total:{' '}
                                {formatCurrency(r.totalUsd, 'USD')}
                              </span>
                              <span
                                className={
                                  r.deltaPct > 3
                                    ? 'text-red-600 font-semibold'
                                    : r.deltaPct < -3
                                    ? 'text-emerald-700 font-semibold'
                                    : 'text-slate-500'
                                }
                              >
                                {r.deltaPct > 0
                                  ? `+${r.deltaPct}% vs média`
                                  : `${r.deltaPct}% vs média`}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="overflow-x-auto border border-slate-200 rounded-lg">
                        <table className="w-full text-left border-collapse text-xs min-w-[700px]">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                              <th className="py-2.5 px-3">Origem → Destino</th>
                              <th className="py-2.5 px-3 text-right">
                                Emb. c/ Frete
                              </th>
                              <th className="py-2.5 px-3 text-right">Pares</th>
                              <th className="py-2.5 px-3 text-right">
                                Transit Médio
                              </th>
                              <th className="py-2.5 px-3 text-right">
                                Frete Total (USD)
                              </th>
                              <th className="py-2.5 px-3 text-right">
                                Custo Médio / Par (USD)
                              </th>
                              <th className="py-2.5 px-3 text-right">
                                vs Média Geral
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {freightCostAnalysis.byRoute.map((r) => (
                              <tr key={r.key} className="hover:bg-slate-50">
                                <td className="py-2.5 px-3">
                                  <div className="font-mono font-semibold text-slate-900">
                                    {r.label}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    {r.originName} → {r.destinationCity}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                                  {r.quotedShipments}/{r.totalShipments}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium">
                                  {r.pairs.toLocaleString('pt-BR')}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                                  {r.avgTransit !== null
                                    ? `${r.avgTransit}d`
                                    : '—'}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                                  {formatCurrency(r.totalUsd, 'USD')}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-blue-700">
                                  {formatCurrency(r.cppUsd, 'USD')}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                                  <span
                                    className={
                                      r.deltaPct > 3
                                        ? 'text-red-600'
                                        : r.deltaPct < -3
                                        ? 'text-emerald-700'
                                        : 'text-slate-600'
                                    }
                                  >
                                    {r.deltaPct > 0
                                      ? `+${r.deltaPct}%`
                                      : `${r.deltaPct}%`}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  );
                })()}
              </div>
            ) : costAnalysisDimension === 'agente' ? (
              <div className="space-y-5">
                {(() => {
                  const maxFwdCpp = Math.max(
                    ...freightCostAnalysis.byForwarder.map((f) => f.cppUsd),
                    1
                  );
                  return (
                    <>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {freightCostAnalysis.byForwarder.map((f) => (
                          <div
                            key={f.forwarder}
                            className="border border-slate-200 rounded-lg p-3 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <div>
                                <span className="font-semibold text-slate-900">
                                  {f.forwarder}
                                </span>
                                <span className="text-slate-500 ml-1.5">
                                  ({f.quotedShipments} emb. ·{' '}
                                  {f.pairs.toLocaleString('pt-BR')}p)
                                </span>
                              </div>
                              <div className="font-mono tabular-nums font-semibold text-blue-700">
                                {formatCurrency(f.cppUsd, 'USD')}/par
                              </div>
                            </div>
                            <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-indigo-600"
                                style={{
                                  width: `${Math.min(
                                    100,
                                    (f.cppUsd / maxFwdCpp) * 100
                                  )}%`,
                                }}
                              />
                            </div>
                            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
                              <span>
                                Frete Total:{' '}
                                {formatCurrency(f.totalUsd, 'USD')}
                              </span>
                              <span
                                className={
                                  f.deltaPct > 3
                                    ? 'text-red-600 font-semibold'
                                    : f.deltaPct < -3
                                    ? 'text-emerald-700 font-semibold'
                                    : 'text-slate-500'
                                }
                              >
                                {f.deltaPct > 0
                                  ? `+${f.deltaPct}% vs média`
                                  : `${f.deltaPct}% vs média`}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="overflow-x-auto border border-slate-200 rounded-lg">
                        <table className="w-full text-left border-collapse text-xs min-w-[680px]">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                              <th className="py-2.5 px-3">Agente de Cargas</th>
                              <th className="py-2.5 px-3">Modais</th>
                              <th className="py-2.5 px-3 text-right">
                                Emb. c/ Frete
                              </th>
                              <th className="py-2.5 px-3 text-right">Pares</th>
                              <th className="py-2.5 px-3 text-right">
                                Frete Total (USD)
                              </th>
                              <th className="py-2.5 px-3 text-right">
                                Custo Médio / Par (USD)
                              </th>
                              <th className="py-2.5 px-3 text-right">
                                vs Média Geral
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {freightCostAnalysis.byForwarder.map((f) => (
                              <tr
                                key={f.forwarder}
                                className="hover:bg-slate-50"
                              >
                                <td className="py-2.5 px-3 font-semibold text-slate-900">
                                  {f.forwarder}
                                </td>
                                <td className="py-2.5 px-3 text-slate-600">
                                  {f.modalsLabel}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                                  {f.quotedShipments}/{f.totalShipments}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium">
                                  {f.pairs.toLocaleString('pt-BR')}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                                  {formatCurrency(f.totalUsd, 'USD')}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-blue-700">
                                  {formatCurrency(f.cppUsd, 'USD')}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                                  <span
                                    className={
                                      f.deltaPct > 3
                                        ? 'text-red-600'
                                        : f.deltaPct < -3
                                        ? 'text-emerald-700'
                                        : 'text-slate-600'
                                    }
                                  >
                                    {f.deltaPct > 0
                                      ? `+${f.deltaPct}%`
                                      : `${f.deltaPct}%`}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  );
                })()}
              </div>
            ) : (
              <div className="space-y-5">
                {(() => {
                  const maxCarrierCpp = Math.max(
                    ...freightCostAnalysis.byCarrier.map((c) => c.cppUsd),
                    1
                  );
                  return (
                    <>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {freightCostAnalysis.byCarrier.map((c) => (
                          <div
                            key={c.carrier}
                            className="border border-slate-200 rounded-lg p-3 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <div>
                                <span className="font-semibold text-slate-900">
                                  {c.carrier}
                                </span>
                                <span className="text-slate-500 ml-1.5">
                                  ({c.quotedShipments} emb. ·{' '}
                                  {c.pairs.toLocaleString('pt-BR')}p)
                                </span>
                              </div>
                              <div className="font-mono tabular-nums font-semibold text-blue-700">
                                {formatCurrency(c.cppUsd, 'USD')}/par
                              </div>
                            </div>
                            <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-sky-600"
                                style={{
                                  width: `${Math.min(
                                    100,
                                    (c.cppUsd / maxCarrierCpp) * 100
                                  )}%`,
                                }}
                              />
                            </div>
                            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
                              <span>
                                Frete Total:{' '}
                                {formatCurrency(c.totalUsd, 'USD')}
                              </span>
                              <span
                                className={
                                  c.deltaPct > 3
                                    ? 'text-red-600 font-semibold'
                                    : c.deltaPct < -3
                                    ? 'text-emerald-700 font-semibold'
                                    : 'text-slate-500'
                                }
                              >
                                {c.deltaPct > 0
                                  ? `+${c.deltaPct}% vs média`
                                  : `${c.deltaPct}% vs média`}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="overflow-x-auto border border-slate-200 rounded-lg">
                        <table className="w-full text-left border-collapse text-xs min-w-[680px]">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                              <th className="py-2.5 px-3">
                                Cia Marítima / Aérea
                              </th>
                              <th className="py-2.5 px-3">Modais · Rotas</th>
                              <th className="py-2.5 px-3 text-right">
                                Emb. c/ Frete
                              </th>
                              <th className="py-2.5 px-3 text-right">Pares</th>
                              <th className="py-2.5 px-3 text-right">
                                Frete Total (USD)
                              </th>
                              <th className="py-2.5 px-3 text-right">
                                Custo Médio / Par (USD)
                              </th>
                              <th className="py-2.5 px-3 text-right">
                                vs Média Geral
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {freightCostAnalysis.byCarrier.map((c) => (
                              <tr key={c.carrier} className="hover:bg-slate-50">
                                <td className="py-2.5 px-3 font-semibold text-slate-900">
                                  {c.carrier}
                                </td>
                                <td className="py-2.5 px-3 text-slate-600">
                                  {c.modalsLabel} · {c.routesCount} rota(s)
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                                  {c.quotedShipments}/{c.totalShipments}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium">
                                  {c.pairs.toLocaleString('pt-BR')}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                                  {formatCurrency(c.totalUsd, 'USD')}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-blue-700">
                                  {formatCurrency(c.cppUsd, 'USD')}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                                  <span
                                    className={
                                      c.deltaPct > 3
                                        ? 'text-red-600'
                                        : c.deltaPct < -3
                                        ? 'text-emerald-700'
                                        : 'text-slate-600'
                                    }
                                  >
                                    {c.deltaPct > 0
                                      ? `+${c.deltaPct}%`
                                      : `${c.deltaPct}%`}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  );
                })()}
              </div>
            )}
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              Consolidado Logístico por Warehouse Destino
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Volume embarcado, cubagem, transit time médio e frete médio por par em USD por destino
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[760px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Warehouse Destino</th>
                  <th className="py-3 px-4 text-right">Embarques</th>
                  <th className="py-3 px-4 text-right">Pares Alocados</th>
                  <th className="py-3 px-4 text-right">Cubagem (m³)</th>
                  <th className="py-3 px-4 text-right">Transit Médio</th>
                  <th className="py-3 px-4 text-right">Frete Total (USD)</th>
                  <th className="py-3 px-4 text-right">Custo Médio / Par (USD)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {logisticsSummary.byDestination.map((d) => (
                  <tr key={d.destination} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">
                        {d.destination}
                      </div>
                      <div className="text-xs text-slate-500">{d.city}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {d.shipmentsCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                      {d.pairs.toLocaleString('pt-BR')}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {d.cubage.toFixed(1)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {d.avgTransit !== null ? `${d.avgTransit}d` : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                      {d.freightUsd > 0
                        ? formatCurrency(d.freightUsd, 'USD')
                        : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-blue-700">
                      {d.avgCppUsd > 0
                        ? formatCurrency(d.avgCppUsd, 'USD')
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              Detalhamento por Embarque ({shipmentCostRows.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Rota, agente de cargas, transit time e rateio de frete internacional em USD por par
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[1000px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Veja Ref · Booking</th>
                  <th className="py-3 px-4">Rota · Modal</th>
                  <th className="py-3 px-4">Agente · Cia</th>
                  <th className="py-3 px-4">Fábricas</th>
                  <th className="py-3 px-4 text-right">Pares · m³</th>
                  <th className="py-3 px-4 text-right">ETD → ETA (Transit)</th>
                  <th className="py-3 px-4 text-right">Frete (USD)</th>
                  <th className="py-3 px-4 text-right">Custo / Par (USD)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {shipmentCostRows.map((row) => (
                  <tr key={row.shipment.id} className="hover:bg-slate-50">
                    <td className="py-3.5 px-4">
                      <div className="font-mono font-semibold text-slate-900">
                        {row.shipment.vejaReference}
                      </div>
                      <div className="text-xs font-mono text-slate-500">
                        {row.shipment.freightBooking
                          ? `FB SAP ${row.shipment.freightBooking}`
                          : 'FB SAP a definir'}
                        {row.shipment.carrierBooking
                          ? ` · Bk ${row.shipment.carrierBooking}`
                          : ''}{' '}
                        · {row.shipment.status}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="text-slate-900 font-medium">
                        {row.shipment.originCode} →{' '}
                        {row.shipment.destinationFacility}
                      </div>
                      <div className="text-xs text-slate-500">
                        {row.shipment.modalType} · {row.metrics.equipmentLabel}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div
                        className={
                          row.shipment.freightForwarder
                            ? 'text-slate-900'
                            : 'text-amber-700 font-medium'
                        }
                      >
                        {row.shipment.freightForwarder ||
                          'A definir (Em Cotação)'}
                        {(row.shipment.shippingLine ||
                          row.shipment.carrierName) && (
                          <span className="text-slate-500 font-normal">
                            {' '}
                            ·{' '}
                            {row.shipment.shippingLine ||
                              row.shipment.carrierName}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs font-medium text-slate-700">
                      {row.metrics.vendors.join(' + ') || '—'}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-900">
                      <div>{row.metrics.totalPairs.toLocaleString('pt-BR')}p</div>
                      <div className="text-xs text-slate-500">
                        {row.metrics.totalCubage.toFixed(1)} m³
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-slate-700">
                      <div>
                        {formatDateBR(row.shipment.etdDate)} →{' '}
                        {formatDateBR(row.shipment.etaDate)}
                      </div>
                      <div className="text-slate-500">
                        {row.transitDays !== null
                          ? `${row.transitDays} dias`
                          : 'Pendente'}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-900">
                      {row.hasFreight
                        ? formatCurrency(row.totals.totalUsd, 'USD')
                        : '—'}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                      {row.hasFreight && row.metrics.totalPairs > 0 ? (
                        <span className="font-semibold text-blue-700">
                          {formatCurrency(row.cppUsd, 'USD')}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    );
  }

  // =====================================================
  // SUB-TELA 3: CUSTOS (Conferência 1 x 2 x 3)
  // =====================================================
  return (
    <div className="space-y-6">
      {/* Feedback de Upload */}
      {uploadFeedback && (
        <div
          className={`rounded-lg border px-4 py-3 flex items-center justify-between gap-3 text-sm ${
            uploadFeedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {uploadFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            )}
            <span>{uploadFeedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setUploadFeedback(null)}
            className="p-1 rounded hover:bg-black/5"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Inputs Ocultos de Upload */}
      <input
        ref={priceListInputRef}
        type="file"
        accept=".xlsx,.xls,.csv,.txt"
        onChange={handlePriceListUpload}
        className="hidden"
      />
      <input
        ref={sapInputRef}
        type="file"
        accept=".xlsx,.xls,.csv,.txt"
        onChange={handleSapReportUpload}
        className="hidden"
      />
      <input
        ref={factoryInputRef}
        type="file"
        accept=".xlsx,.xls,.csv,.txt"
        onChange={handleFactoryReportUpload}
        className="hidden"
      />

      {/* Bases Gravadas (1 & 2) + Botão Iniciar Análise do Preço de Fábrica (3) */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* 1. Lista de Preços Vigente (Gravada / Sobrescrita) */}
        <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                1 · Referência Oficial (Gravada)
              </span>
              {canEditPriceList && priceList.length > 0 && (
                <button
                  type="button"
                  onClick={resetPriceList}
                  title="Zerar lista de preços"
                  className="inline-flex items-center gap-1 text-[11px] text-red-600 hover:text-red-700 font-medium"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Zerar Lista</span>
                </button>
              )}
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Lista de Preços (SAP Ref × Fábricas)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {priceList.length === 0 ? (
                  '0 referências cadastradas (base zerada) — faça o upload da lista oficial'
                ) : (
                  <>
                    {priceList.length.toLocaleString('pt-BR')} preço(s) ativo(s) ·{' '}
                    {`DROPs: ${Array.from(
                      new Set(priceList.map((p) => p.drop))
                    )
                      .sort()
                      .join(', ')}`}
                    {' · '}
                    {priceListMeta.sourceType === 'uploaded'
                      ? `Arquivo: ${priceListMeta.lastFileName} (${formatDateTimeBR(
                          priceListMeta.lastUpdatedAt
                        )})`
                      : 'Base importada'}
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="space-y-2.5 pt-2 border-t border-slate-100">
            {canEditPriceList ? (
              <>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-500">Ao importar:</span>
                  <select
                    value={priceUploadMode}
                    onChange={(e) =>
                      setPriceUploadMode(e.target.value as 'merge' | 'replace')
                    }
                    className="px-2 py-1 border border-slate-200 rounded bg-white text-slate-700 text-xs"
                  >
                    <option value="merge">Mesclar e sobrescrever iguais</option>
                    <option value="replace">Sobrescrever toda a lista</option>
                  </select>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => priceListInputRef.current?.click()}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Lista de Preços</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadTemplatePriceList}
                    title="Baixar planilha modelo no layout padrão (.xlsx)"
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Modelo</span>
                  </button>
                </div>
                <p className="text-[11px] text-slate-400 leading-snug">
                  Layout: SAP Reference · Generic · Target · Colunas por Fábrica (NÃO LISTADO é ignorado).
                </p>
              </>
            ) : (
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 flex-1">
                  <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span>Sem permissão para alterar a Lista de Preços</span>
                </span>
                <button
                  type="button"
                  onClick={handleDownloadTemplatePriceList}
                  title="Baixar planilha modelo (.xlsx)"
                  className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Modelo</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* 2. Relatório SAP (Gravado / Sobrescrito) */}
        <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                2 · Pedidos SAP (Gravado)
              </span>
              {canRunCostAnalysis && sapOrdersMeta.sourceType === 'uploaded' && (
                <button
                  type="button"
                  onClick={resetSapReport}
                  title="Restaurar base SAP inicial"
                  className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-900"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Restaurar</span>
                </button>
              )}
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Relatório Extraído do SAP
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {sapOrders.length.toLocaleString('pt-BR')} itens de POs com preço ·{' '}
                {sapOrdersMeta.sourceType === 'uploaded'
                  ? `Arquivo: ${sapOrdersMeta.lastFileName} (${formatDateTimeBR(
                      sapOrdersMeta.lastUpdatedAt
                    )})`
                  : 'Base SAP inicial dos pedidos'}
              </p>
            </div>
          </div>

          <div className="space-y-2.5 pt-2 border-t border-slate-100">
            {canRunCostAnalysis ? (
              <>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-500">Ao importar:</span>
                  <select
                    value={sapUploadMode}
                    onChange={(e) =>
                      setSapUploadMode(e.target.value as 'merge' | 'replace')
                    }
                    className="px-2 py-1 border border-slate-200 rounded bg-white text-slate-700 text-xs"
                  >
                    <option value="merge">Mesclar e sobrescrever PO/SKU</option>
                    <option value="replace">Sobrescrever toda a base SAP</option>
                  </select>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => sapInputRef.current?.click()}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Relatório SAP</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadTemplateSap}
                    title="Baixar planilha modelo SAP (.xlsx)"
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Modelo</span>
                  </button>
                </div>
              </>
            ) : (
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 flex-1">
                  <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span>Upload SAP restrito a usuários habilitados</span>
                </span>
                <button
                  type="button"
                  onClick={handleDownloadTemplateSap}
                  title="Baixar planilha modelo SAP (.xlsx)"
                  className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Modelo</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* 3. Central de Conferência de Preços (3 Opções) */}
        <div className="bg-slate-900 text-white rounded-lg p-4 flex flex-col justify-between gap-3 border border-slate-800">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-200 bg-white/10 border border-white/15 px-2 py-0.5 rounded">
              3 · Conferência de Preços (3 Modos)
            </span>
            <div>
              <h3 className="text-sm font-semibold text-white">
                Testar e Conferir Preços
              </h3>
              <p className="text-xs text-slate-300 mt-0.5">
                Assumindo a Lista Oficial (1) como referência correta, escolha o modo de conferência:
              </p>
            </div>
          </div>

          <div className="pt-2 border-t border-white/10 space-y-1.5">
            {canRunCostAnalysis ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setComparisonMode('LIST_VS_ORDERS');
                    setDiffTypeFilter('ALL');
                    setShowOnlyDifferences(true);
                    setIsAnalysisOpen(true);
                  }}
                  className="w-full inline-flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors"
                >
                  <span>1 · Lista Oficial × Carteira de Pedidos</span>
                  <Play className="w-3.5 h-3.5 shrink-0" />
                </button>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setComparisonMode('LIST_VS_FACTORY');
                      setDiffTypeFilter('ALL');
                      setShowOnlyDifferences(true);
                      setIsAnalysisOpen(true);
                    }}
                    className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-slate-100 text-[11px] font-medium transition-colors"
                  >
                    <span>2 · Lista × CSV Fábrica</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setComparisonMode('THREE_WAY');
                      setDiffTypeFilter('ALL');
                      setShowOnlyDifferences(true);
                      setIsAnalysisOpen(true);
                    }}
                    className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-slate-100 text-[11px] font-medium transition-colors"
                  >
                    <span>3 · 3 Fontes (1×2×3)</span>
                  </button>
                </div>
              </>
            ) : (
              <div className="w-full inline-flex items-center gap-2 px-3 py-2.5 rounded-lg bg-white/10 border border-white/15 text-xs text-slate-200">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Conferência habilitada via Ajustes pelo Coordenador de Planejamento
                </span>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Filtro de Botão por Fábrica (Aplica-se à Lista de Preços Vigente e à Análise) */}
      <section className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-semibold text-slate-700">
            Filtro por Fábrica
          </span>
          {costFactoryFilter !== 'ALL' && (
            <button
              type="button"
              onClick={() => setCostFactoryFilter('ALL')}
              className="text-xs font-medium text-blue-600 hover:text-blue-700"
            >
              Mostrar todas as fábricas
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setCostFactoryFilter('ALL')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
              costFactoryFilter === 'ALL'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            Todas as Fábricas
          </button>
          {costFactoryOptions.map((f) => {
            const active = costFactoryFilter === f.code;
            return (
              <button
                key={f.code}
                type="button"
                title={f.title}
                onClick={() =>
                  setCostFactoryFilter((prev) =>
                    prev === f.code ? 'ALL' : f.code
                  )
                }
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {f.code}
              </button>
            );
          })}
        </div>
      </section>

      {/* Painel Aberto: Central de Conferência de Preços (3 Opções) */}
      {isAnalysisOpen && canRunCostAnalysis && (
        <section className="bg-white border-2 border-blue-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 bg-blue-50/60 border-b border-blue-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <FileSpreadsheet className="w-5 h-5 text-blue-700 shrink-0" />
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Conferência de Preços (Base Oficial: 1. Lista de Preços Gravada)
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Selecione entre conferir a Carteira de Pedidos (2), apenas o CSV da Fábrica (3) ou cruzar as 3 fontes simultaneamente.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsAnalysisOpen(false)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              <X className="w-3.5 h-3.5" />
              <span>Fechar painel</span>
            </button>
          </div>

          {/* Seletor dos 3 Modos de Conferência */}
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 grid grid-cols-1 md:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => {
                setComparisonMode('LIST_VS_ORDERS');
                setDiffTypeFilter('ALL');
              }}
              className={`text-left p-3.5 rounded-lg border transition-all ${
                comparisonMode === 'LIST_VS_ORDERS'
                  ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                  : 'bg-white text-slate-800 border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="text-xs font-semibold">
                1 · Lista Oficial × Carteira de Pedidos
              </div>
              <div
                className={`text-[11px] mt-1 ${
                  comparisonMode === 'LIST_VS_ORDERS'
                    ? 'text-slate-300'
                    : 'text-slate-500'
                }`}
              >
                Compara a lista gravada com todos os pedidos existentes em carteira e aponta divergências.
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setComparisonMode('LIST_VS_FACTORY');
                setDiffTypeFilter('ALL');
              }}
              className={`text-left p-3.5 rounded-lg border transition-all ${
                comparisonMode === 'LIST_VS_FACTORY'
                  ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                  : 'bg-white text-slate-800 border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="text-xs font-semibold">
                2 · Lista Oficial × Relatório da Fábrica (CSV)
              </div>
              <div
                className={`text-[11px] mt-1 ${
                  comparisonMode === 'LIST_VS_FACTORY'
                    ? 'text-slate-300'
                    : 'text-slate-500'
                }`}
              >
                Confere apenas os itens enviados no arquivo CSV/XLSX da fábrica contra a lista oficial.
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setComparisonMode('THREE_WAY');
                setDiffTypeFilter('ALL');
              }}
              className={`text-left p-3.5 rounded-lg border transition-all ${
                comparisonMode === 'THREE_WAY'
                  ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                  : 'bg-white text-slate-800 border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="text-xs font-semibold">
                3 · Comparação das 3 Fontes (1 × 2 × 3)
              </div>
              <div
                className={`text-[11px] mt-1 ${
                  comparisonMode === 'THREE_WAY'
                    ? 'text-slate-300'
                    : 'text-slate-500'
                }`}
              >
                Cruza Lista Oficial (1), Carteira / SAP (2) e Relatório da Fábrica (3) lado a lado.
              </div>
            </button>
          </div>

          {priceList.length === 0 && (
            <div className="mx-5 mt-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 flex items-center gap-3 text-xs text-amber-950">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                A <strong>Lista de Preços Oficial (1)</strong> está zerada no momento. Faça o upload da lista oficial no card acima para que as referências sejam validadas.
              </span>
            </div>
          )}

          {/* Área de Upload do Relatório da Fábrica (Obrigatória nos Modos 2 e 3) */}
          {(comparisonMode === 'LIST_VS_FACTORY' ||
            comparisonMode === 'THREE_WAY') && (
            <div className="p-5 border-b border-slate-200 bg-slate-50/60">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border border-dashed border-blue-300 bg-white rounded-lg p-4">
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-slate-900">
                    {factoryReportRows
                      ? `Arquivo carregado para análise: ${factoryFileName} (${factoryReportRows.length} linha(s))`
                      : 'Anexe o Relatório de Pedidos da Fábrica (3) para conferência'}
                  </div>
                  <p className="text-xs text-slate-500">
                    Aceita <span className="font-mono">.csv</span>,{' '}
                    <span className="font-mono">.xlsx</span> ou{' '}
                    <span className="font-mono">.xls</span> (inclusive no mesmo layout exportado na tela de Pedidos).
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleDownloadTemplateFactory}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Baixar Exemplo (.xlsx)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => factoryInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {factoryReportRows
                        ? 'Trocar Arquivo da Fábrica'
                        : 'Upload CSV / Excel da Fábrica'}
                    </span>
                  </button>
                  {factoryReportRows && (
                    <button
                      type="button"
                      onClick={() => {
                        setFactoryReportRows(null);
                        setFactoryFileName('');
                      }}
                      className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:bg-slate-50"
                    >
                      Limpar
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Barra Compartilhada de Filtros e Paginação da Conferência */}
          {(comparisonMode === 'LIST_VS_ORDERS' || Boolean(factoryReportRows)) && (
            <div className="px-5 pt-5 space-y-4">
              {/* Banner de Resultado conforme Modo */}
              {comparisonMode === 'LIST_VS_ORDERS' && (
                <>
                  {listVsOrdersComparison.totalDifferencesCount === 0 ? (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 flex items-center gap-3 text-sm text-emerald-900">
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                      <div>
                        <span className="font-semibold">
                          Nenhuma divergência encontrada!
                        </span>{' '}
                        Todos os {listVsOrdersComparison.totalAnalyzed} itens em carteira estão 100% alinhados com a Lista de Preços Oficial (1).
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-amber-950">
                      <div className="flex items-center gap-3">
                        <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                        <div>
                          <span className="font-semibold">
                            Foram encontradas{' '}
                            {listVsOrdersComparison.totalDifferencesCount}{' '}
                            divergência(s)
                          </span>{' '}
                          na Carteira de Pedidos (em{' '}
                          {listVsOrdersComparison.affectedPoCount} PO(s)) frente à Lista Oficial (1).
                        </div>
                      </div>
                      {canExportCosts && (
                        <button
                          type="button"
                          onClick={handleExportComparisonXlsx}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-xs font-semibold text-amber-900 hover:bg-amber-100/60"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Exportar Divergências (.xlsx)</span>
                        </button>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-xs text-slate-500 font-medium">
                        Itens Conferidos (Carteira)
                      </div>
                      <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                        {listVsOrdersComparison.totalAnalyzed}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {listVsOrdersComparison.conformCount} conforme(s) (1 = 2)
                      </div>
                    </div>
                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-xs text-slate-500 font-medium">
                        Preços Divergentes na Carteira
                      </div>
                      <div className="text-xl font-semibold font-mono tabular-nums text-amber-700 mt-1">
                        {listVsOrdersComparison.divergentCount}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {listVsOrdersComparison.affectedPoCount} pedido(s) impactado(s)
                      </div>
                    </div>
                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-xs text-slate-500 font-medium">
                        Sem Cadastro na Lista (1)
                      </div>
                      <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                        {listVsOrdersComparison.missingListCount}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Itens sem preço oficial gravado
                      </div>
                    </div>
                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-xs text-slate-500 font-medium">
                        Impacto Financeiro Carteira
                      </div>
                      <div
                        className={`text-xl font-semibold font-mono tabular-nums mt-1 ${
                          listVsOrdersComparison.totalImpact > 0.01
                            ? 'text-red-600'
                            : listVsOrdersComparison.totalImpact < -0.01
                            ? 'text-sky-700'
                            : 'text-slate-900'
                        }`}
                      >
                        {listVsOrdersComparison.totalImpact >= 0 ? '+' : ''}
                        {formatCurrency(listVsOrdersComparison.totalImpact, 'BRL')}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Diferença acumulada vs Lista (1)
                      </div>
                    </div>
                  </div>
                </>
              )}

              {comparisonMode === 'LIST_VS_FACTORY' && listVsFactoryComparison && (
                <>
                  {listVsFactoryComparison.totalDifferencesCount === 0 ? (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 flex items-center gap-3 text-sm text-emerald-900">
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                      <div>
                        <span className="font-semibold">
                          Nenhuma divergência encontrada no arquivo!
                        </span>{' '}
                        Todos os {listVsFactoryComparison.totalAnalyzed} itens do relatório da fábrica estão 100% alinhados com a Lista de Preços Oficial (1).
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-amber-950">
                      <div className="flex items-center gap-3">
                        <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                        <div>
                          <span className="font-semibold">
                            Foram encontradas{' '}
                            {listVsFactoryComparison.totalDifferencesCount}{' '}
                            divergência(s)
                          </span>{' '}
                          nos {listVsFactoryComparison.totalAnalyzed} itens presentes no arquivo da fábrica (comparando apenas contra a Lista Oficial 1).
                        </div>
                      </div>
                      {canExportCosts && (
                        <button
                          type="button"
                          onClick={handleExportComparisonXlsx}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-xs font-semibold text-amber-900 hover:bg-amber-100/60"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Exportar Divergências (.xlsx)</span>
                        </button>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-xs text-slate-500 font-medium">
                        Itens no Arquivo da Fábrica
                      </div>
                      <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                        {listVsFactoryComparison.totalAnalyzed}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {listVsFactoryComparison.conformCount} conforme(s) (1 = 3)
                      </div>
                    </div>
                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-xs text-slate-500 font-medium">
                        Fábrica (3) ≠ Lista Oficial (1)
                      </div>
                      <div className="text-xl font-semibold font-mono tabular-nums text-red-600 mt-1">
                        {listVsFactoryComparison.divergentCount}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {listVsFactoryComparison.affectedPoCount} pedido(s) com diferença
                      </div>
                    </div>
                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-xs text-slate-500 font-medium">
                        Sem Cadastro na Lista (1)
                      </div>
                      <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                        {listVsFactoryComparison.missingListCount}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        SKUs do arquivo não listados
                      </div>
                    </div>
                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-xs text-slate-500 font-medium">
                        Impacto Fábrica vs Lista (1)
                      </div>
                      <div
                        className={`text-xl font-semibold font-mono tabular-nums mt-1 ${
                          listVsFactoryComparison.totalImpact > 0.01
                            ? 'text-red-600'
                            : listVsFactoryComparison.totalImpact < -0.01
                            ? 'text-sky-700'
                            : 'text-slate-900'
                        }`}
                      >
                        {listVsFactoryComparison.totalImpact >= 0 ? '+' : ''}
                        {formatCurrency(
                          listVsFactoryComparison.totalImpact,
                          'BRL'
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Somente itens do arquivo
                      </div>
                    </div>
                  </div>
                </>
              )}

              {comparisonMode === 'THREE_WAY' && threeWayComparison && (
                <>
                  {threeWayComparison.totalDifferencesCount === 0 ? (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 flex items-center gap-3 text-sm text-emerald-900">
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                      <div>
                        <span className="font-semibold">
                          Nenhuma diferença encontrada!
                        </span>{' '}
                        Todos os {threeWayComparison.totalAnalyzed} itens analisados
                        estão 100% alinhados entre a Lista de Preços (1), Carteira / SAP (2) e Relatório da Fábrica (3).
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-amber-950">
                      <div className="flex items-center gap-3">
                        <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                        <div>
                          <span className="font-semibold">
                            Foram encontradas{' '}
                            {threeWayComparison.totalDifferencesCount} diferença(s)
                          </span>{' '}
                          em {threeWayComparison.totalAnalyzed} itens comparados
                          (referência correta: 1. Lista de Preços).
                        </div>
                      </div>
                      {canExportCosts && (
                        <button
                          type="button"
                          onClick={handleExportComparisonXlsx}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-xs font-semibold text-amber-900 hover:bg-amber-100/60"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Exportar Diferenças (.xlsx)</span>
                        </button>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-xs text-slate-500 font-medium">
                        Itens Analisados (3 Fontes)
                      </div>
                      <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                        {threeWayComparison.totalAnalyzed}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {threeWayComparison.conformCount} conforme(s) (1 = 2 = 3)
                      </div>
                    </div>

                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-xs text-slate-500 font-medium">
                        Carteira / SAP (2) ≠ Lista (1)
                      </div>
                      <div className="text-xl font-semibold font-mono tabular-nums text-amber-700 mt-1">
                        {threeWayComparison.sapDifferentCount}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                        Impacto Carteira:{' '}
                        {threeWayComparison.totalImpactSapBrl >= 0 ? '+' : ''}
                        {formatCurrency(threeWayComparison.totalImpactSapBrl, 'BRL')}
                      </div>
                    </div>

                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-xs text-slate-500 font-medium">
                        Fábrica (3) ≠ Lista (1)
                      </div>
                      <div className="text-xl font-semibold font-mono tabular-nums text-red-600 mt-1">
                        {threeWayComparison.factoryDifferentCount}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                        Impacto Fábrica:{' '}
                        {threeWayComparison.totalImpactFactoryBrl >= 0 ? '+' : ''}
                        {formatCurrency(
                          threeWayComparison.totalImpactFactoryBrl,
                          'BRL'
                        )}
                      </div>
                    </div>

                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="text-xs text-slate-500 font-medium">
                        Sem Vínculo (Lista 1 / Carteira 2)
                      </div>
                      <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                        {threeWayComparison.missingListCount +
                          threeWayComparison.missingSapCount}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {threeWayComparison.missingListCount} sem Lista (1) ·{' '}
                        {threeWayComparison.missingSapCount} sem Carteira (2)
                      </div>
                    </div>
                  </div>
                </>
              )}

              {/* Controles de Filtro + Busca + Paginação */}
              <div className="flex flex-wrap items-center justify-between gap-3">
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
                    Somente Diferenças (
                    {comparisonMode === 'LIST_VS_ORDERS'
                      ? listVsOrdersComparison.totalDifferencesCount
                      : comparisonMode === 'LIST_VS_FACTORY'
                      ? listVsFactoryComparison?.totalDifferencesCount || 0
                      : threeWayComparison?.totalDifferencesCount || 0}
                    )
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
                    Todos os Itens (
                    {comparisonMode === 'LIST_VS_ORDERS'
                      ? listVsOrdersComparison.totalAnalyzed
                      : comparisonMode === 'LIST_VS_FACTORY'
                      ? listVsFactoryComparison?.totalAnalyzed || 0
                      : threeWayComparison?.totalAnalyzed || 0}
                    )
                  </button>

                  {dropOptions.length > 0 && (
                    <select
                      value={analysisDropFilter}
                      onChange={(e) => setAnalysisDropFilter(e.target.value)}
                      className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
                    >
                      <option value="ALL">Todos os Drops</option>
                      {dropOptions.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  )}

                  {comparisonMode === 'THREE_WAY' && threeWayComparison && (
                    <select
                      value={diffTypeFilter}
                      onChange={(e) =>
                        setDiffTypeFilter(
                          e.target.value as 'ALL' | DiscrepancyCategory
                        )
                      }
                      className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
                    >
                      <option value="ALL">Todos os Tipos de Divergência</option>
                      <option value="FACTORY_ONLY">
                        Somente Fábrica (3) diferente ({threeWayComparison.factoryOnlyCount})
                      </option>
                      <option value="SAP_ONLY">
                        Somente Carteira (2) diferente ({threeWayComparison.sapOnlyCount})
                      </option>
                      <option value="BOTH_DIFF">
                        Carteira (2) e Fábrica (3) diferentes ({threeWayComparison.bothDiffCount})
                      </option>
                      <option value="MISSING_LIST_1">
                        Sem Lista de Preços (1) ({threeWayComparison.missingListCount})
                      </option>
                      <option value="MISSING_SAP_2">
                        Não encontrado na Carteira (2) ({threeWayComparison.missingSapCount})
                      </option>
                    </select>
                  )}

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={analysisSearch}
                      onChange={(e) => setAnalysisSearch(e.target.value)}
                      placeholder="Buscar PO, SKU, fábrica..."
                      className="pl-7 pr-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-800 w-52"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2 text-xs text-slate-600 font-mono tabular-nums">
                  <span>
                    Página {safeAnalysisPage} de {totalAnalysisPages}
                  </span>
                  <button
                    type="button"
                    disabled={safeAnalysisPage <= 1}
                    onClick={() => setAnalysisPage((p) => Math.max(1, p - 1))}
                    className="p-1.5 rounded border border-slate-200 bg-white disabled:opacity-40 hover:bg-slate-50"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={safeAnalysisPage >= totalAnalysisPages}
                    onClick={() =>
                      setAnalysisPage((p) =>
                        Math.min(totalAnalysisPages, p + 1)
                      )
                    }
                    className="p-1.5 rounded border border-slate-200 bg-white disabled:opacity-40 hover:bg-slate-50"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Tabela Modo 1: Lista Oficial (1) × Carteira de Pedidos (2) */}
          {comparisonMode === 'LIST_VS_ORDERS' && (
            <div className="p-5 pt-4">
              <div className="border border-slate-200 rounded-lg overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[860px]">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                      <th className="py-2.5 px-4">PO · Fábrica · Drop</th>
                      <th className="py-2.5 px-4">SKU · Modelo</th>
                      <th className="py-2.5 px-4 text-right">Pares</th>
                      <th className="py-2.5 px-4 text-right">
                        1. Lista Oficial (Correta)
                      </th>
                      <th className="py-2.5 px-4 text-right">
                        2. Carteira de Pedidos
                      </th>
                      <th className="py-2.5 px-4">Diagnóstico</th>
                      <th className="py-2.5 px-4 text-right">Impacto Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {paginatedOrdersCheckRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={7}
                          className="py-8 text-center text-sm text-slate-500"
                        >
                          Nenhum item encontrado para os filtros aplicados.
                        </td>
                      </tr>
                    ) : (
                      paginatedOrdersCheckRows.map((row) => (
                        <tr key={row.key} className="hover:bg-slate-50">
                          <td className="py-3 px-4">
                            <div className="font-mono font-semibold text-slate-900">
                              {row.poNumber}
                            </div>
                            <div className="text-xs text-slate-500">
                              {row.factoryCode} · {row.drop}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-mono font-medium text-slate-900">
                              {row.skuCode}
                            </div>
                            <div className="text-xs text-slate-500">
                              {row.model}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                            {row.pairs.toLocaleString('pt-BR')}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                            {row.price1 !== null
                              ? formatCurrency(row.price1, row.currency)
                              : 'Sem cadastro'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums">
                            <div
                              className={
                                row.category === 'SAP_ONLY'
                                  ? 'font-semibold text-amber-700'
                                  : 'text-slate-800'
                              }
                            >
                              {formatCurrency(row.price2, row.currency)}
                            </div>
                            {row.diffFrom1 !== null && (
                              <div
                                className={`text-[11px] ${
                                  row.category === 'SAP_ONLY'
                                    ? 'text-amber-700 font-semibold'
                                    : 'text-emerald-600'
                                }`}
                              >
                                {row.category === 'SAP_ONLY'
                                  ? `${row.diffFrom1 >= 0 ? '+' : ''}${formatCurrency(
                                      row.diffFrom1,
                                      row.currency
                                    )}`
                                  : 'Igual à Lista 1'}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            {row.category === 'CONFORME' && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                                Conforme (1 = 2)
                              </span>
                            )}
                            {row.category === 'SAP_ONLY' && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200">
                                Divergente na Carteira (2 ≠ 1)
                              </span>
                            )}
                            {row.category === 'MISSING_LIST_1' && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-700 border border-slate-300">
                                Sem Lista Oficial (1)
                              </span>
                            )}
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${
                              row.impactTotal > 0.01
                                ? 'text-red-600'
                                : row.impactTotal < -0.01
                                ? 'text-sky-700'
                                : 'text-slate-500'
                            }`}
                          >
                            {row.diffFrom1 !== null
                              ? `${row.impactTotal >= 0 ? '+' : ''}${formatCurrency(
                                  row.impactTotal,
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
            </div>
          )}

          {/* Tabela Modo 2: Lista Oficial (1) × Relatório da Fábrica (3) */}
          {comparisonMode === 'LIST_VS_FACTORY' && listVsFactoryComparison && (
            <div className="p-5 pt-4">
              <div className="border border-slate-200 rounded-lg overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[860px]">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                      <th className="py-2.5 px-4">PO · Fábrica · Drop</th>
                      <th className="py-2.5 px-4">SKU · Modelo</th>
                      <th className="py-2.5 px-4 text-right">Pares</th>
                      <th className="py-2.5 px-4 text-right">
                        1. Lista Oficial (Correta)
                      </th>
                      <th className="py-2.5 px-4 text-right">
                        3. Relatório Fábrica
                      </th>
                      <th className="py-2.5 px-4">Diagnóstico</th>
                      <th className="py-2.5 px-4 text-right">
                        Impacto Fábrica
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {paginatedFactoryCheckRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={7}
                          className="py-8 text-center text-sm text-slate-500"
                        >
                          Nenhum item encontrado para os filtros aplicados.
                        </td>
                      </tr>
                    ) : (
                      paginatedFactoryCheckRows.map((row) => (
                        <tr key={row.key} className="hover:bg-slate-50">
                          <td className="py-3 px-4">
                            <div className="font-mono font-semibold text-slate-900">
                              {row.poNumber}
                            </div>
                            <div className="text-xs text-slate-500">
                              {row.factoryCode} · {row.drop}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-mono font-medium text-slate-900">
                              {row.skuCode}
                            </div>
                            <div className="text-xs text-slate-500">
                              {row.model}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                            {row.pairs.toLocaleString('pt-BR')}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                            {row.price1 !== null
                              ? formatCurrency(row.price1, row.currency)
                              : 'Sem cadastro'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums">
                            <div
                              className={
                                row.category === 'FACTORY_ONLY'
                                  ? 'font-semibold text-red-600'
                                  : 'text-slate-800'
                              }
                            >
                              {formatCurrency(row.price3, row.currency)}
                            </div>
                            {row.diffFrom1 !== null && (
                              <div
                                className={`text-[11px] ${
                                  row.category === 'FACTORY_ONLY'
                                    ? 'text-red-600 font-semibold'
                                    : 'text-emerald-600'
                                }`}
                              >
                                {row.category === 'FACTORY_ONLY'
                                  ? `${row.diffFrom1 >= 0 ? '+' : ''}${formatCurrency(
                                      row.diffFrom1,
                                      row.currency
                                    )}`
                                  : 'Igual à Lista 1'}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            {row.category === 'CONFORME' && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                                Conforme (1 = 3)
                              </span>
                            )}
                            {row.category === 'FACTORY_ONLY' && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-red-50 text-red-700 border border-red-200">
                                Fábrica (3 ≠ 1)
                              </span>
                            )}
                            {row.category === 'MISSING_LIST_1' && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-700 border border-slate-300">
                                Sem Lista Oficial (1)
                              </span>
                            )}
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${
                              row.impactTotal > 0.01
                                ? 'text-red-600'
                                : row.impactTotal < -0.01
                                ? 'text-sky-700'
                                : 'text-slate-500'
                            }`}
                          >
                            {row.diffFrom1 !== null
                              ? `${row.impactTotal >= 0 ? '+' : ''}${formatCurrency(
                                  row.impactTotal,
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
            </div>
          )}

          {/* Tabela Modo 3: Comparativo 3 Fontes (1 × 2 × 3) */}
          {comparisonMode === 'THREE_WAY' && threeWayComparison && (
            <div className="p-5 pt-4">
              <div className="border border-slate-200 rounded-lg overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[980px]">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                      <th className="py-2.5 px-4">PO · Fábrica · Drop</th>
                      <th className="py-2.5 px-4">SKU · Modelo</th>
                      <th className="py-2.5 px-4 text-right">Pares</th>
                      <th className="py-2.5 px-4 text-right">
                        1. Lista Oficial (Correta)
                      </th>
                      <th className="py-2.5 px-4 text-right">
                        2. Carteira / SAP
                      </th>
                      <th className="py-2.5 px-4 text-right">
                        3. Relatório Fábrica
                      </th>
                      <th className="py-2.5 px-4">Quem está diferente</th>
                      <th className="py-2.5 px-4 text-right">
                        Impacto Fábrica
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {paginatedAnalysisRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={8}
                          className="py-8 text-center text-sm text-slate-500"
                        >
                          Nenhum item encontrado para os filtros aplicados.
                        </td>
                      </tr>
                    ) : (
                      paginatedAnalysisRows.map((row) => (
                        <tr key={row.key} className="hover:bg-slate-50">
                          <td className="py-3 px-4">
                            <div className="font-mono font-semibold text-slate-900">
                              {row.poNumber}
                            </div>
                            <div className="text-xs text-slate-500">
                              {row.factoryCode} · {row.drop}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-mono font-medium text-slate-900">
                              {row.skuCode}
                            </div>
                            <div className="text-xs text-slate-500">
                              {row.model}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                            {row.pairs.toLocaleString('pt-BR')}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                            {row.price1 !== null
                              ? formatCurrency(row.price1, row.currency)
                              : 'Sem cadastro'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums">
                            {row.price2 !== null ? (
                              <div>
                                <div
                                  className={
                                    row.sapDiffers
                                      ? 'font-semibold text-amber-700'
                                      : 'text-slate-800'
                                  }
                                >
                                  {formatCurrency(row.price2, row.currency)}
                                </div>
                                {row.sapDiffFrom1 !== null && (
                                  <div
                                    className={`text-[11px] ${
                                      row.sapDiffers
                                        ? 'text-amber-700 font-semibold'
                                        : 'text-emerald-600'
                                    }`}
                                  >
                                    {row.sapDiffers
                                      ? `${row.sapDiffFrom1 >= 0 ? '+' : ''}${formatCurrency(
                                          row.sapDiffFrom1,
                                          row.currency
                                        )}`
                                      : 'Igual à 1'}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400">
                                Sem Carteira (2)
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums">
                            <div>
                              <div
                                className={
                                  row.factoryDiffers
                                    ? 'font-semibold text-red-600'
                                    : 'text-slate-800'
                                }
                              >
                                {formatCurrency(row.price3, row.currency)}
                              </div>
                              {row.factoryDiffFrom1 !== null && (
                                <div
                                  className={`text-[11px] ${
                                    row.factoryDiffers
                                      ? 'text-red-600 font-semibold'
                                      : 'text-emerald-600'
                                  }`}
                                >
                                  {row.factoryDiffers
                                    ? `${
                                        row.factoryDiffFrom1 >= 0 ? '+' : ''
                                      }${formatCurrency(
                                        row.factoryDiffFrom1,
                                        row.currency
                                      )}`
                                    : 'Igual à 1'}
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            {row.category === 'CONFORME' && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                                Conforme (1 = 2 = 3)
                              </span>
                            )}
                            {row.category === 'SAP_ONLY' && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200">
                                Carteira (2) diferente
                              </span>
                            )}
                            {row.category === 'FACTORY_ONLY' && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-red-50 text-red-700 border border-red-200">
                                Fábrica (3) diferente
                              </span>
                            )}
                            {row.category === 'BOTH_DIFF' && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-purple-50 text-purple-800 border border-purple-200">
                                Carteira (2) e Fábrica (3) diferentes
                              </span>
                            )}
                            {row.category === 'MISSING_LIST_1' && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-700 border border-slate-300">
                                Sem Lista (1)
                              </span>
                            )}
                            {row.category === 'MISSING_SAP_2' && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-sky-50 text-sky-800 border border-sky-200">
                                Sem Carteira (2)
                                {row.factoryDiffers ? ' · Fábrica (3) ≠ 1' : ''}
                              </span>
                            )}
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${
                              row.impactFactoryBrl > 0.01
                                ? 'text-red-600'
                                : row.impactFactoryBrl < -0.01
                                ? 'text-sky-700'
                                : 'text-slate-500'
                            }`}
                          >
                            {row.factoryDiffFrom1 !== null
                              ? `${
                                  row.impactFactoryBrl >= 0 ? '+' : ''
                                }${formatCurrency(row.impactFactoryBrl, row.currency)}`
                              : '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Consulta na Lista de Preços Vigente (Buscar SAP Reference, Generic, Target e Fábrica) */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Lista de Preços Vigente ({filteredPriceList.length.toLocaleString('pt-BR')} referências)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Referências cadastradas por fábrica (SAP Reference com gênero/tamanho infantil, Generic e Target)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={priceListSearch}
                onChange={(e) => setPriceListSearch(e.target.value)}
                placeholder="Buscar SAP Ref, Generic, Target ou fábrica..."
                className="pl-8 pr-3 py-1.5 text-sm border border-slate-200 rounded-lg bg-white text-slate-800 w-72"
              />
            </div>

            {dropOptions.length > 0 && (
              <select
                value={priceListDropFilter}
                onChange={(e) => setPriceListDropFilter(e.target.value)}
                className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg bg-white text-slate-800"
              >
                <option value="ALL">Todos os Drops</option>
                {dropOptions.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            )}

            <div className="flex items-center gap-1.5 text-xs text-slate-600 font-mono tabular-nums ml-2">
              <span>
                Pág. {safePriceListPage}/{totalPriceListPages}
              </span>
              <button
                type="button"
                disabled={safePriceListPage <= 1}
                onClick={() => setPriceListPage((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded border border-slate-200 bg-white disabled:opacity-40 hover:bg-slate-50"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={safePriceListPage >= totalPriceListPages}
                onClick={() =>
                  setPriceListPage((p) => Math.min(totalPriceListPages, p + 1))
                }
                className="p-1.5 rounded border border-slate-200 bg-white disabled:opacity-40 hover:bg-slate-50"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[780px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4">Fábrica</th>
                <th className="py-2.5 px-4">SAP Reference</th>
                <th className="py-2.5 px-4">Referência Genérica</th>
                <th className="py-2.5 px-4">Target (Gênero)</th>
                <th className="py-2.5 px-4">Drop</th>
                <th className="py-2.5 px-4 text-right">Preço Vigente (1)</th>
                <th className="py-2.5 px-4">Origem / Gravação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {paginatedPriceList.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="py-10 text-center text-sm text-slate-500"
                  >
                    {priceList.length === 0
                      ? 'Lista de preços zerada. Utilize o botão "Upload Lista de Preços" acima para importar a planilha oficial (.csv ou .xlsx).'
                      : 'Nenhuma referência encontrada na lista de preços vigente para os filtros selecionados.'}
                  </td>
                </tr>
              ) : (
                paginatedPriceList.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-semibold text-slate-900">
                      {item.factoryCode}
                    </td>
                    <td className="py-2.5 px-4 font-mono font-medium text-slate-900">
                      {item.sapReference || item.skuCode}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-700">
                      {item.genericRef || item.model || '—'}
                    </td>
                    <td className="py-2.5 px-4 text-xs font-medium text-slate-700">
                      {item.target || '—'}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-500">
                      {item.drop}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                      {formatCurrency(item.unitPrice, item.currency)}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-500">
                      {item.sourceFileName || 'Tabela Oficial'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Modal de Seleção de DROPs válidos ao importar Lista de Preços */}
      {pendingPriceUpload && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="price-drop-modal-title"
        >
          <div className="bg-white border border-slate-200 rounded-lg shadow-xl max-w-xl w-full overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
              <div>
                <h3
                  id="price-drop-modal-title"
                  className="text-base font-semibold text-slate-900"
                >
                  Quais DROPs devem considerar esta Lista de Preços?
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  {pendingPriceUpload.fileName} ·{' '}
                  <span className="font-mono tabular-nums font-medium text-slate-700">
                    {pendingPriceUpload.entries.length}
                  </span>{' '}
                  preço(s) em{' '}
                  {pendingPriceUpload.detectedFactories.join(', ')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPendingPriceUpload(null);
                  setSelectedUploadDrops([]);
                }}
                className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                title="Cancelar importação"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700">
                    Marque os DROPs de validade (D01 até D13)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedUploadDrops([...AVAILABLE_PRICE_DROPS])
                      }
                      className="text-xs font-medium text-blue-600 hover:text-blue-700"
                    >
                      Selecionar todos (D01–D13)
                    </button>
                    {selectedUploadDrops.length > 0 && (
                      <>
                        <span className="text-slate-300">·</span>
                        <button
                          type="button"
                          onClick={() => setSelectedUploadDrops([])}
                          className="text-xs font-medium text-slate-500 hover:text-slate-800"
                        >
                          Limpar
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
                  {AVAILABLE_PRICE_DROPS.map((drop) => {
                    const active = selectedUploadDrops.includes(drop);
                    return (
                      <button
                        key={drop}
                        type="button"
                        onClick={() => toggleUploadDrop(drop)}
                        aria-pressed={active}
                        className={`inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border text-xs font-mono font-semibold transition-colors ${
                          active
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 hover:border-slate-300'
                        }`}
                      >
                        {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                        <span>{drop}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
                <span className="text-slate-600 font-medium">
                  Modo de gravação na Lista Oficial:
                </span>
                <select
                  value={priceUploadMode}
                  onChange={(e) =>
                    setPriceUploadMode(e.target.value as 'merge' | 'replace')
                  }
                  className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-700 text-xs"
                >
                  <option value="merge">
                    Mesclar e sobrescrever DROPs iguais
                  </option>
                  <option value="replace">Sobrescrever toda a lista</option>
                </select>
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-600 font-mono tabular-nums">
                {selectedUploadDrops.length === 0 ? (
                  <span className="text-amber-700 font-sans font-medium">
                    Selecione ao menos 1 DROP para gravar
                  </span>
                ) : (
                  <span>
                    {selectedUploadDrops.length} DROP(s) ·{' '}
                    {(
                      pendingPriceUpload.entries.length *
                      selectedUploadDrops.length
                    ).toLocaleString('pt-BR')}{' '}
                    registro(s) a gravar
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPendingPriceUpload(null);
                    setSelectedUploadDrops([]);
                  }}
                  className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={selectedUploadDrops.length === 0}
                  onClick={handleConfirmPriceListUpload}
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  Confirmar e Gravar Lista
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
