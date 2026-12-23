import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  Layers,
  Link2,
  Mail,
  MapPin,
  Package,
  Plane,
  Send,
  Ship,
  Truck,
  Upload,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { usePlanning } from '../context/PlanningContext';
import {
  ConsolidationRequest,
  ConsolidationRequestItem,
  ConsolidationWorkflowStage,
  EquipmentType,
  FactoryCode,
  TransportModalType,
} from '../types/planning';
import {
  formatDateBR,
  formatDateTimeBR,
  generateNextVejaReference,
} from '../utils/formatters';
import {
  buildPackingListRequestEmail,
  downloadTextFile,
} from '../utils/shippingEmail';

interface ConsolidationRequestDetailViewProps {
  request: ConsolidationRequest;
  onBack: () => void;
  onShipmentCreated: (shipmentId: string) => void;
}

const WORKFLOW_STAGES: {
  stage: ConsolidationWorkflowStage;
  stepNum: string;
  label: string;
  owner: string;
}[] = [
  {
    stage: 'Solicitação Enviada',
    stepNum: '01',
    label: 'Solicitação ADV',
    owner: 'ADV',
  },
  {
    stage: 'PL Solicitado à Fábrica',
    stepNum: '02',
    label: 'PL Solicitado à Fábrica',
    owner: 'Embarque',
  },
  {
    stage: 'PL Compartilhado com ADV',
    stepNum: '03',
    label: 'PL Compartilhado com ADV',
    owner: 'Embarque',
  },
  {
    stage: 'Confirmado pela ADV',
    stepNum: '04',
    label: 'Modal & Consignee ADV',
    owner: 'ADV',
  },
  {
    stage: 'Embarque Criado',
    stepNum: '05',
    label: 'Embarque Coordenado',
    owner: 'Embarque',
  },
];

const EQUIPMENT_OPTIONS: EquipmentType[] = [
  "40' High Cube",
  "40' Standard",
  "20' Standard",
  'LCL Consolidado',
  'Aéreo ULD',
  'Carreta Baú',
];

function resolveWorkflowStage(
  req: ConsolidationRequest
): ConsolidationWorkflowStage {
  if (req.status === 'Aceita' || req.createdShipmentId) {
    return 'Embarque Criado';
  }
  return req.workflowStage || 'Solicitação Enviada';
}

export const ConsolidationRequestDetailView: React.FC<
  ConsolidationRequestDetailViewProps
