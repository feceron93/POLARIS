import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Anchor,
  Archive,
  ArrowLeft,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Globe,
  LayoutGrid,
  Lock,
  MapPin,
  Package,
  Plane,
  Search,
  Ship,
  Table2,
  Truck,
  Warehouse,
} from 'lucide-react';
import { usePlanning } from '../context/PlanningContext';
import {
  ConsolidationPackingListData,
  ConsolidationRequest,
  FactoryCode,
  PurchaseOrder,
  PurchaseOrderSku,
  Shipment,
  ShipmentAllocation,
  ShipmentStatus,
} from '../types/planning';
import {
  diffDays,
  exportToCsv,
  formatDateBR,
  formatDateTimeBR,
  getShipmentMetrics,
  hasSkuShipmentConflict,
} from '../utils/formatters';
import { downloadTextFile } from '../utils/shippingEmail';
import { ShipmentLogisticsMap } from './ShipmentLogisticsMap';
import { ShipmentWeekCalendar } from './ShipmentWeekCalendar';
import { ShipmentStatusBadge } from './StatusIndicator';

const SHIPMENT_STAGES: ShipmentStatus[] = [
  'Planejado',
  'Instrução Enviada',
  'Booking Confirmado',
  'Em Trânsito',
  'No Destino',
  'Entregue no CD',
];

interface AdvShipmentsPanelProps {
  allowedDestinations: string[];
  myRequests: ConsolidationRequest[];
  initialShipmentId?: string | null;
  shipmentTrigger?: number;
  onOpenRequest: (requestId: string) => void;
}

interface AdvGroupedPoAllocation {
  order: PurchaseOrder;
  items: {
    allocation: ShipmentAllocation;
    sku: PurchaseOrderSku;
    conflict: { hasConflict: boolean; daysPastDeadline: number };
    allocatedCubage: number;
  }[];
  totalPairs: number;
  totalCubage: number;
  hasConflict: boolean;
}

function downloadAdvPackingList(
  pl: ConsolidationPackingListData,
  code: string
) {
  const fileName = pl.fileName || `PL_${code}.xlsx`;
  if (pl.fileDataUrl) {
    const link = document.createElement('a');
    link.href = pl.fileDataUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return;
  }
  if (pl.fileContentPreview) {
    downloadTextFile(pl.fileName || `PL_${code}.txt`, pl.fileContentPreview);
  }
}

