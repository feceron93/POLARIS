import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Factory as FactoryIcon,
  FileCheck2,
  MapPin,
  Plus,
  RotateCcw,
  Save,
  Target,
} from 'lucide-react';
import { usePlanning } from '../context/PlanningContext';
import {
  FactoryCode,
  PurchaseOrder,
  PurchaseOrderSku,
  SalesChannel,
} from '../types/planning';
import {
  buildAllocationMaps,
  diffDays,
  exportToCsv,
  formatDateTimeBR,
  getOrderAggregates,
} from '../utils/formatters';

export interface DonutSlice {
  key: string;
  label: string;
  sublabel?: string;
  value: number;
  pct: number;
  color: string;
}

export const SvgDonutChart: React.FC<{
  slices: DonutSlice[];
  centerValue: string;
  centerLabel: string;
  unitSuffix?: string;
  emptyText?: string;
}> = ({
  slices,
  centerValue,
  centerLabel,
  unitSuffix = '',
  emptyText = 'Sem dados no filtro atual.',
}) => {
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
          <span className="text-base font-bold font-mono tabular-nums text-slate-900 leading-tight">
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

type CanonicalReason =
  | 'On Time'
  | 'Operacional'
  | 'Qualidade'
  | 'Material'
  | 'Desenvolvimento'
  | 'Aguardando Confirmação';

const REASON_ORDER: CanonicalReason[] = [
  'On Time',
  'Operacional',
  'Qualidade',
  'Material',
  'Desenvolvimento',
];

const DELAY_REASON_ORDER: Exclude<
  CanonicalReason,
  'On Time' | 'Aguardando Confirmação'
>[] = ['Operacional', 'Material', 'Desenvolvimento', 'Qualidade'];

const REASON_COLOR_MAP: Record<CanonicalReason, string> = {
  'On Time': '#4ade80',
  Operacional: '#dc2626',
  Qualidade: '#2563eb',
  Material: '#f59e0b',
  Desenvolvimento: '#7c3aed',
  'Aguardando Confirmação': '#94a3b8',
};

const FACTORY_COLORS = [
  '#0f766e',
  '#2563eb',
  '#d97706',
  '#7c3aed',
  '#e11d48',
  '#0891b2',
  '#4f46e5',
];

const MONTH_NAMES_PT: Record<string, string> = {
  '01': 'Janeiro',
  '02': 'Fevereiro',
  '03': 'Março',
  '04': 'Abril',
  '05': 'Maio',
  '06': 'Junho',
  '07': 'Julho',
  '08': 'Agosto',
  '09': 'Setembro',
  '10': 'Outubro',
  '11': 'Novembro',
  '12': 'Dezembro',
};

function formatYearMonthPt(ym: string): string {
  const [y, m] = ym.split('-');
  return `${MONTH_NAMES_PT[m] || m} ${y}`;
}

function formatCompactPairs(val: number): string {
  if (val >= 1000) {
    const k = val / 1000;
    return `${k.toLocaleString('pt-BR', {
      minimumFractionDigits: k < 10 ? 2 : 1,
      maximumFractionDigits: k < 10 ? 2 : 1,
    })} mil`;
  }
  return val.toLocaleString('pt-BR');
}

function normalizeCanonicalReason(
  rawReason?: string,
  delayDays = 0
): CanonicalReason {
  const raw = (rawReason || '').trim().toLowerCase();
  if (!raw || raw === 'on time') {
    return delayDays > 0 ? 'Operacional' : 'On Time';
  }
  if (
    raw === 'operacional' ||
    raw === 'operational' ||
    raw.includes('capacidade')
  ) {
    return 'Operacional';
  }
  if (raw === 'qualidade' || raw.includes('qualid')) {
    return 'Qualidade';
  }
  if (raw === 'material' || raw.includes('matéria') || raw.includes('materia')) {
    return 'Material';
  }
  if (
    raw === 'desenvolvimento' ||
    raw.includes('técnico') ||
    raw.includes('tecnico') ||
    raw.includes('desenv')
  ) {
    return 'Desenvolvimento';
  }
  if (raw.includes('aguardando')) {
    return 'Aguardando Confirmação';
  }
  return delayDays > 0 ? 'Operacional' : 'On Time';
}

function extractModelKey(sku: PurchaseOrderSku): string {
  const raw = (sku.model || sku.materialCode || '').trim();
  const withoutParens = raw.replace(/\s*\([^)]*\)\s*/g, '').trim();
  // Agrupa referências SAP que diferem apenas pelo sufixo de gênero (A/B/C) no final
  if (/^[A-Z]{2}\d{6,8}[A-Z]$/i.test(withoutParens)) {
    return withoutParens.slice(0, -1).toUpperCase();
  }
  return withoutParens || sku.materialCode || 'Modelo';
}

function hasNoDateChange(sku: PurchaseOrderSku): boolean {
  return (
    sku.firstXfDate === sku.lastXfDate && sku.plannedXfDate === sku.lastXfDate
  );
}

