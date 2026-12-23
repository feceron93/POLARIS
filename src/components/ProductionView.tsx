import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Edit3,
  FileSpreadsheet,
  Search,
  Ship,
} from 'lucide-react';
import { usePlanning } from '../context/PlanningContext';
import {
  ConfirmationReason,
  FactoryCode,
  PurchaseOrder,
  PurchaseOrderSku,
  TechnicalReviewStatus,
} from '../types/planning';
import {
  buildAllocationMaps,
  diffDays,
  exportToCsv,
  formatCurrency,
  formatDateBR,
  getOrderAggregates,
  hasSkuShipmentConflict,
} from '../utils/formatters';
import { TechReviewBadge } from './StatusIndicator';
import { UnallocatedPoolView } from './UnallocatedPoolView';

const PAGE_SIZE = 50;

interface ProductionViewProps {
  initialOrderId?: string | null;
  initialViewMode?: 'orders' | 'pool';
  viewTrigger?: number;
  onShipmentCreated?: (shipmentId: string) => void;
  onGoToShipments?: () => void;
}

export const ProductionView: React.FC<ProductionViewProps> = ({
  initialOrderId,
  initialViewMode = 'orders',
  viewTrigger = 0,
  onShipmentCreated,
  onGoToShipments,
}) => {
  const {
    currentUser,
    factories,
    orders,
    shipments,
    priceList,
    updateSkuExFactory,
    updateOrderReview,
  } = usePlanning();

  const canEditExFactory = currentUser.permissions.canEditExFactory;
  const canEditReview = currentUser.permissions.canEditReview;
  const canExportProduction = currentUser.permissions.canExportProduction;

  const [search, setSearch] = useState('');
  const [vendorFilter, setVendorFilter] = useState<'ALL' | FactoryCode>('ALL');
  const [hubFilter, setHubFilter] = useState<string>('ALL');
  const [reviewFilter, setReviewFilter] = useState<'ALL' | TechnicalReviewStatus>('ALL');
  const [page, setPage] = useState(1);

  const [productionMode, setProductionMode] = useState<'orders' | 'pool'>(
    initialViewMode
  );

  useEffect(() => {
    setProductionMode(initialViewMode);
  }, [initialViewMode, viewTrigger]);

  // When a PO is clicked, show the Inside-Order SKU view
  const [openedOrderId, setOpenedOrderId] = useState<string | null>(
    initialOrderId || null
  );

  useEffect(() => {
    if (initialOrderId) {
      setProductionMode('orders');
      setOpenedOrderId(initialOrderId);
    } else {
      setOpenedOrderId(null);
    }
  }, [initialOrderId, viewTrigger]);

  // Inline SKU Ex-Factory editor inside the opened PO
  const [editingSkuId, setEditingSkuId] = useState<string | null>(null);
  const [skuNewLastXf, setSkuNewLastXf] = useState('');
  const [skuNewReason, setSkuNewReason] = useState<ConfirmationReason>('On Time');
  const [skuNewNotes, setSkuNewNotes] = useState('');

  // PO Review editor inside the opened PO
  const [reviewEditing, setReviewEditing] = useState(false);
  const [reviewStatusDraft, setReviewStatusDraft] =
    useState<TechnicalReviewStatus>('Liberada');
  const [reviewerDraft, setReviewerDraft] = useState(
    'Patrícia Nogueira (Eng. Produto)'
  );
  const [reviewNotesDraft, setReviewNotesDraft] = useState('');

  const allocMaps = useMemo(() => buildAllocationMaps(shipments), [shipments]);

  const availableHubs = useMemo(
    () => Array.from(new Set(orders.map((o) => o.destinationHub))).sort(),
    [orders]
  );

  useEffect(() => {
    setPage(1);
  }, [search, vendorFilter, hubFilter, reviewFilter]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((order) => {
      if (vendorFilter !== 'ALL' && order.vendor !== vendorFilter) return false;
      if (hubFilter !== 'ALL' && order.destinationHub !== hubFilter) return false;
      if (reviewFilter !== 'ALL' && order.reviewStatus !== reviewFilter) return false;

      if (!q) return true;
      const linked = allocMaps.poLinkedShipmentsMap.get(order.id);
      return (
        order.poNumber.toLowerCase().includes(q) ||
        order.customer.toLowerCase().includes(q) ||
        order.destinationHub.toLowerCase().includes(q) ||
        order.country.toLowerCase().includes(q) ||
        Boolean(
          linked?.some((l) =>
            l.shipment.vejaReference.toLowerCase().includes(q)
          )
        ) ||
        order.skus.some(
          (s) =>
            s.materialCode.toLowerCase().includes(q) ||
            s.model.toLowerCase().includes(q)
        )
      );
    });
  }, [orders, search, vendorFilter, hubFilter, reviewFilter, allocMaps]);

  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedOrders = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredOrders.slice(start, start + PAGE_SIZE);
  }, [filteredOrders, safePage]);

  const summaryTotals = useMemo(() => {
    let pairs = 0;
    let amount = 0;
    let toShip = 0;
    filteredOrders.forEach((order) => {
      const agg = getOrderAggregates(order);
      pairs += agg.totalPairs;
      amount += agg.totalAmount;
      const alloc = allocMaps.poAllocatedMap.get(order.id) || 0;
      toShip += Math.max(0, agg.totalPairs - alloc);
    });
    return { pairs, amount, toShip, count: filteredOrders.length };
  }, [filteredOrders, allocMaps]);

  const openedOrder: PurchaseOrder | undefined = useMemo(
    () => orders.find((o) => o.id === openedOrderId),
    [orders, openedOrderId]
  );

  const handleOpenOrder = (order: PurchaseOrder) => {
    setOpenedOrderId(order.id);
    setEditingSkuId(null);
    setReviewEditing(false);
    setReviewStatusDraft(order.reviewStatus);
    setReviewerDraft(order.reviewer || 'Patrícia Nogueira (Eng. Produto)');
    setReviewNotesDraft(order.technicalNotes || '');
  };

  const handleStartEditSku = (sku: PurchaseOrderSku) => {
    setEditingSkuId(sku.id);
    setSkuNewLastXf(sku.lastXfDate);
    setSkuNewReason(sku.confirmationReason);
    setSkuNewNotes(sku.notes || '');
  };

  const priceGenericMap = useMemo(() => {
    const map = new Map<string, string>();
    priceList.forEach((p) => {
      if (!p.genericRef) return;
      const sap = (p.sapReference || p.skuCode).trim().toUpperCase();
      const fac = p.factoryCode.trim().toUpperCase();
      const drop = p.drop.trim().toUpperCase();
      map.set(`${fac}::${drop}::${sap}`, p.genericRef);
      if (!map.has(`${fac}::${sap}`)) {
        map.set(`${fac}::${sap}`, p.genericRef);
      }
      if (!map.has(sap)) {
        map.set(sap, p.genericRef);
      }
    });
    return map;
  }, [priceList]);

  const resolveGenericRef = (order: PurchaseOrder, sku: PurchaseOrderSku) => {
    const sap = sku.materialCode.trim().toUpperCase();
    const fac = order.vendor.trim().toUpperCase();
    const drop = order.seasonDrop.trim().toUpperCase();
    const fromPriceList =
      priceGenericMap.get(`${fac}::${drop}::${sap}`) ||
      priceGenericMap.get(`${fac}::${sap}`) ||
      priceGenericMap.get(sap);
    if (fromPriceList) return fromPriceList;

    const modelPrefixMatch = sku.model.match(/^([A-Z0-9]+)\s+\([^)]+\)$/i);
    if (modelPrefixMatch) return modelPrefixMatch[1].toUpperCase();

    const kidSizeMatch = sap.match(/^([A-Z]{2}\d{7}[A-Z])\d{3}$/);
    if (kidSizeMatch) return kidSizeMatch[1];

    return sku.materialCode;
  };

  const handleExportCsv = () => {
    const headers = [
      'drop',
      'Pedido',
      'fabrica',
      'destino',
      'referencia completa',
      'referencia generica',
      'modelo',
      'material',
      'cor',
      'ex factory',
      'revisão',
      'Pares',
      'valor unitario',
      'valor total da linha',
    ];
    const rows = filteredOrders.flatMap((order) =>
      order.skus.map((sku) => {
        const unitPrice = sku.pairs > 0 ? sku.amount / sku.pairs : 0;
        return [
          order.seasonDrop,
          order.poNumber,
          order.vendor,
          order.destinationHub,
          sku.materialCode,
          resolveGenericRef(order, sku),
          sku.model,
          sku.fabric,
          sku.color,
          formatDateBR(sku.lastXfDate),
          order.reviewStatus,
          sku.pairs,
          unitPrice.toFixed(2).replace('.', ','),
          sku.amount.toFixed(2).replace('.', ','),
        ];
      })
    );
    exportToCsv(
      `pedidos_itens_${new Date().toISOString().slice(0, 10)}.csv`,
      headers,
      rows
    );
  };

  // --- VISÃO DE DENTRO DO PEDIDO (SKUs que compõem o pedido) ---
  if (openedOrder) {
    const agg = getOrderAggregates(openedOrder);
    const totalAllocated = allocMaps.poAllocatedMap.get(openedOrder.id) || 0;
    const totalToShip = Math.max(0, agg.totalPairs - totalAllocated);
    const linkedShipments =
      allocMaps.poLinkedShipmentsMap.get(openedOrder.id) || [];

    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setOpenedOrderId(null)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Voltar para lista de Pedidos</span>
          </button>

          <div className="text-xs font-mono text-slate-500">
            {openedOrder.productionSeason} · Drop {openedOrder.seasonDrop} ·{' '}
            {openedOrder.segment}
          </div>
        </div>

        {/* Order Header Card (Aggregated Order Info + Revisão Liberada/Pendente) */}
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pb-5 border-b border-slate-200">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="font-semibold text-slate-900">
                  {openedOrder.vendor}
                </span>
                <span aria-hidden="true">·</span>
                <span>{openedOrder.destinationHub}</span>
                <span aria-hidden="true">·</span>
                <span>{openedOrder.country}</span>
                <span aria-hidden="true">·</span>
                <span>{openedOrder.salesChannel}</span>
              </div>
              <h2 className="text-xl font-semibold text-slate-900 font-mono">
                Pedido {openedOrder.poNumber} — {openedOrder.customer}
              </h2>
              <div className="text-xs text-slate-500">
                QC: {openedOrder.qualityControlReq} · Selo:{' '}
                {openedOrder.shoeBoxSeal} · Etiqueta:{' '}
                {openedOrder.specialLabelling}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <div className="px-3.5 py-2 rounded-lg bg-slate-50 border border-slate-200 flex items-center gap-3">
                <div>
                  <div className="text-[11px] text-slate-500">Revisão Técnica</div>
                  <div className="mt-0.5">
                    <TechReviewBadge status={openedOrder.reviewStatus} />
                  </div>
                </div>
                {canEditReview && (
                  <button
                    type="button"
                    onClick={() => setReviewEditing((v) => !v)}
                    className="px-2.5 py-1 rounded border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Alterar
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Inline Technical Review Editor */}
          {reviewEditing && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                updateOrderReview(
                  openedOrder.id,
                  reviewStatusDraft,
                  reviewerDraft,
                  reviewNotesDraft
                );
                setReviewEditing(false);
              }}
              className="p-4 rounded-lg bg-slate-50 border border-slate-200 grid grid-cols-1 md:grid-cols-4 gap-3 items-end"
            >
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Status da Revisão
                </label>
                <select
                  value={reviewStatusDraft}
                  onChange={(e) =>
                    setReviewStatusDraft(e.target.value as TechnicalReviewStatus)
                  }
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Liberada">Liberada</option>
                  <option value="Pendente">Pendente</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Responsável Técnico
                </label>
                <input
                  type="text"
                  required
                  value={reviewerDraft}
                  onChange={(e) => setReviewerDraft(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Notas Técnicas
                </label>
                <input
                  type="text"
                  value={reviewNotesDraft}
                  onChange={(e) => setReviewNotesDraft(e.target.value)}
                  placeholder="Observações da revisão..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="flex-1 px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700"
                >
                  Salvar Revisão
                </button>
                <button
                  type="button"
                  onClick={() => setReviewEditing(false)}
                  className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-700"
                >
                  Cancelar
                </button>
              </div>
            </form>
          )}

          {/* Aggregated KPIs inside the PO */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 text-xs">
            <div>
              <div className="text-slate-500">Total Pares</div>
              <div className="text-base font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
                {agg.totalPairs.toLocaleString('pt-BR')}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Valor Total</div>
              <div className="text-base font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
                {formatCurrency(agg.totalAmount, openedOrder.currency)}
              </div>
            </div>
            <div>
              <div className="text-slate-500">1º XF / Last XF</div>
              <div className="text-sm font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
                {formatDateBR(agg.firstXf)} → {formatDateBR(agg.lastXf)}
              </div>
            </div>
            <div>
              <div className="text-slate-500">WH Date</div>
              <div className="text-sm font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
                {formatDateBR(openedOrder.whDate)}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Saldo Sem Embarque</div>
              <div className="text-base font-semibold font-mono tabular-nums text-blue-700 mt-0.5">
                {totalToShip.toLocaleString('pt-BR')} pares
              </div>
            </div>
            <div>
              <div className="text-slate-500">Veja Reference</div>
              <div className="text-sm font-semibold font-mono text-slate-900 mt-0.5">
                {linkedShipments.length > 0
                  ? linkedShipments
                      .map((l) => l.shipment.vejaReference)
                      .join(', ')
                  : 'Sem embarque'}
              </div>
            </div>
          </div>
        </div>

        {/* SKU Lines Table inside the PO */}
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                SKUs que compõem o Pedido ({openedOrder.skus.length} linhas)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Cada SKU pode possuir sua própria data de Ex-Factory e alocação independente em embarque
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[1000px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Item · SKU</th>
                  <th className="py-3 px-4">Modelo · Material · Cor</th>
                  <th className="py-3 px-4 text-right">Qtd (Pares)</th>
                  <th className="py-3 px-4 text-right">Valor</th>
                  <th className="py-3 px-4">1º XF</th>
                  <th className="py-3 px-4">Last XF (Confirmado)</th>
                  <th className="py-3 px-4">Status / Motivo</th>
                  <th className="py-3 px-4 text-right">Saldo / Veja Ref</th>
                  <th className="py-3 px-4 text-right">Editar XF</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {openedOrder.skus.map((sku) => {
                  const skuAlloc = allocMaps.skuAllocatedMap.get(sku.id) || 0;
                  const skuFree = Math.max(0, sku.pairs - skuAlloc);
                  const skuDelay = diffDays(sku.plannedXfDate, sku.lastXfDate);
                  const skuShipments =
                    allocMaps.skuShipmentsMap.get(sku.id) || [];
                  const hasConflict = skuShipments.some(
                    (s) => hasSkuShipmentConflict(sku, s).hasConflict
                  );
                  const isEditing = editingSkuId === sku.id;

                  return (
                    <React.Fragment key={sku.id}>
                      <tr
                        className={
                          hasConflict ? 'bg-red-50/40' : 'hover:bg-slate-50'
                        }
                      >
                        <td className="py-3.5 px-4 font-mono">
                          <div className="font-semibold text-slate-900">
                            {sku.materialCode}
                          </div>
                          <div className="text-xs text-slate-500">
                            Item {sku.itemNumber} · {sku.department}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-medium text-slate-900">
                            {sku.model}
                          </div>
                          <div className="text-xs text-slate-500">
                            {sku.fabric} · {sku.color}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {sku.pairs.toLocaleString('pt-BR')}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-900">
                          {formatCurrency(sku.amount, openedOrder.currency)}
                        </td>
                        <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-slate-600">
                          {formatDateBR(sku.firstXfDate)}
                        </td>
                        <td className="py-3.5 px-4 font-mono tabular-nums">
                          <span
                            className={`font-semibold ${
                              skuDelay > 0 ? 'text-red-600' : 'text-slate-900'
                            }`}
                          >
                            {formatDateBR(sku.lastXfDate)}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-xs">
                          {skuDelay > 0 ? (
                            <div className="text-red-600 font-medium inline-flex items-center gap-1">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              <span>Atraso +{skuDelay}d</span>
                            </div>
                          ) : (
                            <div className="text-emerald-700 font-medium inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>On Time</span>
                            </div>
                          )}
                          <div className="text-slate-500 mt-0.5">
                            {sku.confirmationReason}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs">
                          <div
                            className={`font-semibold ${
                              skuFree > 0 ? 'text-blue-700' : 'text-slate-500'
                            }`}
                          >
                            {skuFree > 0
                              ? `${skuFree.toLocaleString('pt-BR')}p livre`
                              : '100% alocado'}
                          </div>
                          <div className="text-slate-500 mt-0.5">
                            {skuShipments.length > 0
                              ? skuShipments
                                  .map((s) => s.vejaReference)
                                  .join(', ')
                              : 'Sem embarque'}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {canEditExFactory ? (
                            <button
                              type="button"
                              onClick={() => handleStartEditSku(sku)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>Atualizar XF</span>
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">
                              Somente leitura
                            </span>
                          )}
                        </td>
                      </tr>

                      {isEditing && (
                        <tr className="bg-slate-50">
                          <td colSpan={9} className="p-4">
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                updateSkuExFactory(
                                  openedOrder.id,
                                  sku.id,
                                  skuNewLastXf,
                                  skuNewReason,
                                  skuNewNotes
                                );
                                setEditingSkuId(null);
                              }}
                              className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end"
                            >
                              <div>
                                <label className="block text-xs font-medium text-slate-700 mb-1">
                                  Novo Last XF ({sku.materialCode})
                                </label>
                                <input
                                  type="date"
                                  required
                                  value={skuNewLastXf}
                                  onChange={(e) =>
                                    setSkuNewLastXf(e.target.value)
                                  }
                                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-medium text-slate-700 mb-1">
                                  Motivo
                                </label>
                                <select
                                  value={skuNewReason}
                                  onChange={(e) =>
                                    setSkuNewReason(
                                      e.target.value as ConfirmationReason
                                    )
                                  }
                                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                                >
                                  <option value="On Time">On Time</option>
                                  <option value="Operacional">
                                    Operacional
                                  </option>
                                  <option value="Qualidade">Qualidade</option>
                                  <option value="Material">Material</option>
                                  <option value="Desenvolvimento">
                                    Desenvolvimento
                                  </option>
                                  <option value="Aguardando Confirmação">
                                    Aguardando Confirmação
                                  </option>
                                </select>
                              </div>
                              <div>
                                <label className="block text-xs font-medium text-slate-700 mb-1">
                                  Observação
                                </label>
                                <input
                                  type="text"
                                  value={skuNewNotes}
                                  onChange={(e) =>
                                    setSkuNewNotes(e.target.value)
                                  }
                                  placeholder="Detalhes da alteração..."
                                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                                />
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="submit"
                                  className="flex-1 px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700"
                                >
                                  Salvar &amp; Notificar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingSkuId(null)}
                                  className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-700"
                                >
                                  Cancelar
                                </button>
                              </div>
                            </form>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  const modeSwitcherBar = (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div>
        <h2 className="text-xl font-semibold text-slate-900 tracking-tight">
          {productionMode === 'orders'
            ? 'Pedidos — Carteira de Produção'
            : 'Saldo a Embarcar — Disponibilidade por SKU'}
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          {productionMode === 'orders'
            ? 'Acompanhe prazos Ex-Factory, revisão técnica e saldo por pedido.'
            : 'Selecione SKUs com saldo livre e monte ou complemente um embarque.'}
        </p>
      </div>

      <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-lg self-start sm:self-auto shrink-0">
        <button
          type="button"
          onClick={() => setProductionMode('orders')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
            productionMode === 'orders'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <ClipboardList className="w-3.5 h-3.5" />
          <span>Carteira de Pedidos</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setOpenedOrderId(null);
            setProductionMode('pool');
          }}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
            productionMode === 'pool'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Ship className="w-3.5 h-3.5" />
          <span>Saldo a Embarcar</span>
        </button>
      </div>
    </div>
  );

  // --- VISÃO SALDO A EMBARCAR DENTRO DE PEDIDOS ---
  if (productionMode === 'pool') {
    return (
      <div className="space-y-4">
        {modeSwitcherBar}
        <UnallocatedPoolView
          onShipmentCreated={(shipmentId) => {
            if (onShipmentCreated) {
              onShipmentCreated(shipmentId);
            }
          }}
          onOpenConsolidationQueue={onGoToShipments}
        />
      </div>
    );
  }

  // --- TELA GERAL DE PEDIDOS: 1 LINHA ÚNICA POR PEDIDO ---
  return (
    <div className="space-y-4">
      {modeSwitcherBar}

      {/* Top Totals + Quick Slicers */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-3 border-b border-slate-200">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-8">
            <div>
              <div className="text-xs text-slate-500">Pedidos (Filtro)</div>
              <div className="text-xl font-semibold font-mono tabular-nums text-slate-900">
                {summaryTotals.count}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Total Pares</div>
              <div className="text-xl font-semibold font-mono tabular-nums text-slate-900">
                {summaryTotals.pairs.toLocaleString('pt-BR')}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Valor Total</div>
              <div className="text-xl font-semibold font-mono tabular-nums text-slate-900">
                {formatCurrency(summaryTotals.amount, 'BRL')}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Saldo Sem Embarque</div>
              <div className="text-xl font-semibold font-mono tabular-nums text-blue-700">
                {summaryTotals.toShip.toLocaleString('pt-BR')}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!canEditExFactory && (
              <span className="text-xs text-slate-500 px-2.5 py-1.5 rounded-lg bg-slate-100">
                Modo Leitura ({currentUser.name})
              </span>
            )}
            {canExportProduction && (
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Exportar CSV</span>
              </button>
            )}
          </div>
        </div>

        {/* Slicers: Fábrica, Destino, Revisão e Busca */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg overflow-x-auto">
              {['ALL', ...factories.map((f) => f.code)].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setVendorFilter(v)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    vendorFilter === v
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {v === 'ALL' ? 'Todas Fábricas' : v}
                </button>
              ))}
            </div>

            <select
              value={hubFilter}
              onChange={(e) => setHubFilter(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              <option value="ALL">Destino: Todos</option>
              {availableHubs.map((hub) => (
                <option key={hub} value={hub}>
                  {hub}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
              {(['ALL', 'Liberada', 'Pendente'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setReviewFilter(r)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    reviewFilter === r
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {r === 'ALL' ? 'Revisão: Todas' : r}
                </button>
              ))}
            </div>
          </div>

          <div className="relative w-full lg:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar pedido, customer, SKU..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
          </div>
        </div>
      </div>

      {/* Exact 1-Row-Per-Order Table with Requested 14 Columns */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full text-left border-collapse min-w-[1220px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-3 px-3">DROP</th>
                <th className="py-3 px-3">Nº PEDIDO</th>
                <th className="py-3 px-3">SEGMENTO</th>
                <th className="py-3 px-3">FÁBRICA</th>
                <th className="py-3 px-3 text-right">PARES</th>
                <th className="py-3 px-3 text-right">VALOR</th>
                <th className="py-3 px-3">1º XF</th>
                <th className="py-3 px-3">LAST XF</th>
                <th className="py-3 px-3">PROD STATUS</th>
                <th className="py-3 px-3">REVISÃO</th>
                <th className="py-3 px-3">DESTINO</th>
                <th className="py-3 px-3">CUSTOMER</th>
                <th className="py-3 px-3">WH DATE</th>
                <th className="py-3 px-3">VEJA REFERENCE</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {paginatedOrders.length === 0 ? (
                <tr>
                  <td
                    colSpan={14}
                    className="py-12 text-center text-sm text-slate-500"
                  >
                    Nenhum pedido encontrado.
                  </td>
                </tr>
              ) : (
                paginatedOrders.map((order) => {
                  const agg = getOrderAggregates(order);
                  const linked =
                    allocMaps.poLinkedShipmentsMap.get(order.id) || [];
                  const hasConflict = linked.some(({ shipment }) =>
                    order.skus.some(
                      (sku) => hasSkuShipmentConflict(sku, shipment).hasConflict
                    )
                  );

                  return (
                    <tr
                      key={order.id}
                      onClick={() => handleOpenOrder(order)}
                      className={`hover:bg-slate-50 cursor-pointer transition-colors ${
                        hasConflict ? 'bg-red-50/40' : ''
                      }`}
                    >
                      <td className="py-3 px-3 font-mono text-slate-600 whitespace-nowrap">
                        {order.seasonDrop}
                      </td>
                      <td className="py-3 px-3 font-mono font-semibold text-blue-700 whitespace-nowrap">
                        {order.poNumber}
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-700 whitespace-nowrap">
                        {order.segment}
                      </td>
                      <td className="py-3 px-3 font-semibold text-slate-900 whitespace-nowrap">
                        {order.vendor}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                        {agg.totalPairs.toLocaleString('pt-BR')}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                        {formatCurrency(agg.totalAmount, order.currency)}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {formatDateBR(agg.firstXf)}
                      </td>
                      <td
                        className={`py-3 px-3 font-mono tabular-nums font-semibold whitespace-nowrap ${
                          agg.isDelayed ? 'text-red-600' : 'text-slate-900'
                        }`}
                      >
                        {formatDateBR(agg.lastXf)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {agg.isDelayed ? (
                          <span className="inline-flex items-center gap-1 font-medium text-red-600">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>Atraso +{agg.maxDelayDays}d</span>
                          </span>
                        ) : (
                          <span className="text-emerald-700 font-medium">
                            On Time
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <TechReviewBadge status={order.reviewStatus} />
                      </td>
                      <td className="py-3 px-3 font-medium text-slate-900 whitespace-nowrap">
                        {order.destinationHub}
                      </td>
                      <td className="py-3 px-3 text-slate-700 whitespace-nowrap">
                        {order.customer}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {formatDateBR(order.whDate)}
                      </td>
                      <td className="py-3 px-3 font-mono whitespace-nowrap">
                        {linked.length > 0 ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-blue-700">
                            <span>
                              {linked
                                .map((l) => l.shipment.vejaReference)
                                .join(', ')}
                            </span>
                            {hasConflict && (
                              <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                            )}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {filteredOrders.length > PAGE_SIZE && (
          <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
            <div className="font-mono tabular-nums">
              Mostrando{' '}
              <span className="font-semibold text-slate-900">
                {(safePage - 1) * PAGE_SIZE + 1}–
                {Math.min(safePage * PAGE_SIZE, filteredOrders.length)}
              </span>{' '}
              de{' '}
              <span className="font-semibold text-slate-900">
                {filteredOrders.length}
              </span>{' '}
              pedidos
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Anterior</span>
              </button>
              <span className="font-mono tabular-nums px-2">
                Página {safePage} de {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40"
              >
                <span>Próxima</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