export const AdvShipmentsPanel: React.FC<AdvShipmentsPanelProps> = ({
  allowedDestinations,
  myRequests,
  initialShipmentId,
  shipmentTrigger,
  onOpenRequest,
}) => {
  const { factories, orders, shipments } = usePlanning();

  const allowedSet = useMemo(
    () =>
      new Set(allowedDestinations.map((d) => d.trim().toUpperCase()).filter(Boolean)),
    [allowedDestinations]
  );

  const orderMap = useMemo(
    () => new Map(orders.map((o) => [o.id, o])),
    [orders]
  );

  const requestByCodeMap = useMemo(
    () =>
      new Map(
        myRequests.map((r) => [r.requestCode.trim().toUpperCase(), r])
      ),
    [myRequests]
  );

  const requestByShipmentIdMap = useMemo(() => {
    const map = new Map<string, ConsolidationRequest>();
    myRequests.forEach((r) => {
      if (r.createdShipmentId) map.set(r.createdShipmentId, r);
    });
    return map;
  }, [myRequests]);

  // Strictly scope shipments to ADV's allowed destinations (zero access to other markets)
  const scopedShipments = useMemo(() => {
    if (allowedSet.size === 0) return [];
    return shipments.filter((s) => {
      const destHub = (s.destinationFacility || '').trim().toUpperCase();
      if (allowedSet.has(destHub)) return true;
      if (
        s.consolidationRequestCode &&
        requestByCodeMap.has(s.consolidationRequestCode.trim().toUpperCase())
      ) {
        return true;
      }
      return s.allocations.some((alloc) => {
        const order = orderMap.get(alloc.poId);
        return (
          order &&
          allowedSet.has((order.destinationHub || '').trim().toUpperCase())
        );
      });
    });
  }, [shipments, allowedSet, requestByCodeMap, orderMap]);

  const activeShipments = useMemo(
    () => scopedShipments.filter((s) => !s.archived),
    [scopedShipments]
  );

  const archivedShipments = useMemo(
    () =>
      scopedShipments
        .filter((s) => Boolean(s.archived))
        .sort((a, b) =>
          (b.archivedAt || b.updatedAt).localeCompare(a.archivedAt || a.updatedAt)
        ),
    [scopedShipments]
  );

  const [activeShipmentId, setActiveShipmentId] = useState<string | null>(
    initialShipmentId || null
  );

  useEffect(() => {
    if (initialShipmentId) {
      const allowed = scopedShipments.some((s) => s.id === initialShipmentId);
      if (allowed) {
        setActiveShipmentId(initialShipmentId);
      }
    }
  }, [initialShipmentId, shipmentTrigger, scopedShipments]);

  const [viewMode, setViewMode] = useState<'overview' | 'table' | 'archived'>(
    'overview'
  );
  const [destQuickFilter, setDestQuickFilter] = useState<string>('ALL');
  const [isMapExpanded, setIsMapExpanded] = useState(false);

  // Table / Archived filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ShipmentStatus>('ALL');
  const [vendorFilter, setVendorFilter] = useState<'ALL' | FactoryCode>('ALL');

  // Pagination & expand for overview categories
  const [plannedPage, setPlannedPage] = useState(0);
  const [transitPage, setTransitPage] = useState(0);
  const [finishedPage, setFinishedPage] = useState(0);
  const [expandedCategory, setExpandedCategory] = useState<
    Record<'planned' | 'transit' | 'finished', boolean>
  >({
    planned: false,
    transit: false,
    finished: false,
  });

  // Detail PO expansion & filters
  const [expandedPoIds, setExpandedPoIds] = useState<Record<string, boolean>>({});
  const [docVendorFilter, setDocVendorFilter] = useState<'ALL' | string>('ALL');
  const [docPoFilter, setDocPoFilter] = useState<'ALL' | string>('ALL');
  const [docSkuQuery, setDocSkuQuery] = useState('');

  useEffect(() => {
    setExpandedPoIds({});
    setDocVendorFilter('ALL');
    setDocPoFilter('ALL');
    setDocSkuQuery('');
  }, [activeShipmentId]);

  const overviewShipments = useMemo(() => {
    if (destQuickFilter === 'ALL') return activeShipments;
    return activeShipments.filter(
      (s) => (s.destinationFacility || '').trim().toUpperCase() === destQuickFilter
    );
  }, [activeShipments, destQuickFilter]);

  const categorizedShipments = useMemo(() => {
    const planned = overviewShipments.filter(
      (s) =>
        s.status === 'Planejado' ||
        s.status === 'Instrução Enviada' ||
        s.status === 'Booking Confirmado'
    );
    const inTransit = overviewShipments.filter(
      (s) => s.status === 'Em Trânsito'
    );
    const finished = overviewShipments.filter(
      (s) => s.status === 'No Destino' || s.status === 'Entregue no CD'
    );
    return { planned, inTransit, finished };
  }, [overviewShipments]);

  const filteredTableShipments = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base =
      viewMode === 'archived' ? archivedShipments : activeShipments;
    return base.filter((s) => {
      if (
        destQuickFilter !== 'ALL' &&
        (s.destinationFacility || '').trim().toUpperCase() !== destQuickFilter
      ) {
        return false;
      }
      if (
        viewMode !== 'archived' &&
        statusFilter !== 'ALL' &&
        s.status !== statusFilter
      ) {
        return false;
      }
      const m = getShipmentMetrics(s, orders, orderMap);
      if (vendorFilter !== 'ALL' && !m.vendors.includes(vendorFilter)) {
        return false;
      }
      if (!q) return true;
      return (
        s.vejaReference.toLowerCase().includes(q) ||
        (s.freightBooking || '').toLowerCase().includes(q) ||
        (s.carrierBooking || '').toLowerCase().includes(q) ||
        (s.shippingLine || '').toLowerCase().includes(q) ||
        (s.vessel || '').toLowerCase().includes(q) ||
        (s.freightForwarder || '').toLowerCase().includes(q) ||
        (s.transportDocNumber || '').toLowerCase().includes(q) ||
        s.originCode.toLowerCase().includes(q) ||
        s.destinationFacility.toLowerCase().includes(q) ||
        s.destinationCity.toLowerCase().includes(q) ||
        s.allocations.some((a) => {
          const po = orderMap.get(a.poId);
          return po?.poNumber.toLowerCase().includes(q);
        })
      );
    });
  }, [
    viewMode,
    archivedShipments,
    activeShipments,
    destQuickFilter,
    statusFilter,
    vendorFilter,
    search,
    orders,
    orderMap,
  ]);

  const activeShipment = useMemo(() => {
    if (!activeShipmentId) return undefined;
    return scopedShipments.find((s) => s.id === activeShipmentId);
  }, [scopedShipments, activeShipmentId]);

  const activeMetrics = useMemo(() => {
    if (!activeShipment) return null;
    return getShipmentMetrics(activeShipment, orders, orderMap);
  }, [activeShipment, orders, orderMap]);

  const linkedRequest = useMemo(() => {
    if (!activeShipment) return undefined;
    return (
      requestByShipmentIdMap.get(activeShipment.id) ||
      (activeShipment.consolidationRequestCode
        ? requestByCodeMap.get(
            activeShipment.consolidationRequestCode.trim().toUpperCase()
          )
        : undefined)
    );
  }, [activeShipment, requestByShipmentIdMap, requestByCodeMap]);

  // Grouped PO allocations without ANY financial fields
  const groupedPoAllocations: AdvGroupedPoAllocation[] = useMemo(() => {
    if (!activeShipment) return [];
    const byPo = new Map<string, AdvGroupedPoAllocation>();

    activeShipment.allocations.forEach((alloc) => {
      const order = orderMap.get(alloc.poId);
      const sku = order?.skus.find((s) => s.id === alloc.skuId);
      if (!order || !sku) return;

      const conflict = hasSkuShipmentConflict(sku, activeShipment);
      const ratio = sku.pairs > 0 ? alloc.allocatedPairs / sku.pairs : 0;
      const allocatedCubage = sku.cubageM3 * ratio;

      if (!byPo.has(order.id)) {
        byPo.set(order.id, {
          order,
          items: [],
          totalPairs: 0,
          totalCubage: 0,
          hasConflict: false,
        });
      }
      const group = byPo.get(order.id)!;
      group.items.push({
        allocation: alloc,
        sku,
        conflict,
        allocatedCubage,
      });
      group.totalPairs += alloc.allocatedPairs;
      group.totalCubage += allocatedCubage;
      if (conflict.hasConflict) group.hasConflict = true;
    });

    return Array.from(byPo.values());
  }, [activeShipment, orderMap]);

  const docFilterOptions = useMemo(() => {
    const vendors = Array.from(
      new Set(groupedPoAllocations.map((g) => g.order.vendor))
    ).sort();
    const pos = groupedPoAllocations
      .filter(
        (g) => docVendorFilter === 'ALL' || g.order.vendor === docVendorFilter
      )
      .map((g) => ({
        id: g.order.id,
        poNumber: g.order.poNumber,
        vendor: g.order.vendor,
      }));
    return { vendors, pos };
  }, [groupedPoAllocations, docVendorFilter]);

  const filteredPoAllocations = useMemo(() => {
    const q = docSkuQuery.trim().toLowerCase();
    return groupedPoAllocations
      .map((group) => {
        if (docVendorFilter !== 'ALL' && group.order.vendor !== docVendorFilter)
          return null;
        if (docPoFilter !== 'ALL' && group.order.id !== docPoFilter)
          return null;

        const matchingItems = group.items.filter(({ sku }) => {
          if (!q) return true;
          return (
            sku.materialCode.toLowerCase().includes(q) ||
            sku.model.toLowerCase().includes(q) ||
            sku.color.toLowerCase().includes(q) ||
            group.order.poNumber.toLowerCase().includes(q)
          );
        });
        if (matchingItems.length === 0) return null;

        return {
          order: group.order,
          items: matchingItems,
          totalPairs: matchingItems.reduce(
            (s, i) => s + i.allocation.allocatedPairs,
            0
          ),
          totalCubage: matchingItems.reduce(
            (s, i) => s + i.allocatedCubage,
            0
          ),
          hasConflict: matchingItems.some((i) => i.conflict.hasConflict),
        };
      })
      .filter((g): g is AdvGroupedPoAllocation => g !== null);
  }, [groupedPoAllocations, docVendorFilter, docPoFilter, docSkuQuery]);

  // --- READ-ONLY SHIPMENT DETAIL FOR ADV ---
  if (activeShipment && activeMetrics) {
    const currentStageIdx = SHIPMENT_STAGES.indexOf(activeShipment.status);
    const transitDays =
      activeShipment.etdDate && activeShipment.etaDate
        ? Math.max(0, diffDays(activeShipment.etdDate, activeShipment.etaDate))
        : null;
    const effectiveConsignee =
      activeShipment.consigneeInfo || linkedRequest?.consigneeInfo;
    const transportDocLabel =
      activeShipment.modalType === 'Aéreo'
        ? 'Nº AWB / HAWB'
        : activeShipment.modalType === 'Rodoviário'
        ? 'Nº CRT'
        : 'Nº HBL / BL';
    const containerDisplay =
      activeShipment.containerList && activeShipment.containerList.length > 0
        ? activeShipment.containerList.filter(Boolean).join(', ')
        : activeShipment.containerNumbers || '';

    const ModalIcon =
      activeShipment.modalType === 'Aéreo'
        ? Plane
        : activeShipment.modalType === 'Rodoviário'
        ? Truck
        : Ship;

    return (
      <div className="space-y-5">
        {/* Top bar: Back + Identifier + Read-only indicator */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setActiveShipmentId(null)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Voltar para Embarques</span>
            </button>

            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <ModalIcon className="w-4 h-4 text-[#0F4C5C] shrink-0" />
              <h2 className="text-lg font-bold font-mono text-slate-900">
                {activeShipment.vejaReference}
              </h2>
              <ShipmentStatusBadge
                status={activeShipment.status}
                isQuoting={activeShipment.instructionQuoting}
              />
              {activeShipment.freightBooking && (
                <span className="text-xs font-mono text-slate-600">
                  · FB {activeShipment.freightBooking}
                </span>
              )}
              {linkedRequest && (
                <button
                  type="button"
                  onClick={() => onOpenRequest(linkedRequest.id)}
                  className="text-xs font-mono font-semibold text-[#0D5C56] hover:underline"
                >
                  · {linkedRequest.requestCode}
                </button>
              )}
            </div>
          </div>

          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-[11px] font-medium text-slate-600 self-start sm:self-auto shrink-0">
            <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span>
              Somente leitura (ADV) · Edição exclusiva Embarque Internacional
            </span>
          </div>
        </div>

        {/* 6-Stage Milestone Bar */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-900">
              Acompanhamento de Etapas do Embarque
            </span>
            <span className="text-[11px] text-slate-500">
              Atualizado em {formatDateTimeBR(activeShipment.updatedAt)}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {SHIPMENT_STAGES.map((st, idx) => {
              const isCurrent = idx === currentStageIdx;
              const isDone = idx < currentStageIdx;
              return (
                <div
                  key={st}
                  className={`px-3 py-2 rounded-lg border text-xs font-medium flex items-center gap-1.5 ${
                    isCurrent
                      ? 'bg-[#0F4C5C] border-[#0F4C5C] text-white'
                      : isDone
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-slate-50 border-slate-200 text-slate-400'
                  }`}
                >
                  {isDone ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <span className="font-mono text-[10px] opacity-80">
                      0{idx + 1}
                    </span>
                  )}
                  <span className="truncate">{st}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* KPI Strip (Strictly logistics & volume — NO prices, NO freight costs, NO invoice totals) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
            <div className="text-[11px] font-medium text-slate-500">
              Rota Logística
            </div>
            <div className="text-sm font-bold text-slate-900">
              <span className="font-mono">{activeShipment.originCode}</span> →{' '}
              <span className="font-mono text-[#0F4C5C]">
                {activeShipment.destinationFacility}
              </span>
            </div>
            <div className="text-[11px] text-slate-500 truncate">
              {activeShipment.originName} → {activeShipment.destinationCity}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
            <div className="text-[11px] font-medium text-slate-500">
              Volume &amp; Equipamento
            </div>
            <div className="text-base font-bold font-mono tabular-nums text-slate-900">
              {activeMetrics.totalPairs.toLocaleString('pt-BR')} pares ·{' '}
              {activeMetrics.totalCubage.toFixed(2)} m³
            </div>
            <div className="text-[11px] text-slate-500">
              {activeMetrics.equipmentLabel} · Modal {activeShipment.modalType}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
            <div className="text-[11px] font-medium text-slate-500">
              Pedidos &amp; Fábricas
            </div>
            <div className="text-base font-bold font-mono tabular-nums text-slate-900">
              {groupedPoAllocations.length} PO(s) ·{' '}
              {activeShipment.allocations.length} SKU(s)
            </div>
            <div className="text-[11px] text-slate-600 font-medium truncate">
              {activeMetrics.vendors.join(' + ') || '—'}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
            <div className="text-[11px] font-medium text-slate-500">
              Previsão Embarque / Chegada
            </div>
            <div className="text-sm font-bold font-mono tabular-nums text-slate-900">
              ETD{' '}
              {formatDateBR(
                activeShipment.departureActualDate || activeShipment.etdDate
              )}{' '}
              · ETA{' '}
              {formatDateBR(
                activeShipment.actualEtaDate || activeShipment.etaDate
              )}
            </div>
            <div className="text-[11px] text-slate-500 font-mono">
              {transitDays !== null
                ? `Transit Time estimado: ${transitDays} dias`
                : 'Cronograma em definição'}
            </div>
          </div>
        </div>

        {/* 3-Column Logistics & Schedule Grid (Read-Only) */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Card 1: Transporte, Cia & Documentos */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
            <div className="font-semibold text-slate-900 flex items-center gap-2">
              <Ship className="w-4 h-4 text-[#0F4C5C]" />
              <span>Transporte, Booking &amp; Documentação</span>
            </div>
            <dl className="grid grid-cols-2 gap-y-2.5 gap-x-3">
              <div>
                <dt className="text-[11px] text-slate-500">
                  Freight Booking (SAP)
                </dt>
                <dd className="font-mono font-semibold text-slate-900 mt-0.5">
                  {activeShipment.freightBooking || 'A definir'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">
                  Booking Cia ({activeShipment.bookingState})
                </dt>
                <dd className="font-mono font-semibold text-slate-900 mt-0.5">
                  {activeShipment.carrierBooking || 'A confirmar'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">
                  Cia Marítima / Aérea
                </dt>
                <dd className="font-medium text-slate-800 mt-0.5">
                  {activeShipment.shippingLine || 'A definir'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">Status do Draft</dt>
                <dd className="font-medium text-slate-800 mt-0.5">
                  {activeShipment.draftStatus}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">
                  Navio / Aeronave &amp; Viagem
                </dt>
                <dd className="font-medium text-slate-800 mt-0.5">
                  {[activeShipment.vessel, activeShipment.voyage]
                    .filter(Boolean)
                    .join(' · ') || 'A definir'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">
                  {transportDocLabel}
                </dt>
                <dd className="font-mono text-slate-800 mt-0.5">
                  {activeShipment.transportDocNumber || 'Pendente'}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-[11px] text-slate-500">
                  Equipamentos / Containers
                </dt>
                <dd className="font-mono text-slate-800 mt-0.5 break-all">
                  {containerDisplay || 'Numeração de container pendente'}
                </dd>
              </div>
            </dl>
          </div>

          {/* Card 2: Cronograma Previsto vs Realizado */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
            <div className="font-semibold text-slate-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#0F4C5C]" />
              <span>Datas &amp; Prazos Operacionais</span>
            </div>
            <div className="divide-y divide-slate-100">
              <div className="py-2 flex items-center justify-between gap-2">
                <span className="text-slate-600">Deadline Draft / Carga</span>
                <span className="font-mono tabular-nums text-slate-900 font-medium">
                  {formatDateBR(activeShipment.cargoDeadline)}
                  {activeShipment.actualCargoDeadline
                    ? ` (Real ${formatDateBR(activeShipment.actualCargoDeadline)})`
                    : ''}
                </span>
              </div>
              <div className="py-2 flex items-center justify-between gap-2">
                <span className="text-slate-600">ETD (Saída Origem)</span>
                <span className="font-mono tabular-nums text-slate-900 font-medium">
                  {formatDateBR(activeShipment.etdDate)}
                  {activeShipment.departureActualDate
                    ? ` (Real ${formatDateBR(activeShipment.departureActualDate)})`
                    : ''}
                </span>
              </div>
              <div className="py-2 flex items-center justify-between gap-2">
                <span className="text-slate-600">ETA (Chegada Destino)</span>
                <span className="font-mono tabular-nums text-slate-900 font-medium">
                  {formatDateBR(activeShipment.etaDate)}
                  {activeShipment.actualEtaDate
                    ? ` (Real ${formatDateBR(activeShipment.actualEtaDate)})`
                    : ''}
                </span>
              </div>
              <div className="py-2 flex items-center justify-between gap-2">
                <span className="text-slate-600">Entrega no CD</span>
                <span className="font-mono tabular-nums text-slate-900 font-medium">
                  {formatDateBR(activeShipment.plannedDeliveryDate)}
                  {activeShipment.arrivalWarehouseDate
                    ? ` (Real ${formatDateBR(activeShipment.arrivalWarehouseDate)})`
                    : ''}
                </span>
              </div>
              {activeShipment.destinationPortName && (
                <div className="py-2 flex items-center justify-between gap-2">
                  <span className="text-slate-600">Porto / Aeroporto Dest.</span>
                  <span className="font-mono text-slate-800 text-right">
                    {activeShipment.destinationPortCode} ·{' '}
                    {activeShipment.destinationPortName}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Card 3: Agentes, Consignee & Packing List */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
            <div className="font-semibold text-slate-900 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#0F4C5C]" />
              <span>Agentes, Consignee &amp; Packing List</span>
            </div>
            <dl className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <dt className="text-[11px] text-slate-500">Agente Origem</dt>
                  <dd className="font-medium text-slate-900 mt-0.5">
                    {activeShipment.freightForwarder || 'A definir'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-500">Agente Destino</dt>
                  <dd className="font-medium text-slate-900 mt-0.5">
                    {activeShipment.destinationForwarder || '—'}
                  </dd>
                </div>
              </div>

              {effectiveConsignee ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 space-y-1">
                  <div className="text-[11px] font-semibold text-slate-800">
                    Consignee Confirmado
                  </div>
                  <div className="text-[11px] text-slate-700">
                    {effectiveConsignee.name}
                    {effectiveConsignee.taxId
                      ? ` (${effectiveConsignee.taxId})`
                      : ''}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {effectiveConsignee.address}
                    {effectiveConsignee.city
                      ? `, ${effectiveConsignee.city}`
                      : ''}
                    {effectiveConsignee.country
                      ? ` (${effectiveConsignee.country})`
                      : ''}
                  </div>
                  {effectiveConsignee.notifyParty && (
                    <div className="text-[11px] text-slate-500">
                      Notify: {effectiveConsignee.notifyParty}
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-[11px] text-slate-500">
                  Destino CD: {activeShipment.destinationFacility} ·{' '}
                  {activeShipment.destinationWarehouseAddress ||
                    activeShipment.destinationCity}
                </div>
              )}

              {linkedRequest?.packingList?.sharedAt && (
                <div className="rounded-lg border border-teal-200 bg-teal-50/50 p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[#0F4C5C] text-[11px]">
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>Packing List ({linkedRequest.requestCode})</span>
                    </span>
                    {linkedRequest.packingList.totalCartons !== undefined && (
                      <span className="font-mono text-[11px] text-slate-600">
                        {linkedRequest.packingList.totalCartons} cx ·{' '}
                        {linkedRequest.packingList.grossWeightKg ?? '—'} kg
                      </span>
                    )}
                  </div>
                  {(linkedRequest.packingList.fileDataUrl ||
                    linkedRequest.packingList.fileContentPreview) && (
                    <button
                      type="button"
                      onClick={() =>
                        downloadAdvPackingList(
                          linkedRequest.packingList!,
                          linkedRequest.requestCode
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#0F4C5C] text-white text-[11px] font-medium hover:bg-[#0B3A47] whitespace-nowrap"
                    >
                      <Download className="w-3 h-3" />
                      <span>
                        Baixar{' '}
                        {linkedRequest.packingList.fileName ||
                          `PL_${linkedRequest.requestCode}.xlsx`}
                      </span>
                    </button>
                  )}
                </div>
              )}
            </dl>
          </div>
        </div>

        {/* Allocated POs & SKUs (Zero financial columns) */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Pedidos e Referências Embarcados (Sem Dados Financeiros)
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Clique em uma PO para conferir referências, modelos, cores, Last XF e cubagem alocada.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={docSkuQuery}
                  onChange={(e) => setDocSkuQuery(e.target.value)}
                  placeholder="Filtrar PO, SKU, modelo..."
                  className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white w-48"
                />
              </div>

              <select
                value={docVendorFilter}
                onChange={(e) => {
                  setDocVendorFilter(e.target.value);
                  setDocPoFilter('ALL');
                }}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="ALL">Todas Fábricas</option>
                {docFilterOptions.vendors.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>

              <select
                value={docPoFilter}
                onChange={(e) => setDocPoFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white font-mono"
              >
                <option value="ALL">Todas POs</option>
                {docFilterOptions.pos.map((p) => (
                  <option key={p.id} value={p.id}>
                    PO {p.poNumber} ({p.vendor})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filteredPoAllocations.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Nenhum pedido encontrado para os filtros aplicados.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {filteredPoAllocations.map((group) => {
                const isExpanded = Boolean(expandedPoIds[group.order.id]);
                return (
                  <div key={group.order.id}>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedPoIds((prev) => ({
                          ...prev,
                          [group.order.id]: !prev[group.order.id],
                        }))
                      }
                      className="w-full px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50 text-left transition-colors"
                    >
                      <div className="flex flex-wrap items-center gap-2.5 text-xs min-w-0">
                        <ChevronDown
                          className={`w-4 h-4 text-slate-400 transition-transform ${
                            isExpanded ? '' : '-rotate-90'
                          }`}
                        />
                        <span className="font-mono font-bold text-slate-900">
                          PO {group.order.poNumber}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="font-semibold text-[#0F4C5C]">
                          {group.order.vendor}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono text-slate-600">
                          {group.order.seasonDrop}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-600 truncate">
                          {group.order.customer} ({group.order.destinationHub})
                        </span>
                        {group.hasConflict && (
                          <span className="inline-flex items-center gap-1 text-red-600 font-medium">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Conflito XF
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-4 text-xs font-mono tabular-nums text-slate-700 shrink-0">
                        <span>{group.items.length} SKU(s)</span>
                        <span className="font-semibold text-slate-900">
                          {group.totalPairs.toLocaleString('pt-BR')} pares
                        </span>
                        <span>{group.totalCubage.toFixed(2)} m³</span>
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="bg-slate-50/70 px-4 pb-3 pt-1 overflow-x-auto">
                        <table className="w-full text-left border-collapse text-[11px] bg-white border border-slate-200 rounded-lg overflow-hidden min-w-[680px]">
                          <thead>
                            <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-semibold">
                              <th className="py-2 px-3">Item</th>
                              <th className="py-2 px-3">Referência</th>
                              <th className="py-2 px-3">Modelo · Material · Cor</th>
                              <th className="py-2 px-3">Last XF</th>
                              <th className="py-2 px-3 text-right">
                                Pares Embarcados
                              </th>
                              <th className="py-2 px-3 text-right">
                                Cubagem Alocada
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {group.items.map(
                              ({ allocation, sku, conflict, allocatedCubage }) => (
                                <tr key={allocation.id}>
                                  <td className="py-2 px-3 font-mono text-slate-500">
                                    {sku.itemNumber}
                                  </td>
                                  <td className="py-2 px-3 font-mono font-semibold text-slate-900">
                                    {sku.materialCode}
                                  </td>
                                  <td className="py-2 px-3 text-slate-700">
                                    <strong>{sku.model}</strong> · {sku.fabric} ·{' '}
                                    {sku.color}
                                  </td>
                                  <td className="py-2 px-3 font-mono tabular-nums">
                                    <span
                                      className={
                                        conflict.hasConflict
                                          ? 'text-red-600 font-semibold'
                                          : 'text-slate-700'
                                      }
                                    >
                                      {formatDateBR(sku.lastXfDate)}
                                    </span>
                                    {conflict.hasConflict && (
                                      <span className="ml-1.5 text-[10px] text-red-600">
                                        (+{conflict.daysPastDeadline}d)
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-[#0F4C5C]">
                                    {allocation.allocatedPairs.toLocaleString(
                                      'pt-BR'
                                    )}
                                  </td>
                                  <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600">
                                    {allocatedCubage.toFixed(2)} m³
                                  </td>
                                </tr>
                              )
                            )}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // --- OVERVIEW / TABLE / ARCHIVED FOR ADV ---
  const todayIso = new Date().toISOString().slice(0, 10);

  const renderAdvShipmentRowCard = (
    s: Shipment,
    categoryKey: 'planned' | 'transit' | 'finished'
  ) => {
    const m = getShipmentMetrics(s, orders, orderMap);
    const stageIdx = SHIPMENT_STAGES.indexOf(s.status);
    const activeStep =
      stageIdx <= 1
        ? 0
        : stageIdx === 2
        ? 1
        : stageIdx === 3
        ? 2
        : stageIdx === 4
        ? 3
        : 4;

    const primaryDateLabel =
      s.status === 'Entregue no CD' || s.status === 'No Destino'
        ? `Entrega ${formatDateBR(
            s.arrivalWarehouseDate || s.plannedDeliveryDate || s.etaDate
          )}`
        : s.status === 'Em Trânsito'
        ? `ETA ${formatDateBR(s.actualEtaDate || s.etaDate)}`
        : s.etdDate
        ? `ETD ${formatDateBR(s.etdDate)}`
        : `Draft ${formatDateBR(s.cargoDeadline)}`;

    let delayDays = 0;
    if (s.departureActualDate && s.etdDate) {
      delayDays = Math.max(delayDays, diffDays(s.etdDate, s.departureActualDate));
    }
    if (s.actualEtaDate && s.etaDate) {
      delayDays = Math.max(delayDays, diffDays(s.etaDate, s.actualEtaDate));
    }
    if (
      s.status === 'Em Trânsito' &&
      s.etaDate &&
      s.etaDate < todayIso &&
      !s.actualEtaDate
    ) {
      delayDays = Math.max(delayDays, diffDays(s.etaDate, todayIso));
    }

    const ModalIcon =
      s.modalType === 'Aéreo'
        ? Plane
        : s.modalType === 'Rodoviário'
        ? Truck
        : Ship;

    return (
      <div
        key={`${categoryKey}-${s.id}`}
        onClick={() => setActiveShipmentId(s.id)}
        className="bg-white border border-slate-200 rounded-xl px-4 py-3 hover:border-teal-400 transition-colors cursor-pointer flex flex-col md:flex-row md:items-center justify-between gap-3"
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 min-w-0 flex-1">
          <div className="flex items-center gap-2.5 min-w-0">
            <ModalIcon className="w-4 h-4 text-[#0F4C5C] shrink-0" />
            <div className="text-xs font-medium text-slate-900 truncate">
              <span className="font-mono font-semibold">{s.vejaReference}</span>
              {s.freightBooking && (
                <span className="text-slate-500 font-mono">
                  {' '}
                  · FB: {s.freightBooking}
                </span>
              )}
              <span className="text-slate-600">
                {' '}
                · {m.vendors.join(' + ') || '—'} · {s.originCode} →{' '}
                {s.destinationFacility}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 font-mono tabular-nums shrink-0">
            <span>
              {m.totalPairs.toLocaleString('pt-BR')}p · {m.totalCubage.toFixed(1)} m³
            </span>
            <span>{primaryDateLabel}</span>
            {s.shippingLine && (
              <span className="font-sans text-slate-600">{s.shippingLine}</span>
            )}
            {delayDays > 0 && (
              <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                <Clock className="w-3 h-3" />+{delayDays}d
              </span>
            )}
            {m.hasConflict && (
              <span className="inline-flex items-center gap-1 text-red-600 font-sans font-medium">
                <AlertTriangle className="w-3 h-3" />
                Conflito XF
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0 justify-end">
          <span className="text-[11px] font-medium text-[#0D5C56]">
            {s.status}
          </span>
          <div className="flex items-center" title={`Etapa atual: ${s.status}`}>
            <div
              className={`w-6 h-6 rounded-full border flex items-center justify-center ${
                activeStep >= 0
                  ? 'bg-[#D6F5EA] border-[#0D9488] text-[#0D5C56]'
                  : 'bg-white border-slate-300 text-slate-400'
              }`}
            >
              <Anchor className="w-3 h-3" />
            </div>
            {[1, 2, 3].map((step) => (
              <React.Fragment key={step}>
                <div
                  className={`w-4 h-0.5 ${
                    activeStep >= step ? 'bg-[#0D9488]' : 'bg-slate-200'
                  }`}
                />
                <div
                  className={`w-2.5 h-2.5 rounded-full border ${
                    activeStep >= step
                      ? 'bg-[#D6F5EA] border-[#0D9488]'
                      : 'bg-white border-slate-300'
                  }`}
                />
              </React.Fragment>
            ))}
            <div
              className={`w-4 h-0.5 ${
                activeStep >= 4 ? 'bg-[#0D9488]' : 'bg-slate-200'
              }`}
            />
            <div
              className={`w-6 h-6 rounded-full border flex items-center justify-center ${
                activeStep >= 4
                  ? 'bg-[#D6F5EA] border-[#0D9488] text-[#0D5C56]'
                  : 'bg-white border-slate-300 text-slate-400'
              }`}
            >
              <Warehouse className="w-3 h-3" />
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderCategorySection = (
    title: string,
    items: Shipment[],
    categoryKey: 'planned' | 'transit' | 'finished',
    page: number,
    setPage: React.Dispatch<React.SetStateAction<number>>,
    emptyText: string
  ) => {
    const pageSize = 5;
    const isExpanded = expandedCategory[categoryKey];
    const totalCount = items.length;
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    const safePage = Math.min(page, totalPages - 1);
    const visible = isExpanded
      ? items
      : items.slice(safePage * pageSize, (safePage + 1) * pageSize);

    return (
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">
            {totalCount} {title}
          </h3>
          {totalCount > pageSize && (
            <button
              type="button"
              onClick={() =>
                setExpandedCategory((prev) => ({
                  ...prev,
                  [categoryKey]: !prev[categoryKey],
                }))
              }
              className="text-xs font-medium text-[#0D5C56] hover:underline"
            >
              {isExpanded ? 'Recolher' : 'Ver todos'}
            </button>
          )}
        </div>

        {totalCount === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl px-4 py-6 text-center text-xs text-slate-500">
            {emptyText}
          </div>
        ) : (
          <div className="space-y-2">
            {visible.map((s) => renderAdvShipmentRowCard(s, categoryKey))}
          </div>
        )}

        {!isExpanded && totalCount > pageSize && (
          <div className="flex items-center justify-end gap-1.5 pt-1">
            <button
              type="button"
              disabled={safePage === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="p-1.5 rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="text-[11px] font-mono text-slate-500 px-1.5 tabular-nums">
              {safePage + 1}/{totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages - 1}
              onClick={() =>
                setPage((p) => Math.min(totalPages - 1, p + 1))
              }
              className="p-1.5 rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </section>
    );
  };

  return (
    <div className="space-y-5">
      {/* Toolbar: Info + Destination Filter + View Mode Switcher */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-slate-900">
              Acompanhamento de Embarques Coordenados — Carteira ADV
            </h2>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
              <Lock className="w-3 h-3" />
              Somente leitura (sem custos/preços)
            </span>
          </div>
          <p className="text-xs text-slate-500">
            {activeShipments.length} embarque(s) ativo(s) e{' '}
            {archivedShipments.length} arquivado(s) nos destinos{' '}
            <span className="font-mono font-semibold text-[#0F4C5C]">
              {allowedDestinations.join(' · ')}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {allowedDestinations.length > 1 && (
            <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-lg overflow-x-auto max-w-full">
              <button
                type="button"
                onClick={() => setDestQuickFilter('ALL')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                  destQuickFilter === 'ALL'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Todos ({allowedDestinations.length})
              </button>
              {allowedDestinations.map((dest) => (
                <button
                  key={dest}
                  type="button"
                  onClick={() => setDestQuickFilter(dest)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-mono font-medium transition-colors whitespace-nowrap ${
                    destQuickFilter === dest
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {dest}
                </button>
              ))}
            </div>
          )}

          <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('overview')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                viewMode === 'overview'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Painel &amp; Mapa</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                viewMode === 'table'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>Lista em Tabela</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('archived')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                viewMode === 'archived'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Archive className="w-3.5 h-3.5" />
              <span>Arquivados ({archivedShipments.length})</span>
            </button>
          </div>
        </div>
      </div>

      {/* MODE 1: MAP + CALENDAR + CATEGORIZED LISTS */}
      {viewMode === 'overview' && (
        <div className="space-y-5">
          {overviewShipments.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
              <Globe className="w-8 h-8 text-slate-300 mx-auto" />
              <div className="text-sm font-medium text-slate-700">
                Nenhum embarque ativo coordenado para este destino ainda
              </div>
              <p className="text-xs text-slate-500">
                Assim que o Embarque Internacional criar um embarque a partir das solicitações ou alocar POs de {allowedDestinations.join(', ')}, ele aparecerá aqui no mapa e no painel.
              </p>
            </div>
          ) : (
            <>
              <ShipmentLogisticsMap
                shipments={overviewShipments}
                orders={orders}
                orderMap={orderMap}
                selectedShipmentId={activeShipmentId}
                isExpanded={isMapExpanded}
                onToggleExpand={() => setIsMapExpanded((prev) => !prev)}
                onSelectShipment={(id) => setActiveShipmentId(id)}
              />

              <ShipmentWeekCalendar
                shipments={overviewShipments}
                onSelectShipment={(id) => setActiveShipmentId(id)}
              />

              <div className="space-y-6 pt-1">
                {renderCategorySection(
                  'embarques planejados',
                  categorizedShipments.planned,
                  'planned',
                  plannedPage,
                  setPlannedPage,
                  'Nenhum embarque planejado para seus destinos.'
                )}

                {renderCategorySection(
                  'embarques em trânsito',
                  categorizedShipments.inTransit,
                  'transit',
                  transitPage,
                  setTransitPage,
                  'Nenhum embarque em trânsito no momento.'
                )}

                {renderCategorySection(
                  'embarques finalizados (No Destino / Entregue no CD)',
                  categorizedShipments.finished,
                  'finished',
                  finishedPage,
                  setFinishedPage,
                  'Nenhum embarque aguardando entrega no CD.'
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* MODE 2 & 3: TABLE VIEW & ARCHIVED */}
      {(viewMode === 'table' || viewMode === 'archived') && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative w-64">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Buscar ref, booking, navio, PO..."
                    className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600"
                  />
                </div>

                <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg overflow-x-auto max-w-full">
                  {['ALL', ...factories.map((f) => f.code)].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setVendorFilter(v)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        vendorFilter === v
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {v === 'ALL' ? 'Todas Fábricas' : v}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  const headers = [
                    'Veja Reference',
                    'Freight Booking (SAP)',
                    'Modal',
                    'Fabricas',
                    'Booking Cia',
                    'Cia Maritima/Aerea',
                    'Navio / Voo',
                    'Nº Doc Transporte',
                    'Draft',
                    'ETD',
                    'ETA',
                    'Origem',
                    'Destino',
                    'Equipamento',
                    'Pares',
                    'Cubagem (m3)',
                    'Status',
                  ];
                  const rows = filteredTableShipments.map((s) => {
                    const m = getShipmentMetrics(s, orders, orderMap);
                    return [
                      s.vejaReference,
                      s.freightBooking || 'A definir',
                      s.modalType,
                      m.vendors.join('+'),
                      s.carrierBooking || s.bookingState,
                      s.shippingLine || 'A definir',
                      [s.vessel, s.voyage].filter(Boolean).join(' '),
                      s.transportDocNumber || '',
                      s.draftStatus,
                      formatDateBR(s.departureActualDate || s.etdDate),
                      formatDateBR(s.actualEtaDate || s.etaDate),
                      `${s.originCode} - ${s.originName}`,
                      `${s.destinationFacility} (${s.destinationCity})`,
                      m.equipmentLabel,
                      m.totalPairs,
                      m.totalCubage.toFixed(1),
                      s.status,
                    ];
                  });
                  exportToCsv(
                    `embarques_adv_${new Date().toISOString().slice(0, 10)}.csv`,
                    headers,
                    rows
                  );
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap self-start lg:self-auto"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Exportar CSV (Logística)</span>
              </button>
            </div>

            {viewMode === 'table' && (
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg overflow-x-auto">
                {(
                  [
                    { id: 'ALL', label: 'Todos Ativos' },
                    { id: 'Planejado', label: 'Planejado' },
                    { id: 'Instrução Enviada', label: 'Instrução Enviada' },
                    { id: 'Booking Confirmado', label: 'Booking Confirmado' },
                    { id: 'Em Trânsito', label: 'Em Trânsito' },
                    { id: 'No Destino', label: 'No Destino' },
                    { id: 'Entregue no CD', label: 'Entregue no CD' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      statusFilter === tab.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[1060px] text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-semibold">
                    <th className="py-3 px-3">Freight Booking / Status</th>
                    <th className="py-3 px-3">Veja Reference</th>
                    <th className="py-3 px-3">Fábricas · Agente</th>
                    <th className="py-3 px-3">Booking Cia · Doc</th>
                    <th className="py-3 px-3">ETD</th>
                    <th className="py-3 px-3">ETA</th>
                    <th className="py-3 px-3">Origem</th>
                    <th className="py-3 px-3">Destino</th>
                    <th className="py-3 px-3">Carga</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredTableShipments.length === 0 ? (
                    <tr>
                      <td
                        colSpan={9}
                        className="py-10 text-center text-sm text-slate-500"
                      >
                        Nenhum embarque encontrado para os filtros selecionados.
                      </td>
                    </tr>
                  ) : (
                    filteredTableShipments.map((s) => {
                      const metrics = getShipmentMetrics(s, orders, orderMap);
                      const transitDays = Math.max(
                        0,
                        diffDays(s.etdDate, s.etaDate)
                      );
                      return (
                        <tr
                          key={s.id}
                          onClick={() => setActiveShipmentId(s.id)}
                          className="hover:bg-slate-50 cursor-pointer transition-colors"
                        >
                          <td className="py-3 px-3 whitespace-nowrap">
                            <div className="font-mono font-semibold text-[#0F4C5C]">
                              {s.freightBooking || 'SAP a definir'}
                            </div>
                            <div className="mt-1">
                              <ShipmentStatusBadge
                                status={s.status}
                                isQuoting={s.instructionQuoting}
                              />
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-mono font-semibold text-slate-900 whitespace-nowrap">
                              {s.vejaReference}{' '}
                              <span className="font-sans font-normal text-slate-500">
                                · {s.modalType}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 truncate max-w-[180px] mt-0.5">
                              {[s.shippingLine, s.vessel]
                                .filter(Boolean)
                                .join(' · ') || 'Cia / navio a definir'}
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-semibold text-slate-900 whitespace-nowrap">
                              {metrics.vendors.join(' + ') || '—'}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5 whitespace-nowrap">
                              {s.freightForwarder || 'Agente em definição'}
                            </div>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <div className="font-mono text-slate-800">
                              {s.carrierBooking || s.bookingState}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                              {s.transportDocNumber
                                ? `Doc: ${s.transportDocNumber}`
                                : `Draft: ${s.draftStatus}`}
                            </div>
                          </td>
                          <td className="py-3 px-3 font-mono tabular-nums text-slate-900 whitespace-nowrap">
                            {formatDateBR(s.departureActualDate || s.etdDate)}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <div className="font-mono tabular-nums text-slate-900">
                              {formatDateBR(s.actualEtaDate || s.etaDate)}
                            </div>
                            {s.etdDate && s.etaDate && (
                              <div className="text-[11px] text-amber-700 font-mono mt-0.5">
                                {transitDays}d
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <div className="font-mono font-semibold text-slate-900">
                              {s.originCode}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {s.originName}
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-medium text-slate-900 truncate max-w-[180px]">
                              {s.destinationFacility}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate max-w-[180px]">
                              {s.destinationCity}
                            </div>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <div className="font-medium text-slate-800">
                              {metrics.equipmentLabel}
                            </div>
                            <div className="font-mono tabular-nums text-[11px] text-slate-500 mt-0.5">
                              {metrics.totalPairs.toLocaleString('pt-BR')}p ·{' '}
                              {metrics.totalCubage.toFixed(1)} m³
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
