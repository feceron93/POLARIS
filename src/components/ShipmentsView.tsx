import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Anchor,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowRight,
  Bell,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  DollarSign,
  Download,
  Edit3,
  FileText,
  LayoutGrid,
  Lock,
  Mail,
  Plane,
  Save,
  Search,
  Send,
  Ship,
  Table2,
  Trash2,
  Truck,
  Warehouse,
  X,
} from 'lucide-react';
import { usePlanning } from '../context/PlanningContext';
import { ShipmentLogisticsMap } from './ShipmentLogisticsMap';
import { ShipmentWeekCalendar } from './ShipmentWeekCalendar';
import { ShipmentInvoiceCheckPanel } from './ShipmentInvoiceCheckPanel';
import { ConsolidationRequestDetailView } from './ConsolidationRequestDetailView';
import {
  BookingConfirmState,
  ConsolidationRequest,
  DraftStatus,
  EquipmentType,
  FactoryCode,
  PurchaseOrder,
  PurchaseOrderSku,
  Shipment,
  ShipmentAllocation,
  ShipmentStatus,
  TransportModalType,
} from '../types/planning';
import {
  calculateQuoteTotals,
  diffDays,
  exportToCsv,
  formatCurrency,
  formatDateBR,
  formatDateTimeBR,
  getShipmentMetrics,
  hasSkuShipmentConflict,
} from '../utils/formatters';
import {
  buildShippingInstructionEmail,
  downloadTextFile,
} from '../utils/shippingEmail';
import { ShipmentStatusBadge } from './StatusIndicator';

const SHIPMENT_STAGES: ShipmentStatus[] = [
  'Planejado',
  'Instrução Enviada',
  'Booking Confirmado',
  'Em Trânsito',
  'No Destino',
  'Entregue no CD',
];

const SHIPPING_LINE_PRESETS = [
  'MSC',
  'Maersk',
  'CMA CGM',
  'Hapag-Lloyd',
  'ONE',
  'COSCO',
  'Hamburg Süd',
  'ZIM',
  'LATAM Cargo',
  'Air France Cargo',
  'Lufthansa Cargo',
];

function inferDefaultInvoiceCurrency(shipment?: Shipment): 'USD' | 'EUR' {
  if (!shipment) return 'USD';
  if (shipment.invoiceCurrency) return shipment.invoiceCurrency;
  if (shipment.freightQuote?.currency === 'EUR') return 'EUR';
  const dest = `${shipment.destinationFacility} ${shipment.destinationCity}`.toUpperCase();
  if (
    dest.includes('CLOG') ||
    dest.includes('EUROPA') ||
    dest.includes('ROTTERDAM') ||
    dest.includes('HAMBURG') ||
    dest.includes('ANTU') ||
    dest.includes('FRAN') ||
    dest.includes('EUR')
  ) {
    return 'EUR';
  }
  return 'USD';
}

