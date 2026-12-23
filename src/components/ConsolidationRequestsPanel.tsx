import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Layers,
  Link2,
  MapPin,
  PackageCheck,
  Ship,
  X,
  XCircle,
} from 'lucide-react';
import { usePlanning } from '../context/PlanningContext';
import {
  ConsolidationRequest,
  EquipmentType,
  TransportModalType,
} from '../types/planning';
import {
  formatDateBR,
  formatDateTimeBR,
  generateNextVejaReference,
} from '../utils/formatters';

interface ConsolidationRequestsPanelProps {
  onShipmentReady?: (shipmentId: string) => void;
  compactMode?: boolean;
  onOpenFullQueue?: () => void;
}

const EQUIPMENT_OPTIONS: EquipmentType[] = [
  "40' High Cube",
  "40' Standard",
  "20' Standard",
  'LCL Consolidado',
  'Aéreo ULD',
  'Carreta Baú',
];

export const ConsolidationRequestsPanel: React.FC<
  ConsolidationRequestsPanelProps
> = ({ onShipmentReady, compactMode = false, onOpenFullQueue }) => {
  const {
    currentUser,
    shipments,
    registries,
    consolidationRequests,
    acceptConsolidationRequest,
    acceptConsolidationRequestIntoExisting,
    rejectConsolidationRequest,
  } = usePlanning();

  const canManageShipments = currentUser.permissions.canManageShipments;

  const [showHistory, setShowHistory] = useState(false);
  const [expandedReqIds, setExpandedReqIds] = useState<Set<string>>(new Set());

  // Rejection inline box
  const [rejectingReqId, setRejectingReqId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Accept & Create / Link modal
  const [acceptingReq, setAcceptingReq] =
    useState<ConsolidationRequest | null>(null);
  const [acceptMode, setAcceptMode] = useState<'new' | 'existing'>('new');
  const [selectedExistingShipmentId, setSelectedExistingShipmentId] =
    useState('');

  // New shipment config fields
  const [modalType, setModalType] = useState<TransportModalType>('Marítimo');
  const [originPortId, setOriginPortId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [destPortId, setDestPortId] = useState('');
  const [vejaRef, setVejaRef] = useState('');
  const [equipmentType, setEquipmentType] =
    useState<EquipmentType>("40' High Cube");
  const [equipmentCount, setEquipmentCount] = useState(1);
  const [freightForwarder, setFreightForwarder] = useState('');
  const [carrierName, setCarrierName] = useState('');
  const [freightBooking, setFreightBooking] = useState('');
  const [plannedDeliveryDate, setPlannedDeliveryDate] = useState('');
  const [acceptError, setAcceptError] = useState<string | null>(null);
  const [panelFeedback, setPanelFeedback] = useState<string | null>(null);

  const pendingRequests = useMemo(
    () => consolidationRequests.filter((r) => r.status === 'Pendente'),
    [consolidationRequests]
  );

  const resolvedRequests = useMemo(
    () => consolidationRequests.filter((r) => r.status !== 'Pendente'),
    [consolidationRequests]
  );

  const openShipments = useMemo(
    () =>
      shipments.filter(
        (s) =>
          !s.archived &&
          (s.status === 'Planejado' ||
            s.status === 'Instrução Enviada' ||
            s.status === 'Booking Confirmado')
      ),
    [shipments]
  );

  const displayedRequests = showHistory ? consolidationRequests : pendingRequests;

  const suggestOriginPortId = (
    vendors: string[],
    modal: TransportModalType
  ): string => {
    const upperVendors = vendors.map((v) => v.toUpperCase());
    let targetRegion = 'S';
    if (upperVendors.some((v) => v.includes('PLANKTON'))) {
      targetRegion = 'N';
    } else if (upperVendors.some((v) => v.includes('LUSITANA'))) {
      targetRegion = 'P';
    }
    const exact = registries.originPorts.find(
      (p) => p.regionPrefix === targetRegion && p.defaultModal === modal
    );
    if (exact) return exact.id;
    const byRegion = registries.originPorts.find(
      (p) => p.regionPrefix === targetRegion
    );
    if (byRegion) return byRegion.id;
    return registries.originPorts[0]?.id || '';
  };

  const openAcceptModal = (req: ConsolidationRequest) => {
    const vendors = Array.from(new Set(req.items.map((i) => i.vendor)));
    const totalCubage = req.items.reduce((s, i) => s + i.cubageM3, 0);
    const defaultModal = req.suggestedModal || 'Marítimo';
    const defOriginId = suggestOriginPortId(vendors, defaultModal);
    const defOrigin = registries.originPorts.find((p) => p.id === defOriginId);

    const reqHubUpper = (req.destinationHub || '').trim().toUpperCase();
    const matchedWh =
      registries.destinationWarehouses.find(
        (w) => w.facility.trim().toUpperCase() === reqHubUpper
      ) || registries.destinationWarehouses[0];

    const matchedDestPort =
      registries.destinationPorts.find(
        (dp) => dp.id === matchedWh?.defaultDestinationPortId
      ) || registries.destinationPorts[0];

    let defEquip: EquipmentType = "40' High Cube";
    let defCount = 1;
    if (defaultModal === 'Aéreo') {
      defEquip = 'Aéreo ULD';
      defCount = 1;
    } else if (defaultModal === 'Rodoviário') {
      defEquip = 'Carreta Baú';
      defCount = Math.max(1, Math.ceil(totalCubage / 70));
    } else if (totalCubage < 15) {
      defEquip = 'LCL Consolidado';
      defCount = 1;
    } else if (totalCubage <= 28) {
      defEquip = "20' Standard";
      defCount = 1;
    } else {
      defEquip = "40' High Cube";
      defCount = Math.max(1, Math.ceil(totalCubage / 65));
    }

    const nextRef = generateNextVejaReference(
      defOrigin,
      defaultModal,
      matchedWh,
      shipments
    );

    const matchingOpenShipment = openShipments.find(
      (s) =>
        (s.destinationFacility || '').trim().toUpperCase() === reqHubUpper
    );

    setAcceptingReq(req);
    setAcceptMode('new');
    setSelectedExistingShipmentId(
      matchingOpenShipment?.id || openShipments[0]?.id || ''
    );
    setModalType(defaultModal);
    setOriginPortId(defOriginId);
    setWarehouseId(matchedWh?.id || '');
    setDestPortId(matchedDestPort?.id || '');
    setVejaRef(nextRef);
    setEquipmentType(defEquip);
    setEquipmentCount(defCount);
    setFreightForwarder(registries.forwarders[0]?.name || '');
    setCarrierName(registries.carriers[0]?.name || '');
    setFreightBooking('');
    setPlannedDeliveryDate(req.desiredDate || '');
    setAcceptError(null);
  };

  const recomputeVejaRef = (
    nextOriginId: string,
    nextModal: TransportModalType,
    nextWhId: string
  ) => {
    const op = registries.originPorts.find((p) => p.id === nextOriginId);
    const wh = registries.destinationWarehouses.find((w) => w.id === nextWhId);
    setVejaRef(generateNextVejaReference(op, nextModal, wh, shipments));
  };

  const handleConfirmAccept = (e: React.FormEvent) => {
    e.preventDefault();
    if (!acceptingReq) return;
    setAcceptError(null);

    if (acceptMode === 'existing') {
      if (!selectedExistingShipmentId) {
        setAcceptError('Selecione um embarque em aberto para vincular.');
        return;
      }
      const ok = acceptConsolidationRequestIntoExisting(
        acceptingReq.id,
        selectedExistingShipmentId
      );
      if (!ok) {
        setAcceptError(
          'Não foi possível vincular a solicitação ao embarque selecionado.'
        );
        return;
      }
      const targetId = selectedExistingShipmentId;
      setPanelFeedback(
        `Solicitação ${acceptingReq.requestCode} aceita e alocada no embarque selecionado.`
      );
      setAcceptingReq(null);
      onShipmentReady?.(targetId);
      return;
    }

    const originPort = registries.originPorts.find((p) => p.id === originPortId);
    const warehouse = registries.destinationWarehouses.find(
      (w) => w.id === warehouseId
    );
    const destPort = registries.destinationPorts.find(
      (dp) => dp.id === destPortId
    );

    if (!vejaRef.trim()) {
      setAcceptError('Informe a Veja Reference do embarque.');
      return;
    }

    const created = acceptConsolidationRequest(acceptingReq.id, {
      vejaReference: vejaRef.trim().toUpperCase(),
      modalType,
      freightBooking: freightBooking.trim() || undefined,
      originCode: originPort?.code || 'BR/RG',
      originName: originPort?.name || 'Origem Brasil',
      destinationPortCode: destPort?.code,
      destinationPortName: destPort?.name,
      destinationFacility:
        warehouse?.facility || acceptingReq.destinationHub,
      destinationCity: warehouse?.city || acceptingReq.destinationHub,
      destinationWarehouseAddress: warehouse?.address,
      freightForwarder: freightForwarder || undefined,
      carrierName: carrierName || undefined,
      equipmentType,
      equipmentCount: Math.max(1, equipmentCount),
      plannedDeliveryDate: plannedDeliveryDate || undefined,
    });

    if (!created) {
      setAcceptError(
        'Não foi possível gerar o embarque a partir desta solicitação.'
      );
      return;
    }

    setPanelFeedback(
      `Solicitação ${acceptingReq.requestCode} aceita — Embarque ${created.vejaReference} criado com ${created.allocations.length} item(ns).`
    );
    setAcceptingReq(null);
    onShipmentReady?.(created.id);
  };

  if (consolidationRequests.length === 0) {
    return null;
  }

  if (compactMode) {
    if (pendingRequests.length === 0) return null;
    const totalPendingPairs = pendingRequests.reduce(
      (sum, r) => sum + r.items.reduce((s, i) => s + i.requestedPairs, 0),
      0
    );
    return (
      <div className="bg-amber-50/70 border border-amber-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs text-amber-950">
          <PackageCheck className="w-4 h-4 text-amber-700 shrink-0" />
          <span>
            <strong>
              {pendingRequests.length} solicitação(ões) de consolidação ADV
            </strong>{' '}
            aguardando aceite de Embarque Internacional (
            <span className="font-mono font-semibold">
              {totalPendingPairs.toLocaleString('pt-BR')} pares
            </span>{' '}
            ·{' '}
            {Array.from(
              new Set(pendingRequests.map((r) => r.destinationHub))
            ).join(', ')}
            ).
          </span>
        </div>
        {onOpenFullQueue && (
          <button
            type="button"
            onClick={onOpenFullQueue}
            className="px-3 py-1.5 rounded-lg bg-[#0F4C5C] text-white text-xs font-medium hover:bg-[#0B3A47] whitespace-nowrap shrink-0"
          >
            Revisar e Aceitar em Embarques
          </button>
        )}
      </div>
    );
  }

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50/80 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-teal-50 border border-teal-200 flex items-center justify-center text-[#0F4C5C] shrink-0">
            <PackageCheck className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Solicitações de Consolidação (ADV)
              </h3>
              <span className="font-mono text-xs font-semibold text-amber-700">
                · {pendingRequests.length} pendente(s)
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Pedidos pré-selecionados pelo time ADV para gerar ou vincular embarques sem retrabalho de seleção
            </p>
          </div>
        </div>

        {resolvedRequests.length > 0 && (
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            {showHistory
              ? `Mostrar Só Pendentes (${pendingRequests.length})`
              : `Ver Histórico Completo (${consolidationRequests.length})`}
          </button>
        )}
      </div>

      {panelFeedback && (
        <div className="px-4 py-2.5 bg-emerald-50 border-b border-emerald-200 flex items-center justify-between gap-3 text-xs text-emerald-900">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{panelFeedback}</span>
          </div>
          <button
            type="button"
            onClick={() => setPanelFeedback(null)}
            className="p-1 rounded hover:bg-black/5"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {displayedRequests.length === 0 ? (
        <div className="px-4 py-6 text-center text-xs text-slate-500">
          Nenhuma solicitação de consolidação pendente no momento.
        </div>
      ) : (
        <div className="divide-y divide-slate-200">
          {displayedRequests.map((req) => {
            const isExpanded = expandedReqIds.has(req.id);
            const poCount = new Set(req.items.map((i) => i.poId)).size;
            const totalPairs = req.items.reduce(
              (s, i) => s + i.requestedPairs,
              0
            );
            const totalCubage = req.items.reduce((s, i) => s + i.cubageM3, 0);
            const vendors = Array.from(new Set(req.items.map((i) => i.vendor)));

            return (
              <div key={req.id} className="p-4 space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-bold text-slate-900">
                        {req.requestCode}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span
                        className={`font-semibold ${
                          req.status === 'Aceita'
                            ? 'text-emerald-700'
                            : req.status === 'Recusada'
                              ? 'text-red-700'
                              : req.status === 'Cancelada'
                                ? 'text-slate-500'
                                : 'text-amber-700'
                        }`}
                      >
                        {req.status}
                      </span>
                      {req.priority === 'Urgente' && (
                        <>
                          <span className="text-slate-300">·</span>
                          <span className="font-semibold text-red-700 inline-flex items-center gap-1">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Urgente
                          </span>
                        </>
                      )}
                      <span className="text-slate-300">·</span>
                      <span className="font-mono font-semibold text-[#0F4C5C] inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5" />
                        {req.destinationHub}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="text-slate-600 inline-flex items-center gap-1">
                        <Ship className="w-3.5 h-3.5 text-slate-400" />
                        {req.suggestedModal}
                      </span>
                    </div>

                    <div className="text-xs text-slate-700 flex flex-wrap items-center gap-x-4 gap-y-1">
                      <span className="font-mono tabular-nums">
                        <strong>{poCount}</strong> PO(s) ·{' '}
                        <strong>{req.items.length}</strong> SKU(s) ·{' '}
                        <strong>
                          {totalPairs.toLocaleString('pt-BR')} pares
                        </strong>{' '}
                        · {totalCubage.toFixed(2)} m³
                      </span>
                      <span>
                        Fábricas: <strong>{vendors.join(', ')}</strong>
                      </span>
                      {req.desiredDate && (
                        <span className="inline-flex items-center gap-1 font-mono text-slate-600">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          Entrega desejada: {formatDateBR(req.desiredDate)}
                        </span>
                      )}
                    </div>

                    <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        Enviado por <strong>{req.requestedByName}</strong> (
                        {req.requestedByEmail}) em{' '}
                        {formatDateTimeBR(req.createdAt)}
                      </span>
                      {req.status === 'Aceita' && req.createdVejaReference && (
                        <button
                          type="button"
                          onClick={() =>
                            req.createdShipmentId &&
                            onShipmentReady?.(req.createdShipmentId)
                          }
                          className="font-medium text-emerald-700 hover:underline inline-flex items-center gap-1"
                        >
                          · Embarque {req.createdVejaReference}
                        </button>
                      )}
                      {req.status === 'Recusada' && req.rejectionReason && (
                        <span className="text-red-700 inline-flex items-center gap-1">
                          <XCircle className="w-3.5 h-3.5" />
                          {req.rejectionReason}
                        </span>
                      )}
                    </div>

                    {req.notes && (
                      <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 mt-1">
                        <span className="font-medium text-slate-500">
                          Obs. ADV:
                        </span>{' '}
                        {req.notes}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedReqIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(req.id)) next.delete(req.id);
                          else next.add(req.id);
                          return next;
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                      <span>Itens ({req.items.length})</span>
                    </button>

                    {req.status === 'Pendente' && canManageShipments && (
                      <>
                        <button
                          type="button"
                          onClick={() => openAcceptModal(req)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F4C5C] text-white text-xs font-medium hover:bg-[#0B3A47] whitespace-nowrap"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Aceitar e Criar Embarque</span>
                        </button>

                        {rejectingReqId === req.id ? (
                          <div className="flex items-center gap-1.5 bg-red-50 border border-red-200 rounded-lg p-1">
                            <input
                              type="text"
                              value={rejectReason}
                              onChange={(e) => setRejectReason(e.target.value)}
                              placeholder="Motivo da recusa..."
                              className="px-2 py-1 text-xs border border-red-200 rounded bg-white w-44"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                rejectConsolidationRequest(
                                  req.id,
                                  rejectReason
                                );
                                setRejectingReqId(null);
                                setRejectReason('');
                              }}
                              className="px-2.5 py-1 rounded bg-red-600 text-white text-[11px] font-medium hover:bg-red-700 whitespace-nowrap"
                            >
                              Confirmar
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRejectingReqId(null);
                                setRejectReason('');
                              }}
                              className="px-2 py-1 rounded bg-white border border-slate-200 text-slate-600 text-[11px]"
                            >
                              Voltar
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setRejectingReqId(req.id);
                              setRejectReason('');
                            }}
                            className="px-2.5 py-1.5 rounded-lg border border-red-200 bg-white text-xs font-medium text-red-700 hover:bg-red-50 whitespace-nowrap"
                          >
                            Recusar
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {isExpanded && (
                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                          <th className="py-2 px-3">PO</th>
                          <th className="py-2 px-3">Fábrica</th>
                          <th className="py-2 px-3">Drop</th>
                          <th className="py-2 px-3">Destino</th>
                          <th className="py-2 px-3">Referência</th>
                          <th className="py-2 px-3">Modelo · Cor</th>
                          <th className="py-2 px-3 text-right">Pares</th>
                          <th className="py-2 px-3 text-right">Cubagem</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {req.items.map((item, idx) => (
                          <tr key={`${req.id}-${item.skuId}-${idx}`}>
                            <td className="py-2 px-3 font-mono font-semibold text-slate-900">
                              PO {item.poNumber}
                            </td>
                            <td className="py-2 px-3">{item.vendor}</td>
                            <td className="py-2 px-3 font-mono">
                              {item.seasonDrop}
                            </td>
                            <td className="py-2 px-3 font-mono font-semibold">
                              {item.destinationHub}
                            </td>
                            <td className="py-2 px-3 font-mono">
                              {item.materialCode}
                            </td>
                            <td className="py-2 px-3">
                              {item.model} · {item.color}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">
                              {item.requestedPairs.toLocaleString('pt-BR')}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600">
                              {item.cubageM3.toFixed(2)} m³
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: Aceitar Solicitação e Gerar/Vincular Embarque */}
      {acceptingReq && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[1px]">
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold text-slate-900">
                  Aceitar Solicitação {acceptingReq.requestCode} ·{' '}
                  {acceptingReq.destinationHub}
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Todos os{' '}
                  {acceptingReq.items
                    .reduce((s, i) => s + i.requestedPairs, 0)
                    .toLocaleString('pt-BR')}{' '}
                  pares solicitados por {acceptingReq.requestedByName} serão alocados automaticamente
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAcceptingReq(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleConfirmAccept}
              className="flex-1 overflow-y-auto p-5 space-y-4"
            >
              {acceptError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900">
                  {acceptError}
                </div>
              )}

              {/* Switch: New shipment vs Link to existing */}
              <div className="flex items-center gap-2 bg-slate-100 p-1 rounded-lg">
                <button
                  type="button"
                  onClick={() => setAcceptMode('new')}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                    acceptMode === 'new'
                      ? 'bg-white text-slate-900 shadow-xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Criar Novo Embarque</span>
                </button>
                <button
                  type="button"
                  disabled={openShipments.length === 0}
                  onClick={() => setAcceptMode('existing')}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                    acceptMode === 'existing'
                      ? 'bg-white text-slate-900 shadow-xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>
                    Vincular a Embarque Existente ({openShipments.length})
                  </span>
                </button>
              </div>

              {acceptMode === 'new' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Modal *
                    </label>
                    <select
                      value={modalType}
                      onChange={(e) => {
                        const nextModal = e.target.value as TransportModalType;
                        setModalType(nextModal);
                        recomputeVejaRef(originPortId, nextModal, warehouseId);
                      }}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Marítimo">Marítimo</option>
                      <option value="Aéreo">Aéreo</option>
                      <option value="Rodoviário">Rodoviário</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Veja Reference *
                    </label>
                    <input
                      type="text"
                      required
                      value={vejaRef}
                      onChange={(e) => setVejaRef(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono font-semibold border border-slate-300 rounded-lg bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Porto / Aeroporto de Origem *
                    </label>
                    <select
                      value={originPortId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setOriginPortId(nextId);
                        recomputeVejaRef(nextId, modalType, warehouseId);
                      }}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      {registries.originPorts.map((op) => (
                        <option key={op.id} value={op.id}>
                          {op.code} · {op.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      CD / Armazém de Destino *
                    </label>
                    <select
                      value={warehouseId}
                      onChange={(e) => {
                        const nextWhId = e.target.value;
                        setWarehouseId(nextWhId);
                        const wh = registries.destinationWarehouses.find(
                          (w) => w.id === nextWhId
                        );
                        if (wh?.defaultDestinationPortId) {
                          setDestPortId(wh.defaultDestinationPortId);
                        }
                        recomputeVejaRef(originPortId, modalType, nextWhId);
                      }}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      {registries.destinationWarehouses.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.facility} ({w.city})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Porto / Aeroporto de Destino
                    </label>
                    <select
                      value={destPortId}
                      onChange={(e) => setDestPortId(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">Selecionar porto destino...</option>
                      {registries.destinationPorts.map((dp) => (
                        <option key={dp.id} value={dp.id}>
                          {dp.code} · {dp.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Freight Booking SAP (opcional)
                    </label>
                    <input
                      type="text"
                      value={freightBooking}
                      onChange={(e) => setFreightBooking(e.target.value)}
                      placeholder="Ex: FB-81000245"
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Equipamento
                    </label>
                    <select
                      value={equipmentType}
                      onChange={(e) =>
                        setEquipmentType(e.target.value as EquipmentType)
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      {EQUIPMENT_OPTIONS.map((eq) => (
                        <option key={eq} value={eq}>
                          {eq}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Qtd. Equipamentos
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={equipmentCount}
                      onChange={(e) =>
                        setEquipmentCount(
                          Math.max(1, parseInt(e.target.value, 10) || 1)
                        )
                      }
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Agente de Cargas Origem
                    </label>
                    <select
                      value={freightForwarder}
                      onChange={(e) => setFreightForwarder(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">A definir</option>
                      {registries.forwarders.map((fw) => (
                        <option key={fw.id} value={fw.name}>
                          {fw.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Delivery CD Prevista
                    </label>
                    <input
                      type="date"
                      value={plannedDeliveryDate}
                      onChange={(e) => setPlannedDeliveryDate(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Selecione o Embarque Planejado / Em Aberto *
                  </label>
                  <select
                    value={selectedExistingShipmentId}
                    onChange={(e) =>
                      setSelectedExistingShipmentId(e.target.value)
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {openShipments.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.vejaReference} · {s.originCode} →{' '}
                        {s.destinationFacility} · {s.status} (
                        {s.allocations
                          .reduce((sum, a) => sum + a.allocatedPairs, 0)
                          .toLocaleString('pt-BR')}{' '}
                        pares)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAcceptingReq(null)}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F4C5C] text-white text-xs font-medium hover:bg-[#0B3A47] whitespace-nowrap"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>
                    {acceptMode === 'new'
                      ? 'Confirmar e Criar Embarque'
                      : 'Confirmar e Vincular Itens'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
