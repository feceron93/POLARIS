import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  ClipboardList,
  FileCheck2,
  Filter,
  Package,
  RotateCcw,
  Ship,
} from 'lucide-react';
import { usePlanning } from '../context/PlanningContext';
import { getOrderAggregates } from '../utils/formatters';

const FACTORY_COLORS = [
  { bg: 'bg-blue-600', hover: 'hover:bg-blue-700', dot: 'bg-blue-600' },
  { bg: 'bg-teal-500', hover: 'hover:bg-teal-600', dot: 'bg-teal-500' },
  { bg: 'bg-violet-500', hover: 'hover:bg-violet-600', dot: 'bg-violet-500' },
  { bg: 'bg-amber-500', hover: 'hover:bg-amber-600', dot: 'bg-amber-500' },
  { bg: 'bg-rose-500', hover: 'hover:bg-rose-600', dot: 'bg-rose-500' },
  { bg: 'bg-sky-500', hover: 'hover:bg-sky-600', dot: 'bg-sky-500' },
  { bg: 'bg-emerald-600', hover: 'hover:bg-emerald-700', dot: 'bg-emerald-600' },
];

export const OverviewView: React.FC = () => {
  const { factories, orders, shipments } = usePlanning();

  const [factoryFilter, setFactoryFilter] = useState<string>('ALL');
  const [dropFilter, setDropFilter] = useState<string>('ALL');
  const [destinationFilter, setDestinationFilter] = useState<string>('ALL');
  const [reviewFilter, setReviewFilter] = useState<
    'ALL' | 'Liberada' | 'Pendente'
  >('ALL');

  const factoryColorMap = useMemo(() => {
    const map = new Map<string, (typeof FACTORY_COLORS)[number]>();
    factories.forEach((f, idx) => {
      map.set(f.code, FACTORY_COLORS[idx % FACTORY_COLORS.length]);
    });
    return map;
  }, [factories]);

  const dropOptions = useMemo(() => {
    const set = new Set<string>();
    orders.forEach((o) => {
      if (o.seasonDrop) set.add(o.seasonDrop);
    });
    return Array.from(set).sort();
  }, [orders]);

  const destinationOptions = useMemo(() => {
    const set = new Set<string>();
    orders.forEach((o) => {
      if (o.destinationHub) set.add(o.destinationHub);
    });
    return Array.from(set).sort();
  }, [orders]);

  const hasActiveFilter =
    factoryFilter !== 'ALL' ||
    dropFilter !== 'ALL' ||
    destinationFilter !== 'ALL' ||
    reviewFilter !== 'ALL';

  const resetFilters = () => {
    setFactoryFilter('ALL');
    setDropFilter('ALL');
    setDestinationFilter('ALL');
    setReviewFilter('ALL');
  };

  // Pedidos filtrados sem o filtro de DROP (mantém todas as colunas de DROP comparáveis no gráfico)
  const ordersWithoutDropFilter = useMemo(() => {
    return orders.filter((o) => {
      if (factoryFilter !== 'ALL' && o.vendor !== factoryFilter) return false;
      if (
        destinationFilter !== 'ALL' &&
        o.destinationHub !== destinationFilter
      ) {
        return false;
      }
      if (reviewFilter !== 'ALL' && o.reviewStatus !== reviewFilter) {
        return false;
      }
      return true;
    });
  }, [orders, factoryFilter, destinationFilter, reviewFilter]);

  const filteredOrders = useMemo(() => {
    if (dropFilter === 'ALL') return ordersWithoutDropFilter;
    return ordersWithoutDropFilter.filter((o) => o.seasonDrop === dropFilter);
  }, [ordersWithoutDropFilter, dropFilter]);

  const poAllocatedByStage = useMemo(() => {
    const map = new Map<
      string,
      {
        totalAllocated: number;
        delivered: number;
        shipped: number;
        instructed: number;
        pendingInstruction: number;
        shipmentIds: Set<string>;
      }
    >();

    shipments.forEach((s) => {
      const stage: 'delivered' | 'shipped' | 'instructed' | 'pendingInstruction' =
        s.status === 'Entregue no CD'
          ? 'delivered'
          : s.status === 'Em Trânsito' || s.status === 'No Destino'
          ? 'shipped'
          : s.status === 'Instrução Enviada' ||
            s.status === 'Booking Confirmado' ||
            s.instructionStatus === 'Enviada'
          ? 'instructed'
          : 'pendingInstruction';

      s.allocations.forEach((a) => {
        let entry = map.get(a.poId);
        if (!entry) {
          entry = {
            totalAllocated: 0,
            delivered: 0,
            shipped: 0,
            instructed: 0,
            pendingInstruction: 0,
            shipmentIds: new Set<string>(),
          };
          map.set(a.poId, entry);
        }
        entry.totalAllocated += a.allocatedPairs;
        entry[stage] += a.allocatedPairs;
        entry.shipmentIds.add(s.id);
      });
    });

    return map;
  }, [shipments]);

  const summary = useMemo(() => {
    let totalPairs = 0;
    let totalSkus = 0;
    let totalCubage = 0;
    let reviewedPairs = 0;
    let reviewedOrdersCount = 0;
    let pendingOrdersCount = 0;

    let pairsInShipments = 0;
    let deliveredPairs = 0;
    let shippedPairs = 0;
    let instructedPairs = 0;
    let allocatedPendingInstructionPairs = 0;

    const linkedShipmentIds = new Set<string>();

    filteredOrders.forEach((order) => {
      const agg = getOrderAggregates(order);
      totalPairs += agg.totalPairs;
      totalSkus += order.skus.length;
      totalCubage += agg.totalCubage;

      if (order.reviewStatus === 'Liberada') {
        reviewedPairs += agg.totalPairs;
        reviewedOrdersCount += 1;
      } else {
        pendingOrdersCount += 1;
      }

      const alloc = poAllocatedByStage.get(order.id);
      if (alloc) {
        pairsInShipments += alloc.totalAllocated;
        deliveredPairs += alloc.delivered;
        shippedPairs += alloc.shipped;
        instructedPairs += alloc.instructed;
        allocatedPendingInstructionPairs += alloc.pendingInstruction;
        alloc.shipmentIds.forEach((id) => linkedShipmentIds.add(id));
      }
    });

    const pendingReviewPairs = Math.max(0, totalPairs - reviewedPairs);
    const unallocatedPairs = Math.max(0, totalPairs - pairsInShipments);
    const withoutInstructionPairs =
      unallocatedPairs + allocatedPendingInstructionPairs;

    const shipmentScope = hasActiveFilter
      ? shipments.filter((s) => linkedShipmentIds.has(s.id))
      : shipments;

    const shipmentsCount = shipmentScope.length;
    const deliveredShipmentsCount = shipmentScope.filter(
      (s) => s.status === 'Entregue no CD'
    ).length;
    const activeShipmentsCount = shipmentsCount - deliveredShipmentsCount;

    return {
      totalPairs,
      totalSkus,
      totalCubage,
      reviewedPairs,
      pendingReviewPairs,
      reviewedOrdersCount,
      pendingOrdersCount,
      pairsInShipments,
      unallocatedPairs,
      deliveredPairs,
      shippedPairs,
      instructedPairs,
      allocatedPendingInstructionPairs,
      withoutInstructionPairs,
      shipmentsCount,
      activeShipmentsCount,
      deliveredShipmentsCount,
    };
  }, [filteredOrders, poAllocatedByStage, shipments, hasActiveFilter]);

  // Gráfico de colunas: cada coluna é um DROP, empilhando o volume por Fábrica dentro do DROP
  const dropChartData = useMemo(() => {
    const groups = new Map<
      string,
      {
        drop: string;
        ordersCount: number;
        totalPairs: number;
        byFactory: Map<string, number>;
      }
    >();

    dropOptions.forEach((drop) => {
      groups.set(drop, {
        drop,
        ordersCount: 0,
        totalPairs: 0,
        byFactory: new Map<string, number>(),
      });
    });

    ordersWithoutDropFilter.forEach((order) => {
      const drop = order.seasonDrop || 'S/ Drop';
      let item = groups.get(drop);
      if (!item) {
        item = {
          drop,
          ordersCount: 0,
          totalPairs: 0,
          byFactory: new Map<string, number>(),
        };
        groups.set(drop, item);
      }

      const orderPairs = getOrderAggregates(order).totalPairs;
      item.ordersCount += 1;
      item.totalPairs += orderPairs;
      item.byFactory.set(
        order.vendor,
        (item.byFactory.get(order.vendor) || 0) + orderPairs
      );
    });

    const rows = Array.from(groups.values()).sort((a, b) =>
      a.drop.localeCompare(b.drop)
    );
    const totalScopePairs = rows.reduce((s, r) => s + r.totalPairs, 0);
    const maxPairs = Math.max(...rows.map((r) => r.totalPairs), 1);
    const niceStep = Math.pow(10, Math.floor(Math.log10(maxPairs)));
    const yMax = Math.max(
      100,
      Math.ceil((maxPairs * 1.12) / (niceStep / 2)) * (niceStep / 2)
    );

    const activeFactoriesOrder = factories
      .map((f) => f.code)
      .filter((code) => factoryFilter === 'ALL' || factoryFilter === code);

    return {
      rows: rows.map((r) => {
        const segments = activeFactoriesOrder
          .map((code) => {
            const pairs = r.byFactory.get(code) || 0;
            const shareInDropPct =
              r.totalPairs > 0 ? Math.round((pairs / r.totalPairs) * 100) : 0;
            const heightInBarPct =
              r.totalPairs > 0 ? (pairs / r.totalPairs) * 100 : 0;
            return {
              factoryCode: code,
              pairs,
              shareInDropPct,
              heightInBarPct,
              color:
                factoryColorMap.get(code) || FACTORY_COLORS[0],
            };
          })
          .filter((seg) => seg.pairs > 0);

        return {
          drop: r.drop,
          ordersCount: r.ordersCount,
          totalPairs: r.totalPairs,
          segments,
          sharePct:
            totalScopePairs > 0
              ? Math.round((r.totalPairs / totalScopePairs) * 100)
              : 0,
        };
      }),
      yMax,
      totalScopePairs,
      activeFactoriesOrder,
    };
  }, [
    dropOptions,
    ordersWithoutDropFilter,
    factories,
    factoryFilter,
    factoryColorMap,
  ]);

  const pct = (part: number) =>
    summary.totalPairs > 0 ? Math.round((part / summary.totalPairs) * 100) : 0;

  const reviewedPct = pct(summary.reviewedPairs);
  const inShipmentsPct = pct(summary.pairsInShipments);

  return (
    <div className="space-y-6">
      {/* Barra de Filtros: Fábrica (botões), Revisão Técnica (botões), Drop & Warehouse (select) */}
      <section className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
            <Filter className="w-3.5 h-3.5 text-slate-500" />
            <span>Filtros da Visão Geral</span>
            <span className="font-normal text-slate-500 font-mono tabular-nums">
              ({filteredOrders.length} de {orders.length} pedidos)
            </span>
          </div>
          {hasActiveFilter && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Limpar filtros</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-end">
          {/* Fábrica - Botões */}
          <div className="xl:col-span-5">
            <label className="block text-[11px] font-medium text-slate-500 mb-1.5">
              Fábrica
            </label>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setFactoryFilter('ALL')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                  factoryFilter === 'ALL'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                Todas
              </button>
              {factories.map((f) => {
                const active = factoryFilter === f.code;
                const dotColor = factoryColorMap.get(f.code)?.dot || 'bg-blue-600';
                return (
                  <button
                    key={f.code}
                    type="button"
                    title={`${f.name} (${f.city}/${f.state})`}
                    onClick={() =>
                      setFactoryFilter((prev) =>
                        prev === f.code ? 'ALL' : f.code
                      )
                    }
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`}
                    />
                    <span>{f.code}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Revisão Técnica - Botões */}
          <div className="xl:col-span-3">
            <label className="block text-[11px] font-medium text-slate-500 mb-1.5">
              Revisão Técnica
            </label>
            <div className="flex flex-wrap gap-1.5">
              {(['ALL', 'Liberada', 'Pendente'] as const).map((status) => {
                const active = reviewFilter === status;
                const label = status === 'ALL' ? 'Todas' : status;
                return (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setReviewFilter(status)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Drop - Select */}
          <div className="xl:col-span-2">
            <label className="block text-[11px] font-medium text-slate-500 mb-1.5">
              Drop
            </label>
            <select
              value={dropFilter}
              onChange={(e) => setDropFilter(e.target.value)}
              className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg bg-white text-slate-800"
            >
              <option value="ALL">Todos os Drops ({dropOptions.length})</option>
              {dropOptions.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          {/* Warehouse Destino - Select */}
          <div className="xl:col-span-2">
            <label className="block text-[11px] font-medium text-slate-500 mb-1.5">
              Warehouse Destino
            </label>
            <select
              value={destinationFilter}
              onChange={(e) => setDestinationFilter(e.target.value)}
              className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg bg-white text-slate-800"
            >
              <option value="ALL">
                Todos os Destinos ({destinationOptions.length})
              </option>
              {destinationOptions.map((dest) => (
                <option key={dest} value={dest}>
                  {dest}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* 5 Cards Principais (Atualizáveis conforme Filtro) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Volume Total de Pares</span>
            <Package className="w-4 h-4 text-slate-500 shrink-0" />
          </div>
          <div className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {summary.totalPairs.toLocaleString('pt-BR')}
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            {summary.totalSkus.toLocaleString('pt-BR')} SKUs ·{' '}
            {summary.totalCubage.toFixed(0)} m³
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Pares Liberados (Revisão)</span>
            <FileCheck2 className="w-4 h-4 text-emerald-600 shrink-0" />
          </div>
          <div className="text-2xl font-semibold text-emerald-700 font-mono tabular-nums">
            {summary.reviewedPairs.toLocaleString('pt-BR')}
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            {reviewedPct}% liberado ·{' '}
            {summary.pendingReviewPairs.toLocaleString('pt-BR')}p pendente
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Pares em Embarques</span>
            <Ship className="w-4 h-4 text-blue-600 shrink-0" />
          </div>
          <div className="text-2xl font-semibold text-blue-700 font-mono tabular-nums">
            {summary.pairsInShipments.toLocaleString('pt-BR')}
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            {inShipmentsPct}% alocado ·{' '}
            {summary.unallocatedPairs.toLocaleString('pt-BR')}p livre
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Quantidade de Pedidos</span>
            <ClipboardList className="w-4 h-4 text-indigo-600 shrink-0" />
          </div>
          <div className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {filteredOrders.length.toLocaleString('pt-BR')}
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            {summary.reviewedOrdersCount} liberado(s) ·{' '}
            {summary.pendingOrdersCount} pendente(s)
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Quantidade de Embarques</span>
            <Ship className="w-4 h-4 text-sky-600 shrink-0" />
          </div>
          <div className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {summary.shipmentsCount.toLocaleString('pt-BR')}
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            {summary.activeShipmentsCount} ativo(s) ·{' '}
            {summary.deliveredShipmentsCount} entregue(s)
          </div>
        </div>
      </section>

      {/* Distribuição de Volume por Etapa Logística */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Distribuição de Volume por Etapa Logística
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Acompanhamento de pares sem instrução, instruídos, embarcados e entregues no CD conforme filtros aplicados
            </p>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-600">
            Total Selecionado:{' '}
            <span className="font-semibold text-slate-900">
              {summary.totalPairs.toLocaleString('pt-BR')} pares
            </span>
          </div>
        </div>

        {/* Barra Segmentada */}
        <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden flex">
          <div
            title={`Entregue: ${summary.deliveredPairs.toLocaleString('pt-BR')}p`}
            className="bg-emerald-600 h-full transition-all duration-300"
            style={{ width: `${pct(summary.deliveredPairs)}%` }}
          />
          <div
            title={`Embarcado: ${summary.shippedPairs.toLocaleString('pt-BR')}p`}
            className="bg-blue-600 h-full transition-all duration-300"
            style={{ width: `${pct(summary.shippedPairs)}%` }}
          />
          <div
            title={`Instruído: ${summary.instructedPairs.toLocaleString('pt-BR')}p`}
            className="bg-sky-400 h-full transition-all duration-300"
            style={{ width: `${pct(summary.instructedPairs)}%` }}
          />
          <div
            title={`Sem Instrução: ${summary.withoutInstructionPairs.toLocaleString('pt-BR')}p`}
            className="bg-amber-400 h-full transition-all duration-300"
            style={{ width: `${pct(summary.withoutInstructionPairs)}%` }}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-1">
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span className="font-medium">Volume Sem Instrução</span>
              <span className="font-mono text-amber-700 font-semibold">
                {pct(summary.withoutInstructionPairs)}%
              </span>
            </div>
            <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
              {summary.withoutInstructionPairs.toLocaleString('pt-BR')} pares
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
              {summary.unallocatedPairs.toLocaleString('pt-BR')}p sem embarque ·{' '}
              {summary.allocatedPendingInstructionPairs.toLocaleString('pt-BR')}
              p em planejado
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span className="font-medium">Volume Instruído</span>
              <span className="font-mono text-sky-700 font-semibold">
                {pct(summary.instructedPairs)}%
              </span>
            </div>
            <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
              {summary.instructedPairs.toLocaleString('pt-BR')} pares
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Instrução enviada ou booking confirmado aguardando saída
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span className="font-medium">Volume Embarcado</span>
              <span className="font-mono text-blue-700 font-semibold">
                {pct(summary.shippedPairs)}%
              </span>
            </div>
            <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
              {summary.shippedPairs.toLocaleString('pt-BR')} pares
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Em trânsito internacional ou no destino aguardando CD
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span className="font-medium">Volume Entregue</span>
              <span className="font-mono text-emerald-700 font-semibold">
                {pct(summary.deliveredPairs)}%
              </span>
            </div>
            <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
              {summary.deliveredPairs.toLocaleString('pt-BR')} pares
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Recebido no CD de destino final
            </div>
          </div>
        </div>
      </section>

      {/* Gráfico de Colunas: Quantidade de Pares por DROP (Volume por Fábrica dentro do DROP) */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0 mt-0.5">
              <BarChart3 className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Quantidade de Pares por DROP (Por Fábrica)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Volume total de pares por DROP detalhado por fábrica (clique em uma coluna para filtrar pelo DROP)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
            {dropChartData.activeFactoriesOrder.map((code) => {
              const color = factoryColorMap.get(code) || FACTORY_COLORS[0];
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() =>
                    setFactoryFilter((prev) => (prev === code ? 'ALL' : code))
                  }
                  className="inline-flex items-center gap-1.5 hover:text-slate-900 transition-colors"
                >
                  <span
                    className={`w-3 h-3 rounded-sm inline-block ${color.dot}`}
                  />
                  <span className="font-medium">{code}</span>
                </button>
              );
            })}
            {dropFilter !== 'ALL' && (
              <button
                type="button"
                onClick={() => setDropFilter('ALL')}
                className="px-2 py-1 rounded bg-blue-50 text-blue-700 border border-blue-200 font-medium hover:bg-blue-100 transition-colors"
              >
                DROP ativo: {dropFilter} (Mostrar todos)
              </button>
            )}
          </div>
        </div>

        {dropChartData.rows.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            Nenhum pedido encontrado com os filtros atuais.
          </div>
        ) : (
          <div className="pt-2">
            {/* Área do Gráfico de Colunas */}
            <div className="relative pl-16 pr-2 pt-6 pb-2">
              {/* Linhas de Grade Horizontais */}
              <div className="relative h-64 border-b border-l border-slate-200">
                {[1, 0.75, 0.5, 0.25, 0].map((ratio) => {
                  const tickVal = Math.round(dropChartData.yMax * ratio);
                  return (
                    <div
                      key={ratio}
                      className="absolute left-0 right-0 flex items-center pointer-events-none"
                      style={{ bottom: `${ratio * 100}%` }}
                    >
                      <span className="-ml-16 w-14 pr-2 text-right text-[11px] font-mono tabular-nums text-slate-400">
                        {tickVal.toLocaleString('pt-BR')}
                      </span>
                      {ratio > 0 && (
                        <div className="w-full border-t border-dashed border-slate-200" />
                      )}
                    </div>
                  );
                })}

                {/* Colunas por DROP empilhando Fábricas */}
                <div className="relative z-10 h-full flex items-end justify-around gap-4 sm:gap-8 px-4 sm:px-10">
                  {dropChartData.rows.map((row) => {
                    const totalHeightPct = Math.min(
                      100,
                      (row.totalPairs / dropChartData.yMax) * 100
                    );
                    const isSelected = dropFilter === row.drop;
                    const isDimmed =
                      dropFilter !== 'ALL' && dropFilter !== row.drop;

                    const tooltipText = `${row.drop}: ${row.totalPairs.toLocaleString(
                      'pt-BR'
                    )} pares\n${row.segments
                      .map(
                        (s) =>
                          `• ${s.factoryCode}: ${s.pairs.toLocaleString(
                            'pt-BR'
                          )}p (${s.shareInDropPct}%)`
                      )
                      .join('\n')}`;

                    return (
                      <button
                        key={row.drop}
                        type="button"
                        onClick={() =>
                          setDropFilter((prev) =>
                            prev === row.drop ? 'ALL' : row.drop
                          )
                        }
                        title={tooltipText}
                        className={`group flex-1 max-w-[150px] h-full flex flex-col items-center justify-end focus:outline-none transition-opacity ${
                          isDimmed
                            ? 'opacity-40 hover:opacity-80'
                            : 'opacity-100'
                        }`}
                      >
                        {/* Rótulo de Quantidade acima da Coluna */}
                        <div className="mb-1.5 text-center">
                          <span
                            className={`text-xs sm:text-sm font-mono tabular-nums font-semibold ${
                              isSelected ? 'text-blue-700' : 'text-slate-800'
                            }`}
                          >
                            {row.totalPairs.toLocaleString('pt-BR')}
                          </span>
                        </div>

                        {/* Corpo da Coluna Empilhada por Fábrica */}
                        <div
                          className={`w-full max-w-[84px] rounded-t-md overflow-hidden flex flex-col-reverse justify-start transition-all duration-300 border ${
                            isSelected
                              ? 'border-slate-900 ring-2 ring-blue-200'
                              : 'border-slate-300/80 group-hover:border-slate-500'
                          }`}
                          style={{
                            height: `${Math.max(
                              row.totalPairs > 0 ? 4 : 0,
                              totalHeightPct
                            )}%`,
                          }}
                        >
                          {row.segments.map((seg) => (
                            <div
                              key={seg.factoryCode}
                              title={`${seg.factoryCode}: ${seg.pairs.toLocaleString(
                                'pt-BR'
                              )} pares (${seg.shareInDropPct}% de ${row.drop})`}
                              className={`w-full ${seg.color.bg} ${seg.color.hover} border-t border-white/25 first:border-t-0 flex items-center justify-center transition-colors`}
                              style={{ height: `${seg.heightInBarPct}%` }}
                            >
                              {seg.heightInBarPct >= 16 &&
                                totalHeightPct >= 35 && (
                                  <span className="text-[10px] font-mono font-semibold text-white/95 leading-none select-none">
                                    {seg.factoryCode}
                                  </span>
                                )}
                            </div>
                          ))}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Rótulos do Eixo X + Breakdown por Fábrica dentro do DROP */}
              <div className="flex justify-around gap-4 sm:gap-8 px-4 sm:px-10 pt-3">
                {dropChartData.rows.map((row) => {
                  const isSelected = dropFilter === row.drop;
                  const isDimmed =
                    dropFilter !== 'ALL' && dropFilter !== row.drop;
                  return (
                    <div
                      key={row.drop}
                      className={`flex-1 max-w-[150px] text-center transition-opacity ${
                        isDimmed ? 'opacity-50' : 'opacity-100'
                      }`}
                    >
                      <div
                        className={`text-sm font-semibold ${
                          isSelected ? 'text-blue-700' : 'text-slate-900'
                        }`}
                      >
                        {row.drop}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5 mb-2">
                        {row.ordersCount} pedidos · {row.sharePct}%
                      </div>

                      <div className="space-y-1 text-left bg-slate-50 border border-slate-200/80 rounded-md px-2 py-1.5">
                        {row.segments.map((seg) => (
                          <div
                            key={seg.factoryCode}
                            className="flex items-center justify-between gap-1.5 text-[11px] font-mono tabular-nums"
                          >
                            <span className="inline-flex items-center gap-1 text-slate-700 font-sans font-medium truncate">
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${seg.color.dot}`}
                              />
                              {seg.factoryCode}
                            </span>
                            <span className="text-slate-800 font-semibold">
                              {seg.pairs.toLocaleString('pt-BR')}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