export const ProductionReportsPanel: React.FC = () => {
  const {
    currentUser,
    factories,
    orders,
    shipments,
    forecasts,
    upsertFactoryForecasts,
  } = usePlanning();

  const canExportSuppliers =
    currentUser.permissions.canExportReports &&
    (currentUser.permissions.canExportProduction ||
      Boolean(currentUser.isAdmin) ||
      currentUser.id === 'fernando');

  const canManageForecast = Boolean(
    currentUser.isAdmin ||
      currentUser.permissions.canEditExFactory ||
      currentUser.permissions.canManageSettings ||
      currentUser.permissions.canEditPriceList
  );

  const allocMaps = useMemo(
    () => buildAllocationMaps(shipments),
    [shipments]
  );

  // =====================================================
  // FILTROS UNIFICADOS (Fábrica Botão · Drop Botão · Modelo Select · Período Select)
  // =====================================================
  const [prodFactoryFilter, setProdFactoryFilter] = useState<string>('ALL');
  const [prodDropFilter, setProdDropFilter] = useState<string>('ALL');
  const [prodModelFilter, setProdModelFilter] = useState<string>('ALL');
  const [prodPeriodFilter, setProdPeriodFilter] = useState<string>('ALL');
  const [weekSortMode, setWeekSortMode] = useState<'pairs' | 'weeks'>('pairs');

  // Forecast por Coleção (AW27 por padrão)
  const [forecastSeason, setForecastSeason] = useState<string>('AW27');
  const [newSeasonInput, setNewSeasonInput] = useState<string>('');
  const [showNewSeasonInput, setShowNewSeasonInput] = useState<boolean>(false);
  const [forecastCompareScope, setForecastCompareScope] = useState<
    'season' | 'all'
  >('season');
  const [draftForecasts, setDraftForecasts] = useState<Record<string, string>>(
    {}
  );
  const [forecastSavedMsg, setForecastSavedMsg] = useState<string | null>(null);

  const dropOptions = useMemo(() => {
    const set = new Set<string>();
    orders.forEach((o) => {
      if (o.seasonDrop) set.add(o.seasonDrop);
    });
    return Array.from(set).sort();
  }, [orders]);

  const modelOptions = useMemo(() => {
    const map = new Map<string, { pairs: number; sampleLabel: string }>();
    orders.forEach((o) => {
      o.skus.forEach((sku) => {
        const key = extractModelKey(sku);
        const existing = map.get(key) || { pairs: 0, sampleLabel: key };
        existing.pairs += sku.pairs;
        map.set(key, existing);
      });
    });
    return Array.from(map.entries())
      .map(([key, info]) => ({ key, pairs: info.pairs }))
      .sort((a, b) => a.key.localeCompare(b.key));
  }, [orders]);

  const periodOptions = useMemo(() => {
    const set = new Set<string>();
    orders.forEach((o) => {
      const lastXf = getOrderAggregates(o).lastXf;
      if (lastXf && lastXf.length >= 7) {
        set.add(lastXf.slice(0, 7));
      }
    });
    return Array.from(set).sort();
  }, [orders]);

  const seasonOptions = useMemo(() => {
    const set = new Set<string>(['AW27']);
    orders.forEach((o) => {
      if (o.productionSeason) set.add(o.productionSeason.toUpperCase());
    });
    forecasts.forEach((f) => {
      if (f.season) set.add(f.season.toUpperCase());
    });
    return Array.from(set).sort();
  }, [orders, forecasts]);

  // Sincroniza inputs de rascunho de forecast ao trocar de coleção ou salvar
  useEffect(() => {
    const next: Record<string, string> = {};
    const seasonUpper = forecastSeason.trim().toUpperCase();
    factories.forEach((f) => {
      const match = forecasts.find(
        (fc) =>
          fc.season.trim().toUpperCase() === seasonUpper &&
          fc.factoryCode === f.code
      );
      next[f.code] = match && match.forecastPairs > 0 ? String(match.forecastPairs) : '';
    });
    setDraftForecasts(next);
    setForecastSavedMsg(null);
  }, [forecastSeason, factories, forecasts]);

  const hasActiveFilters =
    prodFactoryFilter !== 'ALL' ||
    prodDropFilter !== 'ALL' ||
    prodModelFilter !== 'ALL' ||
    prodPeriodFilter !== 'ALL';

  const resetAllFilters = () => {
    setProdFactoryFilter('ALL');
    setProdDropFilter('ALL');
    setProdModelFilter('ALL');
    setProdPeriodFilter('ALL');
  };

  // Lista plana de SKUs filtrados (garante que filtro por modelo funcione com precisão em 100% dos gráficos)
  interface FilteredSkuItem {
    order: PurchaseOrder;
    sku: PurchaseOrderSku;
    modelKey: string;
    delayDays: number;
    weekDelay: number;
    noDateChange: boolean;
    reason: CanonicalReason;
  }

  const filteredItems = useMemo<FilteredSkuItem[]>(() => {
    const items: FilteredSkuItem[] = [];
    orders.forEach((order) => {
      if (prodFactoryFilter !== 'ALL' && order.vendor !== prodFactoryFilter) {
        return;
      }
      if (prodDropFilter !== 'ALL' && order.seasonDrop !== prodDropFilter) {
        return;
      }
      order.skus.forEach((sku) => {
        const modelKey = extractModelKey(sku);
        if (prodModelFilter !== 'ALL' && modelKey !== prodModelFilter) {
          return;
        }
        if (
          prodPeriodFilter !== 'ALL' &&
          !sku.lastXfDate.startsWith(prodPeriodFilter)
        ) {
          return;
        }
        const delayDays = Math.max(
          0,
          diffDays(sku.plannedXfDate, sku.lastXfDate)
        );
        const weekDelay = delayDays > 0 ? Math.ceil(delayDays / 7) : 0;
        const noDateChange = hasNoDateChange(sku);
        const reason = normalizeCanonicalReason(
          sku.confirmationReason,
          delayDays
        );
        items.push({
          order,
          sku,
          modelKey,
          delayDays,
          weekDelay,
          noDateChange,
          reason,
        });
      });
    });
    return items;
  }, [
    orders,
    prodFactoryFilter,
    prodDropFilter,
    prodModelFilter,
    prodPeriodFilter,
  ]);

  // =====================================================
  // CÁLCULOS ANALÍTICOS (TODOS REAGEM AOS MESMOS FILTROS)
  // =====================================================
  const analytics = useMemo(() => {
    const filteredOrderIds = new Set<string>();
    const reviewedOrderIds = new Set<string>();
    let totalSkus = 0;
    let totalPairs = 0;
    let noDateChangePairs = 0;
    let onTimePairs = 0;
    let onTimeSkus = 0;
    let delayedSkus = 0;
    let delayedPairs = 0;
    let totalDelayDaysAllSkus = 0;

    // 1) Volume por DROP (Total x Sem alteração de data)
    const dropMap = new Map<
      string,
      {
        drop: string;
        totalPairs: number;
        noDateChangePairs: number;
        onTimePairs: number;
        delayedPairs: number;
      }
    >();

    // 2) Participação por Fábrica (Donut + OTIF por Drop)
    const factoryMap = new Map<
      string,
      {
        totalPairs: number;
        noDateChangePairs: number;
        onTimePairs: number;
        delayedPairs: number;
        onTimeSkus: number;
        skuCount: number;
        delayDaysSum: number;
        orderIds: Set<string>;
        reviewedOrderIds: Set<string>;
        allocatedPairs: number;
        byDrop: Map<string, { totalPairs: number; onTimePairs: number }>;
        reasons: Set<string>;
      }
    >();

    // 3) Volume x OTIF por Destino
    const destMap = new Map<
      string,
      {
        destination: string;
        country: string;
        orderIds: Set<string>;
        totalPairs: number;
        onTimePairs: number;
        delayedPairs: number;
      }
    >();

    // 4) Canal de Venda
    const channelMap = new Map<
      SalesChannel,
      {
        orderIds: Set<string>;
        totalPairs: number;
        onTimePairs: number;
      }
    >();

    // 5) Justificativa (Operacional, On Time, Qualidade, Material, Desenvolvimento)
    const reasonTotals = new Map<
      CanonicalReason,
      { pairs: number; skus: number }
    >();
    REASON_ORDER.forEach((r) => reasonTotals.set(r, { pairs: 0, skus: 0 }));

    // 6) Semanas de atraso
    const weekDelayMap = new Map<
      number,
      { weeks: number; pairs: number; skus: number }
    >();

    // 7) Modelos em atraso por justificativa
    const delayedModelMap = new Map<
      string,
      {
        model: string;
        totalDelayedPairs: number;
        byReason: Record<string, number>;
      }
    >();

    filteredItems.forEach(
      ({ order, sku, modelKey, delayDays, weekDelay, noDateChange, reason }) => {
        totalSkus += 1;
        totalPairs += sku.pairs;
        totalDelayDaysAllSkus += delayDays;
        filteredOrderIds.add(order.id);
        if (order.reviewStatus === 'Liberada') {
          reviewedOrderIds.add(order.id);
        }

        if (noDateChange) {
          noDateChangePairs += sku.pairs;
        }
        if (delayDays <= 0) {
          onTimeSkus += 1;
          onTimePairs += sku.pairs;
        } else {
          delayedSkus += 1;
          delayedPairs += sku.pairs;
        }

        // Drop
        const dropKey = order.seasonDrop || 'Sem Drop';
        const dEntry = dropMap.get(dropKey) || {
          drop: dropKey,
          totalPairs: 0,
          noDateChangePairs: 0,
          onTimePairs: 0,
          delayedPairs: 0,
        };
        dEntry.totalPairs += sku.pairs;
        if (noDateChange) dEntry.noDateChangePairs += sku.pairs;
        if (delayDays <= 0) dEntry.onTimePairs += sku.pairs;
        else dEntry.delayedPairs += sku.pairs;
        dropMap.set(dropKey, dEntry);

        // Factory
        const fKey = order.vendor;
        let fEntry = factoryMap.get(fKey);
        if (!fEntry) {
          fEntry = {
            totalPairs: 0,
            noDateChangePairs: 0,
            onTimePairs: 0,
            delayedPairs: 0,
            onTimeSkus: 0,
            skuCount: 0,
            delayDaysSum: 0,
            orderIds: new Set(),
            reviewedOrderIds: new Set(),
            allocatedPairs: 0,
            byDrop: new Map(),
            reasons: new Set(),
          };
          factoryMap.set(fKey, fEntry);
        }
        fEntry.totalPairs += sku.pairs;
        if (noDateChange) fEntry.noDateChangePairs += sku.pairs;
        if (delayDays <= 0) {
          fEntry.onTimePairs += sku.pairs;
          fEntry.onTimeSkus += 1;
        } else {
          fEntry.delayedPairs += sku.pairs;
        }
        fEntry.skuCount += 1;
        fEntry.delayDaysSum += delayDays;
        fEntry.orderIds.add(order.id);
        if (order.reviewStatus === 'Liberada') {
          fEntry.reviewedOrderIds.add(order.id);
        }
        const skuAlloc = Math.min(
          sku.pairs,
          allocMaps.skuAllocatedMap.get(`${order.id}::${sku.id}`) || 0
        );
        fEntry.allocatedPairs += skuAlloc;

        const fdEntry = fEntry.byDrop.get(dropKey) || {
          totalPairs: 0,
          onTimePairs: 0,
        };
        fdEntry.totalPairs += sku.pairs;
        if (delayDays <= 0) fdEntry.onTimePairs += sku.pairs;
        fEntry.byDrop.set(dropKey, fdEntry);

        if (reason !== 'On Time' && reason !== 'Aguardando Confirmação') {
          fEntry.reasons.add(reason);
        }

        // Destination
        const destKey = order.destinationHub || 'Outros';
        const destEntry = destMap.get(destKey) || {
          destination: destKey,
          country: order.country,
          orderIds: new Set(),
          totalPairs: 0,
          onTimePairs: 0,
          delayedPairs: 0,
        };
        destEntry.orderIds.add(order.id);
        destEntry.totalPairs += sku.pairs;
        if (delayDays <= 0) destEntry.onTimePairs += sku.pairs;
        else destEntry.delayedPairs += sku.pairs;
        destMap.set(destKey, destEntry);

        // Channel
        const chEntry = channelMap.get(order.salesChannel) || {
          orderIds: new Set(),
          totalPairs: 0,
          onTimePairs: 0,
        };
        chEntry.orderIds.add(order.id);
        chEntry.totalPairs += sku.pairs;
        if (delayDays <= 0) chEntry.onTimePairs += sku.pairs;
        channelMap.set(order.salesChannel, chEntry);

        // Reason
        const rEntry = reasonTotals.get(reason) || { pairs: 0, skus: 0 };
        rEntry.pairs += sku.pairs;
        rEntry.skus += 1;
        reasonTotals.set(reason, rEntry);

        // Delayed Week & Delayed Models
        if (delayDays > 0) {
          const wEntry = weekDelayMap.get(weekDelay) || {
            weeks: weekDelay,
            pairs: 0,
            skus: 0,
          };
          wEntry.pairs += sku.pairs;
          wEntry.skus += 1;
          weekDelayMap.set(weekDelay, wEntry);

          const mEntry = delayedModelMap.get(modelKey) || {
            model: modelKey,
            totalDelayedPairs: 0,
            byReason: {},
          };
          mEntry.totalDelayedPairs += sku.pairs;
          const delayReasonKey =
            reason === 'On Time' || reason === 'Aguardando Confirmação'
              ? 'Operacional'
              : reason;
          mEntry.byReason[delayReasonKey] =
            (mEntry.byReason[delayReasonKey] || 0) + sku.pairs;
          delayedModelMap.set(modelKey, mEntry);
        }
      }
    );

    const totalOrders = filteredOrderIds.size;
    const reviewedOrders = reviewedOrderIds.size;
    const otifPairsPct =
      totalPairs > 0 ? Number(((onTimePairs / totalPairs) * 100).toFixed(1)) : 0;
    const noDateChangePct =
      totalPairs > 0
        ? Number(((noDateChangePairs / totalPairs) * 100).toFixed(1))
        : 0;
    const avgDelayDays =
      totalSkus > 0
        ? Number((totalDelayDaysAllSkus / totalSkus).toFixed(1))
        : 0;
    const delayedPairsPct =
      totalPairs > 0
        ? Number(((delayedPairs / totalPairs) * 100).toFixed(1))
        : 0;
    const reviewPct =
      totalOrders > 0 ? Math.round((reviewedOrders / totalOrders) * 100) : 0;

    const dropSeries = Array.from(dropMap.values())
      .map((d) => ({
        ...d,
        noDateChangePct:
          d.totalPairs > 0
            ? Number(((d.noDateChangePairs / d.totalPairs) * 100).toFixed(1))
            : 0,
        otifPct:
          d.totalPairs > 0
            ? Number(((d.onTimePairs / d.totalPairs) * 100).toFixed(1))
            : 0,
      }))
      .sort((a, b) => a.drop.localeCompare(b.drop));

    const factoryDonutSlices: DonutSlice[] = factories
      .map((f, idx) => {
        const info = factoryMap.get(f.code);
        const pairs = info?.totalPairs || 0;
        return {
          key: f.code,
          label: f.code,
          sublabel: `${f.city}/${f.state}`,
          value: pairs,
          pct:
            totalPairs > 0
              ? Number(((pairs / totalPairs) * 100).toFixed(1))
              : 0,
          color: FACTORY_COLORS[idx % FACTORY_COLORS.length],
        };
      })
      .filter((s) =>
        prodFactoryFilter === 'ALL' ? true : s.key === prodFactoryFilter
      )
      .sort((a, b) => b.value - a.value);

    const activeDropKeys = dropSeries.map((d) => d.drop);

    const targetFactories =
      prodFactoryFilter === 'ALL'
        ? factories
        : factories.filter((f) => f.code === prodFactoryFilter);

    const supplierRows = targetFactories.map((factory) => {
      const fEntry = factoryMap.get(factory.code);
      const fPairs = fEntry?.totalPairs || 0;
      const fOnTimePairs = fEntry?.onTimePairs || 0;
      const fOtifPct =
        fPairs > 0 ? Number(((fOnTimePairs / fPairs) * 100).toFixed(1)) : 0;
      const fAvgDelay =
        fEntry && fEntry.skuCount > 0
          ? Number((fEntry.delayDaysSum / fEntry.skuCount).toFixed(1))
          : 0;
      const otifByDrop: Record<string, number | null> = {};
      activeDropKeys.forEach((dk) => {
        const d = fEntry?.byDrop.get(dk);
        otifByDrop[dk] =
          d && d.totalPairs > 0
            ? Number(((d.onTimePairs / d.totalPairs) * 100).toFixed(1))
            : null;
      });
      return {
        factory,
        orderCount: fEntry?.orderIds.size || 0,
        skuCount: fEntry?.skuCount || 0,
        totalPairs: fPairs,
        allocatedPairs: fEntry?.allocatedPairs || 0,
        noDateChangePairs: fEntry?.noDateChangePairs || 0,
        otifPct: fOtifPct,
        otifByDrop,
        avgDelayDays: fAvgDelay,
        delayedPairs: fEntry?.delayedPairs || 0,
        techApprovedCount: fEntry?.reviewedOrderIds.size || 0,
        reasons: fEntry ? Array.from(fEntry.reasons) : [],
      };
    });

    const destinationRows = Array.from(destMap.values())
      .map((d) => ({
        destination: d.destination,
        country: d.country,
        orderCount: d.orderIds.size,
        totalPairs: d.totalPairs,
        onTimePairs: d.onTimePairs,
        delayedPairs: d.delayedPairs,
        volumePct:
          totalPairs > 0
            ? Number(((d.totalPairs / totalPairs) * 100).toFixed(1))
            : 0,
        otifPct:
          d.totalPairs > 0
            ? Number(((d.onTimePairs / d.totalPairs) * 100).toFixed(1))
            : 0,
      }))
      .sort((a, b) => b.totalPairs - a.totalPairs);

    const channelRows = Array.from(channelMap.entries())
      .map(([channel, info]) => ({
        channel,
        orders: info.orderIds.size,
        pairs: info.totalPairs,
        sharePct:
          totalPairs > 0
            ? Number(((info.totalPairs / totalPairs) * 100).toFixed(1))
            : 0,
        otifPct:
          info.totalPairs > 0
            ? Number(((info.onTimePairs / info.totalPairs) * 100).toFixed(1))
            : 0,
      }))
      .sort((a, b) => b.pairs - a.pairs);

    const reasonRows = Array.from(reasonTotals.entries())
      .filter(([reason, info]) =>
        reason === 'Aguardando Confirmação' ? info.pairs > 0 : true
      )
      .map(([reason, info]) => ({
        reason,
        pairs: info.pairs,
        skus: info.skus,
        pct:
          totalPairs > 0
            ? Number(((info.pairs / totalPairs) * 100).toFixed(1))
            : 0,
        color: REASON_COLOR_MAP[reason],
      }))
      .sort((a, b) => b.pairs - a.pairs);

    const delayReasonBlocks = DELAY_REASON_ORDER.map((r) => {
      const pairs = reasonTotals.get(r)?.pairs || 0;
      return {
        reason: r,
        pairs,
        pct:
          delayedPairs > 0
            ? Number(((pairs / delayedPairs) * 100).toFixed(1))
            : 0,
        color: REASON_COLOR_MAP[r],
      };
    })
      .filter((b) => b.pairs > 0)
      .sort((a, b) => b.pairs - a.pairs);

    const weekDelayRows = Array.from(weekDelayMap.values()).sort((a, b) =>
      weekSortMode === 'pairs' ? b.pairs - a.pairs : a.weeks - b.weeks
    );

    const delayedModelRows = Array.from(delayedModelMap.values()).sort(
      (a, b) => b.totalDelayedPairs - a.totalDelayedPairs
    );

    return {
      totalOrders,
      reviewedOrders,
      reviewPct,
      totalSkus,
      totalPairs,
      noDateChangePairs,
      noDateChangePct,
      onTimePairs,
      onTimeSkus,
      delayedSkus,
      delayedPairs,
      delayedPairsPct,
      otifPairsPct,
      avgDelayDays,
      dropSeries,
      activeDropKeys,
      factoryDonutSlices,
      supplierRows,
      destinationRows,
      channelRows,
      reasonRows,
      delayReasonBlocks,
      weekDelayRows,
      delayedModelRows,
    };
  }, [
    filteredItems,
    factories,
    prodFactoryFilter,
    allocMaps,
    weekSortMode,
  ]);

  // =====================================================
  // FORECAST × VOLUME ALOCADO POR FABRICANTE (COLEÇÃO)
  // =====================================================
  const forecastAnalysis = useMemo(() => {
    const seasonUpper = forecastSeason.trim().toUpperCase();
    const rows = factories.map((factory, idx) => {
      const saved = forecasts.find(
        (fc) =>
          fc.season.trim().toUpperCase() === seasonUpper &&
          fc.factoryCode === factory.code
      );
      const draftRaw = draftForecasts[factory.code];
      const parsedDraft =
        draftRaw !== undefined && draftRaw !== ''
          ? Math.max(0, Math.round(Number(draftRaw.replace(/\D/g, '')) || 0))
          : saved?.forecastPairs || 0;

      const seasonOrders = orders.filter(
        (o) =>
          o.vendor === factory.code &&
          (forecastCompareScope === 'all' ||
            o.productionSeason.trim().toUpperCase() === seasonUpper)
      );
      const allocatedToProducePairs = seasonOrders.reduce(
        (sum, o) => sum + getOrderAggregates(o).totalPairs,
        0
      );

      const occupancyPct =
        parsedDraft > 0
          ? Number(((allocatedToProducePairs / parsedDraft) * 100).toFixed(1))
          : 0;
      const balancePairs = parsedDraft - allocatedToProducePairs;

      return {
        factory,
        color: FACTORY_COLORS[idx % FACTORY_COLORS.length],
        savedForecastPairs: saved?.forecastPairs || 0,
        forecastPairs: parsedDraft,
        allocatedToProducePairs,
        occupancyPct,
        balancePairs,
        updatedAt: saved?.updatedAt,
        updatedBy: saved?.updatedBy,
      };
    });

    const totalForecast = rows.reduce((s, r) => s + r.forecastPairs, 0);
    const totalAllocated = rows.reduce(
      (s, r) => s + r.allocatedToProducePairs,
      0
    );
    const totalBalance = totalForecast - totalAllocated;
    const totalOccupancyPct =
      totalForecast > 0
        ? Number(((totalAllocated / totalForecast) * 100).toFixed(1))
        : 0;
    const maxScalePairs = Math.max(
      1,
      ...rows.map((r) => Math.max(r.forecastPairs, r.allocatedToProducePairs))
    );

    return {
      rows,
      totalForecast,
      totalAllocated,
      totalBalance,
      totalOccupancyPct,
      maxScalePairs,
    };
  }, [
    factories,
    forecasts,
    draftForecasts,
    forecastSeason,
    orders,
    forecastCompareScope,
  ]);

  const handleSaveForecast = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageForecast) return;
    const entries: { factoryCode: FactoryCode; forecastPairs: number }[] =
      factories.map((f) => {
        const raw = draftForecasts[f.code] || '0';
        const val = Math.max(0, Math.round(Number(raw.replace(/\D/g, '')) || 0));
        return { factoryCode: f.code, forecastPairs: val };
      });
    upsertFactoryForecasts(forecastSeason, entries);
    setForecastSavedMsg(
      `Forecast da coleção ${forecastSeason} salvo (${entries
        .reduce((s, x) => s + x.forecastPairs, 0)
        .toLocaleString('pt-BR')} pares).`
    );
  };

  const handleAddSeason = () => {
    const clean = newSeasonInput.trim().toUpperCase();
    if (!clean) return;
    setForecastSeason(clean);
    setNewSeasonInput('');
    setShowNewSeasonInput(false);
  };

  const handleExportSupplierReport = () => {
    const headers = [
      'Fabrica',
      'Razao Social',
      'Pedidos',
      'SKUs',
      'Pares Totais',
      'Pares Sem Alteracao de Data',
      'Pares Alocados Embarque',
      'OTIF Ex-Factory (%)',
      'Desvio Medio (dias)',
      'Pares em Atraso XF',
      'Revisoes Liberadas',
      'Motivos Recorrentes',
    ];
    const rows = analytics.supplierRows.map((m) => [
      m.factory.code,
      m.factory.name,
      m.orderCount,
      m.skuCount,
      m.totalPairs,
      m.noDateChangePairs,
      m.allocatedPairs,
      `${m.otifPct}%`,
      m.avgDelayDays,
      m.delayedPairs,
      `${m.techApprovedCount}/${m.orderCount}`,
      m.reasons.join(' | ') || 'On Time',
    ]);
    exportToCsv(`relatorio_producao_${prodDropFilter}_${prodFactoryFilter}.csv`, headers, rows);
  };

  const maxDropPairs = Math.max(
    1,
    ...analytics.dropSeries.map((d) => d.totalPairs)
  );
  const maxWeekDelayPairs = Math.max(
    1,
    ...analytics.weekDelayRows.map((w) => w.pairs)
  );
  const maxDestPairs = Math.max(
    1,
    ...analytics.destinationRows.map((d) => d.totalPairs)
  );
  const topDelayedModels = analytics.delayedModelRows.slice(0, 12);
  const maxModelDelayPairs = Math.max(
    1,
    ...topDelayedModels.map((m) => m.totalDelayedPairs)
  );

  return (
    <div className="space-y-6">
      {/* =====================================================
          BARRA DE FILTROS UNIFICADOS (BOTÕES FÁBRICA / DROP + SELECT MODELO)
      ===================================================== */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Análise Executiva de Produção &amp; OTIF
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Todos os gráficos abaixo respondem simultaneamente aos filtros de fabricante, drop, modelo e período
            </p>
          </div>

          <div className="flex items-center gap-2">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Limpar Filtros</span>
              </button>
            )}
            {canExportSuppliers && (
              <button
                type="button"
                onClick={handleExportSupplierReport}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Exportar CSV Produção</span>
              </button>
            )}
          </div>
        </div>

        {/* Botões de Fabricante */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-slate-500">
            Fabricante
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setProdFactoryFilter('ALL')}
              className={`px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
                prodFactoryFilter === 'ALL'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              Todas ({factories.length})
            </button>
            {factories.map((f) => {
              const active = prodFactoryFilter === f.code;
              return (
                <button
                  key={f.code}
                  type="button"
                  onClick={() =>
                    setProdFactoryFilter((prev) =>
                      prev === f.code ? 'ALL' : f.code
                    )
                  }
                  className={`px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {f.code}
                </button>
              );
            })}
          </div>
        </div>

        {/* Linha 2: Botões de DROP + Filtro Select de Modelo + Filtro Select de Período */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end pt-1 border-t border-slate-100">
          <div className="lg:col-span-6 space-y-1.5">
            <div className="text-[11px] font-medium text-slate-500">Drop</div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setProdDropFilter('ALL')}
                className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                  prodDropFilter === 'ALL'
                    ? 'bg-teal-700 text-white border-teal-700'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                Todos
              </button>
              {dropOptions.map((d) => {
                const active = prodDropFilter === d;
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() =>
                      setProdDropFilter((prev) => (prev === d ? 'ALL' : d))
                    }
                    className={`px-3 py-1.5 rounded-lg border text-xs font-mono font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-teal-700 text-white border-teal-700'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {d}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-3">
            <label
              htmlFor="prod-model-select"
              className="block text-[11px] font-medium text-slate-500 mb-1"
            >
              Modelo
            </label>
            <select
              id="prod-model-select"
              value={prodModelFilter}
              onChange={(e) => setProdModelFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-800 font-medium"
            >
              <option value="ALL">
                Todos os Modelos ({modelOptions.length})
              </option>
              {modelOptions.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.key} ({m.pairs.toLocaleString('pt-BR')}p)
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-3">
            <label
              htmlFor="prod-period-select"
              className="block text-[11px] font-medium text-slate-500 mb-1"
            >
              Período (Last Ex-Factory)
            </label>
            <select
              id="prod-period-select"
              value={prodPeriodFilter}
              onChange={(e) => setProdPeriodFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-800"
            >
              <option value="ALL">Todos os Meses</option>
              {periodOptions.map((ym) => (
                <option key={ym} value={ym}>
                  {formatYearMonthPt(ym)}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* =====================================================
          FAIXA DE KPIs EXECUTIVOS
      ===================================================== */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Produção Filtrada</span>
            <BarChart3 className="w-4 h-4 text-slate-500" />
          </div>
          <div className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {analytics.totalPairs.toLocaleString('pt-BR')} p
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            {analytics.noDateChangePairs.toLocaleString('pt-BR')} p ({analytics.noDateChangePct}%) sem alteração de data
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>OTIF Ex-Factory (Pares)</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-semibold text-emerald-700 font-mono tabular-nums">
            {analytics.otifPairsPct}%
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            {analytics.onTimePairs.toLocaleString('pt-BR')} p ·{' '}
            {analytics.onTimeSkus.toLocaleString('pt-BR')}/{analytics.totalSkus.toLocaleString('pt-BR')} SKUs no prazo
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Volume em Atraso XF</span>
            <AlertCircle className="w-4 h-4 text-red-600" />
          </div>
          <div className="text-2xl font-semibold text-red-600 font-mono tabular-nums">
            {analytics.delayedPairs.toLocaleString('pt-BR')} p
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            {analytics.delayedPairsPct}% do volume · desvio médio +{analytics.avgDelayDays}d
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Revisão Técnica Liberada</span>
            <FileCheck2 className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {analytics.reviewPct}%
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            {analytics.reviewedOrders} de {analytics.totalOrders} pedidos liberados
          </div>
        </div>
      </section>

      {/* =====================================================
          SEÇÃO 1: VOLUME POR DROP (2 COLUNAS) + DONUT POR FÁBRICA
      ===================================================== */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Gráfico de Barras Duplas por DROP */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Pares por DROP · Total vs. Sem Alteração de Data
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Comparativo entre volume total programado e pares que mantiveram a data original (1º XF = Last XF)
              </p>
            </div>
            <div className="flex items-center gap-4 text-[11px] text-slate-600 shrink-0">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-sm bg-[#1e3a5f]" />
                <span>Total de Pares</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-sm bg-[#0d9488]" />
                <span>Sem Alteração de Data</span>
              </span>
            </div>
          </div>

          {analytics.dropSeries.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">
              Nenhum dado encontrado para os filtros aplicados.
            </div>
          ) : (
            <div className="pt-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-5 items-end h-56 px-2 border-b border-slate-200 pb-3">
                {analytics.dropSeries.map((d) => {
                  const totalH = Math.max(
                    8,
                    Math.round((d.totalPairs / maxDropPairs) * 165)
                  );
                  const unchangedH = Math.max(
                    d.noDateChangePairs > 0 ? 8 : 0,
                    Math.round((d.noDateChangePairs / maxDropPairs) * 165)
                  );
                  return (
                    <div
                      key={d.drop}
                      className="flex flex-col items-center justify-end h-full gap-2"
                    >
                      <div className="flex items-end justify-center gap-2 w-full flex-1">
                        {/* Coluna 1: Total de pares */}
                        <div className="flex flex-col items-center justify-end flex-1 max-w-[46px] h-full">
                          <span className="text-[10px] font-mono tabular-nums font-semibold text-slate-800 mb-1 whitespace-nowrap">
                            {formatCompactPairs(d.totalPairs)}
                          </span>
                          <div
                            title={`${d.drop} Total: ${d.totalPairs.toLocaleString('pt-BR')} pares`}
                            className="w-full rounded-t-md bg-[#1e3a5f] transition-all duration-300"
                            style={{ height: `${totalH}px` }}
                          />
                        </div>

                        {/* Coluna 2: Sem alteração de data */}
                        <div className="flex flex-col items-center justify-end flex-1 max-w-[46px] h-full">
                          <span className="text-[10px] font-mono tabular-nums font-semibold text-teal-800 mb-1 whitespace-nowrap">
                            {formatCompactPairs(d.noDateChangePairs)}
                          </span>
                          <div
                            title={`${d.drop} Sem alteração de data: ${d.noDateChangePairs.toLocaleString('pt-BR')} pares (${d.noDateChangePct}%)`}
                            className="w-full rounded-t-md bg-[#0d9488] transition-all duration-300"
                            style={{ height: `${unchangedH}px` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Rótulos dos Drops abaixo do eixo */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-5 px-2 pt-2.5 text-center">
                {analytics.dropSeries.map((d) => (
                  <div key={d.drop} className="space-y-0.5">
                    <div className="text-xs font-mono font-bold text-slate-900">
                      {d.drop}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-teal-700 font-medium">
                      {d.noDateChangePct}% sem alteração
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Gráfico Donut: % de Produção Total por Fábrica */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Participação por Fábrica na Produção Total (%)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Representatividade de cada fabricante sobre o volume total de pares filtrados
            </p>
          </div>

          <SvgDonutChart
            slices={analytics.factoryDonutSlices}
            centerValue={formatCompactPairs(analytics.totalPairs)}
            centerLabel="pares totais"
            unitSuffix="p"
            emptyText="Sem produção para o filtro selecionado."
          />
        </div>
      </section>

      {/* =====================================================
          SEÇÃO 2: REPRESENTATIVIDADE OTIF (%) POR FÁBRICA E DROP + VOLUME × OTIF POR DESTINO
      ===================================================== */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Matriz OTIF % por Fábrica e Drop */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Representatividade OTIF (%) por Fábrica e Drop
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Percentual de pares entregues no prazo (On-Time Ex-Factory) em cada Drop e no acumulado geral
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 bg-slate-50">
                  <th className="py-2.5 px-3 font-semibold">Fábrica</th>
                  {analytics.activeDropKeys.map((dk) => (
                    <th
                      key={dk}
                      className="py-2.5 px-2.5 text-center font-mono font-semibold"
                    >
                      {dk}
                    </th>
                  ))}
                  <th className="py-2.5 px-3 text-right font-semibold">
                    OTIF Geral
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {analytics.supplierRows.map((row) => (
                  <tr key={row.factory.code} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 font-semibold text-slate-900 whitespace-nowrap">
                      {row.factory.code}
                    </td>
                    {analytics.activeDropKeys.map((dk) => {
                      const val = row.otifByDrop[dk];
                      return (
                        <td
                          key={dk}
                          className="py-2.5 px-2.5 text-center font-mono tabular-nums"
                        >
                          {val === null ? (
                            <span className="text-slate-300">—</span>
                          ) : (
                            <span
                              className={`font-semibold ${
                                val >= 90
                                  ? 'text-emerald-700'
                                  : val >= 75
                                    ? 'text-amber-700'
                                    : 'text-red-600'
                              }`}
                            >
                              {val}%
                            </span>
                          )}
                        </td>
                      );
                    })}
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      <span
                        className={`font-bold ${
                          row.otifPct >= 90
                            ? 'text-emerald-700'
                            : row.otifPct >= 75
                              ? 'text-amber-700'
                              : 'text-red-600'
                        }`}
                      >
                        {row.otifPct}%
                      </span>
                    </td>
                  </tr>
                ))}

                {/* Linha consolidada Geral */}
                {analytics.dropSeries.length > 0 && (
                  <tr className="border-t-2 border-slate-200 bg-slate-50/80 font-semibold">
                    <td className="py-2.5 px-3 text-slate-900">Geral</td>
                    {analytics.dropSeries.map((d) => (
                      <td
                        key={d.drop}
                        className="py-2.5 px-2.5 text-center font-mono tabular-nums text-slate-900"
                      >
                        {d.otifPct}%
                      </td>
                    ))}
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-800">
                      {analytics.otifPairsPct}%
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Volume x OTIF por Destino */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-teal-700" />
                <span>Volume × OTIF por Destino</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Volume total programado (pares), participação e pontualidade por CD/país de destino
              </p>
            </div>
          </div>

          {analytics.destinationRows.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Sem destinos no filtro atual.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
              {analytics.destinationRows.map((dest) => {
                const barWidth = Math.max(
                  4,
                  Math.round((dest.totalPairs / maxDestPairs) * 100)
                );
                return (
                  <div
                    key={dest.destination}
                    className="space-y-1 py-1 border-b border-slate-100 last:border-b-0"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-semibold text-slate-900">
                          {dest.destination}
                        </span>
                        <span className="text-[11px] text-slate-400 truncate">
                          {dest.country}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 font-mono tabular-nums shrink-0">
                        <span className="text-slate-900 font-semibold">
                          {dest.totalPairs.toLocaleString('pt-BR')} p
                        </span>
                        <span className="text-slate-400 text-[11px]">
                          ({dest.volumePct}%)
                        </span>
                        <span
                          className={`font-bold min-w-[46px] text-right ${
                            dest.otifPct >= 90
                              ? 'text-emerald-700'
                              : dest.otifPct >= 75
                                ? 'text-amber-700'
                                : 'text-red-600'
                          }`}
                        >
                          {dest.otifPct}% OTIF
                        </span>
                      </div>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden flex">
                      <div
                        className="h-full bg-teal-600 transition-all duration-300"
                        style={{
                          width: `${Math.round(
                            (barWidth * dest.otifPct) / 100
                          )}%`,
                        }}
                        title={`On Time: ${dest.onTimePairs.toLocaleString('pt-BR')} p`}
                      />
                      <div
                        className="h-full bg-red-400 transition-all duration-300"
                        style={{
                          width: `${Math.max(
                            0,
                            barWidth -
                              Math.round((barWidth * dest.otifPct) / 100)
                          )}%`,
                        }}
                        title={`Em atraso: ${dest.delayedPairs.toLocaleString('pt-BR')} p`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* =====================================================
          SEÇÃO 3: JUSTIFICATIVAS OTIF + TREEMAP ATRASOS (ESTILO POWER BI)
      ===================================================== */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Tabela + Donut: Pares por Justificativa */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Pares por Justificativa (OTIF)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Distribuição dos pares entre On Time, Operacional, Qualidade, Material e Desenvolvimento
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
            {/* Mini tabela resumo igual ao screenshot */}
            <div className="md:col-span-5 overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-1.5 pr-2 font-semibold">Justificativa</th>
                    <th className="py-1.5 px-2 text-right font-semibold">
                      Pares
                    </th>
                    <th className="py-1.5 pl-2 text-right font-semibold">%</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {analytics.reasonRows.map((r) => (
                    <tr key={r.reason}>
                      <td className="py-1.5 pr-2 text-slate-800 font-medium flex items-center gap-1.5">
                        <span
                          className="w-2 h-2 rounded-sm shrink-0"
                          style={{ backgroundColor: r.color }}
                        />
                        <span className="truncate">{r.reason}</span>
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums text-slate-900">
                        {r.pairs.toLocaleString('pt-BR')}
                      </td>
                      <td className="py-1.5 pl-2 text-right font-mono tabular-nums text-slate-600">
                        {r.pct}%
                      </td>
                    </tr>
                  ))}
                  <tr className="border-t border-slate-300 font-bold text-slate-900">
                    <td className="py-1.5 pr-2">Total</td>
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                      {analytics.totalPairs.toLocaleString('pt-BR')}
                    </td>
                    <td className="py-1.5 pl-2 text-right font-mono tabular-nums">
                      100%
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Donut */}
            <div className="md:col-span-7">
              <SvgDonutChart
                slices={analytics.reasonRows.map((r) => ({
                  key: r.reason,
                  label: r.reason,
                  value: r.pairs,
                  pct: r.pct,
                  color: r.color,
                }))}
                centerValue={formatCompactPairs(analytics.totalPairs)}
                centerLabel="pares"
                unitSuffix="p"
              />
            </div>
          </div>
        </div>

        {/* Treemap Proporcional: Pares em Atraso por Justificativa */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Pares em Atraso por Justificativa
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Participação proporcional de cada motivo dentro dos{' '}
                <strong className="text-slate-700 font-mono">
                  {analytics.delayedPairs.toLocaleString('pt-BR')} pares
                </strong>{' '}
                com desvio de Ex-Factory
              </p>
            </div>
          </div>

          {analytics.delayReasonBlocks.length === 0 ? (
            <div className="flex-1 min-h-[200px] rounded-lg border border-dashed border-emerald-200 bg-emerald-50/40 flex flex-col items-center justify-center text-center p-6">
              <CheckCircle2 className="w-7 h-7 text-emerald-600 mb-2" />
              <div className="text-xs font-semibold text-emerald-900">
                100% On-Time no filtro atual
              </div>
              <div className="text-xs text-emerald-700 mt-0.5">
                Nenhum par em atraso registrado para os critérios selecionados.
              </div>
            </div>
          ) : (
            <div className="flex-1 min-h-[210px] flex rounded-lg overflow-hidden border border-slate-200 gap-0.5 bg-white">
              {analytics.delayReasonBlocks.map((block) => (
                <div
                  key={block.reason}
                  title={`${block.reason}: ${block.pairs.toLocaleString('pt-BR')} pares (${block.pct}%)`}
                  style={{
                    flexGrow: Math.max(8, block.pct),
                    flexBasis: 0,
                    backgroundColor: block.color,
                  }}
                  className="p-3 text-white flex flex-col justify-between min-w-[68px] transition-opacity hover:opacity-95"
                >
                  <div className="space-y-0.5">
                    <div className="text-xs font-semibold leading-tight truncate">
                      {block.reason}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums opacity-90 truncate">
                      {formatCompactPairs(block.pairs)}
                    </div>
                  </div>
                  <div className="text-xs font-mono tabular-nums font-bold">
                    {block.pct}%
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* =====================================================
          SEÇÃO 4: SEMANAS DE ATRASO & MODELOS EM ATRASO POR JUSTIFICATIVA (SIMILAR AO SCREENSHOT)
      ===================================================== */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Semanas de Atraso de Produção */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Semanas de Atraso de Produção
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Soma de pares atrasados agrupados por semanas de desvio Ex-Factory
              </p>
            </div>
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md shrink-0">
              <button
                type="button"
                onClick={() => setWeekSortMode('pairs')}
                className={`px-2 py-1 text-[10px] font-medium rounded transition-colors ${
                  weekSortMode === 'pairs'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                Por Volume
              </button>
              <button
                type="button"
                onClick={() => setWeekSortMode('weeks')}
                className={`px-2 py-1 text-[10px] font-medium rounded transition-colors ${
                  weekSortMode === 'weeks'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                Por Semana
              </button>
            </div>
          </div>

          {analytics.weekDelayRows.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">
              Nenhuma semana de atraso no filtro atual.
            </div>
          ) : (
            <div>
              <div className="flex items-end gap-3 h-56 px-2 border-b border-slate-200 pb-2 overflow-x-auto">
                {analytics.weekDelayRows.map((w) => {
                  const barH = Math.max(
                    12,
                    Math.round((w.pairs / maxWeekDelayPairs) * 168)
                  );
                  return (
                    <div
                      key={w.weeks}
                      className="flex-1 min-w-[54px] flex flex-col items-center justify-end h-full"
                    >
                      <span className="text-[11px] font-mono tabular-nums font-semibold text-slate-800 mb-1 whitespace-nowrap">
                        {formatCompactPairs(w.pairs)}
                      </span>
                      <div
                        title={`${w.weeks} semana(s) de atraso: ${w.pairs.toLocaleString('pt-BR')} pares (${w.skus} SKUs)`}
                        className="w-full max-w-[52px] rounded-t-sm bg-[#0284c7] hover:bg-[#0369a1] transition-all duration-300"
                        style={{ height: `${barH}px` }}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="flex items-center gap-3 px-2 pt-2 overflow-x-auto">
                {analytics.weekDelayRows.map((w) => (
                  <div
                    key={w.weeks}
                    className="flex-1 min-w-[54px] text-center text-xs font-mono font-semibold text-slate-700"
                  >
                    {w.weeks} sem
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Modelos em Atraso x Justificativa */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Modelos em Atraso × Justificativa (Pares)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Clique em qualquer modelo para filtrar toda a tela · exibindo os {topDelayedModels.length} modelos com maior atraso
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
              {DELAY_REASON_ORDER.map((r) => (
                <span key={r} className="inline-flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: REASON_COLOR_MAP[r] }}
                  />
                  <span>{r}</span>
                </span>
              ))}
            </div>
          </div>

          {topDelayedModels.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">
              Nenhum modelo com atraso de produção no filtro selecionado.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <div className="min-w-[560px]">
                <div className="flex items-end gap-2.5 h-56 px-2 border-b border-slate-200 pb-2">
                  {topDelayedModels.map((m) => {
                    const totalH = Math.max(
                      18,
                      Math.round(
                        (m.totalDelayedPairs / maxModelDelayPairs) * 168
                      )
                    );
                    const isSelectedModel = prodModelFilter === m.model;
                    return (
                      <button
                        key={m.model}
                        type="button"
                        onClick={() =>
                          setProdModelFilter((prev) =>
                            prev === m.model ? 'ALL' : m.model
                          )
                        }
                        title={`${m.model}: ${m.totalDelayedPairs.toLocaleString('pt-BR')} pares em atraso (clique para filtrar)`}
                        className={`flex-1 min-w-[44px] flex flex-col items-center justify-end h-full group focus:outline-none ${
                          prodModelFilter !== 'ALL' && !isSelectedModel
                            ? 'opacity-45'
                            : ''
                        }`}
                      >
                        <span className="text-[10px] font-mono tabular-nums font-semibold text-slate-800 mb-1 whitespace-nowrap">
                          {formatCompactPairs(m.totalDelayedPairs)}
                        </span>
                        <div
                          className={`w-full max-w-[48px] flex flex-col-reverse rounded-t-sm overflow-hidden transition-transform group-hover:scale-[1.03] ${
                            isSelectedModel ? 'ring-2 ring-slate-900' : ''
                          }`}
                          style={{ height: `${totalH}px` }}
                        >
                          {DELAY_REASON_ORDER.map((rKey) => {
                            const segPairs = m.byReason[rKey] || 0;
                            if (segPairs <= 0) return null;
                            const segPct =
                              (segPairs / m.totalDelayedPairs) * 100;
                            return (
                              <div
                                key={rKey}
                                style={{
                                  height: `${segPct}%`,
                                  backgroundColor: REASON_COLOR_MAP[rKey],
                                }}
                                title={`${m.model} · ${rKey}: ${segPairs.toLocaleString('pt-BR')} p`}
                              />
                            );
                          })}
                        </div>
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-start gap-2.5 px-2 pt-2">
                  {topDelayedModels.map((m) => (
                    <div
                      key={m.model}
                      className="flex-1 min-w-[44px] text-center text-[10px] font-mono font-medium text-slate-700 truncate"
                      title={m.model}
                    >
                      {m.model}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* =====================================================
          SEÇÃO 5: FORECAST POR COLEÇÃO (AW27) × VOLUME ALOCADO POR FABRICANTE
      ===================================================== */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-2.5">
            <Target className="w-5 h-5 text-teal-700 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Forecast de Produção por Coleção × Volume Alocado por Fabricante
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Cadastre a meta de pares prevista para cada fábrica na coleção e acompanhe até onde a capacidade já foi ocupada em pedidos
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-medium text-slate-500">
                Coleção:
              </span>
              <select
                value={forecastSeason}
                onChange={(e) => setForecastSeason(e.target.value)}
                className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-slate-900"
              >
                {seasonOptions.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            {canManageForecast && !showNewSeasonInput && (
              <button
                type="button"
                onClick={() => setShowNewSeasonInput(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nova Coleção</span>
              </button>
            )}

            {showNewSeasonInput && (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={newSeasonInput}
                  onChange={(e) => setNewSeasonInput(e.target.value)}
                  placeholder="Ex: SS28"
                  className="w-24 px-2.5 py-1 text-xs font-mono uppercase border border-slate-300 rounded-lg"
                />
                <button
                  type="button"
                  onClick={handleAddSeason}
                  className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
                >
                  Usar
                </button>
                <button
                  type="button"
                  onClick={() => setShowNewSeasonInput(false)}
                  className="px-2 py-1 text-xs text-slate-500 hover:text-slate-800"
                >
                  Cancelar
                </button>
              </div>
            )}

            <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setForecastCompareScope('season')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors ${
                  forecastCompareScope === 'season'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                Pedidos {forecastSeason}
              </button>
              <button
                type="button"
                onClick={() => setForecastCompareScope('all')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors ${
                  forecastCompareScope === 'all'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                Toda Carteira
              </button>
            </div>
          </div>
        </div>

        {/* Mini KPIs do Forecast */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-[11px] text-slate-500">
              Forecast Cadastrado ({forecastSeason})
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
              {forecastAnalysis.totalForecast.toLocaleString('pt-BR')} p
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-[11px] text-slate-500">
              Alocado para Produzir (
              {forecastCompareScope === 'season' ? forecastSeason : 'Carteira'})
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-teal-700 mt-0.5">
              {forecastAnalysis.totalAllocated.toLocaleString('pt-BR')} p
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-[11px] text-slate-500">
              Saldo Disponível p/ Alocar
            </div>
            <div
              className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${
                forecastAnalysis.totalBalance < 0
                  ? 'text-red-600'
                  : 'text-slate-900'
              }`}
            >
              {forecastAnalysis.totalForecast > 0
                ? `${forecastAnalysis.totalBalance.toLocaleString('pt-BR')} p`
                : '—'}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-[11px] text-slate-500">Ocupação Geral</div>
            <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
              {forecastAnalysis.totalForecast > 0
                ? `${forecastAnalysis.totalOccupancyPct}%`
                : 'Aguardando Forecast'}
            </div>
          </div>
        </div>

        {forecastSavedMsg && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-900 flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{forecastSavedMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Cadastro por Fabricante */}
          <form
            onSubmit={handleSaveForecast}
            className="lg:col-span-5 border border-slate-200 rounded-lg overflow-hidden"
          >
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800">
                Cadastro de Forecast · {forecastSeason}
              </span>
              {canManageForecast && (
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-teal-700 text-white text-xs font-medium hover:bg-teal-800"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Salvar Forecast</span>
                </button>
              )}
            </div>

            <div className="divide-y divide-slate-100">
              {forecastAnalysis.rows.map((row) => (
                <div
                  key={row.factory.code}
                  className="px-4 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900">
                      {row.factory.code}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {row.factory.city}/{row.factory.state}
                      {row.updatedAt
                        ? ` · salvo em ${formatDateTimeBR(row.updatedAt).slice(0, 10)}`
                        : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <input
                      type="number"
                      min={0}
                      step={100}
                      disabled={!canManageForecast}
                      value={draftForecasts[row.factory.code] ?? ''}
                      onChange={(e) => {
                        setForecastSavedMsg(null);
                        setDraftForecasts((prev) => ({
                          ...prev,
                          [row.factory.code]: e.target.value,
                        }));
                      }}
                      placeholder="Ex: 80000"
                      className="w-32 px-2.5 py-1.5 text-xs font-mono tabular-nums text-right border border-slate-300 rounded-lg bg-white disabled:bg-slate-50"
                    />
                    <span className="text-[11px] text-slate-400">pares</span>
                  </div>
                </div>
              ))}
            </div>
          </form>

          {/* Gráfico Visual: Forecast vs Alocado para Produzir */}
          <div className="lg:col-span-7 border border-slate-200 rounded-lg p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-800">
                Progresso de Alocação vs. Forecast ({forecastSeason})
              </div>
              <div className="flex items-center gap-4 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-sm bg-teal-600" />
                  <span>Alocado em Pedidos</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-sm bg-slate-200 border border-slate-300" />
                  <span>Forecast Total</span>
                </span>
              </div>
            </div>

            <div className="space-y-4">
              {forecastAnalysis.rows.map((row) => {
                const forecastBarPct =
                  row.forecastPairs > 0
                    ? Math.max(
                        4,
                        Math.round(
                          (row.forecastPairs / forecastAnalysis.maxScalePairs) *
                            100
                        )
                      )
                    : 0;
                const allocatedBarPct =
                  row.allocatedToProducePairs > 0
                    ? Math.max(
                        4,
                        Math.round(
                          (row.allocatedToProducePairs /
                            forecastAnalysis.maxScalePairs) *
                            100
                        )
                      )
                    : 0;
                const isOverForecast =
                  row.forecastPairs > 0 &&
                  row.allocatedToProducePairs > row.forecastPairs;

                return (
                  <div key={row.factory.code} className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900">
                        {row.factory.code}
                      </span>
                      <div className="font-mono tabular-nums text-[11px] text-slate-700 flex items-center gap-2">
                        <span>
                          <strong className="text-teal-700">
                            {row.allocatedToProducePairs.toLocaleString('pt-BR')}
                          </strong>{' '}
                          /{' '}
                          {row.forecastPairs > 0
                            ? `${row.forecastPairs.toLocaleString('pt-BR')} p`
                            : 'sem forecast'}
                        </span>
                        {row.forecastPairs > 0 && (
                          <span
                            className={`font-bold ${
                              isOverForecast
                                ? 'text-red-600'
                                : row.occupancyPct >= 85
                                  ? 'text-amber-700'
                                  : 'text-teal-700'
                            }`}
                          >
                            ({row.occupancyPct}%)
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Barra dupla sobreposta */}
                    <div className="relative w-full h-5 bg-slate-100 rounded-md overflow-hidden border border-slate-200/70">
                      {forecastBarPct > 0 && (
                        <div
                          className="absolute inset-y-0 left-0 bg-slate-200/90 border-r-2 border-slate-500 transition-all duration-300"
                          style={{ width: `${forecastBarPct}%` }}
                          title={`Forecast ${forecastSeason}: ${row.forecastPairs.toLocaleString('pt-BR')} pares`}
                        />
                      )}
                      {allocatedBarPct > 0 && (
                        <div
                          className={`absolute inset-y-0.5 left-0 rounded-r-sm transition-all duration-300 ${
                            isOverForecast ? 'bg-red-500/85' : 'bg-teal-600/90'
                          }`}
                          style={{ width: `${allocatedBarPct}%` }}
                          title={`Alocado para produzir: ${row.allocatedToProducePairs.toLocaleString('pt-BR')} pares`}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================
          SEÇÃO 6: TABELA CONSOLIDADA DE DESEMPENHO POR FORNECEDOR + CANAL
      ===================================================== */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <FactoryIcon className="w-4 h-4 text-slate-500" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Desempenho Detalhado por Fornecedor (Fábrica)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Pontualidade Ex-Factory, pares sem alteração de data, desvio médio, revisões liberadas e volume alocado em embarques
              </p>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[980px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-3 px-4">Fábrica</th>
                <th className="py-3 px-4 text-right">Pedidos / Pares</th>
                <th className="py-3 px-4 text-right">Sem Alt. Data</th>
                <th className="py-3 px-4 text-right">Alocado Embarque</th>
                <th className="py-3 px-4 w-44">OTIF Ex-Factory</th>
                <th className="py-3 px-4 text-right">Desvio Médio</th>
                <th className="py-3 px-4 text-right">Atraso XF (Pares)</th>
                <th className="py-3 px-4 text-right">Revisão Liberada</th>
                <th className="py-3 px-4">Principais Motivos</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {analytics.supplierRows.map((m) => (
                <tr key={m.factory.code} className="hover:bg-slate-50">
                  <td className="py-3.5 px-4">
                    <div className="font-semibold text-slate-900">
                      {m.factory.code}
                    </div>
                    <div className="text-xs text-slate-500 truncate max-w-[210px]">
                      {m.factory.name} · {m.factory.city}/{m.factory.state}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                    <div className="font-medium text-slate-900">
                      {m.totalPairs.toLocaleString('pt-BR')}
                    </div>
                    <div className="text-xs text-slate-500">
                      {m.orderCount} pedido(s) · {m.skuCount} SKUs
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-teal-700 font-medium">
                    {m.noDateChangePairs.toLocaleString('pt-BR')}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700">
                    {m.allocatedPairs.toLocaleString('pt-BR')}
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="flex items-center justify-between text-xs font-mono tabular-nums mb-1">
                      <span
                        className={`font-semibold ${
                          m.otifPct >= 90
                            ? 'text-emerald-700'
                            : m.otifPct >= 75
                              ? 'text-amber-700'
                              : 'text-red-600'
                        }`}
                      >
                        {m.otifPct}%
                      </span>
                      <span className="text-slate-400">Meta 90%</span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          m.otifPct >= 90
                            ? 'bg-emerald-600'
                            : m.otifPct >= 75
                              ? 'bg-amber-500'
                              : 'bg-red-600'
                        }`}
                        style={{ width: `${m.otifPct}%` }}
                      />
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                    <span
                      className={
                        m.avgDelayDays > 2
                          ? 'text-red-600 font-semibold'
                          : 'text-slate-700'
                      }
                    >
                      +{m.avgDelayDays}d
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-red-700">
                    {m.delayedPairs.toLocaleString('pt-BR')}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700">
                    {m.techApprovedCount}/{m.orderCount}
                  </td>
                  <td className="py-3.5 px-4 text-xs text-slate-600">
                    {m.reasons.length > 0 ? m.reasons.join(', ') : 'On Time'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