> = ({ request, onBack, onShipmentCreated }) => {
  const {
    currentUser,
    factories,
    registries,
    orders,
    shipments,
    markConsolidationPackingListRequested,
    shareConsolidationPackingListWithAdv,
    acceptConsolidationRequest,
    acceptConsolidationRequestIntoExisting,
    rejectConsolidationRequest,
  } = usePlanning();

  const canManageShipments = currentUser.permissions.canManageShipments;
  const activeStage = resolveWorkflowStage(request);
  const currentStageIdx = Math.max(
    0,
    WORKFLOW_STAGES.findIndex((s) => s.stage === activeStage)
  );

  const orderMap = useMemo(
    () => new Map(orders.map((o) => [o.id, o])),
    [orders]
  );

  const matchedWarehouse = useMemo(() => {
    const reqHub = (request.destinationHub || '').trim().toUpperCase();
    return (
      registries.destinationWarehouses.find(
        (w) => w.facility.trim().toUpperCase() === reqHub
      ) || registries.destinationWarehouses[0]
    );
  }, [registries.destinationWarehouses, request.destinationHub]);

  // Group items by Factory
  const factoryGroups = useMemo(() => {
    const map = new Map<FactoryCode, ConsolidationRequestItem[]>();
    request.items.forEach((item) => {
      const curr = map.get(item.vendor) || [];
      curr.push(item);
      map.set(item.vendor, curr);
    });
    return Array.from(map.entries()).map(([vendorCode, items]) => {
      const factory = factories.find((f) => f.code === vendorCode);
      const totalPairs = items.reduce((s, i) => s + i.requestedPairs, 0);
      const totalCubage = items.reduce((s, i) => s + i.cubageM3, 0);
      const poNumbers = Array.from(new Set(items.map((i) => i.poNumber)));
      const log = request.packingListFactoryRequests?.[vendorCode];
      return {
        vendorCode,
        factory,
        items,
        totalPairs,
        totalCubage,
        poNumbers,
        log,
      };
    });
  }, [request.items, request.packingListFactoryRequests, factories]);

  const totalPairs = useMemo(
    () => request.items.reduce((s, i) => s + i.requestedPairs, 0),
    [request.items]
  );
  const totalCubage = useMemo(
    () => request.items.reduce((s, i) => s + i.cubageM3, 0),
    [request.items]
  );
  const poCount = useMemo(
    () => new Set(request.items.map((i) => i.poId)).size,
    [request.items]
  );

  // Email generator modal per factory
  const [emailModalFactoryCode, setEmailModalFactoryCode] =
    useState<FactoryCode | null>(null);
  const [emailTo, setEmailTo] = useState('');
  const [emailSubject, setEmailSubject] = useState('');
  const [emailBody, setEmailBody] = useState('');
  const [copiedEmail, setCopiedEmail] = useState(false);

  const openFactoryPlEmailModal = (vendorCode: FactoryCode) => {
    const group = factoryGroups.find((g) => g.vendorCode === vendorCode);
    if (!group) return;
    const factoryObj =
      group.factory ||
      ({
        code: vendorCode,
        name: vendorCode,
        shortName: vendorCode,
        city: '',
        state: '',
        region: 'Brasil',
        contactName: `Equipe ${vendorCode}`,
        contactEmail: '',
      } as const);
    const built = buildPackingListRequestEmail(
      request,
      factoryObj,
      group.items,
      matchedWarehouse
    );
    setEmailModalFactoryCode(vendorCode);
    setEmailTo(group.log?.recipientEmail || built.to || '');
    setEmailSubject(built.subject);
    setEmailBody(built.body);
    setCopiedEmail(false);
  };

  // Packing List Share form state (Step 3)
  const [plFileName, setPlFileName] = useState(
    request.packingList?.fileName || ''
  );
  const [plFileDataUrl, setPlFileDataUrl] = useState(
    request.packingList?.fileDataUrl || ''
  );
  const [plFileMimeType, setPlFileMimeType] = useState(
    request.packingList?.fileMimeType || ''
  );
  const [plFileSizeBytes, setPlFileSizeBytes] = useState<number | undefined>(
    request.packingList?.fileSizeBytes
  );
  const [plUploadError, setPlUploadError] = useState<string | null>(null);
  const [plCartons, setPlCartons] = useState(
    request.packingList?.totalCartons ? String(request.packingList.totalCartons) : ''
  );
  const [plGrossWeight, setPlGrossWeight] = useState(
    request.packingList?.grossWeightKg ? String(request.packingList.grossWeightKg) : ''
  );
  const [plNetWeight, setPlNetWeight] = useState(
    request.packingList?.netWeightKg ? String(request.packingList.netWeightKg) : ''
  );
  const [plCubage, setPlCubage] = useState(
    request.packingList?.confirmedCubageM3
      ? String(request.packingList.confirmedCubageM3)
      : totalCubage.toFixed(2)
  );
  const [plPreview, setPlPreview] = useState(
    request.packingList?.fileContentPreview || ''
  );
  const [plNotes, setPlNotes] = useState(request.packingList?.notes || '');
  const [plSavedBanner, setPlSavedBanner] = useState(false);

  useEffect(() => {
    setPlFileName(request.packingList?.fileName || '');
    setPlFileDataUrl(request.packingList?.fileDataUrl || '');
    setPlFileMimeType(request.packingList?.fileMimeType || '');
    setPlFileSizeBytes(request.packingList?.fileSizeBytes);
    setPlUploadError(null);
    setPlCartons(
      request.packingList?.totalCartons
        ? String(request.packingList.totalCartons)
        : ''
    );
    setPlGrossWeight(
      request.packingList?.grossWeightKg
        ? String(request.packingList.grossWeightKg)
        : ''
    );
    setPlNetWeight(
      request.packingList?.netWeightKg
        ? String(request.packingList.netWeightKg)
        : ''
    );
    setPlCubage(
      request.packingList?.confirmedCubageM3
        ? String(request.packingList.confirmedCubageM3)
        : totalCubage.toFixed(2)
    );
    setPlPreview(request.packingList?.fileContentPreview || '');
    setPlNotes(request.packingList?.notes || '');
  }, [request.id, request.packingList, totalCubage]);

  const handlePlFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPlUploadError(null);

    const maxBytes = 2.5 * 1024 * 1024;
    if (file.size > maxBytes) {
      setPlUploadError(
        `O arquivo "${file.name}" excede o limite de 2,5 MB (${(file.size / (1024 * 1024)).toFixed(2)} MB). Comprima ou envie uma planilha menor.`
      );
      e.target.value = '';
      return;
    }

    setPlFileName(file.name);
    setPlFileMimeType(file.type || 'application/octet-stream');
    setPlFileSizeBytes(file.size);

    const dataReader = new FileReader();
    dataReader.onload = () => {
      if (typeof dataReader.result === 'string') {
        setPlFileDataUrl(dataReader.result);
      }
    };
    dataReader.onerror = () => {
      setPlUploadError('Não foi possível ler o arquivo selecionado.');
    };
    dataReader.readAsDataURL(file);

    const lower = file.name.toLowerCase();
    if (
      lower.endsWith('.csv') ||
      lower.endsWith('.txt') ||
      lower.endsWith('.tsv')
    ) {
      const textReader = new FileReader();
      textReader.onload = () => {
        const text = typeof textReader.result === 'string' ? textReader.result : '';
        setPlPreview(text.slice(0, 8000));
      };
      textReader.readAsText(file, 'utf-8');
    } else if (!plPreview.trim()) {
      setPlPreview(
        `Planilha Excel/Arquivo anexado: ${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB). Clique em "Baixar Packing List" na área da ADV para abrir o arquivo original.`
      );
    }
    e.target.value = '';
  };

  const triggerDownloadAttachedPl = (
    dataUrl?: string,
    fileName?: string,
    previewText?: string
  ) => {
    const resolvedName = fileName || `PL_${request.requestCode}.xlsx`;
    if (dataUrl) {
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = resolvedName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      return;
    }
    if (previewText) {
      downloadTextFile(resolvedName, previewText);
    }
  };

  const handleSharePackingList = (e: React.FormEvent) => {
    e.preventDefault();
    setPlUploadError(null);
    const num = (v: string) => {
      const n = Number(v.replace(',', '.').trim());
      return Number.isFinite(n) && n > 0 ? n : undefined;
    };
    shareConsolidationPackingListWithAdv(request.id, {
      fileName: plFileName.trim() || undefined,
      fileDataUrl: plFileDataUrl || undefined,
      fileMimeType: plFileMimeType || undefined,
      fileSizeBytes: plFileSizeBytes,
      fileContentPreview: plPreview.trim() || undefined,
      totalCartons: num(plCartons),
      grossWeightKg: num(plGrossWeight),
      netWeightKg: num(plNetWeight),
      confirmedCubageM3: num(plCubage),
      notes: plNotes.trim() || undefined,
    });
    setPlSavedBanner(true);
    window.setTimeout(() => setPlSavedBanner(false), 3000);
  };

  // Reject state
  const [showRejectBox, setShowRejectBox] = useState(false);
  const [rejectReason, setRejectReason] = useState('');

  // Coordinate / Create Shipment Modal (Step 5)
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [acceptMode, setAcceptMode] = useState<'new' | 'existing'>('new');
  const [selectedExistingShipmentId, setSelectedExistingShipmentId] =
    useState('');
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
  const [createError, setCreateError] = useState<string | null>(null);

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

  const openCreateShipmentModal = () => {
    const vendors = Array.from(new Set(request.items.map((i) => i.vendor)));
    const effectiveCubage =
      request.packingList?.confirmedCubageM3 || totalCubage;
    const defaultModal =
      request.confirmedModal || request.suggestedModal || 'Marítimo';
    const defOriginId = suggestOriginPortId(vendors, defaultModal);
    const defOrigin = registries.originPorts.find((p) => p.id === defOriginId);

    const reqHubUpper = (request.destinationHub || '').trim().toUpperCase();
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
      defCount = Math.max(1, Math.ceil(effectiveCubage / 70));
    } else if (effectiveCubage < 15) {
      defEquip = 'LCL Consolidado';
      defCount = 1;
    } else if (effectiveCubage <= 28) {
      defEquip = "20' Standard";
      defCount = 1;
    } else {
      defEquip = "40' High Cube";
      defCount = Math.max(1, Math.ceil(effectiveCubage / 65));
    }

    const nextRef = generateNextVejaReference(
      defOrigin,
      defaultModal,
      matchedWh,
      shipments
    );

    const matchingOpenShipment = openShipments.find(
      (s) => (s.destinationFacility || '').trim().toUpperCase() === reqHubUpper
    );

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
    setFreightForwarder(
      request.confirmedForwarder || registries.forwarders[0]?.name || ''
    );
    setCarrierName(registries.carriers[0]?.name || '');
    setFreightBooking('');
    setPlannedDeliveryDate(request.desiredDate || '');
    setCreateError(null);
    setCreateModalOpen(true);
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

  const handleConfirmCreateShipment = (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);

    if (acceptMode === 'existing') {
      if (!selectedExistingShipmentId) {
        setCreateError('Selecione um embarque em aberto para vincular.');
        return;
      }
      const ok = acceptConsolidationRequestIntoExisting(
        request.id,
        selectedExistingShipmentId
      );
      if (!ok) {
        setCreateError(
          'Não foi possível vincular a solicitação ao embarque selecionado.'
        );
        return;
      }
      setCreateModalOpen(false);
      onShipmentCreated(selectedExistingShipmentId);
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
      setCreateError('Informe a Veja Reference do embarque.');
      return;
    }

    const created = acceptConsolidationRequest(request.id, {
      vejaReference: vejaRef.trim().toUpperCase(),
      modalType,
      freightBooking: freightBooking.trim() || undefined,
      originCode: originPort?.code || 'BR/RG',
      originName: originPort?.name || 'Origem Brasil',
      destinationPortCode: destPort?.code,
      destinationPortName: destPort?.name,
      destinationFacility: warehouse?.facility || request.destinationHub,
      destinationCity: warehouse?.city || request.destinationHub,
      destinationWarehouseAddress: warehouse?.address,
      freightForwarder: freightForwarder || undefined,
      carrierName: carrierName || undefined,
      equipmentType,
      equipmentCount: Math.max(1, equipmentCount),
      plannedDeliveryDate: plannedDeliveryDate || undefined,
      consolidationRequestCode: request.requestCode,
      consigneeInfo: request.consigneeInfo,
    });

    if (!created) {
      setCreateError(
        'Não foi possível gerar o embarque a partir desta solicitação.'
      );
      return;
    }

    setCreateModalOpen(false);
    onShipmentCreated(created.id);
  };

  const activeModal =
    request.confirmedModal || request.suggestedModal || 'Marítimo';
  const ModalIcon =
    activeModal === 'Aéreo'
      ? Plane
      : activeModal === 'Rodoviário'
      ? Truck
      : Ship;

  return (
    <div className="space-y-5">
      {/* Top Detail Card (mirrors ShipmentsView detail header) */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Voltar para Painel de Embarques</span>
            </button>

            <div className="flex flex-wrap items-center gap-2.5">
              <ModalIcon className="w-5 h-5 text-[#0F4C5C] shrink-0" />
              <h2 className="text-xl font-bold font-mono text-slate-900 tracking-tight">
                {request.requestCode}
              </h2>
              <span className="text-slate-300">·</span>
              <span className="text-sm font-medium text-slate-700">
                Pré-Embarque ADV ({activeModal})
              </span>
              <span className="text-slate-300">·</span>
              <span className="text-sm font-mono font-semibold text-[#0F4C5C] inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5" />
                {request.destinationHub}
              </span>
              {request.priority === 'Urgente' && (
                <>
                  <span className="text-slate-300">·</span>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Urgente
                  </span>
                </>
              )}
            </div>

            <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                Solicitado por <strong className="text-slate-700">{request.requestedByName}</strong> em{' '}
                {formatDateTimeBR(request.createdAt)}
              </span>
              <span className="font-mono tabular-nums text-slate-700">
                · {poCount} PO(s) · {request.items.length} SKU(s) ·{' '}
                <strong>{totalPairs.toLocaleString('pt-BR')} pares</strong> ·{' '}
                {totalCubage.toFixed(2)} m³ est.
              </span>
              {request.desiredDate && (
                <span className="inline-flex items-center gap-1 font-mono text-slate-600">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  Desejado: {formatDateBR(request.desiredDate)}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {request.status === 'Pendente' && canManageShipments && (
              <>
                {showRejectBox ? (
                  <div className="flex items-center gap-1.5 bg-red-50 border border-red-200 rounded-lg p-1.5">
                    <input
                      type="text"
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder="Motivo da recusa..."
                      className="px-2.5 py-1 text-xs border border-red-200 rounded bg-white w-48"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        rejectConsolidationRequest(request.id, rejectReason);
                        setShowRejectBox(false);
                        onBack();
                      }}
                      className="px-2.5 py-1 rounded bg-red-600 text-white text-xs font-medium hover:bg-red-700 whitespace-nowrap"
                    >
                      Confirmar Recusa
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowRejectBox(false)}
                      className="px-2 py-1 rounded bg-white border border-slate-200 text-slate-600 text-xs"
                    >
                      Voltar
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowRejectBox(true)}
                    className="px-3 py-2 rounded-lg border border-red-200 bg-white text-xs font-medium text-red-700 hover:bg-red-50 whitespace-nowrap"
                  >
                    Recusar Solicitação
                  </button>
                )}

                <button
                  type="button"
                  onClick={openCreateShipmentModal}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F4C5C] text-white text-xs font-medium hover:bg-[#0B3A47] whitespace-nowrap"
                >
                  <Check className="w-4 h-4" />
                  <span>Coordenar e Criar Embarque</span>
                </button>
              </>
            )}

            {request.status === 'Aceita' && request.createdShipmentId && (
              <button
                type="button"
                onClick={() => onShipmentCreated(request.createdShipmentId!)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 text-white text-xs font-medium hover:bg-emerald-800 whitespace-nowrap"
              >
                <Ship className="w-4 h-4" />
                <span>Abrir Embarque {request.createdVejaReference}</span>
              </button>
            )}
          </div>
        </div>

        {/* 5-Step Process Stepper */}
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
            {WORKFLOW_STAGES.map((st, idx) => {
              const reached = idx < currentStageIdx;
              const isCurrent = idx === currentStageIdx;
              return (
                <div
                  key={st.stage}
                  className={`rounded-lg border px-3 py-2.5 flex flex-col justify-between ${
                    isCurrent
                      ? 'bg-[#0F4C5C] border-[#0F4C5C] text-white'
                      : reached
                      ? 'bg-white border-emerald-200 text-emerald-900'
                      : 'bg-white border-slate-200 text-slate-500'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono opacity-85">
                    <span>Etapa {st.stepNum}</span>
                    <span>{st.owner}</span>
                  </div>
                  <div className="text-xs font-semibold mt-1 leading-snug">
                    {st.label}
                  </div>
                </div>
              );
            })}
          </div>

          {request.notes && (
            <div className="mt-3 text-xs text-slate-700 bg-white border border-slate-200 rounded-lg px-3.5 py-2.5">
              <span className="font-semibold text-slate-600">
                Observações da ADV:
              </span>{' '}
              {request.notes}
            </div>
          )}
        </div>

        {/* Operational Steps Workspace */}
        <div className="p-6 space-y-6">
          {/* STEP 2: Solicitar Packing List para as Fábricas */}
          <section className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-[#0F4C5C]" />
                <div>
                  <h3 className="text-xs font-semibold text-slate-900">
                    Etapa 02 · Solicitar Packing List para as Fábricas
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Gere o e-mail formal por fabricante com todos os pedidos e SKUs para obter caixas, pesos e cubagem exata.
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-mono text-slate-600">
                {factoryGroups.filter((g) => Boolean(g.log?.requestedAt)).length}/
                {factoryGroups.length} fábrica(s) acionada(s)
              </span>
            </div>

            <div className="divide-y divide-slate-200 bg-white">
              {factoryGroups.map((group) => (
                <div
                  key={group.vendorCode}
                  className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-bold text-slate-900">
                        {group.vendorCode}
                      </span>
                      {group.factory?.name && (
                        <>
                          <span className="text-slate-300">·</span>
                          <span className="text-slate-700 font-medium">
                            {group.factory.name}
                          </span>
                        </>
                      )}
                      {group.factory?.contactEmail && (
                        <>
                          <span className="text-slate-300">·</span>
                          <span className="font-mono text-slate-500">
                            {group.factory.contactEmail}
                          </span>
                        </>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                      {group.poNumbers.length} PO(s) ({group.poNumbers.join(', ')}) ·{' '}
                      {group.items.length} SKU(s) ·{' '}
                      <strong className="text-slate-700">
                        {group.totalPairs.toLocaleString('pt-BR')} pares
                      </strong>{' '}
                      · {group.totalCubage.toFixed(2)} m³ est.
                    </div>
                    {group.log?.requestedAt && (
                      <div className="text-[11px] text-emerald-700 font-medium inline-flex items-center gap-1 pt-0.5">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>
                          PL solicitado em {formatDateTimeBR(group.log.requestedAt)} por{' '}
                          {group.log.requestedByName}
                          {group.log.recipientEmail
                            ? ` (${group.log.recipientEmail})`
                            : ''}
                        </span>
                      </div>
                    )}
                  </div>

                  {request.status === 'Pendente' && canManageShipments && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openFactoryPlEmailModal(group.vendorCode)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                      >
                        <Mail className="w-3.5 h-3.5 text-[#0F4C5C]" />
                        <span>Gerar E-mail de Packing List</span>
                      </button>
                      {!group.log?.requestedAt && (
                        <button
                          type="button"
                          onClick={() =>
                            markConsolidationPackingListRequested(
                              request.id,
                              group.vendorCode,
                              group.factory?.contactEmail
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 whitespace-nowrap"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Marcar Solicitado</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* STEP 3 & STEP 4 GRID */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
            {/* STEP 3: Compartilhar Packing List com a ADV */}
            <section className="border border-slate-200 rounded-xl overflow-hidden bg-white">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-[#0F4C5C]" />
                  <div>
                    <h3 className="text-xs font-semibold text-slate-900">
                      Etapa 03 · Receber PL da Fábrica &amp; Compartilhar com ADV
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Compartilhe os dados logísticos do Packing List (sem valores/preços) para a ADV definir modal e Consignee.
                    </p>
                  </div>
                </div>
                {request.packingList?.sharedAt && (
                  <span className="text-[11px] font-medium text-emerald-700 inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Compartilhado</span>
                  </span>
                )}
              </div>

              <form onSubmit={handleSharePackingList} className="p-4 space-y-3.5">
                {plSavedBanner && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>
                      Packing List compartilhado com a equipe ADV com sucesso!
                    </span>
                  </div>
                )}

                {request.packingList?.sharedAt && (
                  <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Último envio em{' '}
                      <strong>{formatDateTimeBR(request.packingList.sharedAt)}</strong> por{' '}
                      <strong>{request.packingList.sharedByName}</strong>
                      {request.packingList.fileName
                        ? ` · Arquivo: ${request.packingList.fileName}`
                        : ''}
                      {request.packingList.fileSizeBytes
                        ? ` (${Math.max(1, Math.round(request.packingList.fileSizeBytes / 1024))} KB)`
                        : ''}
                    </span>
                    {(request.packingList.fileDataUrl ||
                      request.packingList.fileContentPreview) && (
                      <button
                        type="button"
                        onClick={() =>
                          triggerDownloadAttachedPl(
                            request.packingList?.fileDataUrl,
                            request.packingList?.fileName,
                            request.packingList?.fileContentPreview
                          )
                        }
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 bg-white text-[11px] font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                      >
                        <Download className="w-3 h-3" />
                        <span>Baixar arquivo enviado</span>
                      </button>
                    )}
                  </div>
                )}

                {plUploadError && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900">
                    {plUploadError}
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">
                    Anexar Packing List (Excel .xlsx / .xls, CSV, TXT ou PDF)
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap">
                      <Upload className="w-3.5 h-3.5 text-[#0F4C5C]" />
                      <span>Selecionar Excel / Arquivo</span>
                      <input
                        type="file"
                        accept=".xlsx,.xls,.csv,.txt,.tsv,.pdf"
                        disabled={request.status !== 'Pendente' || !canManageShipments}
                        onChange={handlePlFileUpload}
                        className="hidden"
                      />
                    </label>
                    <input
                      type="text"
                      value={plFileName}
                      disabled={request.status !== 'Pendente' || !canManageShipments}
                      onChange={(e) => setPlFileName(e.target.value)}
                      placeholder="Nome ou código do arquivo PL (ex: PL_SOL-001_LIGEIRINHO.xlsx)"
                      className="flex-1 min-w-[200px] px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                    />
                  </div>
                  {plFileDataUrl && (
                    <div className="mt-2 rounded-lg border border-teal-200 bg-teal-50/60 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-teal-950">
                      <span className="inline-flex items-center gap-1.5 font-medium truncate">
                        <FileSpreadsheet className="w-3.5 h-3.5 text-[#0F4C5C] shrink-0" />
                        <span className="truncate">
                          Arquivo pronto para envio à ADV:{' '}
                          <strong className="font-mono">{plFileName || 'PackingList.xlsx'}</strong>
                          {plFileSizeBytes
                            ? ` (${Math.max(1, Math.round(plFileSizeBytes / 1024))} KB)`
                            : ''}
                        </span>
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            triggerDownloadAttachedPl(
                              plFileDataUrl,
                              plFileName,
                              plPreview
                            )
                          }
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-teal-300 bg-white text-[11px] font-medium text-[#0F4C5C] hover:bg-teal-50"
                        >
                          <Download className="w-3 h-3" />
                          <span>Conferir / Baixar</span>
                        </button>
                        {request.status === 'Pendente' && canManageShipments && (
                          <button
                            type="button"
                            onClick={() => {
                              setPlFileDataUrl('');
                              setPlFileMimeType('');
                              setPlFileSizeBytes(undefined);
                              setPlFileName('');
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 bg-white text-[11px] text-slate-600 hover:bg-slate-50"
                          >
                            <X className="w-3 h-3" />
                            <span>Remover</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Caixas / Volumes
                    </label>
                    <input
                      type="number"
                      min={0}
                      disabled={request.status !== 'Pendente' || !canManageShipments}
                      value={plCartons}
                      onChange={(e) => setPlCartons(e.target.value)}
                      placeholder="Ex: 320"
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Peso Bruto (kg)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min={0}
                      disabled={request.status !== 'Pendente' || !canManageShipments}
                      value={plGrossWeight}
                      onChange={(e) => setPlGrossWeight(e.target.value)}
                      placeholder="Ex: 2450.5"
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Peso Líquido (kg)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min={0}
                      disabled={request.status !== 'Pendente' || !canManageShipments}
                      value={plNetWeight}
                      onChange={(e) => setPlNetWeight(e.target.value)}
                      placeholder="Ex: 2180.0"
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Cubagem Real (m³)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      disabled={request.status !== 'Pendente' || !canManageShipments}
                      value={plCubage}
                      onChange={(e) => setPlCubage(e.target.value)}
                      placeholder={totalCubage.toFixed(2)}
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Prévia / Resumo do Packing List para a ADV (somente dados logísticos)
                  </label>
                  <textarea
                    rows={4}
                    disabled={request.status !== 'Pendente' || !canManageShipments}
                    value={plPreview}
                    onChange={(e) => setPlPreview(e.target.value)}
                    placeholder="Conteúdo extraído do CSV/TXT ou resumo por PO / dimensões das caixas (sem preços de fábrica)..."
                    className="w-full px-3 py-2 text-[11px] font-mono border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 resize-y"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Observações do Packing List para a ADV
                  </label>
                  <input
                    type="text"
                    disabled={request.status !== 'Pendente' || !canManageShipments}
                    value={plNotes}
                    onChange={(e) => setPlNotes(e.target.value)}
                    placeholder="Ex: Carga consolidada pronta para LCL ou FCL 40'HC · Aguardando definição de modal e Consignee."
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                  />
                </div>

                {request.status === 'Pendente' && canManageShipments && (
                  <div className="flex justify-end pt-1">
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F4C5C] text-white text-xs font-medium hover:bg-[#0B3A47] whitespace-nowrap"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>
                        {request.packingList?.sharedAt
                          ? 'Atualizar PL Compartilhado com ADV'
                          : 'Compartilhar PL com a ADV'}
                      </span>
                    </button>
                  </div>
                )}
              </form>
            </section>

            {/* STEP 4 & STEP 5: Confirmação da ADV + Coordenação do Embarque */}
            <section className="border border-slate-200 rounded-xl overflow-hidden bg-white">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-[#0F4C5C]" />
                  <div>
                    <h3 className="text-xs font-semibold text-slate-900">
                      Etapas 04 &amp; 05 · Confirmação ADV (Modal, Agente &amp; Consignee) e Coordenação
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Após receber o Packing List, a equipe ADV confirma modal, agente de cargas e dados completos de Consignee.
                    </p>
                  </div>
                </div>
              </div>

              <div className="p-4 space-y-4">
                {request.advConfirmedAt && request.consigneeInfo ? (
                  <div className="space-y-3">
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-900">
                      <span className="inline-flex items-center gap-1.5 font-semibold">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                        Confirmado pela ADV ({request.advConfirmedByName})
                      </span>
                      <span className="font-mono text-[11px]">
                        {formatDateTimeBR(request.advConfirmedAt)}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <div className="text-[11px] text-slate-500">
                          Modal Confirmado pelo Cliente
                        </div>
                        <div className="text-sm font-semibold text-slate-900 mt-0.5">
                          {request.confirmedModal || request.suggestedModal}
                        </div>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <div className="text-[11px] text-slate-500">
                          Agente de Cargas Informado
                        </div>
                        <div className="text-sm font-semibold text-slate-900 mt-0.5">
                          {request.confirmedForwarder || 'A definir pelo Embarque'}
                        </div>
                      </div>
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-1.5 text-xs">
                      <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                        <Building2 className="w-3.5 h-3.5 text-[#0F4C5C]" />
                        <span>Dados de Consignee Confirmados</span>
                      </div>
                      <div className="text-slate-800 font-semibold">
                        {request.consigneeInfo.name}
                        {request.consigneeInfo.taxId && (
                          <span className="font-mono font-normal text-slate-600">
                            {' '}
                            · Tax ID / VAT / CNPJ: {request.consigneeInfo.taxId}
                          </span>
                        )}
                      </div>
                      <div className="text-slate-600">
                        {request.consigneeInfo.address}
                        {request.consigneeInfo.city
                          ? ` · ${request.consigneeInfo.city}`
                          : ''}
                        {request.consigneeInfo.country
                          ? ` (${request.consigneeInfo.country})`
                          : ''}
                      </div>
                      {(request.consigneeInfo.contactName ||
                        request.consigneeInfo.contactEmail) && (
                        <div className="text-[11px] text-slate-600">
                          Contato:{' '}
                          {[
                            request.consigneeInfo.contactName,
                            request.consigneeInfo.contactEmail,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      )}
                      {request.consigneeInfo.notifyParty && (
                        <div className="text-[11px] text-slate-600">
                          Notify Party: {request.consigneeInfo.notifyParty}
                        </div>
                      )}
                      {request.advConfirmationNotes && (
                        <div className="text-[11px] text-slate-700 pt-1 border-t border-slate-200">
                          <strong>Obs. ADV:</strong> {request.advConfirmationNotes}
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 space-y-1.5">
                    <div className="font-semibold text-slate-800 inline-flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-amber-600" />
                      <span>
                        {activeStage === 'PL Compartilhado com ADV'
                          ? 'Packing List já enviado — aguardando confirmação da ADV'
                          : 'Aguardando conclusão das etapas anteriores para confirmação da ADV'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      Assim que a equipe ADV revisar o Packing List na tela exclusiva dela, preencherá aqui o modal definitivo escolhido pelo cliente, o agente de cargas e o Consignee completo.
                    </p>
                  </div>
                )}

                {request.status === 'Pendente' && canManageShipments && (
                  <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-[11px] text-slate-500">
                      Ao criar ou vincular o embarque, o Consignee e os SKUs serão levados automaticamente.
                    </span>
                    <button
                      type="button"
                      onClick={openCreateShipmentModal}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F4C5C] text-white text-xs font-medium hover:bg-[#0B3A47] whitespace-nowrap"
                    >
                      <Ship className="w-3.5 h-3.5" />
                      <span>Coordenar e Criar Embarque</span>
                    </button>
                  </div>
                )}
              </div>
            </section>
          </div>

          {/* Items Table (POs & SKUs) */}
          <section className="border border-slate-200 rounded-xl overflow-hidden bg-white">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Package className="w-4 h-4 text-[#0F4C5C]" />
                <h3 className="text-xs font-semibold text-slate-900">
                  Pedidos &amp; SKUs da Solicitação ({poCount} PO(s) ·{' '}
                  {request.items.length} SKU(s) · {totalPairs.toLocaleString('pt-BR')} pares)
                </h3>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs min-w-[780px]">
                <thead>
                  <tr className="bg-slate-50/70 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                    <th className="py-2.5 px-3">PO</th>
                    <th className="py-2.5 px-3">Fábrica</th>
                    <th className="py-2.5 px-3">Drop</th>
                    <th className="py-2.5 px-3">Destino</th>
                    <th className="py-2.5 px-3">Last XF</th>
                    <th className="py-2.5 px-3">Referência</th>
                    <th className="py-2.5 px-3">Modelo · Cor</th>
                    <th className="py-2.5 px-3 text-right">Pares</th>
                    <th className="py-2.5 px-3 text-right">Cubagem</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {request.items.map((item, idx) => {
                    const po = orderMap.get(item.poId);
                    const sku = po?.skus.find((s) => s.id === item.skuId);
                    return (
                      <tr
                        key={`${request.id}-${item.skuId}-${idx}`}
                        className="hover:bg-slate-50/60"
                      >
                        <td className="py-2.5 px-3 font-mono font-semibold text-slate-900">
                          PO {item.poNumber}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-700">
                          {item.vendor}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-600">
                          {item.seasonDrop}
                        </td>
                        <td className="py-2.5 px-3 font-mono font-semibold text-[#0F4C5C]">
                          {item.destinationHub}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-600">
                          {sku?.lastXfDate ? formatDateBR(sku.lastXfDate) : '—'}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-800">
                          {item.materialCode}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">
                          {item.model} · {item.color}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {item.requestedPairs.toLocaleString('pt-BR')}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                          {item.cubageM3.toFixed(2)} m³
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>

      {/* Modal: Gerar E-mail de Solicitação de Packing List por Fábrica */}
      {emailModalFactoryCode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[1px]">
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold text-slate-900">
                  E-mail de Solicitação de Packing List — {emailModalFactoryCode}
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Revise o destinatário, copie ou baixe o e-mail e marque como solicitado à fábrica.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEmailModalFactoryCode(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3.5 text-xs">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Para (E-mail da Fábrica)
                </label>
                <input
                  type="text"
                  value={emailTo}
                  onChange={(e) => setEmailTo(e.target.value)}
                  placeholder="contato@fabrica.com"
                  className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Assunto
                </label>
                <input
                  type="text"
                  value={emailSubject}
                  onChange={(e) => setEmailSubject(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Corpo do E-mail
                </label>
                <textarea
                  rows={12}
                  value={emailBody}
                  onChange={(e) => setEmailBody(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white resize-y"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(
                      `Para: ${emailTo}\nAssunto: ${emailSubject}\n\n${emailBody}`
                    );
                    setCopiedEmail(true);
                    window.setTimeout(() => setCopiedEmail(false), 2000);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{copiedEmail ? 'Copiado!' : 'Copiar E-mail'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const emlContent = `To: ${emailTo}\nSubject: ${emailSubject}\nContent-Type: text/plain; charset=utf-8\n\n${emailBody}`;
                    downloadTextFile(
                      `Solicitacao_PL_${request.requestCode}_${emailModalFactoryCode}.eml`,
                      emlContent,
                      'message/rfc822'
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Baixar .eml</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEmailModalFactoryCode(null)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Fechar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    markConsolidationPackingListRequested(
                      request.id,
                      emailModalFactoryCode,
                      emailTo
                    );
                    setEmailModalFactoryCode(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#0F4C5C] text-white text-xs font-medium hover:bg-[#0B3A47] whitespace-nowrap"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Marcar PL Solicitado</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Etapa 05 — Coordenar e Criar / Vincular Embarque */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[1px]">
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold text-slate-900">
                  Coordenar Embarque — {request.requestCode} ·{' '}
                  {request.destinationHub}
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Todos os {totalPairs.toLocaleString('pt-BR')} pares e dados confirmados pela ADV serão transportados para o embarque.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleConfirmCreateShipment}
              className="flex-1 overflow-y-auto p-5 space-y-4"
            >
              {createError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900">
                  {createError}
                </div>
              )}

              {request.consigneeInfo && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-3.5 py-2.5 text-xs text-emerald-950 space-y-0.5">
                  <div className="font-semibold flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-emerald-700" />
                    <span>
                      Consignee da ADV vinculado: {request.consigneeInfo.name}
                    </span>
                  </div>
                  <div className="text-[11px] text-emerald-800">
                    {request.consigneeInfo.address}
                    {request.confirmedForwarder
                      ? ` · Agente ADV: ${request.confirmedForwarder}`
                      : ''}
                  </div>
                </div>
              )}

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
                    <input
                      type="text"
                      list="polaris-req-forwarders"
                      value={freightForwarder}
                      onChange={(e) => setFreightForwarder(e.target.value)}
                      placeholder="Agente de cargas"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                    <datalist id="polaris-req-forwarders">
                      {registries.forwarders.map((fw) => (
                        <option key={fw.id} value={fw.name} />
                      ))}
                    </datalist>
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
                  onClick={() => setCreateModalOpen(false)}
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
    </div>
  );
};