function parseDecimalInput(raw: string): number {
  const normalized = raw.replace(',', '.').trim();
  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function getEquipmentUnitCapacityM3(equipmentType: EquipmentType): number {
  switch (equipmentType) {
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

function getTransportDocLabel(modalType: TransportModalType): string {
  if (modalType === 'Aéreo') return 'Nº AWB / HAWB';
  if (modalType === 'Rodoviário') return 'Nº CRT';
  return 'Nº HBL / BL';
}

function parseContainerList(
  containerList?: string[],
  containerNumbers?: string,
  equipmentCount = 1
): string[] {
  const count = Math.max(1, equipmentCount);
  const base =
    containerList && containerList.length > 0
      ? [...containerList]
      : (containerNumbers || '')
          .split(/[,;/\n]+/)
          .map((item) => item.trim())
          .filter(Boolean);
  return Array.from({ length: count }, (_, idx) => base[idx] || '');
}

interface DraftFactoryInvoiceRow {
  invoiceNumber: string;
  ptaxRate: string;
  invoiceCurrency: 'USD' | 'EUR';
}

function buildInitialFactoryInvoiceDrafts(
  shipment: Shipment,
  vendors: FactoryCode[]
): Record<string, DraftFactoryInvoiceRow> {
  const targetVendors = vendors.length > 0 ? vendors : ['GERAL'];
  const defaultCurr = inferDefaultInvoiceCurrency(shipment);
  const fallbackPtax =
    shipment.ptaxRate && shipment.ptaxRate > 0 ? String(shipment.ptaxRate) : '';

  const result: Record<string, DraftFactoryInvoiceRow> = {};
  targetVendors.forEach((vendor, idx) => {
    const saved = shipment.factoryInvoices?.[vendor];
    if (saved) {
      result[vendor] = {
        invoiceNumber: saved.invoiceNumber || '',
        ptaxRate: saved.ptaxRate && saved.ptaxRate > 0 ? String(saved.ptaxRate) : '',
        invoiceCurrency: saved.invoiceCurrency || defaultCurr,
      };
    } else if (idx === 0 && (shipment.invoiceNumber || shipment.ptaxRate)) {
      result[vendor] = {
        invoiceNumber: shipment.invoiceNumber || '',
        ptaxRate: fallbackPtax,
        invoiceCurrency: defaultCurr,
      };
    } else {
      result[vendor] = {
        invoiceNumber: '',
        ptaxRate: idx === 0 ? fallbackPtax : '',
        invoiceCurrency: defaultCurr,
      };
    }
  });
  return result;
}

interface ShipmentsViewProps {
  initialSelectedShipmentId?: string | null;
  initialSelectedRequestId?: string | null;
  requestTrigger?: number;
  onGoToPool: () => void;
}

interface GroupedPoAllocation {
  order: PurchaseOrder;
  items: {
    allocation: ShipmentAllocation;
    sku: PurchaseOrderSku;
    conflict: { hasConflict: boolean; daysPastDeadline: number };
    allocatedValue: number;
    allocatedCubage: number;
  }[];
  totalPairs: number;
  totalValue: number;
  totalCubage: number;
  hasConflict: boolean;
}

export const ShipmentsView: React.FC<ShipmentsViewProps> = ({
  initialSelectedShipmentId,
  initialSelectedRequestId,
  requestTrigger,
  onGoToPool,
}) => {
  const {
    currentUser,
    factories,
    registries,
    orders,
    shipments,
    consolidationRequests,
    notifications,
    markNotificationRead,
    markAllNotificationsRead,
    updateShipmentStatus,
    archiveShipment,
    unarchiveShipment,
    updateShipmentDetails,
    updateAllocationInShipment,
    removeAllocationFromShipment,
    saveFreightQuote,
    recordShippingInstructionSent,
  } = usePlanning();

  const canManageShipments = currentUser.permissions.canManageShipments;
  const canExportShipments = currentUser.permissions.canExportShipments;
  const isEmbarqueDestScoped =
    currentUser.role === 'Embarque Internacional' &&
    (currentUser.allowedDestinations?.length || 0) > 0;
  const userDestSet = useMemo(
    () =>
      new Set(
        (currentUser.allowedDestinations || []).map((d) =>
          d.trim().toUpperCase()
        )
      ),
    [currentUser.allowedDestinations]
  );

  const [activeShipmentId, setActiveShipmentId] = useState<string | null>(
    initialSelectedShipmentId || null
  );
  const [activeRequestId, setActiveRequestId] = useState<string | null>(
    !initialSelectedShipmentId && initialSelectedRequestId
      ? initialSelectedRequestId
      : null
  );

  useEffect(() => {
    if (initialSelectedShipmentId) {
      setActiveShipmentId(initialSelectedShipmentId);
      setActiveRequestId(null);
    }
  }, [initialSelectedShipmentId]);

  useEffect(() => {
    if (initialSelectedRequestId) {
      setActiveRequestId(initialSelectedRequestId);
      setActiveShipmentId(null);
    }
  }, [initialSelectedRequestId, requestTrigger]);

  // Workspace view mode (Painel Operacional | Lista em Tabela | Embarques Arquivados)
  const [viewMode, setViewMode] = useState<'overview' | 'table' | 'archived'>(
    'overview'
  );
  const [alertFilter, setAlertFilter] = useState<
    'all' | 'my_destinations' | 'critical' | 'conflict' | 'deadlines'
  >('all');

  useEffect(() => {
    if (!isEmbarqueDestScoped && alertFilter === 'my_destinations') {
      setAlertFilter('all');
    }
  }, [isEmbarqueDestScoped, alertFilter]);

  const [solicitationPage, setSolicitationPage] = useState(0);
  const [plannedPage, setPlannedPage] = useState(0);
  const [transitPage, setTransitPage] = useState(0);
  const [finishedPage, setFinishedPage] = useState(0);
  const [expandedCategory, setExpandedCategory] = useState<
    Record<'solicitation' | 'planned' | 'transit' | 'finished', boolean>
  >({
    solicitation: false,
    planned: false,
    transit: false,
    finished: false,
  });

  // Archive confirmation modal state
  const [archiveModalShipmentId, setArchiveModalShipmentId] = useState<
    string | null
  >(null);
  const [archiveDeliveryDate, setArchiveDeliveryDate] = useState('');

  // List filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ShipmentStatus>('ALL');
  const [vendorFilter, setVendorFilter] = useState<'ALL' | FactoryCode>('ALL');

  // Document verification filters inside opened Shipment
  const [docVendorFilter, setDocVendorFilter] = useState<'ALL' | string>('ALL');
  const [docPoFilter, setDocPoFilter] = useState<'ALL' | string>('ALL');
  const [docModelFilter, setDocModelFilter] = useState<'ALL' | string>('ALL');
  const [docSkuQuery, setDocSkuQuery] = useState('');

  // Reset document filters when switching shipments
  useEffect(() => {
    setDocVendorFilter('ALL');
    setDocPoFilter('ALL');
    setDocModelFilter('ALL');
    setDocSkuQuery('');
  }, [activeShipmentId]);

  // Expanded POs inside Shipment detail to inspect selected SKU items
  const [expandedPoIds, setExpandedPoIds] = useState<Record<string, boolean>>({});

  // Detail sub-modals
  const [instructionModalOpen, setInstructionModalOpen] = useState(false);
  const [instructionFactory, setInstructionFactory] = useState<FactoryCode>(
    () => factories[0]?.code || 'PORSCHE'
  );
  const [copiedEmail, setCopiedEmail] = useState(false);

  const [quoteModalOpen, setQuoteModalOpen] = useState(false);
  const [editBookingModalOpen, setEditBookingModalOpen] = useState(false);
  const [transitModalOpen, setTransitModalOpen] = useState(false);
  const [transitEtdInput, setTransitEtdInput] = useState('');

  // Partial allocation editing
  const [editingAllocId, setEditingAllocId] = useState<string | null>(null);
  const [editingAllocPairs, setEditingAllocPairs] = useState<number>(0);
  const [editingAllocNote, setEditingAllocNote] = useState<string>('');

  // Quote Form (USD somente)
  const [qOcean, setQOcean] = useState(0);

  // Booking Edit Form
  const [editVejaRef, setEditVejaRef] = useState('');
  const [editModalType, setEditModalType] =
    useState<TransportModalType>('Marítimo');
  const [editFreightBooking, setEditFreightBooking] = useState('');
  const [editCarrierBooking, setEditCarrierBooking] = useState('');
  const [editShippingLine, setEditShippingLine] = useState('');
  const [editInvoiceNumber, setEditInvoiceNumber] = useState('');
  const [editPtaxRate, setEditPtaxRate] = useState('');
  const [editInvoiceCurrency, setEditInvoiceCurrency] = useState<'USD' | 'EUR'>('USD');
  const [editBookingState, setEditBookingState] =
    useState<BookingConfirmState>('Confirmado');
  const [editDraftStatus, setEditDraftStatus] =
    useState<DraftStatus>('Pendente');
  const [editEquipmentType, setEditEquipmentType] =
    useState<EquipmentType>("40' High Cube");
  const [editEquipmentCount, setEditEquipmentCount] = useState<number>(1);
  const [editContainerList, setEditContainerList] = useState<string[]>(['']);
  const [editTransportDocNumber, setEditTransportDocNumber] = useState('');
  const [editVessel, setEditVessel] = useState('');
  const [editVoyage, setEditVoyage] = useState('');
  const [editForwarder, setEditForwarder] = useState('');
  const [editDestForwarder, setEditDestForwarder] = useState('');
  const [editCarrier, setEditCarrier] = useState('');
  const [editBroker, setEditBroker] = useState('');
  const [editDeadline, setEditDeadline] = useState('');
  const [editEtd, setEditEtd] = useState('');
  const [editEta, setEditEta] = useState('');
  const [editDelivery, setEditDelivery] = useState('');
  const [editInstructionQuoting, setEditInstructionQuoting] = useState(false);

  // Inline editable cards inside Shipment Detail
  const [draftFactoryInvoices, setDraftFactoryInvoices] = useState<
    Record<string, DraftFactoryInvoiceRow>
  >({});
  const [isInvoiceExpanded, setIsInvoiceExpanded] = useState(false);
  const [isEditingInvoice, setIsEditingInvoice] = useState(false);
  const [isInvoiceCheckExpanded, setIsInvoiceCheckExpanded] = useState(false);
  const [isMapExpanded, setIsMapExpanded] = useState(false);

  const [draftCarrierBooking, setDraftCarrierBooking] = useState('');
  const [draftShippingLine, setDraftShippingLine] = useState('');
  const [draftBookingState, setDraftBookingState] =
    useState<BookingConfirmState>('Pendente');
  const [isEditingBooking, setIsEditingBooking] = useState(false);

  const [draftOriginForwarder, setDraftOriginForwarder] = useState('');
  const [draftDestForwarder, setDraftDestForwarder] = useState('');

  const [draftDeadline, setDraftDeadline] = useState('');
  const [draftEtd, setDraftEtd] = useState('');
  const [draftEta, setDraftEta] = useState('');
  const [draftPlannedDelivery, setDraftPlannedDelivery] = useState('');
  const [draftActualDeadline, setDraftActualDeadline] = useState('');
  const [draftDepartureActual, setDraftDepartureActual] = useState('');
  const [draftActualEta, setDraftActualEta] = useState('');
  const [draftArrivalCd, setDraftArrivalCd] = useState('');
  const [draftVessel, setDraftVessel] = useState('');
  const [draftVoyage, setDraftVoyage] = useState('');
  const [draftContainerList, setDraftContainerList] = useState<string[]>(['']);
  const [draftTransportDocNumber, setDraftTransportDocNumber] = useState('');
  const [draftFreightBooking, setDraftFreightBooking] = useState('');

  const [draftFreightAmount, setDraftFreightAmount] = useState('');
  const [isFreightExpanded, setIsFreightExpanded] = useState(false);
  const [isEditingFreight, setIsEditingFreight] = useState(false);

  const [savedNoticeSection, setSavedNoticeSection] = useState<
    'invoice' | 'freight' | 'booking' | 'agents' | 'schedule' | null
  >(null);

  const flashSavedSection = (
    section: 'invoice' | 'freight' | 'booking' | 'agents' | 'schedule'
  ) => {
    setSavedNoticeSection(section);
    window.setTimeout(() => {
      setSavedNoticeSection((curr) => (curr === section ? null : curr));
    }, 2200);
  };

  const orderMap = useMemo(
    () => new Map(orders.map((o) => [o.id, o])),
    [orders]
  );

  const activeShipments = useMemo(
    () => shipments.filter((s) => !s.archived),
    [shipments]
  );

  const archivedShipments = useMemo(
    () =>
      shipments
        .filter((s) => Boolean(s.archived))
        .sort((a, b) =>
          (b.archivedAt || b.updatedAt).localeCompare(a.archivedAt || a.updatedAt)
        ),
    [shipments]
  );

  const filteredShipments = useMemo(() => {
    const q = search.trim().toLowerCase();
    const baseList =
      viewMode === 'archived' ? archivedShipments : activeShipments;
    return baseList.filter((s) => {
      if (
        viewMode !== 'archived' &&
        statusFilter !== 'ALL' &&
        s.status !== statusFilter
      ) {
        return false;
      }
      const metrics = getShipmentMetrics(s, orders, orderMap);
      if (
        vendorFilter !== 'ALL' &&
        !metrics.vendors.includes(vendorFilter)
      ) {
        return false;
      }

      if (!q) return true;
      return (
        (s.freightBooking || '').toLowerCase().includes(q) ||
        (s.carrierBooking || '').toLowerCase().includes(q) ||
        (s.shippingLine || '').toLowerCase().includes(q) ||
        s.vejaReference.toLowerCase().includes(q) ||
        (s.vessel || '').toLowerCase().includes(q) ||
        (s.freightForwarder || '').toLowerCase().includes(q) ||
        s.originCode.toLowerCase().includes(q) ||
        s.originName.toLowerCase().includes(q) ||
        s.destinationFacility.toLowerCase().includes(q) ||
        s.destinationCity.toLowerCase().includes(q)
      );
    });
  }, [
    activeShipments,
    archivedShipments,
    viewMode,
    orders,
    orderMap,
    search,
    statusFilter,
    vendorFilter,
  ]);

  const activePendingRequests = useMemo(
    () => consolidationRequests.filter((r) => r.status === 'Pendente'),
    [consolidationRequests]
  );

  const activeRequest = useMemo(
    () =>
      activeRequestId
        ? consolidationRequests.find((r) => r.id === activeRequestId) || null
        : null,
    [consolidationRequests, activeRequestId]
  );

  const filteredPendingRequests = useMemo(() => {
    if (viewMode === 'archived') return [];
    if (statusFilter !== 'ALL' && statusFilter !== 'Planejado') return [];
    const q = search.trim().toLowerCase();
    return activePendingRequests.filter((req) => {
      const vendors = Array.from(new Set(req.items.map((i) => i.vendor)));
      if (vendorFilter !== 'ALL' && !vendors.includes(vendorFilter)) {
        return false;
      }
      if (!q) return true;
      return (
        req.requestCode.toLowerCase().includes(q) ||
        req.destinationHub.toLowerCase().includes(q) ||
        req.requestedByName.toLowerCase().includes(q) ||
        (req.confirmedForwarder || '').toLowerCase().includes(q) ||
        (req.consigneeInfo?.name || '').toLowerCase().includes(q) ||
        vendors.some((v) => v.toLowerCase().includes(q)) ||
        req.items.some((i) => i.poNumber.toLowerCase().includes(q))
      );
    });
  }, [activePendingRequests, viewMode, statusFilter, vendorFilter, search]);

  const categorizedShipments = useMemo(() => {
    const planned = activeShipments.filter(
      (s) =>
        s.status === 'Planejado' ||
        s.status === 'Instrução Enviada' ||
        s.status === 'Booking Confirmado'
    );
    const inTransit = activeShipments.filter((s) => s.status === 'Em Trânsito');
    const finished = activeShipments.filter(
      (s) => s.status === 'No Destino' || s.status === 'Entregue no CD'
    );
    return { planned, inTransit, finished };
  }, [activeShipments]);

  interface OperationalAlertItem {
    id: string;
    category: 'conflict' | 'deadlines' | 'system';
    severity: 'critical' | 'warning' | 'info';
    tag: string;
    contextLabel: string;
    title: string;
    message: string;
    dateLabel?: string;
    destinationHub?: string;
    shipmentId?: string;
    requestId?: string;
    notificationId?: string;
    actionToPool?: boolean;
    read?: boolean;
  }

  const operationalAlerts: OperationalAlertItem[] = useMemo(() => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const items: OperationalAlertItem[] = [];

    // 1. Live XF conflicts & overdue/pending operational alerts on active shipments
    activeShipments.forEach((s) => {
      const m = getShipmentMetrics(s, orders, orderMap);
      if (m.hasConflict) {
        items.push({
          id: `alert-xf-${s.id}`,
          category: 'conflict',
          severity: 'critical',
          tag: 'Crítico · Conflito XF',
          contextLabel: `${s.originCode} → ${s.destinationFacility}`,
          title: `${s.vejaReference}: Last XF ultrapassa Deadline Draft`,
          message: `Itens alocados de ${m.vendors.join(' + ')} com prontidão fabril posterior ao Deadline Draft (${formatDateBR(s.cargoDeadline)}). Avalie reprogramar ETD ou mover SKUs.`,
          dateLabel: s.cargoDeadline
            ? `Deadline ${formatDateBR(s.cargoDeadline)}`
            : undefined,
          destinationHub: s.destinationFacility,
          shipmentId: s.id,
        });
      }

      if (
        s.status === 'Em Trânsito' &&
        s.etaDate &&
        s.etaDate < todayIso &&
        !s.actualEtaDate
      ) {
        const lateDays = diffDays(s.etaDate, todayIso);
        items.push({
          id: `alert-eta-${s.id}`,
          category: 'deadlines',
          severity: lateDays >= 3 ? 'critical' : 'warning',
          tag: 'Atraso · ETA',
          contextLabel: s.destinationFacility,
          title: `${s.vejaReference}: ETA previsto atingido (+${lateDays}d)`,
          message: `ETA previsto era ${formatDateBR(s.etaDate)} sem confirmação de chegada no destino.`,
          dateLabel: `ETD ${formatDateBR(s.departureActualDate || s.etdDate)}`,
          destinationHub: s.destinationFacility,
          shipmentId: s.id,
        });
      } else if (
        s.status !== 'Em Trânsito' &&
        s.status !== 'No Destino' &&
        s.status !== 'Entregue no CD' &&
        s.etdDate &&
        s.etdDate < todayIso
      ) {
        const lateDays = diffDays(s.etdDate, todayIso);
        items.push({
          id: `alert-etd-${s.id}`,
          category: 'deadlines',
          severity: 'critical',
          tag: 'Prazo · ETD Vencido',
          contextLabel: s.originCode,
          title: `${s.vejaReference}: ETD previsto vencido (+${lateDays}d)`,
          message: `Embarque ainda em "${s.status}" com ETD previsto para ${formatDateBR(s.etdDate)}.`,
          destinationHub: s.destinationFacility,
          shipmentId: s.id,
        });
      }

      if (
        s.instructionQuoting ||
        (s.modalType !== 'Rodoviário' && !s.freightForwarder)
      ) {
        items.push({
          id: `alert-quote-${s.id}`,
          category: 'deadlines',
          severity: 'warning',
          tag: 'Em Cotação',
          contextLabel: `${s.modalType} · ${s.destinationFacility}`,
          title: `${s.vejaReference} aguardando definição de agente/frete`,
          message: `Defina o agente de cargas e registre a cotação em USD antes do Deadline Draft (${formatDateBR(s.cargoDeadline)}).`,
          destinationHub: s.destinationFacility,
          shipmentId: s.id,
        });
      }

      if (
        s.modalType !== 'Rodoviário' &&
        s.status === 'Instrução Enviada' &&
        s.bookingState !== 'Confirmado'
      ) {
        items.push({
          id: `alert-bkg-${s.id}`,
          category: 'deadlines',
          severity: 'warning',
          tag: 'Booking Cia Pendente',
          contextLabel: s.originCode,
          title: `${s.vejaReference}: confirmar Booking com a companhia`,
          message: `Instrução enviada em ${formatDateBR(s.instructionSentAt?.slice(0, 10))}. Informe número do Booking Cia e cia marítima/aérea.`,
          destinationHub: s.destinationFacility,
          shipmentId: s.id,
        });
      }
    });

    // 1b. Pending ADV Consolidation Requests requiring Embarque action
    activePendingRequests.forEach((req) => {
      if (req.workflowStage === 'Confirmado pela ADV') {
        items.push({
          id: `alert-req-confirmed-${req.id}`,
          category: 'deadlines',
          severity: req.priority === 'Urgente' ? 'critical' : 'warning',
          tag: 'ADV Confirmou · Criar Embarque',
          contextLabel: `${req.requestCode} · ${req.destinationHub}`,
          title: `${req.requestCode}: Modal e Consignee confirmados pela ADV`,
          message: `${req.requestedByName} confirmou ${req.confirmedModal || req.suggestedModal}${req.confirmedForwarder ? ` via ${req.confirmedForwarder}` : ''}. Crie o embarque para consolidar os pedidos.`,
          dateLabel: `Solicitado ${formatDateBR(req.createdAt.slice(0, 10))}`,
          destinationHub: req.destinationHub,
          requestId: req.id,
        });
      } else if (
        !req.workflowStage ||
        req.workflowStage === 'Solicitação Enviada'
      ) {
        items.push({
          id: `alert-req-new-${req.id}`,
          category: 'deadlines',
          severity: req.priority === 'Urgente' ? 'critical' : 'info',
          tag: 'Nova Solicitação ADV',
          contextLabel: `${req.requestCode} · ${req.destinationHub}`,
          title: `${req.requestCode}: Solicitar Packing List à fábrica`,
          message: `Solicitação enviada por ${req.requestedByName} para ${req.destinationHub}. Abra para solicitar e anexar o Packing List.`,
          dateLabel: req.desiredDate
            ? `Desejado ${formatDateBR(req.desiredDate)}`
            : undefined,
          destinationHub: req.destinationHub,
          requestId: req.id,
        });
      }
    });

    // 2. Unallocated SKUs ready within 14 days
    const allocatedBySku = new Map<string, number>();
    shipments.forEach((sh) =>
      sh.allocations.forEach((a) => {
        allocatedBySku.set(
          `${a.poId}::${a.skuId}`,
          (allocatedBySku.get(`${a.poId}::${a.skuId}`) || 0) + a.allocatedPairs
        );
      })
    );
    let urgentPairs = 0;
    let urgentOrdersCount = 0;
    orders.forEach((po) => {
      let poHasUrgent = false;
      po.skus.forEach((sku) => {
        const allocated = allocatedBySku.get(`${po.id}::${sku.id}`) || 0;
        const balance = Math.max(0, sku.pairs - allocated);
        if (balance > 0) {
          const daysToXf = diffDays(todayIso, sku.lastXfDate);
          if (daysToXf <= 14) {
            urgentPairs += balance;
            poHasUrgent = true;
          }
        }
      });
      if (poHasUrgent) urgentOrdersCount += 1;
    });

    if (urgentPairs > 0) {
      items.push({
        id: 'alert-pool-14d',
        category: 'deadlines',
        severity: 'critical',
        tag: 'Saldo Crítico ≤ 14d',
        contextLabel: 'Saldo a Embarcar',
        title: `${urgentPairs.toLocaleString('pt-BR')} pares com Last XF em até 14 dias`,
        message: `${urgentOrdersCount} pedido(s) têm saldo pendente de instrução com data de fábrica vencida ou próxima. Clique para instruir embarque.`,
        actionToPool: true,
      });
    }

    // 3. Recent system notifications (unread first)
    notifications.slice(0, 10).forEach((n) => {
      const matchedShipment = n.relatedShipmentId
        ? activeShipments.find((s) => s.id === n.relatedShipmentId)
        : n.relatedBooking
        ? activeShipments.find(
            (s) =>
              s.vejaReference === n.relatedBooking ||
              s.freightBooking === n.relatedBooking ||
              s.carrierBooking === n.relatedBooking
          )
        : undefined;
      const codeMatch = `${n.title} ${n.message}`.match(/\b(SOL-\d+)\b/i);
      const matchedRequest = n.relatedRequestId
        ? consolidationRequests.find((r) => r.id === n.relatedRequestId)
        : n.relatedRequestCode
        ? consolidationRequests.find(
            (r) => r.requestCode === n.relatedRequestCode
          )
        : codeMatch
        ? consolidationRequests.find(
            (r) => r.requestCode.toUpperCase() === codeMatch[1].toUpperCase()
          )
        : undefined;

      const destHub =
        n.destinationHub ||
        matchedShipment?.destinationFacility ||
        matchedRequest?.destinationHub;

      items.push({
        id: `notif-${n.id}`,
        category: 'system',
        severity:
          n.severity === 'critical'
            ? 'critical'
            : n.severity === 'warning'
            ? 'warning'
            : 'info',
        tag: n.category || 'Sistema',
        contextLabel: destHub ? `${n.audience} · ${destHub}` : n.audience,
        title: n.title,
        message: n.message,
        dateLabel: formatDateTimeBR(n.createdAt),
        destinationHub: destHub,
        shipmentId: matchedShipment?.id,
        requestId: matchedRequest?.id,
        notificationId: n.id,
        read: n.read,
      });
    });

    const severityRank = { critical: 0, warning: 1, info: 2 };
    return items.sort((a, b) => {
      if (isEmbarqueDestScoped) {
        const matchesA = Boolean(
          a.destinationHub && userDestSet.has(a.destinationHub.trim().toUpperCase())
        );
        const matchesB = Boolean(
          b.destinationHub && userDestSet.has(b.destinationHub.trim().toUpperCase())
        );
        if (matchesA !== matchesB) return matchesA ? -1 : 1;
      }
      return severityRank[a.severity] - severityRank[b.severity];
    });
  }, [
    activeShipments,
    activePendingRequests,
    consolidationRequests,
    shipments,
    orders,
    orderMap,
    notifications,
    isEmbarqueDestScoped,
    userDestSet,
  ]);

  const filteredAlerts = useMemo(() => {
    return operationalAlerts.filter((item) => {
      if (alertFilter === 'all') return true;
      if (alertFilter === 'my_destinations') {
        return Boolean(
          item.destinationHub &&
            userDestSet.has(item.destinationHub.trim().toUpperCase())
        );
      }
      if (alertFilter === 'critical') return item.severity === 'critical';
      if (alertFilter === 'conflict') return item.category === 'conflict';
      if (alertFilter === 'deadlines') return item.category === 'deadlines';
      return true;
    });
  }, [operationalAlerts, alertFilter, userDestSet]);

  const archiveTargetShipment = useMemo(
    () =>
      archiveModalShipmentId
        ? shipments.find((s) => s.id === archiveModalShipmentId) || null
        : null,
    [archiveModalShipmentId, shipments]
  );

  const openArchiveConfirm = (shipment: Shipment) => {
    setArchiveDeliveryDate(
      shipment.arrivalWarehouseDate || new Date().toISOString().slice(0, 10)
    );
    setArchiveModalShipmentId(shipment.id);
  };

  const activeShipment: Shipment | undefined = useMemo(() => {
    if (!activeShipmentId) return undefined;
    return shipments.find((s) => s.id === activeShipmentId);
  }, [shipments, activeShipmentId]);

  const activeMetrics = useMemo(() => {
    if (!activeShipment) return null;
    return getShipmentMetrics(activeShipment, orders, orderMap);
  }, [activeShipment, orders, orderMap]);

  const shipmentVendors = useMemo(() => {
    if (!activeMetrics) return [];
    return activeMetrics.vendors as FactoryCode[];
  }, [activeMetrics]);

  useEffect(() => {
    if (!activeShipment) return;
    const initialInvoices = buildInitialFactoryInvoiceDrafts(
      activeShipment,
      shipmentVendors
    );
    setDraftFactoryInvoices(initialInvoices);
    const hasAnySavedInv = Boolean(
      (activeShipment.factoryInvoices &&
        Object.values(activeShipment.factoryInvoices).some(
          (fi) => fi.invoiceNumber?.trim() || (fi.ptaxRate && fi.ptaxRate > 0)
        )) ||
        activeShipment.invoiceNumber?.trim() ||
        (activeShipment.ptaxRate && activeShipment.ptaxRate > 0)
    );
    setIsEditingInvoice(!hasAnySavedInv);
    setIsInvoiceExpanded(false);
    setIsInvoiceCheckExpanded(Boolean(activeShipment.invoiceCheck));

    setDraftCarrierBooking(activeShipment.carrierBooking || '');
    setDraftShippingLine(activeShipment.shippingLine || '');
    setDraftBookingState(activeShipment.bookingState);
    setIsEditingBooking(
      !(
        activeShipment.carrierBooking?.trim() ||
        activeShipment.shippingLine?.trim() ||
        activeShipment.bookingState === 'Confirmado'
      )
    );

    setDraftOriginForwarder(activeShipment.freightForwarder || '');
    setDraftDestForwarder(activeShipment.destinationForwarder || '');

    setDraftDeadline(activeShipment.cargoDeadline || '');
    setDraftEtd(activeShipment.etdDate || '');
    setDraftEta(activeShipment.etaDate || '');
    setDraftPlannedDelivery(
      activeShipment.plannedDeliveryDate || activeShipment.etaDate || ''
    );
    setDraftActualDeadline(activeShipment.actualCargoDeadline || '');
    setDraftDepartureActual(activeShipment.departureActualDate || '');
    setDraftActualEta(activeShipment.actualEtaDate || '');
    setDraftArrivalCd(activeShipment.arrivalWarehouseDate || '');
    setDraftVessel(activeShipment.vessel || '');
    setDraftVoyage(activeShipment.voyage || '');
    setDraftContainerList(
      parseContainerList(
        activeShipment.containerList,
        activeShipment.containerNumbers,
        activeShipment.equipmentCount
      )
    );
    setDraftTransportDocNumber(activeShipment.transportDocNumber || '');
    setDraftFreightBooking(activeShipment.freightBooking || '');

    const fq = activeShipment.freightQuote;
    setDraftFreightAmount(
      fq && fq.oceanOrAirFreight > 0 ? String(fq.oceanOrAirFreight) : ''
    );
    setIsEditingFreight(!fq || fq.oceanOrAirFreight <= 0);
    setIsFreightExpanded(false);

    setSavedNoticeSection(null);
  }, [
    activeShipment?.id,
    activeShipment?.invoiceNumber,
    activeShipment?.ptaxRate,
    activeShipment?.invoiceCurrency,
    activeShipment?.factoryInvoices,
    activeShipment?.freightBooking,
    activeShipment?.carrierBooking,
    activeShipment?.shippingLine,
    activeShipment?.bookingState,
    activeShipment?.freightForwarder,
    activeShipment?.destinationForwarder,
    activeShipment?.cargoDeadline,
    activeShipment?.etdDate,
    activeShipment?.etaDate,
    activeShipment?.plannedDeliveryDate,
    activeShipment?.actualCargoDeadline,
    activeShipment?.departureActualDate,
    activeShipment?.actualEtaDate,
    activeShipment?.arrivalWarehouseDate,
    activeShipment?.vessel,
    activeShipment?.voyage,
    activeShipment?.containerNumbers,
    activeShipment?.containerList,
    activeShipment?.transportDocNumber,
    activeShipment?.equipmentCount,
    activeShipment?.freightQuote,
    shipmentVendors.join(','),
  ]);

  const groupedPoAllocations: GroupedPoAllocation[] = useMemo(() => {
    if (!activeShipment) return [];
    const byPo = new Map<string, GroupedPoAllocation>();

    activeShipment.allocations.forEach((alloc) => {
      const order = orderMap.get(alloc.poId);
      const sku = order?.skus.find((s) => s.id === alloc.skuId);
      if (!order || !sku) return;

      const conflict = hasSkuShipmentConflict(sku, activeShipment);
      const ratio = sku.pairs > 0 ? alloc.allocatedPairs / sku.pairs : 0;
      const allocatedValue = sku.amount * ratio;
      const allocatedCubage = sku.cubageM3 * ratio;

      if (!byPo.has(order.id)) {
        byPo.set(order.id, {
          order,
          items: [],
          totalPairs: 0,
          totalValue: 0,
          totalCubage: 0,
          hasConflict: false,
        });
      }
      const group = byPo.get(order.id)!;
      group.items.push({
        allocation: alloc,
        sku,
        conflict,
        allocatedValue,
        allocatedCubage,
      });
      group.totalPairs += alloc.allocatedPairs;
      group.totalValue += allocatedValue;
      group.totalCubage += allocatedCubage;
      if (conflict.hasConflict) {
        group.hasConflict = true;
      }
    });

    return Array.from(byPo.values());
  }, [activeShipment, orders]);

  // Options for inside-shipment document verification filters
  const docFilterOptions = useMemo(() => {
    const vendors = Array.from(
      new Set(groupedPoAllocations.map((g) => g.order.vendor))
    ).sort();
    const pos = groupedPoAllocations
      .filter(
        (g) => docVendorFilter === 'ALL' || g.order.vendor === docVendorFilter
      )
      .map((g) => ({ id: g.order.id, poNumber: g.order.poNumber, vendor: g.order.vendor }));
    const models = Array.from(
      new Set(
        groupedPoAllocations.flatMap((g) => g.items.map((i) => i.sku.model))
      )
    ).sort();
    return { vendors, pos, models };
  }, [groupedPoAllocations, docVendorFilter]);

  const hasDocFilter =
    docVendorFilter !== 'ALL' ||
    docPoFilter !== 'ALL' ||
    docModelFilter !== 'ALL' ||
    docSkuQuery.trim() !== '';

  const filteredPoAllocations: GroupedPoAllocation[] = useMemo(() => {
    const q = docSkuQuery.trim().toLowerCase();
    return groupedPoAllocations
      .map((group) => {
        if (docVendorFilter !== 'ALL' && group.order.vendor !== docVendorFilter)
          return null;
        if (docPoFilter !== 'ALL' && group.order.id !== docPoFilter)
          return null;

        const matchingItems = group.items.filter(({ sku }) => {
          if (docModelFilter !== 'ALL' && sku.model !== docModelFilter)
            return false;
          if (!q) return true;
          return (
            sku.materialCode.toLowerCase().includes(q) ||
            sku.model.toLowerCase().includes(q) ||
            sku.color.toLowerCase().includes(q) ||
            group.order.poNumber.toLowerCase().includes(q)
          );
        });

        if (matchingItems.length === 0) return null;

        const totalPairs = matchingItems.reduce(
          (s, i) => s + i.allocation.allocatedPairs,
          0
        );
        const totalValue = matchingItems.reduce(
          (s, i) => s + i.allocatedValue,
          0
        );
        const totalCubage = matchingItems.reduce(
          (s, i) => s + i.allocatedCubage,
          0
        );
        const hasConflict = matchingItems.some((i) => i.conflict.hasConflict);

        return {
          order: group.order,
          items: matchingItems,
          totalPairs,
          totalValue,
          totalCubage,
          hasConflict,
        };
      })
      .filter((g): g is GroupedPoAllocation => g !== null);
  }, [
    groupedPoAllocations,
    docVendorFilter,
    docPoFilter,
    docModelFilter,
    docSkuQuery,
  ]);

  const docHeaderMetrics = useMemo(() => {
    const totalPairs = filteredPoAllocations.reduce(
      (s, g) => s + g.totalPairs,
      0
    );
    const totalValue = filteredPoAllocations.reduce(
      (s, g) => s + g.totalValue,
      0
    );
    const totalCubage = filteredPoAllocations.reduce(
      (s, g) => s + g.totalCubage,
      0
    );
    const skuCount = filteredPoAllocations.reduce(
      (s, g) => s + g.items.length,
      0
    );
    return {
      poCount: filteredPoAllocations.length,
      skuCount,
      totalPairs,
      totalValue,
      totalCubage,
    };
  }, [filteredPoAllocations]);

  const emailPreview = useMemo(() => {
    if (!activeShipment) return null;
    const factory = factories.find((f) => f.code === instructionFactory);
    if (!factory) return null;
    const factoryItems = activeShipment.allocations
      .map((a) => {
        const order = orderMap.get(a.poId);
        const sku = order?.skus.find((s) => s.id === a.skuId);
        if (!order || !sku || order.vendor !== instructionFactory) return null;
        return {
          order,
          sku,
          allocatedPairs: a.allocatedPairs,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    return {
      factory,
      ...buildShippingInstructionEmail(activeShipment, factory, factoryItems, {
        subsidiaries: registries.subsidiaries,
        destinationWarehouses: registries.destinationWarehouses,
      }),
    };
  }, [
    factories,
    instructionFactory,
    activeShipment,
    orderMap,
    registries.subsidiaries,
    registries.destinationWarehouses,
  ]);

  // --- VIEW 0: ADV CONSOLIDATION REQUEST DETAIL ---
  if (activeRequest && !activeShipment) {
    return (
      <ConsolidationRequestDetailView
        request={activeRequest}
        onBack={() => setActiveRequestId(null)}
        onShipmentCreated={(shipId) => {
          setActiveRequestId(null);
          setActiveShipmentId(shipId);
          setExpandedPoIds({});
        }}
      />
    );
  }

  // --- VIEW 1: SPLIT-SCREEN OPERATIONAL PANEL / TABLE / ARCHIVED ---
  if (!activeShipment || !activeMetrics) {
    const firstName = currentUser.name.split(' ')[0] || currentUser.name;
    const todayIso = new Date().toISOString().slice(0, 10);

    const resolveRequestOriginCode = (vendors: string[]) => {
      const upper = vendors.map((v) => v.toUpperCase());
      if (upper.some((v) => v.includes('PLANKTON'))) {
        return upper.some((v) => !v.includes('PLANKTON')) ? 'BR' : 'BR/NE';
      }
      if (upper.some((v) => v.includes('LUSITANA'))) return 'PT';
      return 'BR/RS';
    };

    const renderConsolidationRequestRowCard = (req: ConsolidationRequest) => {
      const vendors = Array.from(new Set(req.items.map((i) => i.vendor)));
      const totalPairs = req.items.reduce((s, i) => s + i.requestedPairs, 0);
      const totalCubage = req.items.reduce((s, i) => s + i.cubageM3, 0);
      const effectiveModal = req.confirmedModal || req.suggestedModal || 'Marítimo';
      const stage = req.workflowStage || 'Solicitação Enviada';
      const activeStep =
        stage === 'Embarque Criado'
          ? 4
          : stage === 'Confirmado pela ADV'
          ? 3
          : stage === 'PL Compartilhado com ADV'
          ? 2
          : stage === 'PL Solicitado à Fábrica'
          ? 1
          : 0;
      const ModalIcon =
        effectiveModal === 'Aéreo'
          ? Plane
          : effectiveModal === 'Rodoviário'
          ? Truck
          : Ship;
      const originCode = resolveRequestOriginCode(vendors);

      return (
        <div
          key={`req-${req.id}`}
          onClick={() => {
            setActiveShipmentId(null);
            setActiveRequestId(req.id);
          }}
          className="bg-white border border-slate-200 rounded-xl px-4 py-3 hover:border-teal-400 transition-colors cursor-pointer flex flex-col md:flex-row md:items-center justify-between gap-3"
        >
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 min-w-0 flex-1">
            <div className="flex items-center gap-2.5 min-w-0">
              <ModalIcon className="w-4 h-4 text-[#0F4C5C] shrink-0" />
              <div className="text-xs font-medium text-slate-900 truncate">
                <span className="font-mono font-semibold">
                  {req.requestCode}
                </span>
                <span className="text-slate-500"> · </span>
                <span className="font-semibold text-[#0F4C5C]">
                  Solicitação ADV ({stage})
                </span>
                <span className="text-slate-600">
                  {' '}
                  · {vendors.join(' + ') || '—'} · {originCode} →{' '}
                  {req.destinationHub}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3 text-xs text-slate-500 font-mono tabular-nums shrink-0">
              <span>
                {totalPairs.toLocaleString('pt-BR')}p · {totalCubage.toFixed(1)} m³
              </span>
              {req.desiredDate && (
                <span>Desejado {formatDateBR(req.desiredDate)}</span>
              )}
              {req.priority === 'Urgente' && (
                <span className="inline-flex items-center gap-1 text-red-600 font-sans font-medium">
                  <AlertTriangle className="w-3 h-3" />
                  Urgente
                </span>
              )}
              {req.advConfirmedAt && (
                <span className="inline-flex items-center gap-1 text-emerald-700 font-sans font-medium">
                  <CheckCircle2 className="w-3 h-3" />
                  Consignee confirmado
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0 justify-end">
            <div
              className="flex items-center"
              title={`Etapa ADV/Embarque: ${stage}`}
            >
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

    const renderShipmentRowCard = (
      s: Shipment,
      categoryKey: 'solicitation' | 'planned' | 'transit' | 'finished'
    ) => {
      const m = getShipmentMetrics(s, orders, orderMap);
      const stageIdx = SHIPMENT_STAGES.indexOf(s.status);
      // Map 6 stages onto the 5 visual stepper nodes (Origin Anchor -> 3 dots -> Warehouse)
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
          onClick={() => {
            setActiveShipmentId(s.id);
            setExpandedPoIds({});
          }}
          className="bg-white border border-slate-200 rounded-xl px-4 py-3 hover:border-teal-400 transition-colors cursor-pointer flex flex-col md:flex-row md:items-center justify-between gap-3"
        >
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 min-w-0 flex-1">
            <div className="flex items-center gap-2.5 min-w-0">
              <ModalIcon className="w-4 h-4 text-slate-400 shrink-0" />
              <div className="text-xs font-medium text-slate-900 truncate">
                <span className="font-mono font-semibold">
                  {s.vejaReference}
                </span>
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

            <div className="flex items-center gap-3 text-xs text-slate-500 font-mono tabular-nums shrink-0">
              <span>{primaryDateLabel}</span>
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
              {s.invoiceCheck && (
                <span className="inline-flex items-center gap-1 text-indigo-700 font-sans font-medium">
                  <FileText className="w-3 h-3" />
                  Invoice conferida
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0 justify-end">
            {s.status === 'Entregue no CD' && canManageShipments && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openArchiveConfirm(s);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50 text-[11px] font-medium text-emerald-800 hover:bg-emerald-100 whitespace-nowrap"
              >
                <Archive className="w-3.5 h-3.5" />
                <span>Arquivar</span>
              </button>
            )}

            {/* 5-step milestone route stepper matching screenshot */}
            <div
              className="flex items-center"
              title={`Etapa atual: ${s.status}`}
            >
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
      categoryKey: 'solicitation' | 'planned' | 'transit' | 'finished',
      page: number,
      setPage: React.Dispatch<React.SetStateAction<number>>,
      emptyText: string,
      leadingRequests: ConsolidationRequest[] = []
    ) => {
      const pageSize = 5;
      const isExpanded = expandedCategory[categoryKey];
      const combinedEntries: { key: string; node: React.ReactNode }[] = [
        ...leadingRequests.map((req) => ({
          key: `req-${req.id}`,
          node: renderConsolidationRequestRowCard(req),
        })),
        ...items.map((s) => ({
          key: `ship-${s.id}`,
          node: renderShipmentRowCard(s, categoryKey),
        })),
      ];
      const totalCount = combinedEntries.length;
      const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
      const safePage = Math.min(page, totalPages - 1);
      const visibleEntries = isExpanded
        ? combinedEntries
        : combinedEntries.slice(safePage * pageSize, (safePage + 1) * pageSize);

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
              {visibleEntries.map((entry) => (
                <React.Fragment key={entry.key}>{entry.node}</React.Fragment>
              ))}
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

    const archiveModalElement = archiveTargetShipment && (
      <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
        <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Arquivar Embarque Entregue no CD
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 font-mono">
                {archiveTargetShipment.vejaReference} ·{' '}
                {archiveTargetShipment.originCode} →{' '}
                {archiveTargetShipment.destinationFacility}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setArchiveModalShipmentId(null)}
              className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              archiveShipment(
                archiveTargetShipment.id,
                archiveDeliveryDate || undefined
              );
              setArchiveModalShipmentId(null);
              if (activeShipmentId === archiveTargetShipment.id) {
                setActiveShipmentId(null);
              }
            }}
            className="p-6 space-y-4"
          >
            <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3">
              O embarque será movido para a tela de{' '}
              <strong>Embarques Arquivados</strong>, mantendo todos os
              históricos de pedidos, invoices e relatórios preservados.
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Data de Entrega Confirmada no CD
              </label>
              <input
                type="date"
                required
                value={archiveDeliveryDate}
                onChange={(e) => setArchiveDeliveryDate(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono font-semibold text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600"
              />
            </div>

            <div className="pt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setArchiveModalShipmentId(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F4C5C] text-white text-xs font-medium hover:bg-[#0D3F4D]"
              >
                <Archive className="w-3.5 h-3.5" />
                <span>Confirmar Arquivamento</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    );

    return (
      <div className="space-y-5">
        {/* Sub-Header Bar: Greeting + Mode Switcher (Painel Operacional | Lista em Tabela | Arquivados) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-slate-900 tracking-tight">
              {viewMode === 'overview'
                ? `Olá, ${firstName}`
                : viewMode === 'table'
                ? 'Embarques Ativos — Visão em Tabela'
                : 'Embarques Arquivados'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {viewMode === 'overview'
                ? `${activeShipments.length} embarques ativos${
                    activePendingRequests.length > 0
                      ? ` · ${activePendingRequests.length} solicitação(ões) ADV em andamento`
                      : ''
                  } · ${archivedShipments.length} arquivado(s)`
                : viewMode === 'table'
                ? `Somente embarques ativos e solicitações ADV em andamento (${activePendingRequests.length}).`
                : 'Embarques entregues no CD e arquivados para consulta histórica.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
              <button
                type="button"
                onClick={() => setViewMode('overview')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  viewMode === 'overview'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Painel Operacional</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  viewMode === 'table'
                    ? 'bg-white text-slate-900 shadow-sm'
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
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Archive className="w-3.5 h-3.5" />
                <span>Arquivados ({archivedShipments.length})</span>
              </button>
            </div>
          </div>
        </div>

        {/* MODE 1: SPLIT-SCREEN OPERATIONAL PANEL */}
        {viewMode === 'overview' && (
          <div className="space-y-6">
            {isMapExpanded && (
              <ShipmentLogisticsMap
                shipments={activeShipments}
                orders={orders}
                orderMap={orderMap}
                selectedShipmentId={activeShipmentId}
                isExpanded={isMapExpanded}
                onToggleExpand={() => setIsMapExpanded((prev) => !prev)}
                onSelectShipment={(id) => {
                  setActiveShipmentId(id);
                  setExpandedPoIds({});
                }}
              />
            )}

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              {/* LEFT COLUMN (8/12): Interactive Map + Weekly Calendar + 3 Categorized Shipment Lists */}
              <div className="xl:col-span-8 space-y-5 min-w-0">
                {!isMapExpanded && (
                  <ShipmentLogisticsMap
                    shipments={activeShipments}
                    orders={orders}
                    orderMap={orderMap}
                    selectedShipmentId={activeShipmentId}
                    isExpanded={isMapExpanded}
                    onToggleExpand={() => setIsMapExpanded((prev) => !prev)}
                    onSelectShipment={(id) => {
                      setActiveShipmentId(id);
                      setExpandedPoIds({});
                    }}
                  />
                )}

                <ShipmentWeekCalendar
                  shipments={activeShipments}
                  onSelectShipment={(id) => {
                    setActiveShipmentId(id);
                    setExpandedPoIds({});
                  }}
                />

              <div className="space-y-6 pt-1">
                {activePendingRequests.length > 0 &&
                  renderCategorySection(
                    activePendingRequests.length === 1
                      ? 'solicitação de embarque'
                      : 'solicitações de embarque',
                    [],
                    'solicitation',
                    solicitationPage,
                    setSolicitationPage,
                    '',
                    activePendingRequests
                  )}

                {renderCategorySection(
                  'embarques planejados',
                  categorizedShipments.planned,
                  'planned',
                  plannedPage,
                  setPlannedPage,
                  'Nenhum embarque planejado no momento.'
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
                  'Nenhum embarque aguardando entrega ou arquivamento.'
                )}
              </div>
            </div>

            {/* RIGHT COLUMN (4/12): Critical & Recent Alerts */}
            <aside className="xl:col-span-4 space-y-3 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-slate-900">
                  Alertas Mais Críticos e Recentes
                </h3>
                {notifications.some((n) => !n.read) && (
                  <button
                    type="button"
                    onClick={markAllNotificationsRead}
                    className="text-xs font-medium text-[#0D5C56] hover:underline whitespace-nowrap"
                  >
                    Marcar lidos
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-lg">
                {(
                  [
                    { id: 'all' as const, label: 'Todos' },
                    ...(isEmbarqueDestScoped
                      ? [{ id: 'my_destinations' as const, label: 'Meus Destinos' }]
                      : []),
                    { id: 'critical' as const, label: 'Críticos' },
                    { id: 'conflict' as const, label: 'Conflitos XF' },
                    { id: 'deadlines' as const, label: 'Prazos / Booking' },
                  ]
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setAlertFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                      alertFilter === tab.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="space-y-3 max-h-[960px] overflow-y-auto pr-0.5">
                {filteredAlerts.length === 0 ? (
                  <div className="bg-white border border-slate-200 rounded-xl p-6 text-center text-xs text-slate-500">
                    Nenhum alerta encontrado para o filtro selecionado.
                  </div>
                ) : (
                  filteredAlerts.map((alert) => {
                    const isDestMatch = Boolean(
                      isEmbarqueDestScoped &&
                        alert.destinationHub &&
                        userDestSet.has(alert.destinationHub.trim().toUpperCase())
                    );
                    const isClickable = Boolean(
                      alert.requestId || alert.shipmentId || alert.actionToPool
                    );

                    return (
                      <div
                        key={alert.id}
                        onClick={() => {
                          if (alert.notificationId) {
                            markNotificationRead(alert.notificationId);
                          }
                          if (alert.requestId) {
                            setActiveShipmentId(null);
                            setActiveRequestId(alert.requestId);
                          } else if (alert.shipmentId) {
                            setActiveRequestId(null);
                            setActiveShipmentId(alert.shipmentId);
                            setExpandedPoIds({});
                          } else if (alert.actionToPool) {
                            onGoToPool();
                          }
                        }}
                        className={`border rounded-xl p-4 space-y-2 transition-colors ${
                          isDestMatch && !alert.read
                            ? 'bg-teal-50/35 border-teal-300'
                            : 'bg-white border-slate-200'
                        } ${
                          isClickable
                            ? 'cursor-pointer hover:border-teal-400'
                            : ''
                        } ${alert.read ? 'opacity-70' : ''}`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium ${
                                alert.severity === 'critical'
                                  ? 'bg-red-50 text-red-700'
                                  : alert.severity === 'warning'
                                  ? 'bg-amber-50 text-amber-800'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {alert.severity === 'critical' ? (
                                <AlertTriangle className="w-3 h-3" />
                              ) : alert.severity === 'warning' ? (
                                <Clock className="w-3 h-3" />
                              ) : (
                                <Bell className="w-3 h-3" />
                              )}
                              <span>{alert.tag}</span>
                            </span>
                            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px] font-medium">
                              {alert.contextLabel}
                            </span>
                            {isDestMatch && alert.destinationHub && (
                              <span className="px-2 py-0.5 rounded bg-teal-100 text-[#0D5C56] text-[11px] font-semibold">
                                Foco {alert.destinationHub}
                              </span>
                            )}
                          </div>
                          {alert.dateLabel && (
                            <span className="text-[11px] font-mono text-slate-400">
                              {alert.dateLabel}
                            </span>
                          )}
                        </div>

                        <div className="text-xs font-semibold text-slate-900 leading-snug">
                          {alert.title}
                        </div>

                        <p className="text-xs text-slate-600 leading-relaxed">
                          {alert.message}
                        </p>

                        {isClickable && (
                          <div className="pt-0.5 flex items-center gap-1 text-[11px] font-medium text-[#0D5C56]">
                            <span>
                              {alert.requestId
                                ? 'Abrir solicitação'
                                : alert.shipmentId
                                ? 'Abrir embarque'
                                : 'Ir para Saldo a Embarcar'}
                            </span>
                            <ArrowRight className="w-3 h-3" />
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </aside>
            </div>
          </div>
        )}

        {/* MODE 2 & 3: TABLE VIEW (ACTIVE) OR DEDICATED ARCHIVED SCREEN */}
        {(viewMode === 'table' || viewMode === 'archived') && (
          <div className="space-y-4">
            {/* Top Filter Bar */}
            <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="relative w-64">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Buscar booking, ref, navio, destino..."
                      className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    />
                  </div>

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
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {canExportShipments && (
                    <button
                      type="button"
                      onClick={() => {
                        const headers = [
                          'Freight Booking (SAP)',
                          'Veja Reference',
                          'Modal',
                          'Fabricas',
                          'Status Booking Cia',
                          'Booking Cia',
                          'Cia Maritima/Aerea',
                          'Draft',
                          'Instrucao',
                          'ETD',
                          'ETA',
                          'Origin',
                          'Destination',
                          'Cargo',
                          'Pares',
                          'Cubagem (m3)',
                          'Status',
                          'Arquivado',
                        ];
                        const rows = filteredShipments.map((s) => {
                          const m = getShipmentMetrics(s, orders, orderMap);
                          return [
                            s.freightBooking || 'A definir',
                            s.vejaReference,
                            s.modalType,
                            m.vendors.join('+'),
                            s.bookingState,
                            s.carrierBooking || 'A definir',
                            s.shippingLine || 'A definir',
                            s.draftStatus,
                            s.instructionStatus,
                            formatDateBR(s.departureActualDate || s.etdDate),
                            formatDateBR(s.actualEtaDate || s.etaDate),
                            `${s.originCode} - ${s.originName}`,
                            `${s.destinationFacility} (${s.destinationCity})`,
                            m.equipmentLabel,
                            m.totalPairs,
                            m.totalCubage.toFixed(1),
                            s.status,
                            s.archived ? 'Sim' : 'Não',
                          ];
                        });
                        exportToCsv(
                          `${
                            viewMode === 'archived'
                              ? 'embarques_arquivados'
                              : 'embarques_ativos'
                          }_${new Date().toISOString().slice(0, 10)}.csv`,
                          headers,
                          rows
                        );
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Exportar CSV</span>
                    </button>
                  )}

                  {viewMode === 'table' &&
                    (canManageShipments ? (
                      <button
                        type="button"
                        onClick={onGoToPool}
                        className="px-3.5 py-1.5 rounded-lg bg-[#0F4C5C] text-white text-xs font-medium hover:bg-[#0D3F4D] whitespace-nowrap"
                      >
                        + Novo Embarque
                      </button>
                    ) : (
                      <span className="text-xs text-slate-500 px-2.5 py-1.5 rounded-lg bg-slate-100">
                        Modo Leitura ({currentUser.name})
                      </span>
                    ))}
                </div>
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
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {viewMode === 'archived' ? (
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="overflow-x-auto custom-scrollbar">
                  <table className="w-full text-left border-collapse min-w-[1040px]">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                        <th className="py-3 px-3">Veja Reference</th>
                        <th className="py-3 px-3">Freight Booking SAP</th>
                        <th className="py-3 px-3">Fábricas</th>
                        <th className="py-3 px-3">Origem → Destino</th>
                        <th className="py-3 px-3">Cargo</th>
                        <th className="py-3 px-3">Entrega no CD</th>
                        <th className="py-3 px-3">Arquivado em / por</th>
                        <th className="py-3 px-3 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-xs">
                      {filteredShipments.length === 0 ? (
                        <tr>
                          <td
                            colSpan={8}
                            className="py-12 text-center text-sm text-slate-500"
                          >
                            Nenhum embarque arquivado encontrado. Embarques com status{' '}
                            <strong>Entregue no CD</strong> podem ser arquivados pelo painel operacional ou dentro do detalhe do embarque.
                          </td>
                        </tr>
                      ) : (
                        filteredShipments.map((s) => {
                          const metrics = getShipmentMetrics(s, orders, orderMap);
                          return (
                            <tr
                              key={s.id}
                              onClick={() => {
                                setActiveShipmentId(s.id);
                                setExpandedPoIds({});
                              }}
                              className="hover:bg-slate-50 cursor-pointer transition-colors"
                            >
                              <td className="py-3.5 px-3 whitespace-nowrap">
                                <div className="font-mono font-semibold text-slate-900">
                                  {s.vejaReference}
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  {s.modalType}
                                  {s.shippingLine ? ` · ${s.shippingLine}` : ''}
                                </div>
                              </td>
                              <td className="py-3.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                                {s.freightBooking || '—'}
                              </td>
                              <td className="py-3.5 px-3 font-semibold text-slate-900 whitespace-nowrap">
                                {metrics.vendors.join(' + ') || '—'}
                              </td>
                              <td className="py-3.5 px-3 whitespace-nowrap">
                                <div className="font-medium text-slate-900">
                                  {s.originCode} → {s.destinationFacility}
                                </div>
                                <div className="text-slate-500 mt-0.5">
                                  {s.destinationCity}
                                </div>
                              </td>
                              <td className="py-3.5 px-3 whitespace-nowrap font-mono tabular-nums text-slate-700">
                                {metrics.totalPairs.toLocaleString('pt-BR')}p ·{' '}
                                {metrics.totalCubage.toFixed(1)} m³
                              </td>
                              <td className="py-3.5 px-3 font-mono text-emerald-700 font-semibold whitespace-nowrap">
                                {formatDateBR(s.arrivalWarehouseDate)}
                              </td>
                              <td className="py-3.5 px-3 whitespace-nowrap text-slate-600">
                                <div className="font-mono">
                                  {s.archivedAt ? formatDateTimeBR(s.archivedAt) : '—'}
                                </div>
                                {s.archivedBy && (
                                  <div className="text-[11px] text-slate-400">
                                    por {s.archivedBy}
                                  </div>
                                )}
                              </td>
                              <td className="py-3.5 px-3 text-right whitespace-nowrap">
                                {canManageShipments && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      unarchiveShipment(s.id);
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 bg-white text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                                  >
                                    <ArchiveRestore className="w-3.5 h-3.5" />
                                    <span>Desarquivar</span>
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              /* 10-Column Master Table (Active Shipments) */
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="overflow-x-auto custom-scrollbar">
                  <table className="w-full text-left border-collapse min-w-[1160px]">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                        <th className="py-3 px-3">Freight Booking (SAP)</th>
                        <th className="py-3 px-3">Veja Reference</th>
                        <th className="py-3 px-3">Fábricas</th>
                        <th className="py-3 px-3">Booking Cia</th>
                        <th className="py-3 px-3">Draft</th>
                        <th className="py-3 px-3">ETD</th>
                        <th className="py-3 px-3">ETA</th>
                        <th className="py-3 px-3">Origin</th>
                        <th className="py-3 px-3">Destination</th>
                        <th className="py-3 px-3">Cargo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-xs">
                      {filteredShipments.length === 0 &&
                      filteredPendingRequests.length === 0 ? (
                        <tr>
                          <td
                            colSpan={10}
                            className="py-12 text-center text-sm text-slate-500"
                          >
                            Nenhum embarque ativo ou solicitação ADV encontrado para os filtros aplicados.
                          </td>
                        </tr>
                      ) : (
                        <>
                          {filteredPendingRequests.map((req) => {
                            const vendors = Array.from(
                              new Set(req.items.map((i) => i.vendor))
                            );
                            const poCount = new Set(
                              req.items.map((i) => i.poId)
                            ).size;
                            const totalPairs = req.items.reduce(
                              (s, i) => s + i.requestedPairs,
                              0
                            );
                            const totalCubage = req.items.reduce(
                              (s, i) => s + i.cubageM3,
                              0
                            );
                            const effectiveModal =
                              req.confirmedModal ||
                              req.suggestedModal ||
                              'Marítimo';
                            const stage =
                              req.workflowStage || 'Solicitação Enviada';
                            const originCode = resolveRequestOriginCode(vendors);

                            return (
                              <tr
                                key={`tbl-req-${req.id}`}
                                onClick={() => {
                                  setActiveShipmentId(null);
                                  setActiveRequestId(req.id);
                                }}
                                className="hover:bg-teal-50/40 cursor-pointer transition-colors"
                              >
                                <td className="py-3.5 px-3 whitespace-nowrap">
                                  <div className="flex items-center gap-1.5 font-mono font-semibold text-[#0F4C5C]">
                                    <Ship className="w-3.5 h-3.5 text-[#0F4C5C] shrink-0" />
                                    <span>{req.requestCode}</span>
                                  </div>
                                  <div className="mt-1 flex items-center gap-1.5 text-[11px] font-medium text-[#0D5C56]">
                                    <span>{stage}</span>
                                    {req.priority === 'Urgente' && (
                                      <span className="text-red-600">
                                        · Urgente
                                      </span>
                                    )}
                                  </div>
                                </td>

                                <td className="py-3.5 px-3">
                                  <div className="font-mono font-semibold text-slate-900 whitespace-nowrap">
                                    Pré-Embarque ADV{' '}
                                    <span className="font-sans font-normal text-slate-500">
                                      · {effectiveModal}
                                    </span>
                                  </div>
                                  <div className="text-slate-500 mt-0.5 truncate max-w-[180px]">
                                    ADV: {req.requestedByName}
                                  </div>
                                </td>

                                <td className="py-3.5 px-3">
                                  <div className="font-semibold text-slate-900 whitespace-nowrap">
                                    {vendors.join(' + ') || '—'}
                                  </div>
                                  <div className="mt-0.5 whitespace-nowrap text-slate-500">
                                    {req.confirmedForwarder ||
                                      'Agente via ADV / Cotação'}
                                  </div>
                                </td>

                                <td className="py-3.5 px-3 whitespace-nowrap text-slate-600">
                                  {effectiveModal === 'Rodoviário'
                                    ? '— (Rodoviário)'
                                    : 'A coordenar'}
                                </td>

                                <td className="py-3.5 px-3 whitespace-nowrap">
                                  <span
                                    className={`font-medium ${
                                      req.packingList?.sharedAt
                                        ? 'text-emerald-700'
                                        : 'text-amber-700'
                                    }`}
                                  >
                                    {req.packingList?.sharedAt
                                      ? 'PL Compartilhado'
                                      : 'PL Pendente'}
                                  </span>
                                </td>

                                <td className="py-3.5 px-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                                  {req.desiredDate
                                    ? formatDateBR(req.desiredDate)
                                    : '—'}
                                </td>

                                <td className="py-3.5 px-3 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                                  —
                                </td>

                                <td className="py-3.5 px-3 whitespace-nowrap">
                                  <div className="font-mono font-semibold text-slate-900">
                                    {originCode}
                                  </div>
                                  <div className="text-slate-500 mt-0.5">
                                    Solicitação ADV
                                  </div>
                                </td>

                                <td className="py-3.5 px-3">
                                  <div className="text-slate-900 font-medium truncate max-w-[210px]">
                                    {req.destinationHub}
                                  </div>
                                  <div className="text-slate-500 mt-0.5 whitespace-nowrap">
                                    {req.consigneeInfo?.name
                                      ? req.consigneeInfo.name
                                      : 'Consignee a confirmar'}
                                  </div>
                                </td>

                                <td className="py-3.5 px-3 whitespace-nowrap">
                                  <div className="font-medium text-slate-900">
                                    {poCount} PO(s) · {req.items.length} SKU(s)
                                  </div>
                                  <div className="text-slate-500 font-mono tabular-nums mt-0.5">
                                    {totalPairs.toLocaleString('pt-BR')}p ·{' '}
                                    {totalCubage.toFixed(1)} m³
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                          {filteredShipments.map((s) => {
                          const metrics = getShipmentMetrics(s, orders, orderMap);
                          const transitDays = Math.max(
                            0,
                            diffDays(s.etdDate, s.etaDate)
                          );

                          return (
                            <tr
                              key={s.id}
                              onClick={() => {
                                setActiveShipmentId(s.id);
                                setExpandedPoIds({});
                              }}
                              className={`hover:bg-slate-50 cursor-pointer transition-colors ${
                                metrics.hasConflict ? 'bg-red-50/40' : ''
                              }`}
                            >
                              <td className="py-3.5 px-3 whitespace-nowrap">
                                <div className="flex items-center gap-1.5 font-mono font-semibold text-blue-700">
                                  <Ship className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                  <span>{s.freightBooking || 'SAP a definir'}</span>
                                </div>
                                <div className="mt-1 flex items-center gap-1.5">
                                  <ShipmentStatusBadge
                                    status={s.status}
                                    isQuoting={s.instructionQuoting}
                                  />
                                  {metrics.hasConflict && (
                                    <span className="inline-flex items-center gap-1 text-red-600 font-medium">
                                      <AlertTriangle className="w-3 h-3" /> Conflito XF
                                    </span>
                                  )}
                                  {s.invoiceCheck && (
                                    <span className="inline-flex items-center gap-1 text-indigo-700 font-medium">
                                      <FileText className="w-3 h-3" /> Invoice conferida
                                    </span>
                                  )}
                                  {s.status === 'Entregue no CD' &&
                                    canManageShipments && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          openArchiveConfirm(s);
                                        }}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 font-medium hover:bg-emerald-100"
                                      >
                                        <Archive className="w-3 h-3" />
                                        <span>Arquivar</span>
                                      </button>
                                    )}
                                </div>
                              </td>

                              <td className="py-3.5 px-3">
                                <div className="font-mono font-semibold text-slate-900 whitespace-nowrap">
                                  {s.vejaReference}{' '}
                                  <span className="font-sans font-normal text-slate-500">
                                    · {s.modalType}
                                  </span>
                                </div>
                                <div className="text-slate-500 uppercase mt-0.5 truncate max-w-[180px]">
                                  {s.modalType === 'Rodoviário'
                                    ? s.carrierName || 'Transporte Rodoviário'
                                    : s.modalType === 'Aéreo'
                                    ? [s.shippingLine, s.voyage]
                                        .filter(Boolean)
                                        .join(' · ') || 'Cia Aérea / Voo a definir'
                                    : [s.shippingLine, s.vessel]
                                        .filter(Boolean)
                                        .join(' · ') || 'Navio / Cia a definir'}
                                </div>
                              </td>

                              <td className="py-3.5 px-3">
                                <div className="font-semibold text-slate-900 whitespace-nowrap">
                                  {metrics.vendors.join(' + ') || '—'}
                                </div>
                                <div
                                  className={`mt-0.5 whitespace-nowrap ${
                                    s.freightForwarder
                                      ? 'text-slate-500'
                                      : 'text-amber-700 font-medium'
                                  }`}
                                >
                                  {s.freightForwarder || 'A definir (Em Cotação)'}
                                </div>
                              </td>

                              <td className="py-3.5 px-3 whitespace-nowrap">
                                {s.modalType === 'Rodoviário' ? (
                                  <span className="text-slate-400">
                                    — (Rodoviário)
                                  </span>
                                ) : (
                                  <>
                                    <span
                                      className={`font-medium ${
                                        s.bookingState === 'Confirmado'
                                          ? 'text-emerald-700'
                                          : s.bookingState === 'Solicitado'
                                          ? 'text-amber-700'
                                          : 'text-slate-600'
                                      }`}
                                    >
                                      {s.bookingState}
                                    </span>
                                    {(s.carrierBooking || s.shippingLine) && (
                                      <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                                        {s.carrierBooking || 'A definir'}
                                        {s.shippingLine
                                          ? ` (${s.shippingLine})`
                                          : ''}
                                      </div>
                                    )}
                                  </>
                                )}
                              </td>

                              <td className="py-3.5 px-3 whitespace-nowrap">
                                <span
                                  className={`font-medium ${
                                    s.draftStatus === 'Aprovado'
                                      ? 'text-emerald-700'
                                      : s.draftStatus === 'Enviado'
                                      ? 'text-blue-700'
                                      : s.draftStatus === 'Em Revisão'
                                      ? 'text-amber-700'
                                      : 'text-slate-600'
                                  }`}
                                >
                                  {s.draftStatus}
                                </span>
                              </td>

                              <td className="py-3.5 px-3 font-mono tabular-nums text-slate-900 whitespace-nowrap">
                                {formatDateBR(s.etdDate)}
                              </td>

                              <td className="py-3.5 px-3 whitespace-nowrap">
                                <div className="font-mono tabular-nums text-slate-900">
                                  {formatDateBR(s.etaDate)}
                                </div>
                                {s.etdDate && s.etaDate && (
                                  <div className="text-amber-700 inline-flex items-center gap-1 mt-0.5 font-mono">
                                    <Clock className="w-3 h-3" />
                                    <span>{transitDays}d</span>
                                  </div>
                                )}
                              </td>

                              <td className="py-3.5 px-3 whitespace-nowrap">
                                <div className="font-mono font-semibold text-slate-900">
                                  {s.originCode}
                                </div>
                                <div className="text-slate-500 mt-0.5">
                                  {s.originName}
                                </div>
                              </td>

                              <td className="py-3.5 px-3">
                                <div className="text-slate-900 font-medium truncate max-w-[210px]">
                                  {s.destinationFacility}
                                </div>
                                <div className="text-slate-500 mt-0.5 whitespace-nowrap">
                                  {s.destinationCity}
                                </div>
                              </td>

                              <td className="py-3.5 px-3 whitespace-nowrap">
                                <div className="font-medium text-slate-900">
                                  {metrics.equipmentLabel}
                                </div>
                                <div className="text-slate-500 font-mono tabular-nums mt-0.5">
                                  {metrics.totalPairs.toLocaleString('pt-BR')}p ·{' '}
                                  {metrics.totalCubage.toFixed(1)} m³
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                        </>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {archiveModalElement}
      </div>
    );
  }

  // --- VIEW 2: SHIPMENT DETAIL WORKSPACE ---
  const quoteTotals = calculateQuoteTotals(activeShipment.freightQuote);
  const costPerPairUsd =
    activeMetrics.totalPairs > 0
      ? quoteTotals.totalUsd / activeMetrics.totalPairs
      : 0;
  const currentStageIndex = SHIPMENT_STAGES.indexOf(activeShipment.status);
  const nextStage =
    currentStageIndex >= 0 && currentStageIndex < SHIPMENT_STAGES.length - 1
      ? SHIPMENT_STAGES[currentStageIndex + 1]
      : null;

  const openInstructionModal = () => {
    if (shipmentVendors.length > 0) {
      setInstructionFactory(shipmentVendors[0]);
    }
    setCopiedEmail(false);
    setInstructionModalOpen(true);
  };

  const openQuoteModal = () => {
    const fq = activeShipment.freightQuote;
    setQOcean(fq?.oceanOrAirFreight ?? 0);
    setQuoteModalOpen(true);
  };

  const openBookingEditModal = () => {
    setEditVejaRef(activeShipment.vejaReference);
    setEditModalType(activeShipment.modalType);
    setEditFreightBooking(activeShipment.freightBooking || '');
    setEditCarrierBooking(activeShipment.carrierBooking || '');
    setEditShippingLine(activeShipment.shippingLine || '');
    setEditInvoiceNumber(activeShipment.invoiceNumber || '');
    setEditPtaxRate(
      activeShipment.ptaxRate && activeShipment.ptaxRate > 0
        ? String(activeShipment.ptaxRate)
        : ''
    );
    setEditInvoiceCurrency(inferDefaultInvoiceCurrency(activeShipment));
    setEditBookingState(activeShipment.bookingState);
    setEditDraftStatus(activeShipment.draftStatus);
    setEditEquipmentType(activeShipment.equipmentType);
    setEditEquipmentCount(activeShipment.equipmentCount);
    setEditContainerList(
      parseContainerList(
        activeShipment.containerList,
        activeShipment.containerNumbers,
        activeShipment.equipmentCount
      )
    );
    setEditTransportDocNumber(activeShipment.transportDocNumber || '');
    setEditVessel(activeShipment.vessel || '');
    setEditVoyage(activeShipment.voyage || '');
    setEditForwarder(activeShipment.freightForwarder);
    setEditDestForwarder(activeShipment.destinationForwarder || '');
    setEditCarrier(activeShipment.carrierName || '');
    setEditBroker(activeShipment.customsBroker || '');
    setEditDeadline(activeShipment.cargoDeadline || '');
    setEditEtd(activeShipment.etdDate || '');
    setEditEta(activeShipment.etaDate || '');
    setEditDelivery(
      activeShipment.plannedDeliveryDate || activeShipment.etaDate || ''
    );
    setEditInstructionQuoting(Boolean(activeShipment.instructionQuoting));
    setEditBookingModalOpen(true);
  };

  const filteredFreightUsd = costPerPairUsd * docHeaderMetrics.totalPairs;

  // Per-factory Invoice breakdown & totals
  const invoiceVendors =
    shipmentVendors.length > 0 ? shipmentVendors : ['GERAL'];

  const factoryInvoiceBreakdown = invoiceVendors.map((vendor) => {
    const matchingGroups =
      vendor === 'GERAL'
        ? filteredPoAllocations
        : filteredPoAllocations.filter((g) => g.order.vendor === vendor);
    const pairs = matchingGroups.reduce((s, g) => s + g.totalPairs, 0);
    const valueBrl = matchingGroups.reduce((s, g) => s + g.totalValue, 0);
    const draft = draftFactoryInvoices[vendor] || {
      invoiceNumber: '',
      ptaxRate: '',
      invoiceCurrency: inferDefaultInvoiceCurrency(activeShipment),
    };
    const ptax = parseDecimalInput(draft.ptaxRate);
    const convertedValue = ptax > 0 ? valueBrl / ptax : 0;
    return {
      vendor,
      pairs,
      valueBrl,
      invoiceNumber: draft.invoiceNumber,
      ptaxRateStr: draft.ptaxRate,
      ptax,
      invoiceCurrency: draft.invoiceCurrency,
      convertedValue,
    };
  });

  const invoiceConsolidatedTotals = factoryInvoiceBreakdown.reduce(
    (acc, row) => {
      acc.totalBrl += row.valueBrl;
      if (row.ptax > 0) {
        if (row.invoiceCurrency === 'USD') acc.totalUsd += row.convertedValue;
        else acc.totalEur += row.convertedValue;
      }
      if (row.invoiceNumber.trim() || row.ptax > 0) {
        acc.filledCount += 1;
      }
      return acc;
    },
    { totalBrl: 0, totalUsd: 0, totalEur: 0, filledCount: 0 }
  );

  const hasSavedInvoice = Boolean(
    (activeShipment.factoryInvoices &&
      Object.values(activeShipment.factoryInvoices).some(
        (fi) => fi.invoiceNumber?.trim() || (fi.ptaxRate && fi.ptaxRate > 0)
      )) ||
      activeShipment.invoiceNumber?.trim() ||
      (activeShipment.ptaxRate && activeShipment.ptaxRate > 0)
  );

  const hasSavedBooking = Boolean(
    activeShipment.carrierBooking?.trim() ||
      activeShipment.shippingLine?.trim() ||
      activeShipment.bookingState === 'Confirmado'
  );

  const isAgentsDirty =
    draftOriginForwarder !== (activeShipment.freightForwarder || '') ||
    draftDestForwarder.trim() !== (activeShipment.destinationForwarder || '');

  const isInTransitOrLater =
    activeShipment.status === 'Em Trânsito' ||
    activeShipment.status === 'No Destino' ||
    activeShipment.status === 'Entregue no CD';

  const isMaritimeModal = activeShipment.modalType === 'Marítimo';
  const unitCapacityM3 = getEquipmentUnitCapacityM3(
    activeShipment.equipmentType
  );
  const equipmentCapacityM3 =
    Math.max(1, activeShipment.equipmentCount) * unitCapacityM3;
  const equipmentUtilizationPct = isMaritimeModal
    ? equipmentCapacityM3 > 0
      ? (docHeaderMetrics.totalCubage / equipmentCapacityM3) * 100
      : 0
    : activeShipment.modalType === 'Aéreo'
    ? 100
    : 0;
  const utilizationColors =
    equipmentUtilizationPct >= 94
      ? {
          badge: 'bg-emerald-50 border-emerald-200 text-emerald-700',
          bar: 'bg-emerald-500',
          label: 'Ótimo aproveitamento',
        }
      : equipmentUtilizationPct >= 82
      ? {
          badge: 'bg-lime-50 border-lime-200 text-lime-700',
          bar: 'bg-lime-500',
          label: 'Bom aproveitamento',
        }
      : equipmentUtilizationPct >= 70
      ? {
          badge: 'bg-amber-50 border-amber-200 text-amber-800',
          bar: 'bg-amber-400',
          label: 'Aproveitamento moderado',
        }
      : equipmentUtilizationPct >= 60
      ? {
          badge: 'bg-orange-50 border-orange-200 text-orange-700',
          bar: 'bg-orange-500',
          label: 'Abaixo do ideal',
        }
      : {
          badge: 'bg-red-50 border-red-200 text-red-700',
          bar: 'bg-red-500',
          label: 'Baixo aproveitamento',
        };

  const handleStageClick = (stage: ShipmentStatus) => {
    if (!canManageShipments) return;
    if (stage === 'Em Trânsito') {
      setTransitEtdInput(
        activeShipment.departureActualDate ||
          activeShipment.etdDate ||
          new Date().toISOString().slice(0, 10)
      );
      setTransitModalOpen(true);
      return;
    }
    updateShipmentStatus(activeShipment.id, stage);
  };

  const normalizedDraftContainers = draftContainerList
    .map((c) => c.trim())
    .filter(Boolean)
    .join(', ');
  const normalizedStoredContainers = parseContainerList(
    activeShipment.containerList,
    activeShipment.containerNumbers,
    activeShipment.equipmentCount
  )
    .map((c) => c.trim())
    .filter(Boolean)
    .join(', ');

  const isScheduleDirty =
    draftDeadline !== (activeShipment.cargoDeadline || '') ||
    draftEtd !== (activeShipment.etdDate || '') ||
    draftEta !== (activeShipment.etaDate || '') ||
    draftPlannedDelivery !==
      (activeShipment.plannedDeliveryDate || activeShipment.etaDate || '') ||
    draftActualDeadline !== (activeShipment.actualCargoDeadline || '') ||
    draftDepartureActual !== (activeShipment.departureActualDate || '') ||
    draftActualEta !== (activeShipment.actualEtaDate || '') ||
    draftArrivalCd !== (activeShipment.arrivalWarehouseDate || '') ||
    draftVessel.trim() !== (activeShipment.vessel || '') ||
    draftVoyage.trim() !== (activeShipment.voyage || '') ||
    normalizedDraftContainers !== normalizedStoredContainers ||
    draftTransportDocNumber.trim() !==
      (activeShipment.transportDocNumber || '') ||
    draftFreightBooking.trim() !== (activeShipment.freightBooking || '');

  const renderDaysDiffBadge = (plannedIso?: string, actualIso?: string) => {
    if (!plannedIso || !actualIso) {
      return <span className="text-[11px] font-mono text-slate-400">—</span>;
    }
    const delta = diffDays(plannedIso, actualIso);
    if (delta === 0) {
      return (
        <span className="inline-block text-[11px] font-mono font-semibold text-emerald-700">
          0d (no prazo)
        </span>
      );
    }
    if (delta > 0) {
      return (
        <span className="inline-block text-[11px] font-mono font-semibold text-red-600">
          +{delta}d ({delta === 1 ? 'dia atraso' : 'dias atraso'})
        </span>
      );
    }
    return (
      <span className="inline-block text-[11px] font-mono font-semibold text-emerald-700">
        {delta}d ({Math.abs(delta) === 1 ? 'dia antes' : 'dias antes'})
      </span>
    );
  };

  const togglePoExpand = (poId: string) => {
    setExpandedPoIds((prev) => ({ ...prev, [poId]: !prev[poId] }));
  };

  return (
    <div className="space-y-5">
      {/* Back to Master List */}
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => setActiveShipmentId(null)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Voltar para Embarques</span>
        </button>

        <div className="text-xs font-mono text-slate-500">
          {activeShipment.originCode} → {activeShipment.destinationCity}
        </div>
      </div>

      {activeShipment.archived && (
        <div className="bg-slate-100 border border-slate-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-700">
            <Archive className="w-4 h-4 text-slate-500 shrink-0" />
            <span>
              <strong>Embarque Arquivado</strong>
              {activeShipment.archivedAt
                ? ` em ${formatDateTimeBR(activeShipment.archivedAt)}`
                : ''}
              {activeShipment.archivedBy
                ? ` por ${activeShipment.archivedBy}`
                : ''}
              .
            </span>
          </div>
          {canManageShipments && (
            <button
              type="button"
              onClick={() => unarchiveShipment(activeShipment.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArchiveRestore className="w-3.5 h-3.5" />
              <span>Desarquivar</span>
            </button>
          )}
        </div>
      )}

      {/* Main Shipment Detail Card */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono">
              <span>
                Freight Booking SAP:{' '}
                <strong className="text-slate-800">
                  {activeShipment.freightBooking || 'A definir'}
                </strong>
              </span>
              {activeShipment.modalType !== 'Rodoviário' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    Booking Cia:{' '}
                    <strong className="text-slate-800">
                      {activeShipment.carrierBooking
                        ? activeShipment.shippingLine
                          ? `${activeShipment.carrierBooking} (${activeShipment.shippingLine})`
                          : activeShipment.carrierBooking
                        : activeShipment.shippingLine
                        ? `A definir (${activeShipment.shippingLine})`
                        : 'A definir'}
                    </strong>
                  </span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="font-sans font-medium text-slate-700">
                {activeShipment.modalType}
              </span>
              <span aria-hidden="true">·</span>
              <ShipmentStatusBadge
                status={activeShipment.status}
                isQuoting={activeShipment.instructionQuoting}
              />
            </div>
            <h2 className="text-lg font-semibold text-slate-900 font-mono">
              {activeShipment.vejaReference}
            </h2>
            <div className="text-xs text-slate-600">
              {activeShipment.originCode} ({activeShipment.originName}) →{' '}
              {activeShipment.destinationPortCode
                ? `${activeShipment.destinationPortCode} (${activeShipment.destinationPortName || ''}) → `
                : ''}
              {activeShipment.destinationFacility} (
              {activeShipment.destinationCity}) · Fábricas:{' '}
              <span className="font-semibold text-slate-900">
                {shipmentVendors.join(' + ') || 'Nenhuma'}
              </span>
            </div>
            {(() => {
              const matchedWh = registries.destinationWarehouses.find(
                (w) =>
                  w.facility.toUpperCase() ===
                  activeShipment.destinationFacility.toUpperCase()
              );
              const addr =
                activeShipment.destinationWarehouseAddress || matchedWh?.address;
              return addr ? (
                <div className="text-[11px] text-slate-500">
                  Endereço CD ({activeShipment.destinationFacility}): {addr}
                </div>
              ) : null;
            })()}
            {(activeShipment.consolidationRequestCode ||
              activeShipment.consigneeInfo) && (
              <div className="mt-2 rounded-lg border border-teal-200 bg-teal-50/50 px-3 py-2 text-xs text-slate-800 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2 font-semibold text-[#0F4C5C]">
                  <Building2 className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {activeShipment.consolidationRequestCode
                      ? `Origem: Solicitação ADV ${activeShipment.consolidationRequestCode}`
                      : 'Dados de Consignee Confirmados pela ADV'}
                  </span>
                  {activeShipment.consigneeInfo?.name && (
                    <span className="text-slate-900">
                      · Consignee: {activeShipment.consigneeInfo.name}
                    </span>
                  )}
                  {activeShipment.consigneeInfo?.taxId && (
                    <span className="font-mono font-normal text-slate-600">
                      ({activeShipment.consigneeInfo.taxId})
                    </span>
                  )}
                </div>
                {activeShipment.consigneeInfo && (
                  <div className="text-[11px] text-slate-600">
                    {activeShipment.consigneeInfo.address}
                    {activeShipment.consigneeInfo.city
                      ? ` · ${activeShipment.consigneeInfo.city}`
                      : ''}
                    {activeShipment.consigneeInfo.country
                      ? ` (${activeShipment.consigneeInfo.country})`
                      : ''}
                    {activeShipment.consigneeInfo.notifyParty
                      ? ` · Notify: ${activeShipment.consigneeInfo.notifyParty}`
                      : ''}
                    {(activeShipment.consigneeInfo.contactName ||
                      activeShipment.consigneeInfo.contactEmail) &&
                      ` · Contato: ${[
                        activeShipment.consigneeInfo.contactName,
                        activeShipment.consigneeInfo.contactEmail,
                      ]
                        .filter(Boolean)
                        .join(' / ')}`}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {canExportShipments && (
              <button
                type="button"
                onClick={() => {
                  const headers = [
                    'Veja Reference',
                    'Modal',
                    'Freight Booking SAP',
                    'Booking Cia',
                    'PO',
                    'Fabrica',
                    'SKU',
                    'Modelo',
                    'Cor',
                    'Pares Alocados',
                    'Valor',
                    'Cubagem (m3)',
                    'Last XF',
                    'ETD',
                    'ETA',
                  ];
                  const rows = filteredPoAllocations.flatMap((g) =>
                    g.items.map(
                      ({
                        allocation,
                        sku,
                        allocatedValue,
                        allocatedCubage,
                      }) => [
                        activeShipment.vejaReference,
                        activeShipment.modalType,
                        activeShipment.freightBooking || 'A definir',
                        activeShipment.carrierBooking || 'A definir',
                        g.order.poNumber,
                        g.order.vendor,
                        sku.materialCode,
                        sku.model,
                        sku.color,
                        allocation.allocatedPairs,
                        allocatedValue.toFixed(2),
                        allocatedCubage.toFixed(2),
                        formatDateBR(sku.lastXfDate),
                        formatDateBR(activeShipment.etdDate),
                        formatDateBR(activeShipment.etaDate),
                      ]
                    )
                  );
                  exportToCsv(
                    `embarque_${activeShipment.vejaReference.replace(/\s+/g, '_')}_itens.csv`,
                    headers,
                    rows
                  );
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>
                  {hasDocFilter ? 'Exportar Filtro' : 'Exportar Dados'}
                </span>
              </button>
            )}

            {canManageShipments ? (
              <>
                <button
                  type="button"
                  onClick={openBookingEditModal}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Editar Booking</span>
                </button>

                <button
                  type="button"
                  onClick={openQuoteModal}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <DollarSign className="w-3.5 h-3.5" />
                  <span>Frete (USD)</span>
                </button>

                <button
                  type="button"
                  disabled={shipmentVendors.length === 0}
                  onClick={openInstructionModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Instrução de Embarque</span>
                </button>

                {nextStage && (
                  <button
                    type="button"
                    onClick={() => handleStageClick(nextStage)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 whitespace-nowrap"
                  >
                    <span>Avançar: {nextStage}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}

                {activeShipment.status === 'Entregue no CD' &&
                  !activeShipment.archived && (
                    <button
                      type="button"
                      onClick={() => openArchiveConfirm(activeShipment)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 text-white text-xs font-medium hover:bg-emerald-800 whitespace-nowrap"
                    >
                      <Archive className="w-3.5 h-3.5" />
                      <span>Arquivar Embarque</span>
                    </button>
                  )}
              </>
            ) : (
              <span className="text-xs text-slate-500 px-3 py-1.5 rounded-lg bg-slate-100">
                Visualização somente leitura ({currentUser.name})
              </span>
            )}
          </div>
        </div>

        {/* Status Stepper + Complete Operational Blocks (Pares, Valor, Cubagem, Equipamento, Instrução, Booking, Agente, Programação, Cotação) */}
        <div className="px-6 py-5 bg-slate-50 border-b border-slate-200 space-y-5">
          {/* Status Stepper */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {SHIPMENT_STAGES.map((stage, idx) => {
              const reached = idx <= currentStageIndex;
              const isCurrent = idx === currentStageIndex;
              const supportsQuotingStage =
                stage === 'Planejado' || stage === 'Instrução Enviada';
              return (
                <div
                  key={stage}
                  className={`rounded-lg border transition-colors flex flex-col justify-between ${
                    isCurrent
                      ? 'bg-blue-600 border-blue-600 text-white'
                      : reached
                      ? 'bg-white border-emerald-200 text-emerald-800'
                      : 'bg-white border-slate-200 text-slate-500'
                  }`}
                >
                  <button
                    type="button"
                    disabled={!canManageShipments}
                    onClick={() => handleStageClick(stage)}
                    className={`w-full px-3 py-2 text-left rounded-lg ${
                      canManageShipments
                        ? 'cursor-pointer hover:opacity-90'
                        : 'cursor-default'
                    }`}
                  >
                    <div className="text-[11px] font-mono opacity-80">
                      Etapa 0{idx + 1}
                    </div>
                    <div className="text-xs font-medium truncate mt-0.5">
                      {stage}
                    </div>
                  </button>

                  {supportsQuotingStage && isCurrent && (
                    <div className="px-3 pb-2">
                      {canManageShipments ? (
                        <button
                          type="button"
                          onClick={() =>
                            updateShipmentDetails(activeShipment.id, {
                              instructionQuoting:
                                !activeShipment.instructionQuoting,
                            })
                          }
                          className={`w-full px-2 py-1 rounded text-[11px] font-medium border transition-colors flex items-center justify-between ${
                            activeShipment.instructionQuoting
                              ? 'bg-amber-400 border-amber-300 text-slate-950'
                              : 'bg-blue-700/80 border-blue-400/50 text-blue-50 hover:bg-blue-700'
                          }`}
                        >
                          <span>Em Cotação</span>
                          <span className="font-mono">
                            {activeShipment.instructionQuoting ? 'SIM' : 'NÃO'}
                          </span>
                        </button>
                      ) : (
                        activeShipment.instructionQuoting && (
                          <div className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 text-[11px] font-medium text-center">
                            Em Cotação
                          </div>
                        )
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Invoice + PTAX + Valor Convertido (Retrátil & Por Fábrica) */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div
              role="button"
              tabIndex={0}
              onClick={() => setIsInvoiceExpanded((prev) => !prev)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setIsInvoiceExpanded((prev) => !prev);
                }
              }}
              className="w-full px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors cursor-pointer"
            >
              <div className="flex flex-wrap items-center gap-2">
                {isInvoiceExpanded ? (
                  <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                )}
                <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                <span className="text-xs font-semibold text-slate-800">
                  Dados da Invoice &amp; Conversão PTAX
                </span>
                {invoiceVendors.length > 1 && (
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                    {invoiceVendors.length} fábricas ({invoiceConsolidatedTotals.filledCount}/
                    {invoiceVendors.length})
                  </span>
                )}
                {!isEditingInvoice && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                    <Lock className="w-3 h-3" />
                    <span>Salvo · Bloqueado</span>
                  </span>
                )}
                {!isInvoiceExpanded && (
                  <span className="text-[11px] font-mono text-slate-600">
                    {factoryInvoiceBreakdown.length === 1
                      ? `Inv: ${
                          factoryInvoiceBreakdown[0].invoiceNumber || 'A definir'
                        } · ${
                          factoryInvoiceBreakdown[0].ptax > 0
                            ? `${factoryInvoiceBreakdown[0].invoiceCurrency} @ ${factoryInvoiceBreakdown[0].ptax.toFixed(
                                4
                              )} = ${formatCurrency(
                                factoryInvoiceBreakdown[0].convertedValue,
                                factoryInvoiceBreakdown[0].invoiceCurrency
                              )}`
                            : 'PTAX pendente'
                        }`
                      : [
                          invoiceConsolidatedTotals.totalUsd > 0
                            ? `USD ${formatCurrency(
                                invoiceConsolidatedTotals.totalUsd,
                                'USD'
                              )}`
                            : null,
                          invoiceConsolidatedTotals.totalEur > 0
                            ? `EUR ${formatCurrency(
                                invoiceConsolidatedTotals.totalEur,
                                'EUR'
                              )}`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'Clique para informar Invoices por fábrica'}
                  </span>
                )}
                {hasDocFilter && (
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                    Totais sobre itens filtrados
                  </span>
                )}
              </div>

              {canManageShipments && (
                <div
                  className="flex items-center gap-2"
                  onClick={(e) => e.stopPropagation()}
                >
                  {savedNoticeSection === 'invoice' && !isEditingInvoice && (
                    <span className="text-[11px] font-medium text-emerald-700 inline-flex items-center gap-1">
                      <Check className="w-3.5 h-3.5" />
                      <span>Invoice(s) salva(s)</span>
                    </span>
                  )}
                  {isEditingInvoice ? (
                    <>
                      {hasSavedInvoice && (
                        <button
                          type="button"
                          onClick={() => {
                            setDraftFactoryInvoices(
                              buildInitialFactoryInvoiceDrafts(
                                activeShipment,
                                shipmentVendors
                              )
                            );
                            setIsEditingInvoice(false);
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-600 hover:bg-slate-50"
                        >
                          Cancelar
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          const factoryInvoicesPayload: Record<
                            string,
                            {
                              factoryCode: string;
                              invoiceNumber?: string;
                              ptaxRate?: number;
                              invoiceCurrency: 'USD' | 'EUR';
                            }
                          > = {};
                          invoiceVendors.forEach((v) => {
                            const row = draftFactoryInvoices[v];
                            const parsedPtax = row
                              ? parseDecimalInput(row.ptaxRate)
                              : 0;
                            const existingEntry =
                              activeShipment.factoryInvoices?.[v];
                            factoryInvoicesPayload[v] = {
                              ...(existingEntry || {}),
                              factoryCode: v,
                              invoiceNumber:
                                row?.invoiceNumber.trim() || undefined,
                              ptaxRate: parsedPtax > 0 ? parsedPtax : undefined,
                              invoiceCurrency:
                                row?.invoiceCurrency ||
                                existingEntry?.invoiceCurrency ||
                                inferDefaultInvoiceCurrency(activeShipment),
                            };
                          });
                          const primary =
                            factoryInvoicesPayload[invoiceVendors[0]];
                          updateShipmentDetails(activeShipment.id, {
                            factoryInvoices: factoryInvoicesPayload,
                            invoiceNumber: primary?.invoiceNumber,
                            ptaxRate: primary?.ptaxRate,
                            invoiceCurrency: primary?.invoiceCurrency,
                          });
                          setIsEditingInvoice(false);
                          flashSavedSection('invoice');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 transition-colors"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>Salvar Invoice</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setIsInvoiceExpanded(true);
                        setIsEditingInvoice(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Alterar Invoice</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {isInvoiceExpanded && (
              <div className="px-4 pb-4 pt-2 border-t border-slate-200 space-y-3">
                {factoryInvoiceBreakdown.map((row) => (
                  <div
                    key={row.vendor}
                    className="rounded-lg border border-slate-200 bg-slate-50/50 p-3 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-slate-900 text-white text-[11px] font-mono font-semibold">
                          {row.vendor === 'GERAL' ? 'Embarque' : row.vendor}
                        </span>
                        <span className="text-xs font-mono text-slate-600">
                          {row.pairs.toLocaleString('pt-BR')} pares · Base:{' '}
                          <strong className="text-slate-900">
                            {formatCurrency(row.valueBrl, 'BRL')}
                          </strong>
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">
                          Número da Invoice
                        </label>
                        {canManageShipments ? (
                          <input
                            type="text"
                            disabled={!isEditingInvoice}
                            value={row.invoiceNumber}
                            onChange={(e) => {
                              const val = e.target.value;
                              setDraftFactoryInvoices((prev) => ({
                                ...prev,
                                [row.vendor]: {
                                  ...(prev[row.vendor] || {
                                    invoiceNumber: '',
                                    ptaxRate: '',
                                    invoiceCurrency: row.invoiceCurrency,
                                  }),
                                  invoiceNumber: val,
                                },
                              }));
                            }}
                            placeholder="Ex: INV-2026-0412"
                            className={`w-full px-3 py-1.5 text-xs font-mono font-semibold border rounded-lg focus:outline-none ${
                              isEditingInvoice
                                ? 'text-slate-900 border-slate-300 bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500'
                                : 'text-slate-600 border-slate-200 bg-slate-100 cursor-not-allowed'
                            }`}
                          />
                        ) : (
                          <div className="px-3 py-1.5 text-xs font-mono font-semibold text-slate-900 bg-white border border-slate-200 rounded-lg">
                            {row.invoiceNumber || 'A definir'}
                          </div>
                        )}
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">
                          PTAX (BRL → {row.invoiceCurrency})
                        </label>
                        {canManageShipments ? (
                          <input
                            type="number"
                            step="0.0001"
                            min="0"
                            disabled={!isEditingInvoice}
                            value={row.ptaxRateStr}
                            onChange={(e) => {
                              const val = e.target.value;
                              setDraftFactoryInvoices((prev) => ({
                                ...prev,
                                [row.vendor]: {
                                  ...(prev[row.vendor] || {
                                    invoiceNumber: '',
                                    ptaxRate: '',
                                    invoiceCurrency: row.invoiceCurrency,
                                  }),
                                  ptaxRate: val,
                                },
                              }));
                            }}
                            placeholder="Ex: 5.7500"
                            className={`w-full px-3 py-1.5 text-xs font-mono font-semibold border rounded-lg focus:outline-none ${
                              isEditingInvoice
                                ? 'text-slate-900 border-slate-300 bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500'
                                : 'text-slate-600 border-slate-200 bg-slate-100 cursor-not-allowed'
                            }`}
                          />
                        ) : (
                          <div className="px-3 py-1.5 text-xs font-mono font-semibold text-slate-900 bg-white border border-slate-200 rounded-lg">
                            {row.ptax > 0 ? row.ptax.toFixed(4) : 'A definir'}
                          </div>
                        )}
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">
                          Moeda da Invoice
                        </label>
                        {canManageShipments ? (
                          <div
                            className={`grid grid-cols-2 gap-1 p-1 rounded-lg border ${
                              isEditingInvoice
                                ? 'bg-slate-100 border-slate-200'
                                : 'bg-slate-100/80 border-slate-200 opacity-75'
                            }`}
                          >
                            {(['USD', 'EUR'] as const).map((curr) => (
                              <button
                                key={curr}
                                type="button"
                                disabled={!isEditingInvoice}
                                onClick={() =>
                                  setDraftFactoryInvoices((prev) => ({
                                    ...prev,
                                    [row.vendor]: {
                                      ...(prev[row.vendor] || {
                                        invoiceNumber: '',
                                        ptaxRate: '',
                                        invoiceCurrency: curr,
                                      }),
                                      invoiceCurrency: curr,
                                    },
                                  }))
                                }
                                className={`py-1 rounded-md text-xs font-mono font-semibold transition-colors ${
                                  row.invoiceCurrency === curr
                                    ? 'bg-white text-blue-700 shadow-sm'
                                    : 'text-slate-600 hover:text-slate-900'
                                } ${
                                  !isEditingInvoice ? 'cursor-not-allowed' : ''
                                }`}
                              >
                                {curr}
                              </button>
                            ))}
                          </div>
                        ) : (
                          <div className="px-3 py-1.5 text-xs font-mono font-semibold text-slate-900 bg-white border border-slate-200 rounded-lg">
                            {row.invoiceCurrency}
                          </div>
                        )}
                      </div>

                      <div className="rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-1.5">
                        <div className="text-[11px] font-medium text-blue-800">
                          Total Invoice ({row.invoiceCurrency})
                        </div>
                        <div className="text-sm font-bold font-mono tabular-nums text-blue-950">
                          {row.ptax > 0
                            ? formatCurrency(
                                row.convertedValue,
                                row.invoiceCurrency
                              )
                            : 'Informe a PTAX'}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}

                {factoryInvoiceBreakdown.length > 1 && (
                  <div className="rounded-lg border border-blue-200 bg-blue-50/50 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-blue-950">
                      Totais Consolidados das Fábricas
                    </span>
                    <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
                      <span className="text-slate-700">
                        Base BRL:{' '}
                        <strong>
                          {formatCurrency(
                            invoiceConsolidatedTotals.totalBrl,
                            'BRL'
                          )}
                        </strong>
                      </span>
                      {invoiceConsolidatedTotals.totalUsd > 0 && (
                        <span className="text-blue-900 font-bold">
                          USD:{' '}
                          {formatCurrency(
                            invoiceConsolidatedTotals.totalUsd,
                            'USD'
                          )}
                        </span>
                      )}
                      {invoiceConsolidatedTotals.totalEur > 0 && (
                        <span className="text-blue-900 font-bold">
                          EUR:{' '}
                          {formatCurrency(
                            invoiceConsolidatedTotals.totalEur,
                            'EUR'
                          )}
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <ShipmentInvoiceCheckPanel
            shipment={activeShipment}
            shipmentVendors={shipmentVendors}
            groupedPoAllocations={groupedPoAllocations}
            expanded={isInvoiceCheckExpanded}
            onToggleExpanded={() => setIsInvoiceCheckExpanded((prev) => !prev)}
          />

          {/* Frete Internacional (USD) & Custo Médio / Par (Retrátil) */}
          {(() => {
            const parsedFreightUsd = parseDecimalInput(draftFreightAmount);
            const draftCppUsd =
              activeMetrics.totalPairs > 0
                ? parsedFreightUsd / activeMetrics.totalPairs
                : 0;
            const hasSavedFreight = Boolean(
              activeShipment.freightQuote &&
                activeShipment.freightQuote.oceanOrAirFreight > 0
            );

            return (
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setIsFreightExpanded((prev) => !prev)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setIsFreightExpanded((prev) => !prev);
                    }
                  }}
                  className="w-full px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors cursor-pointer"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    {isFreightExpanded ? (
                      <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                    )}
                    <DollarSign className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="text-xs font-semibold text-slate-800">
                      Frete Internacional (USD) &amp; Custo / Par
                    </span>
                    {!isEditingFreight && hasSavedFreight && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                        <Lock className="w-3 h-3" />
                        <span>Salvo · Bloqueado</span>
                      </span>
                    )}
                    {!isFreightExpanded && (
                      <span className="text-[11px] font-mono text-slate-600">
                        {parsedFreightUsd > 0 ? (
                          <>
                            Frete:{' '}
                            <strong className="text-slate-900">
                              {formatCurrency(parsedFreightUsd, 'USD')}
                            </strong>{' '}
                            · Custo/Par:{' '}
                            <strong className="text-emerald-700">
                              {formatCurrency(draftCppUsd, 'USD')}/par
                            </strong>
                          </>
                        ) : (
                          'Clique para lançar o valor do frete internacional em USD'
                        )}
                      </span>
                    )}
                  </div>

                  {canManageShipments && (
                    <div
                      className="flex items-center gap-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {savedNoticeSection === 'freight' && !isEditingFreight && (
                        <span className="text-[11px] font-medium text-emerald-700 inline-flex items-center gap-1">
                          <Check className="w-3.5 h-3.5" />
                          <span>Frete salvo</span>
                        </span>
                      )}
                      {isEditingFreight ? (
                        <>
                          {hasSavedFreight && (
                            <button
                              type="button"
                              onClick={() => {
                                const fq = activeShipment.freightQuote;
                                setDraftFreightAmount(
                                  fq && fq.oceanOrAirFreight > 0
                                    ? String(fq.oceanOrAirFreight)
                                    : ''
                                );
                                setIsEditingFreight(false);
                              }}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-600 hover:bg-slate-50"
                            >
                              Cancelar
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={parsedFreightUsd <= 0}
                            onClick={() => {
                              saveFreightQuote(activeShipment.id, {
                                quoteReference: activeShipment.vejaReference,
                                forwarder:
                                  activeShipment.freightForwarder ||
                                  draftOriginForwarder ||
                                  'A definir',
                                currency: 'USD',
                                exchangeRateToBrl: 1,
                                oceanOrAirFreight: parsedFreightUsd,
                                originCharges: 0,
                                destinationCharges: 0,
                                insuranceCost: 0,
                                validUntil: activeShipment.etdDate,
                              });
                              setIsEditingFreight(false);
                              flashSavedSection('freight');
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-40 transition-colors"
                          >
                            <Save className="w-3.5 h-3.5" />
                            <span>Salvar Frete</span>
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setIsFreightExpanded(true);
                            setIsEditingFreight(true);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Alterar Frete</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {isFreightExpanded && (
                  <div className="px-4 pb-4 pt-3 border-t border-slate-200">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end max-w-2xl">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">
                          Valor do Frete Internacional (USD) *
                        </label>
                        {canManageShipments ? (
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            disabled={!isEditingFreight}
                            value={draftFreightAmount}
                            onChange={(e) =>
                              setDraftFreightAmount(e.target.value)
                            }
                            placeholder="Ex: 4500.00"
                            className={`w-full px-3 py-1.5 text-xs font-mono font-semibold border rounded-lg focus:outline-none ${
                              isEditingFreight
                                ? 'text-slate-900 border-slate-300 bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500'
                                : 'text-slate-600 border-slate-200 bg-slate-100 cursor-not-allowed'
                            }`}
                          />
                        ) : (
                          <div className="px-3 py-1.5 text-xs font-mono font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg">
                            {parsedFreightUsd > 0
                              ? formatCurrency(parsedFreightUsd, 'USD')
                              : 'Não lançado'}
                          </div>
                        )}
                      </div>

                      <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-1.5">
                        <div className="text-[11px] font-medium text-emerald-800">
                          Custo Médio / Par ({activeMetrics.totalPairs.toLocaleString('pt-BR')}p)
                        </div>
                        <div className="text-sm font-bold font-mono tabular-nums text-emerald-950">
                          {parsedFreightUsd > 0
                            ? `${formatCurrency(draftCppUsd, 'USD')}/par`
                            : 'Informe o frete em USD'}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* 3 ou 4 Cards de Informações Abaixo das Etapas */}
          <div
            className={`grid grid-cols-1 sm:grid-cols-2 gap-4 ${
              activeShipment.modalType === 'Rodoviário'
                ? 'xl:grid-cols-3'
                : 'xl:grid-cols-4'
            }`}
          >
            {/* Card 1: Total de Pares e Valor (Cubagem movida para Equipamento) */}
            <div
              className={`rounded-lg p-3.5 border flex flex-col justify-between ${
                hasDocFilter
                  ? 'bg-blue-50/50 border-blue-300'
                  : 'bg-white border-slate-200'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-1 text-xs text-slate-500">
                  <span>Total de Pares · Valor</span>
                  {hasDocFilter && (
                    <span className="font-semibold text-blue-700">Filtrado</span>
                  )}
                </div>
                <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 mt-1">
                  {docHeaderMetrics.totalPairs.toLocaleString('pt-BR')} pares
                </div>
                <div className="text-sm font-semibold font-mono tabular-nums text-slate-800 mt-1">
                  {formatCurrency(docHeaderMetrics.totalValue, 'BRL')}
                </div>
              </div>
              <div className="text-[11px] text-slate-500 mt-2 pt-2 border-t border-slate-100 font-mono">
                {hasDocFilter
                  ? `De ${activeMetrics.totalPairs.toLocaleString('pt-BR')}p totais (${docHeaderMetrics.poCount} PO / ${docHeaderMetrics.skuCount} SKU)`
                  : `${docHeaderMetrics.poCount} PO(s) · ${docHeaderMetrics.skuCount} SKU(s)`}
              </div>
            </div>

            {/* Card 2: Equipamento para o Embarque + Cubagem + % Aproveitamento (somente Marítimo) */}
            <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-col justify-between space-y-2.5">
              <div>
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span>Equipamento ({activeShipment.modalType})</span>
                  {isMaritimeModal && (
                    <span
                      className={`px-2 py-0.5 rounded border text-[11px] font-mono font-bold tabular-nums ${utilizationColors.badge}`}
                      title={`${utilizationColors.label} (Base: ${unitCapacityM3} m³ = 100%)`}
                    >
                      {equipmentUtilizationPct.toFixed(1)}%
                    </span>
                  )}
                </div>
                <div className="text-base font-semibold text-slate-900 mt-1">
                  {activeShipment.equipmentCount} × {activeShipment.equipmentType}
                </div>
                {isMaritimeModal ? (
                  <div className="mt-2 space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                      <span className="text-slate-600">
                        Cubagem:{' '}
                        <strong className="text-slate-900">
                          {docHeaderMetrics.totalCubage.toFixed(1)} m³
                        </strong>
                      </span>
                      <span className="text-slate-400">
                        Cap: {equipmentCapacityM3.toFixed(0)} m³
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${utilizationColors.bar}`}
                        style={{
                          width: `${Math.min(
                            100,
                            Math.max(0, equipmentUtilizationPct)
                          )}%`,
                        }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-slate-500">
                      <span>{utilizationColors.label}</span>
                      <span className="font-mono">{unitCapacityM3} m³/un = 100%</span>
                    </div>
                  </div>
                ) : (
                  <div className="mt-2 space-y-1">
                    <div className="text-[11px] font-mono tabular-nums text-slate-600">
                      Cubagem embarcada:{' '}
                      <strong className="text-slate-900">
                        {docHeaderMetrics.totalCubage.toFixed(1)} m³
                      </strong>
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {activeShipment.modalType === 'Aéreo'
                        ? 'Modal Aéreo · sem cubagem base (100% operacional)'
                        : 'Modal Rodoviário · aproveitamento não aplicável'}
                    </div>
                  </div>
                )}
              </div>
              <div className="text-[11px] text-slate-500 pt-2 border-t border-slate-100 space-y-0.5">
                <div className="font-mono text-slate-600 truncate">
                  {activeShipment.containerNumbers
                    ? `Equip.: ${activeShipment.containerNumbers}`
                    : 'Nº Container / Equip. a definir'}
                </div>
                <div className="font-mono text-slate-600 truncate">
                  {getTransportDocLabel(activeShipment.modalType)}:{' '}
                  {activeShipment.transportDocNumber || 'A definir'}
                </div>
                <div>
                  Draft: <span className="font-medium text-slate-700">{activeShipment.draftStatus}</span> · Instrução:{' '}
                  <span
                    className={`font-medium ${
                      activeShipment.instructionStatus === 'Enviada'
                        ? 'text-emerald-700'
                        : 'text-amber-700'
                    }`}
                  >
                    {activeShipment.instructionStatus}
                  </span>
                </div>
              </div>
            </div>

            {/* Card 3: Booking Confirmado (Oculto para Rodoviário) */}
            {activeShipment.modalType !== 'Rodoviário' && (
              <div className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-2.5 flex flex-col justify-between">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-slate-700">
                        {activeShipment.modalType === 'Aéreo'
                          ? 'Booking Aéreo'
                          : 'Booking Confirmado'}
                      </span>
                      {!isEditingBooking && (
                        <Lock
                          className="w-3 h-3 text-slate-400"
                          aria-label="Booking salvo e bloqueado"
                        />
                      )}
                    </div>
                    {canManageShipments ? (
                      <select
                        disabled={!isEditingBooking}
                        value={draftBookingState}
                        onChange={(e) =>
                          setDraftBookingState(
                            e.target.value as BookingConfirmState
                          )
                        }
                        className={`px-2 py-0.5 text-[11px] font-semibold rounded border ${
                          !isEditingBooking
                            ? 'opacity-80 cursor-not-allowed bg-slate-100 border-slate-200 text-slate-600'
                            : draftBookingState === 'Confirmado'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            : draftBookingState === 'Solicitado'
                            ? 'bg-amber-50 border-amber-200 text-amber-700'
                            : 'bg-slate-50 border-slate-200 text-slate-600'
                        }`}
                      >
                        <option value="Confirmado">Confirmado</option>
                        <option value="Solicitado">Solicitado</option>
                        <option value="Pendente">Pendente</option>
                      </select>
                    ) : (
                      <span
                        className={`px-2 py-0.5 text-[11px] font-semibold rounded border ${
                          activeShipment.bookingState === 'Confirmado'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            : 'bg-slate-50 border-slate-200 text-slate-600'
                        }`}
                      >
                        {activeShipment.bookingState}
                      </span>
                    )}
                  </div>

                  <div className="space-y-2">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-0.5">
                        {activeShipment.modalType === 'Aéreo'
                          ? 'Nº Booking (Cia Aérea)'
                          : 'Nº Booking (Cia Marítima)'}
                      </label>
                      {canManageShipments ? (
                        <input
                          type="text"
                          disabled={!isEditingBooking}
                          value={draftCarrierBooking}
                          onChange={(e) => {
                            const val = e.target.value;
                            setDraftCarrierBooking(val);
                            if (
                              val.trim() &&
                              draftBookingState !== 'Confirmado'
                            ) {
                              setDraftBookingState('Confirmado');
                            }
                          }}
                          placeholder="Ex: MSCU8410293"
                          className={`w-full px-2.5 py-1.5 text-xs font-mono font-semibold border rounded-md focus:outline-none ${
                            isEditingBooking
                              ? 'border-slate-300 bg-white text-slate-900 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500'
                              : 'border-slate-200 bg-slate-100 text-slate-600 cursor-not-allowed'
                          }`}
                        />
                      ) : (
                        <div className="text-xs font-mono font-semibold text-slate-900">
                          {activeShipment.carrierBooking || 'A definir'}
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-500 mb-0.5">
                        {activeShipment.modalType === 'Aéreo'
                          ? 'Cia Aérea'
                          : 'Cia Marítima'}
                      </label>
                      {canManageShipments ? (
                        <input
                          type="text"
                          list="polaris-shipping-lines"
                          disabled={!isEditingBooking}
                          value={draftShippingLine}
                          onChange={(e) => setDraftShippingLine(e.target.value)}
                          placeholder={
                            activeShipment.modalType === 'Aéreo'
                              ? 'Ex: LATAM Cargo, Air France...'
                              : 'Ex: MSC, Maersk, CMA CGM...'
                          }
                          className={`w-full px-2.5 py-1.5 text-xs font-medium border rounded-md focus:outline-none ${
                            isEditingBooking
                              ? 'border-slate-300 bg-white text-slate-900 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500'
                              : 'border-slate-200 bg-slate-100 text-slate-600 cursor-not-allowed'
                          }`}
                        />
                      ) : (
                        <div className="text-xs font-semibold text-slate-900">
                          {activeShipment.shippingLine || 'A definir'}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {canManageShipments && (
                  <div className="space-y-1.5">
                    {savedNoticeSection === 'booking' && !isEditingBooking && (
                      <div className="text-[11px] font-medium text-emerald-700 flex items-center gap-1">
                        <Check className="w-3.5 h-3.5" />
                        <span>Booking salvo e bloqueado</span>
                      </div>
                    )}
                    {isEditingBooking ? (
                      <div className="flex items-center gap-1.5">
                        {hasSavedBooking && (
                          <button
                            type="button"
                            onClick={() => {
                              setDraftCarrierBooking(
                                activeShipment.carrierBooking || ''
                              );
                              setDraftShippingLine(
                                activeShipment.shippingLine || ''
                              );
                              setDraftBookingState(activeShipment.bookingState);
                              setIsEditingBooking(false);
                            }}
                            className="px-2.5 py-1.5 rounded-md border border-slate-300 text-xs font-medium text-slate-600 hover:bg-slate-50"
                          >
                            Cancelar
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            updateShipmentDetails(activeShipment.id, {
                              carrierBooking:
                                draftCarrierBooking.trim() || undefined,
                              shippingLine:
                                draftShippingLine.trim() || undefined,
                              bookingState: draftBookingState,
                            });
                            setIsEditingBooking(false);
                            flashSavedSection('booking');
                          }}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 transition-colors"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>Salvar Booking</span>
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setIsEditingBooking(true)}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Alterar Booking</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Card 4: Agente de Cargas Origem + Agente de Cargas Destino */}
            <div
              className={`rounded-lg p-3.5 border space-y-2.5 ${
                hasDocFilter && activeShipment.freightQuote
                  ? 'bg-blue-50/50 border-blue-300'
                  : 'bg-white border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">
                  Agentes de Carga (Origem / Destino)
                </span>
              </div>

              <div className="space-y-2">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-0.5">
                    Agente de Cargas Origem
                  </label>
                  {canManageShipments ? (
                    <select
                      value={draftOriginForwarder}
                      onChange={(e) => setDraftOriginForwarder(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    >
                      <option value="">A definir (Em Cotação)</option>
                      {!registries.forwarders.some(
                        (f) => f.name === draftOriginForwarder
                      ) &&
                        draftOriginForwarder && (
                          <option value={draftOriginForwarder}>
                            {draftOriginForwarder}
                          </option>
                        )}
                      {registries.forwarders.map((f) => (
                        <option key={f.id} value={f.name}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="text-xs font-semibold text-slate-900 truncate">
                      {activeShipment.freightForwarder || 'A definir'}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] text-slate-500 mb-0.5">
                    Agente de Cargas Destino
                  </label>
                  {canManageShipments ? (
                    <input
                      type="text"
                      list="polaris-forwarders-list"
                      value={draftDestForwarder}
                      onChange={(e) => setDraftDestForwarder(e.target.value)}
                      placeholder="Ex: Europa Cargo Partner..."
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    />
                  ) : (
                    <div className="text-xs font-semibold text-slate-900 truncate">
                      {activeShipment.destinationForwarder || 'A definir'}
                    </div>
                  )}
                </div>
              </div>

              {canManageShipments && isAgentsDirty && (
                <button
                  type="button"
                  onClick={() => {
                    updateShipmentDetails(activeShipment.id, {
                      freightForwarder: draftOriginForwarder,
                      destinationForwarder:
                        draftDestForwarder.trim() || undefined,
                    });
                    flashSavedSection('agents');
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-blue-600 text-white hover:bg-blue-700"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Salvar Agentes</span>
                </button>
              )}

              {savedNoticeSection === 'agents' && !isAgentsDirty && (
                <div className="text-[11px] font-medium text-emerald-700 flex items-center gap-1">
                  <Check className="w-3.5 h-3.5" />
                  <span>Agentes atualizados</span>
                </div>
              )}

              <div className="text-[11px] font-mono tabular-nums text-slate-600 pt-1 border-t border-slate-100">
                {activeShipment.freightQuote ? (
                  <>
                    Frete:{' '}
                    {formatCurrency(
                      hasDocFilter ? filteredFreightUsd : quoteTotals.totalUsd,
                      'USD'
                    )}{' '}
                    (
                    <span className="font-semibold text-blue-700">
                      {formatCurrency(costPerPairUsd, 'USD')}/par
                    </span>
                    )
                  </>
                ) : (
                  <span className="text-slate-400">Sem frete lançado</span>
                )}
              </div>
            </div>
          </div>

          <datalist id="polaris-shipping-lines">
            {SHIPPING_LINE_PRESETS.map((line) => (
              <option key={line} value={line} />
            ))}
          </datalist>
          <datalist id="polaris-forwarders-list">
            {registries.forwarders.map((f) => (
              <option key={f.id} value={f.name} />
            ))}
          </datalist>

          {/* Card Maior Abaixo: Programação Logística Editável (Previsto × Realizado + Diferença de Dias) */}
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-xs font-semibold text-slate-800">
                  Programação Logística{' '}
                  {isInTransitOrLater ? '— Previsto × Realizado' : '(Previsto)'}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {isInTransitOrLater
                    ? 'Compare as datas previstas do booking com o que aconteceu na operação e acompanhe a diferença de dias'
                    : 'Preencha as datas previstas; ao colocar o embarque em "Em Trânsito" e confirmar o ETD, será aberta a linha de Realizado e a diferença de dias'}
                </p>
              </div>

              {canManageShipments && (
                <button
                  type="button"
                  disabled={!isScheduleDirty}
                  onClick={() => {
                    updateShipmentDetails(activeShipment.id, {
                      cargoDeadline: draftDeadline || undefined,
                      etdDate: draftEtd || undefined,
                      etaDate: draftEta || undefined,
                      plannedDeliveryDate: draftPlannedDelivery || undefined,
                      actualCargoDeadline: draftActualDeadline || undefined,
                      departureActualDate: draftDepartureActual || undefined,
                      actualEtaDate: draftActualEta || undefined,
                      arrivalWarehouseDate: draftArrivalCd || undefined,
                      vessel:
                        activeShipment.modalType === 'Marítimo'
                          ? draftVessel.trim() || undefined
                          : undefined,
                      voyage:
                        activeShipment.modalType !== 'Rodoviário'
                          ? draftVoyage.trim() || undefined
                          : undefined,
                      containerList: draftContainerList.map((c) => c.trim()),
                      containerNumbers: normalizedDraftContainers || undefined,
                      transportDocNumber:
                        draftTransportDocNumber.trim() || undefined,
                      freightBooking: draftFreightBooking.trim() || undefined,
                    });
                    flashSavedSection('schedule');
                  }}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    savedNoticeSection === 'schedule'
                      ? 'bg-emerald-600 text-white'
                      : isScheduleDirty
                      ? 'bg-blue-600 text-white hover:bg-blue-700'
                      : 'bg-slate-100 text-slate-400 cursor-default'
                  }`}
                >
                  {savedNoticeSection === 'schedule' ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Programação Salva</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-3.5 h-3.5" />
                      <span>Salvar Programação</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {isInTransitOrLater ? (
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse min-w-[680px] text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                      <th className="py-2.5 px-3 w-36">Registro</th>
                      <th className="py-2.5 px-3">Deadline Draft</th>
                      <th className="py-2.5 px-3">ETD (Saída)</th>
                      <th className="py-2.5 px-3">ETA (Chegada)</th>
                      <th className="py-2.5 px-3">Delivery CD</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {/* Linha 1: Previsto */}
                    <tr className="bg-white">
                      <td className="py-2.5 px-3 font-semibold text-slate-700 whitespace-nowrap">
                        Previsto (Booking)
                      </td>
                      <td className="py-2 px-3">
                        {canManageShipments ? (
                          <input
                            type="date"
                            value={draftDeadline}
                            onChange={(e) => setDraftDeadline(e.target.value)}
                            className="w-full px-2 py-1 text-xs font-mono font-semibold text-slate-900 border border-slate-300 rounded-md"
                          />
                        ) : (
                          <span className="font-mono font-semibold text-slate-900">
                            {formatDateBR(activeShipment.cargoDeadline)}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3">
                        {canManageShipments ? (
                          <input
                            type="date"
                            value={draftEtd}
                            onChange={(e) => setDraftEtd(e.target.value)}
                            className="w-full px-2 py-1 text-xs font-mono font-semibold text-slate-900 border border-slate-300 rounded-md"
                          />
                        ) : (
                          <span className="font-mono font-semibold text-slate-900">
                            {formatDateBR(activeShipment.etdDate)}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3">
                        {canManageShipments ? (
                          <input
                            type="date"
                            value={draftEta}
                            onChange={(e) => setDraftEta(e.target.value)}
                            className="w-full px-2 py-1 text-xs font-mono font-semibold text-slate-900 border border-slate-300 rounded-md"
                          />
                        ) : (
                          <span className="font-mono font-semibold text-slate-900">
                            {formatDateBR(activeShipment.etaDate)}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3">
                        {canManageShipments ? (
                          <input
                            type="date"
                            value={draftPlannedDelivery}
                            onChange={(e) =>
                              setDraftPlannedDelivery(e.target.value)
                            }
                            className="w-full px-2 py-1 text-xs font-mono font-semibold text-slate-900 border border-slate-300 rounded-md"
                          />
                        ) : (
                          <span className="font-mono font-semibold text-slate-900">
                            {formatDateBR(
                              activeShipment.plannedDeliveryDate ||
                                activeShipment.etaDate
                            )}
                          </span>
                        )}
                      </td>
                    </tr>

                    {/* Linha 2: Realizado (O que aconteceu) */}
                    <tr className="bg-blue-50/35">
                      <td className="py-2.5 px-3 font-semibold text-blue-900 whitespace-nowrap">
                        Realizado
                      </td>
                      <td className="py-2 px-3">
                        {canManageShipments ? (
                          <input
                            type="date"
                            value={draftActualDeadline}
                            onChange={(e) =>
                              setDraftActualDeadline(e.target.value)
                            }
                            className="w-full px-2 py-1 text-xs font-mono font-semibold text-blue-950 border border-blue-200 bg-white rounded-md"
                          />
                        ) : (
                          <span className="font-mono font-semibold text-blue-950">
                            {formatDateBR(activeShipment.actualCargoDeadline)}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3">
                        {canManageShipments ? (
                          <input
                            type="date"
                            value={draftDepartureActual}
                            onChange={(e) =>
                              setDraftDepartureActual(e.target.value)
                            }
                            className="w-full px-2 py-1 text-xs font-mono font-semibold text-blue-950 border border-blue-200 bg-white rounded-md"
                          />
                        ) : (
                          <span className="font-mono font-semibold text-blue-950">
                            {formatDateBR(activeShipment.departureActualDate)}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3">
                        {canManageShipments ? (
                          <input
                            type="date"
                            value={draftActualEta}
                            onChange={(e) => setDraftActualEta(e.target.value)}
                            className="w-full px-2 py-1 text-xs font-mono font-semibold text-blue-950 border border-blue-200 bg-white rounded-md"
                          />
                        ) : (
                          <span className="font-mono font-semibold text-blue-950">
                            {formatDateBR(activeShipment.actualEtaDate)}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3">
                        {canManageShipments ? (
                          <input
                            type="date"
                            value={draftArrivalCd}
                            onChange={(e) => setDraftArrivalCd(e.target.value)}
                            className="w-full px-2 py-1 text-xs font-mono font-semibold text-blue-950 border border-blue-200 bg-white rounded-md"
                          />
                        ) : (
                          <span className="font-mono font-semibold text-blue-950">
                            {formatDateBR(activeShipment.arrivalWarehouseDate)}
                          </span>
                        )}
                      </td>
                    </tr>

                    {/* Linha 3: Diferença de dias */}
                    <tr className="bg-slate-50/80">
                      <td className="py-2 px-3 text-[11px] font-semibold text-slate-600 whitespace-nowrap">
                        Diferença (dias)
                      </td>
                      <td className="py-2 px-3">
                        {renderDaysDiffBadge(draftDeadline, draftActualDeadline)}
                      </td>
                      <td className="py-2 px-3">
                        {renderDaysDiffBadge(draftEtd, draftDepartureActual)}
                      </td>
                      <td className="py-2 px-3">
                        {renderDaysDiffBadge(draftEta, draftActualEta)}
                      </td>
                      <td className="py-2 px-3">
                        {renderDaysDiffBadge(
                          draftPlannedDelivery,
                          draftArrivalCd
                        )}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Deadline Draft (Prev.)
                    </label>
                    {canManageShipments ? (
                      <input
                        type="date"
                        value={draftDeadline}
                        onChange={(e) => setDraftDeadline(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono font-semibold text-slate-900 border border-slate-300 rounded-md"
                      />
                    ) : (
                      <div className="font-mono font-semibold text-slate-900 py-1">
                        {formatDateBR(activeShipment.cargoDeadline)}
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      ETD (Prev.)
                    </label>
                    {canManageShipments ? (
                      <input
                        type="date"
                        value={draftEtd}
                        onChange={(e) => setDraftEtd(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono font-semibold text-slate-900 border border-slate-300 rounded-md"
                      />
                    ) : (
                      <div className="font-mono font-semibold text-slate-900 py-1">
                        {formatDateBR(activeShipment.etdDate)}
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      ETA (Prev.)
                    </label>
                    {canManageShipments ? (
                      <input
                        type="date"
                        value={draftEta}
                        onChange={(e) => setDraftEta(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono font-semibold text-slate-900 border border-slate-300 rounded-md"
                      />
                    ) : (
                      <div className="font-mono font-semibold text-slate-900 py-1">
                        {formatDateBR(activeShipment.etaDate)}
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Delivery CD (Prev.)
                    </label>
                    {canManageShipments ? (
                      <input
                        type="date"
                        value={draftPlannedDelivery}
                        onChange={(e) =>
                          setDraftPlannedDelivery(e.target.value)
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-mono font-semibold text-slate-900 border border-slate-300 rounded-md"
                      />
                    ) : (
                      <div className="font-mono font-semibold text-slate-900 py-1">
                        {formatDateBR(
                          activeShipment.plannedDeliveryDate ||
                            activeShipment.etaDate
                        )}
                      </div>
                    )}
                  </div>
                </div>
                <div className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-md px-3 py-2">
                  Assim que o embarque for colocado em{' '}
                  <strong className="text-slate-700">Em Trânsito</strong> (com o ETD confirmado), esta programação abrirá a segunda linha para registro do realizado e cálculo automático da diferença de dias.
                </div>
              </div>
            )}

            <div className="space-y-3 pt-2 border-t border-slate-100 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {activeShipment.modalType === 'Marítimo' && (
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Navio
                    </label>
                    {canManageShipments ? (
                      <input
                        type="text"
                        value={draftVessel}
                        onChange={(e) => setDraftVessel(e.target.value)}
                        placeholder="Ex: MSC LAUREN"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                      />
                    ) : (
                      <div className="font-medium text-slate-900 py-1">
                        {activeShipment.vessel || 'A definir'}
                      </div>
                    )}
                  </div>
                )}

                {activeShipment.modalType !== 'Rodoviário' && (
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      {activeShipment.modalType === 'Aéreo'
                        ? 'Voo Nº'
                        : 'Viagem Nº'}
                    </label>
                    {canManageShipments ? (
                      <input
                        type="text"
                        value={draftVoyage}
                        onChange={(e) => setDraftVoyage(e.target.value)}
                        placeholder={
                          activeShipment.modalType === 'Aéreo'
                            ? 'Ex: AF457'
                            : 'Ex: 642W'
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md"
                      />
                    ) : (
                      <div className="font-mono text-slate-900 py-1">
                        {activeShipment.voyage || '—'}
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    {getTransportDocLabel(activeShipment.modalType)}
                  </label>
                  {canManageShipments ? (
                    <input
                      type="text"
                      value={draftTransportDocNumber}
                      onChange={(e) =>
                        setDraftTransportDocNumber(e.target.value)
                      }
                      placeholder={
                        activeShipment.modalType === 'Aéreo'
                          ? 'Ex: 057-89412031'
                          : activeShipment.modalType === 'Rodoviário'
                          ? 'Ex: BR-CRT-00412'
                          : 'Ex: MSCU-HBL-9812'
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md"
                    />
                  ) : (
                    <div className="font-mono text-slate-900 py-1">
                      {activeShipment.transportDocNumber || 'A definir'}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Freight Booking (SAP S/4HANA)
                  </label>
                  {canManageShipments ? (
                    <input
                      type="text"
                      value={draftFreightBooking}
                      onChange={(e) => setDraftFreightBooking(e.target.value)}
                      placeholder="Ex: 6200002810"
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md"
                    />
                  ) : (
                    <div className="font-mono text-slate-900 py-1">
                      {activeShipment.freightBooking || 'A definir'}
                    </div>
                  )}
                </div>
              </div>

              {/* Campos separados para Container / Equipamento */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {draftContainerList.map((cntrValue, idx) => (
                  <div key={`cntr-${idx}`}>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      {activeShipment.modalType === 'Marítimo'
                        ? draftContainerList.length > 1
                          ? `Container ${idx + 1} (${activeShipment.equipmentType})`
                          : `Nº do Container (${activeShipment.equipmentType})`
                        : activeShipment.modalType === 'Aéreo'
                        ? draftContainerList.length > 1
                          ? `ULD / Equipamento ${idx + 1}`
                          : 'Nº ULD / Equipamento'
                        : draftContainerList.length > 1
                        ? `Carreta / Placa ${idx + 1}`
                        : 'Placa / Carreta'}
                    </label>
                    {canManageShipments ? (
                      <input
                        type="text"
                        value={cntrValue}
                        onChange={(e) => {
                          const val = e.target.value.toUpperCase();
                          setDraftContainerList((prev) =>
                            prev.map((item, i) => (i === idx ? val : item))
                          );
                        }}
                        placeholder={
                          activeShipment.modalType === 'Marítimo'
                            ? 'Ex: MSCU4928170'
                            : activeShipment.modalType === 'Aéreo'
                            ? 'Ex: PMC-1042'
                            : 'Ex: ABC-1D23'
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md"
                      />
                    ) : (
                      <div className="font-mono text-slate-900 py-1">
                        {cntrValue || 'A definir'}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {activeShipment.freightQuote && (
              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 font-mono tabular-nums">
                <span>
                  Frete Internacional:{' '}
                  <strong className="text-slate-900">
                    {formatCurrency(quoteTotals.totalUsd, 'USD')}
                  </strong>
                </span>
                <span>
                  Custo / Par:{' '}
                  <strong className="text-emerald-700">
                    {formatCurrency(costPerPairUsd, 'USD')}/par
                  </strong>
                </span>
              </div>
            )}

            {activeShipment.instructionSentAt && (
              <div className="pt-3 border-t border-slate-100 text-xs text-emerald-700 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Instrução enviada em{' '}
                  {formatDateTimeBR(activeShipment.instructionSentAt)} para{' '}
                  {activeShipment.instructionRecipients?.join(', ')}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Pedidos Associados + Conferência Documental (PO / Fabricante / Modelo / SKU) */}
        <div className="p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Pedidos Associados ao Embarque ({docHeaderMetrics.poCount}{' '}
                {docHeaderMetrics.poCount === 1 ? 'pedido' : 'pedidos'} ·{' '}
                {docHeaderMetrics.skuCount} SKUs ·{' '}
                {docHeaderMetrics.totalPairs.toLocaleString('pt-BR')} pares)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Filtre por PO, Fabricante, Modelo ou SKU para conferência documental — os totais do cabeçalho atualizam automaticamente
              </p>
            </div>
            {canManageShipments && (
              <button
                type="button"
                onClick={onGoToPool}
                className="text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap"
              >
                + Adicionar itens de &quot;Saldo a Embarcar&quot;
              </button>
            )}
          </div>

          {/* Document Conference Filter Bar */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1 bg-white border border-slate-200 p-1 rounded-lg overflow-x-auto">
              {['ALL', ...docFilterOptions.vendors].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => {
                    setDocVendorFilter(v);
                    setDocPoFilter('ALL');
                  }}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    docVendorFilter === v
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  {v === 'ALL' ? 'Todas Fábricas' : v}
                </button>
              ))}
            </div>

            <select
              value={docPoFilter}
              onChange={(e) => setDocPoFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-medium font-mono border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              <option value="ALL">PO: Todos</option>
              {docFilterOptions.pos.map((p) => (
                <option key={p.id} value={p.id}>
                  PO {p.poNumber} ({p.vendor})
                </option>
              ))}
            </select>

            <select
              value={docModelFilter}
              onChange={(e) => setDocModelFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              <option value="ALL">Modelo: Todos</option>
              {docFilterOptions.models.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>

            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={docSkuQuery}
                onChange={(e) => setDocSkuQuery(e.target.value)}
                placeholder="Filtrar SKU, cor, modelo ou PO..."
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
              />
            </div>

            {hasDocFilter && (
              <button
                type="button"
                onClick={() => {
                  setDocVendorFilter('ALL');
                  setDocPoFilter('ALL');
                  setDocModelFilter('ALL');
                  setDocSkuQuery('');
                }}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
              >
                Limpar Filtros
              </button>
            )}
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse min-w-[920px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-3">Nº Pedido · Fábrica</th>
                  <th className="py-2.5 px-3">Customer · Destino</th>
                  <th className="py-2.5 px-3">SKUs no Embarque</th>
                  <th className="py-2.5 px-3 text-right">Pares Alocados</th>
                  <th className="py-2.5 px-3 text-right">Valor</th>
                  <th className="py-2.5 px-3 text-right">Cubagem</th>
                  <th className="py-2.5 px-3 text-right">Itens Selecionados</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredPoAllocations.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="py-8 text-center text-xs text-slate-500"
                    >
                      {hasDocFilter
                        ? 'Nenhum pedido ou SKU encontrado para os filtros documentais aplicados.'
                        : 'Nenhum pedido alocado neste embarque.'}
                    </td>
                  </tr>
                ) : (
                  filteredPoAllocations.map((group) => {
                    const isExpanded =
                      hasDocFilter || Boolean(expandedPoIds[group.order.id]);

                    return (
                      <React.Fragment key={group.order.id}>
                        <tr
                          onClick={() => togglePoExpand(group.order.id)}
                          className={`cursor-pointer transition-colors ${
                            group.hasConflict
                              ? 'bg-red-50/40 hover:bg-red-50/60'
                              : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-semibold text-blue-700">
                                {group.order.poNumber}
                              </span>
                              {group.hasConflict && (
                                <span className="inline-flex items-center gap-1 text-xs font-medium text-red-600">
                                  <AlertTriangle className="w-3.5 h-3.5" />
                                  Conflito XF
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-500">
                              {group.order.vendor} · {group.order.productionSeason}{' '}
                              {group.order.seasonDrop}
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-medium text-slate-900">
                              {group.order.customer}
                            </div>
                            <div className="text-xs text-slate-500">
                              {group.order.destinationHub} ·{' '}
                              {group.order.country}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-xs text-slate-700 font-mono">
                            {group.items.length} SKU(s) vinculado(s)
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                            {group.totalPairs.toLocaleString('pt-BR')}p
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900">
                            {formatCurrency(
                              group.totalValue,
                              group.order.currency
                            )}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                            {group.totalCubage.toFixed(1)} m³
                          </td>
                          <td className="py-3 px-3 text-right">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                togglePoExpand(group.order.id);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {isExpanded ? 'Ocultar SKUs' : 'Ver SKUs'}
                              </span>
                            </button>
                          </td>
                        </tr>

                        {/* Nested Selected SKUs of this PO inside Shipment */}
                        {isExpanded && (
                          <tr className="bg-slate-50/70">
                            <td colSpan={7} className="px-6 py-3">
                              <div className="border border-slate-200 rounded-lg bg-white overflow-hidden">
                                <table className="w-full text-left border-collapse text-xs">
                                  <thead>
                                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-medium">
                                      <th className="py-2 px-3">Item · SKU</th>
                                      <th className="py-2 px-3">
                                        Modelo · Material · Cor
                                      </th>
                                      <th className="py-2 px-3">Last XF</th>
                                      <th className="py-2 px-3 text-right">
                                        Pares Alocados
                                      </th>
                                      <th className="py-2 px-3 text-right">
                                        Valor / m³ / Frete
                                      </th>
                                      <th className="py-2 px-3 text-right">
                                        Parcial / Remover
                                      </th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-200">
                                    {group.items.map(
                                      ({
                                        allocation,
                                        sku,
                                        conflict,
                                        allocatedValue,
                                        allocatedCubage,
                                      }) => {
                                        const rateioUsd =
                                          costPerPairUsd *
                                          allocation.allocatedPairs;

                                        return (
                                          <tr
                                            key={allocation.id}
                                            className={
                                              conflict.hasConflict
                                                ? 'bg-red-50/40'
                                                : ''
                                            }
                                          >
                                            <td className="py-2.5 px-3 align-top font-mono">
                                              <div className="font-semibold text-slate-900">
                                                {sku.materialCode}
                                              </div>
                                              <div className="text-slate-500">
                                                Item {sku.itemNumber} ·{' '}
                                                {sku.department}
                                              </div>
                                            </td>
                                            <td className="py-2.5 px-3 align-top">
                                              <div className="font-medium text-slate-900">
                                                {sku.model}
                                              </div>
                                              <div className="text-slate-500">
                                                {sku.fabric} · {sku.color}
                                              </div>
                                              {allocation.notes && (
                                                <div className="text-amber-700 mt-1">
                                                  {allocation.notes}
                                                </div>
                                              )}
                                            </td>
                                            <td className="py-2.5 px-3 align-top font-mono tabular-nums">
                                              <div
                                                className={`font-semibold ${
                                                  conflict.hasConflict
                                                    ? 'text-red-600'
                                                    : 'text-slate-900'
                                                }`}
                                              >
                                                {formatDateBR(sku.lastXfDate)}
                                              </div>
                                              {conflict.hasConflict ? (
                                                <div className="text-red-600 inline-flex items-center gap-1 mt-0.5 font-sans">
                                                  <AlertTriangle className="w-3 h-3" />
                                                  <span>
                                                    +{conflict.daysPastDeadline}
                                                    d pós-deadline
                                                  </span>
                                                </div>
                                              ) : (
                                                <div className="text-slate-500 font-sans">
                                                  {sku.confirmationReason}
                                                </div>
                                              )}
                                            </td>
                                            <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums">
                                              {editingAllocId ===
                                              allocation.id ? (
                                                <div className="inline-flex flex-col items-end gap-1">
                                                  <input
                                                    type="number"
                                                    min={1}
                                                    max={sku.pairs}
                                                    value={editingAllocPairs}
                                                    onChange={(e) =>
                                                      setEditingAllocPairs(
                                                        Number(e.target.value)
                                                      )
                                                    }
                                                    className="w-20 px-2 py-1 text-right text-xs border border-blue-400 rounded"
                                                  />
                                                  <input
                                                    type="text"
                                                    placeholder="Motivo parcial..."
                                                    value={editingAllocNote}
                                                    onChange={(e) =>
                                                      setEditingAllocNote(
                                                        e.target.value
                                                      )
                                                    }
                                                    className="w-36 px-2 py-1 text-xs border border-slate-300 rounded"
                                                  />
                                                </div>
                                              ) : (
                                                <>
                                                  <div className="font-semibold text-slate-900">
                                                    {allocation.allocatedPairs.toLocaleString(
                                                      'pt-BR'
                                                    )}
                                                    p
                                                  </div>
                                                  <div className="text-slate-500">
                                                    de{' '}
                                                    {sku.pairs.toLocaleString(
                                                      'pt-BR'
                                                    )}
                                                    p
                                                  </div>
                                                </>
                                              )}
                                            </td>
                                            <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums text-slate-700">
                                              <div>
                                                {formatCurrency(
                                                  allocatedValue,
                                                  group.order.currency
                                                )}
                                              </div>
                                              <div className="text-slate-500">
                                                {allocatedCubage.toFixed(1)} m³
                                                {activeShipment.freightQuote
                                                  ? ` · Frete ${formatCurrency(
                                                      rateioUsd,
                                                      'USD'
                                                    )}`
                                                  : ''}
                                              </div>
                                            </td>
                                            <td className="py-2.5 px-3 align-top text-right">
                                              {!canManageShipments ? (
                                                <span className="text-xs text-slate-400">
                                                  Somente leitura
                                                </span>
                                              ) : editingAllocId ===
                                                allocation.id ? (
                                                <div className="inline-flex items-center gap-1.5">
                                                  <button
                                                    type="button"
                                                    onClick={() => {
                                                      updateAllocationInShipment(
                                                        activeShipment.id,
                                                        allocation.id,
                                                        Math.max(
                                                          1,
                                                          Math.min(
                                                            sku.pairs,
                                                            editingAllocPairs
                                                          )
                                                        ),
                                                        editingAllocNote ||
                                                          'Ajuste parcial'
                                                      );
                                                      setEditingAllocId(null);
                                                    }}
                                                    className="px-2.5 py-1 rounded bg-blue-600 text-white text-xs font-medium hover:bg-blue-700"
                                                  >
                                                    Salvar
                                                  </button>
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      setEditingAllocId(null)
                                                    }
                                                    className="px-2 py-1 rounded border border-slate-300 text-xs text-slate-600"
                                                  >
                                                    Cancelar
                                                  </button>
                                                </div>
                                              ) : (
                                                <div className="inline-flex items-center gap-1.5">
                                                  <button
                                                    type="button"
                                                    onClick={() => {
                                                      setEditingAllocId(
                                                        allocation.id
                                                      );
                                                      setEditingAllocPairs(
                                                        allocation.allocatedPairs
                                                      );
                                                      setEditingAllocNote(
                                                        allocation.notes || ''
                                                      );
                                                    }}
                                                    className="px-2.5 py-1 rounded border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100"
                                                  >
                                                    Parcial
                                                  </button>
                                                  <button
                                                    type="button"
                                                    title="Remover item atrasado"
                                                    onClick={() =>
                                                      removeAllocationFromShipment(
                                                        activeShipment.id,
                                                        allocation.id,
                                                        conflict.hasConflict
                                                          ? 'Ex-Factory após deadline'
                                                          : 'Remanejamento'
                                                      )
                                                    }
                                                    className="p-1.5 rounded border border-slate-200 text-red-600 hover:bg-red-50"
                                                  >
                                                    <Trash2 className="w-3.5 h-3.5" />
                                                  </button>
                                                </div>
                                              )}
                                            </td>
                                          </tr>
                                        );
                                      }
                                    )}
                                  </tbody>
                                </table>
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

      {/* Shipping Instruction Email Modal */}
      {instructionModalOpen && emailPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setInstructionModalOpen(false)}
          />
          <div className="relative z-10 bg-white border border-slate-200 rounded-lg max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Instrução de Embarque — {activeShipment.vejaReference}
                  {activeShipment.carrierBooking
                    ? ` (Bk ${activeShipment.carrierBooking})`
                    : ''}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Texto pronto para disparo por e-mail à fábrica com todos os pedidos e SKUs alocados
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInstructionModalOpen(false)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto">
              {shipmentVendors.length > 1 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-slate-500">Fábrica:</span>
                  {shipmentVendors.map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => {
                        setInstructionFactory(code);
                        setCopiedEmail(false);
                      }}
                      className={`px-3 py-1 rounded-lg text-xs font-medium border ${
                        instructionFactory === code
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {code}
                    </button>
                  ))}
                </div>
              )}

              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1.5">
                <div>
                  <span className="text-slate-500">Para:</span>{' '}
                  <span className="font-mono text-slate-900">
                    {emailPreview.to}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Assunto:</span>{' '}
                  <span className="font-semibold text-slate-900">
                    {emailPreview.subject}
                  </span>
                </div>
                {emailPreview.matchedSubsidiaries.length > 0 && (
                  <div className="pt-1 border-t border-slate-200/80 text-[11px] text-emerald-800">
                    <span className="font-semibold">
                      Subsidiária(s) VEJA vinculada(s):
                    </span>{' '}
                    {emailPreview.matchedSubsidiaries
                      .map((s) => `${s.name} (${s.taxId})`)
                      .join(' · ')}
                  </div>
                )}
                {emailPreview.unmatchedPlantCodes.length > 0 && (
                  <div className="pt-1 border-t border-amber-200 text-[11px] text-amber-800">
                    Planta(s) sem subsidiária vinculada:{' '}
                    <span className="font-mono font-semibold">
                      {emailPreview.unmatchedPlantCodes.join(', ')}
                    </span>{' '}
                    — vincule em Ajustes → Subsidiárias VEJA.
                  </div>
                )}
              </div>

              <textarea
                readOnly
                rows={14}
                value={emailPreview.body}
                className="w-full p-4 rounded-lg border border-slate-200 bg-white font-mono text-xs text-slate-800 leading-relaxed"
              />
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(
                      `Para: ${emailPreview.to}\nAssunto: ${emailPreview.subject}\n\n${emailPreview.body}`
                    );
                    setCopiedEmail(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{copiedEmail ? 'Copiado!' : 'Copiar E-mail'}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(
                      `Instrucao_${activeShipment.vejaReference.replace(/\s+/g, '_')}_${instructionFactory}.txt`,
                      `Para: ${emailPreview.to}\nAssunto: ${emailPreview.subject}\n\n${emailPreview.body}`,
                      'text/plain'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Baixar .TXT</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  const allRecipients = shipmentVendors
                    .map(
                      (code) =>
                        factories.find((f) => f.code === code)?.contactEmail ||
                        ''
                    )
                    .filter(Boolean);
                  recordShippingInstructionSent(
                    activeShipment.id,
                    allRecipients
                  );
                  setInstructionModalOpen(false);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Registrar Envio de Instrução</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Freight USD Modal */}
      {quoteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setQuoteModalOpen(false)}
          />
          <div className="relative z-10 bg-white border border-slate-200 rounded-lg max-w-md w-full overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                Frete Internacional (USD) — {activeShipment.vejaReference}
              </h2>
              <button
                type="button"
                onClick={() => setQuoteModalOpen(false)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveFreightQuote(activeShipment.id, {
                  quoteReference: activeShipment.vejaReference,
                  forwarder: activeShipment.freightForwarder || 'A definir',
                  currency: 'USD',
                  exchangeRateToBrl: 1,
                  oceanOrAirFreight: qOcean || 0,
                  originCharges: 0,
                  destinationCharges: 0,
                  insuranceCost: 0,
                  validUntil: activeShipment.etdDate,
                });
                setQuoteModalOpen(false);
              }}
              className="p-6 space-y-4"
            >
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Valor do Frete Internacional (USD) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={qOcean}
                  onChange={(e) => setQOcean(Number(e.target.value))}
                  placeholder="Ex: 4500.00"
                  className="w-full px-3 py-2 text-sm font-mono font-semibold border border-slate-300 rounded-lg"
                />
              </div>

              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 flex items-center justify-between text-xs">
                <span className="font-medium text-emerald-800">
                  Custo Médio / Par ({activeMetrics.totalPairs.toLocaleString('pt-BR')}p)
                </span>
                <span className="font-mono font-bold text-emerald-950">
                  {activeMetrics.totalPairs > 0 && qOcean > 0
                    ? `${formatCurrency(
                        qOcean / activeMetrics.totalPairs,
                        'USD'
                      )}/par`
                    : '—'}
                </span>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setQuoteModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700"
                >
                  Salvar Frete (USD)
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Booking Edit Modal */}
      {editBookingModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setEditBookingModalOpen(false)}
          />
          <div className="relative z-10 bg-white border border-slate-200 rounded-lg max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                Editar Embarque — {activeShipment.vejaReference}
              </h2>
              <button
                type="button"
                onClick={() => setEditBookingModalOpen(false)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const parsedModalPtax = parseDecimalInput(editPtaxRate);
                const cleanContainers = editContainerList.map((c) => c.trim());
                const joinedContainers = cleanContainers
                  .filter(Boolean)
                  .join(', ');
                const primaryVendor = invoiceVendors[0];
                const existingPrimaryEntry = primaryVendor
                  ? activeShipment.factoryInvoices?.[primaryVendor]
                  : undefined;
                const nextFactoryInvoices = primaryVendor
                  ? {
                      ...(activeShipment.factoryInvoices || {}),
                      [primaryVendor]: {
                        ...(existingPrimaryEntry || {}),
                        factoryCode: primaryVendor,
                        invoiceNumber: editInvoiceNumber.trim() || undefined,
                        ptaxRate:
                          parsedModalPtax > 0 ? parsedModalPtax : undefined,
                        invoiceCurrency: editInvoiceCurrency,
                      },
                    }
                  : activeShipment.factoryInvoices;
                updateShipmentDetails(activeShipment.id, {
                  vejaReference:
                    editVejaRef.trim() || activeShipment.vejaReference,
                  modalType: editModalType,
                  freightBooking: editFreightBooking.trim() || undefined,
                  carrierBooking:
                    editModalType !== 'Rodoviário'
                      ? editCarrierBooking.trim() || undefined
                      : undefined,
                  shippingLine:
                    editModalType !== 'Rodoviário'
                      ? editShippingLine.trim() || undefined
                      : undefined,
                  invoiceNumber: editInvoiceNumber.trim() || undefined,
                  ptaxRate: parsedModalPtax > 0 ? parsedModalPtax : undefined,
                  invoiceCurrency: editInvoiceCurrency,
                  factoryInvoices: nextFactoryInvoices,
                  bookingState: editBookingState,
                  draftStatus: editDraftStatus,
                  equipmentType: editEquipmentType,
                  equipmentCount: editEquipmentCount,
                  containerList: cleanContainers,
                  containerNumbers: joinedContainers || undefined,
                  transportDocNumber:
                    editTransportDocNumber.trim() || undefined,
                  vessel:
                    editModalType === 'Marítimo'
                      ? editVessel.trim() || undefined
                      : undefined,
                  voyage:
                    editModalType !== 'Rodoviário'
                      ? editVoyage.trim() || undefined
                      : undefined,
                  freightForwarder: editForwarder,
                  destinationForwarder: editDestForwarder.trim() || undefined,
                  carrierName: editCarrier.trim() || undefined,
                  customsBroker: editBroker.trim() || undefined,
                  cargoDeadline: editDeadline || undefined,
                  etdDate: editEtd || undefined,
                  etaDate: editEta || undefined,
                  plannedDeliveryDate: editDelivery || undefined,
                  instructionQuoting:
                    activeShipment.status === 'Planejado' ||
                    activeShipment.status === 'Instrução Enviada'
                      ? editInstructionQuoting
                      : activeShipment.instructionQuoting,
                });
                setEditBookingModalOpen(false);
              }}
              className="flex-1 overflow-y-auto p-6 space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Veja Reference *
                  </label>
                  <input
                    type="text"
                    required
                    value={editVejaRef}
                    onChange={(e) =>
                      setEditVejaRef(e.target.value.toUpperCase())
                    }
                    className="w-full px-3 py-2 text-xs font-mono font-semibold border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Modal
                  </label>
                  <select
                    value={editModalType}
                    onChange={(e) =>
                      setEditModalType(e.target.value as TransportModalType)
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Marítimo">Marítimo</option>
                    <option value="Aéreo">Aéreo</option>
                    <option value="Rodoviário">Rodoviário</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Freight Booking (SAP)
                  </label>
                  <input
                    type="text"
                    value={editFreightBooking}
                    onChange={(e) => setEditFreightBooking(e.target.value)}
                    placeholder="Nº doc. S/4HANA"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                {editModalType !== 'Rodoviário' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {editModalType === 'Aéreo'
                        ? 'Booking Cia Aérea'
                        : 'Booking Cia Marítima'}
                    </label>
                    <input
                      type="text"
                      value={editCarrierBooking}
                      onChange={(e) => setEditCarrierBooking(e.target.value)}
                      placeholder="Reserva navio/voo"
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {editModalType !== 'Rodoviário' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Booking
                    </label>
                    <select
                      value={editBookingState}
                      onChange={(e) =>
                        setEditBookingState(
                          e.target.value as BookingConfirmState
                        )
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Confirmado">Confirmado</option>
                      <option value="Solicitado">Solicitado</option>
                      <option value="Pendente">Pendente</option>
                    </select>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Draft
                  </label>
                  <select
                    value={editDraftStatus}
                    onChange={(e) =>
                      setEditDraftStatus(e.target.value as DraftStatus)
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Pendente">Pendente</option>
                    <option value="Em Revisão">Em Revisão</option>
                    <option value="Enviado">Enviado</option>
                    <option value="Aprovado">Aprovado</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Equipamento
                  </label>
                  <select
                    value={editEquipmentType}
                    onChange={(e) =>
                      setEditEquipmentType(e.target.value as EquipmentType)
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="40' High Cube">40&apos; High Cube</option>
                    <option value="20' Standard">20&apos; Standard</option>
                    <option value="40' Standard">40&apos; Standard</option>
                    <option value="LCL Consolidado">LCL Consolidado</option>
                    <option value="Aéreo ULD">Aéreo ULD</option>
                    <option value="Carreta Baú">Carreta Baú</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Qtd Equip.
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    required
                    value={editEquipmentCount}
                    onChange={(e) => {
                      const nextCount = Math.max(
                        1,
                        Math.min(20, Number(e.target.value) || 1)
                      );
                      setEditEquipmentCount(nextCount);
                      setEditContainerList((prev) =>
                        Array.from(
                          { length: nextCount },
                          (_, i) => prev[i] || ''
                        )
                      );
                    }}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Número da Invoice (Principal)
                  </label>
                  <input
                    type="text"
                    value={editInvoiceNumber}
                    onChange={(e) => setEditInvoiceNumber(e.target.value)}
                    placeholder="Ex: INV-2026-0412"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    PTAX
                  </label>
                  <input
                    type="number"
                    step="0.0001"
                    min="0"
                    value={editPtaxRate}
                    onChange={(e) => setEditPtaxRate(e.target.value)}
                    placeholder="Ex: 5.7500"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Moeda Invoice
                  </label>
                  <select
                    value={editInvoiceCurrency}
                    onChange={(e) =>
                      setEditInvoiceCurrency(e.target.value as 'USD' | 'EUR')
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="USD">USD</option>
                    <option value="EUR">EUR</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Agente de Cargas Origem
                  </label>
                  <select
                    value={editForwarder}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditForwarder(val);
                      if (!val) {
                        setEditInstructionQuoting(true);
                      } else if (!editForwarder && val) {
                        setEditInstructionQuoting(false);
                      }
                    }}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">
                      Sem agente definido (Assumir Em Cotação)
                    </option>
                    {!registries.forwarders.some(
                      (f) => f.name === editForwarder
                    ) &&
                      editForwarder && (
                        <option value={editForwarder}>{editForwarder}</option>
                      )}
                    {registries.forwarders.map((f) => (
                      <option key={f.id} value={f.name}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Agente de Cargas Destino
                  </label>
                  <input
                    type="text"
                    list="polaris-forwarders-list"
                    value={editDestForwarder}
                    onChange={(e) => setEditDestForwarder(e.target.value)}
                    placeholder="Ex: Europa Cargo Partner"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {editModalType !== 'Rodoviário' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {editModalType === 'Aéreo'
                        ? 'Cia Aérea'
                        : 'Cia Marítima'}
                    </label>
                    <input
                      type="text"
                      list="polaris-shipping-lines"
                      value={editShippingLine}
                      onChange={(e) => setEditShippingLine(e.target.value)}
                      placeholder={
                        editModalType === 'Aéreo'
                          ? 'Ex: LATAM Cargo'
                          : 'Ex: MSC, Maersk, CMA CGM'
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Transportador (Opcional)
                  </label>
                  <select
                    value={editCarrier}
                    onChange={(e) => setEditCarrier(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">A definir</option>
                    {registries.carriers.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Despachante (Opcional)
                  </label>
                  <select
                    value={editBroker}
                    onChange={(e) => setEditBroker(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">A definir</option>
                    {registries.customsBrokers.map((b) => (
                      <option key={b.id} value={b.name}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {editModalType === 'Marítimo' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Navio (Opcional)
                    </label>
                    <input
                      type="text"
                      value={editVessel}
                      onChange={(e) => setEditVessel(e.target.value)}
                      placeholder="A definir"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                )}
                {editModalType !== 'Rodoviário' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {editModalType === 'Aéreo'
                        ? 'Voo Nº (Opcional)'
                        : 'Viagem Nº (Opcional)'}
                    </label>
                    <input
                      type="text"
                      value={editVoyage}
                      onChange={(e) => setEditVoyage(e.target.value)}
                      placeholder="—"
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {getTransportDocLabel(editModalType)}
                  </label>
                  <input
                    type="text"
                    value={editTransportDocNumber}
                    onChange={(e) => setEditTransportDocNumber(e.target.value)}
                    placeholder="A definir"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {editContainerList.map((cntr, idx) => (
                  <div key={`edit-cntr-${idx}`}>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {editModalType === 'Marítimo'
                        ? editContainerList.length > 1
                          ? `Container ${idx + 1}`
                          : 'Nº do Container'
                        : editModalType === 'Aéreo'
                        ? editContainerList.length > 1
                          ? `ULD / Equipamento ${idx + 1}`
                          : 'Nº ULD / Equipamento'
                        : editContainerList.length > 1
                        ? `Placa / Carreta ${idx + 1}`
                        : 'Placa / Carreta'}
                    </label>
                    <input
                      type="text"
                      value={cntr}
                      onChange={(e) => {
                        const val = e.target.value.toUpperCase();
                        setEditContainerList((prev) =>
                          prev.map((item, i) => (i === idx ? val : item))
                        );
                      }}
                      placeholder="A definir"
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Deadline Draft
                  </label>
                  <input
                    type="date"
                    value={editDeadline}
                    onChange={(e) => setEditDeadline(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ETD
                  </label>
                  <input
                    type="date"
                    value={editEtd}
                    onChange={(e) => setEditEtd(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ETA
                  </label>
                  <input
                    type="date"
                    value={editEta}
                    onChange={(e) => setEditEta(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Delivery CD
                  </label>
                  <input
                    type="date"
                    value={editDelivery}
                    onChange={(e) => setEditDelivery(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {(activeShipment.status === 'Planejado' ||
                activeShipment.status === 'Instrução Enviada') && (
                <label className="flex items-center gap-2.5 p-3 rounded-lg border border-amber-200 bg-amber-50/50 text-xs font-medium text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editInstructionQuoting}
                    onChange={(e) => setEditInstructionQuoting(e.target.checked)}
                    className="rounded border-slate-300 text-amber-600"
                  />
                  <span>
                    Marcar embarque em &quot;{activeShipment.status}&quot; como Em Cotação de Frete
                  </span>
                </label>
              )}

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditBookingModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700"
                >
                  Salvar Alterações
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Modal: Confirmar Data Exata de ETD ao colocar em Em Trânsito */}
      {transitModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Confirmar ETD — Em Trânsito
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 font-mono">
                  {activeShipment.vejaReference} · {activeShipment.originCode} →{' '}
                  {activeShipment.destinationFacility}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTransitModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!transitEtdInput) return;
                updateShipmentStatus(activeShipment.id, 'Em Trânsito', {
                  departureActualDate: transitEtdInput,
                });
                setTransitModalOpen(false);
              }}
              className="p-6 space-y-4"
            >
              <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1">
                <div>
                  Informe a data exata de saída (<strong>ETD Realizado</strong>) para colocar este embarque em{' '}
                  <strong>Em Trânsito</strong> e habilitar o acompanhamento de{' '}
                  <strong>Previsto × Realizado</strong>.
                </div>
                {activeShipment.etdDate && (
                  <div className="text-[11px] font-mono text-slate-500 pt-1">
                    ETD Previsto no Booking:{' '}
                    <strong className="text-slate-800">
                      {formatDateBR(activeShipment.etdDate)}
                    </strong>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Data exata de ETD (Saída Realizada)
                </label>
                <input
                  type="date"
                  required
                  value={transitEtdInput}
                  onChange={(e) => setTransitEtdInput(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono font-semibold text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
                {activeShipment.etdDate && transitEtdInput && (
                  <div className="mt-2 flex items-center gap-2 text-[11px]">
                    <span className="text-slate-500">Diferença vs. Previsto:</span>
                    {renderDaysDiffBadge(
                      activeShipment.etdDate,
                      transitEtdInput
                    )}
                  </div>
                )}
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setTransitModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700"
                >
                  Gravar ETD e Colocar em Trânsito
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Modal: Confirmar Arquivamento de Embarque Entregue no CD */}
      {archiveTargetShipment && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Arquivar Embarque Entregue no CD
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 font-mono">
                  {archiveTargetShipment.vejaReference} ·{' '}
                  {archiveTargetShipment.originCode} →{' '}
                  {archiveTargetShipment.destinationFacility}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setArchiveModalShipmentId(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                archiveShipment(
                  archiveTargetShipment.id,
                  archiveDeliveryDate || undefined
                );
                setArchiveModalShipmentId(null);
                setActiveShipmentId(null);
              }}
              className="p-6 space-y-4"
            >
              <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3">
                O embarque sairá da tela de ativos e ficará disponível na aba{' '}
                <strong>Embarques Arquivados</strong>, preservando histórico e relatórios.
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Data de Entrega Confirmada no CD
                </label>
                <input
                  type="date"
                  required
                  value={archiveDeliveryDate}
                  onChange={(e) => setArchiveDeliveryDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono font-semibold text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setArchiveModalShipmentId(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F4C5C] text-white text-xs font-medium hover:bg-[#0D3F4D]"
                >
                  <Archive className="w-3.5 h-3.5" />
                  <span>Confirmar Arquivamento</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
