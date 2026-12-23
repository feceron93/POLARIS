import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Anchor,
  ArrowLeft,
  ArrowRight,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Layers,
  MapPin,
  Package,
  Plane,
  Search,
  Send,
  ShieldAlert,
  Ship,
  Truck,
  UserCheck,
  Warehouse,
  X,
  XCircle,
} from 'lucide-react';
import { usePlanning } from '../context/PlanningContext';
import {
  ConsolidationPackingListData,
  ConsolidationRequest,
  ConsolidationRequestItem,
  ConsolidationWorkflowStage,
  PurchaseOrder,
  PurchaseOrderSku,
  TransportModalType,
} from '../types/planning';
import {
  buildAllocationMaps,
  formatDateBR,
  formatDateTimeBR,
} from '../utils/formatters';
import { downloadTextFile } from '../utils/shippingEmail';
import { AdvShipmentsPanel } from './AdvShipmentsPanel';

type AdvTabMode = 'orders' | 'requests' | 'shipments';
type AdvRequestStageFilter =
  | 'Todos'
  | 'Pendente'
  | 'Aguardando PL'
  | 'PL p/ Confirmar'
  | 'Confirmadas'
  | 'Aceita'
  | 'Encerradas';

interface AdvConsolidationViewProps {
  initialRequestId?: string | null;
  requestTrigger?: number;
  initialShipmentId?: string | null;
  shipmentTrigger?: number;
}

const ADV_WORKFLOW_STEPS: {
  stage: ConsolidationWorkflowStage;
  label: string;
}[] = [
  { stage: 'Solicitação Enviada', label: '01 Solicitação' },
  { stage: 'PL Solicitado à Fábrica', label: '02 PL Solicitado' },
  { stage: 'PL Compartilhado com ADV', label: '03 PL Recebido' },
  { stage: 'Confirmado pela ADV', label: '04 Modal & Consignee' },
  { stage: 'Embarque Criado', label: '05 Embarque Criado' },
];

function downloadStoredPackingListFile(
  pl: ConsolidationPackingListData,
  requestCode: string
) {
  const fileName = pl.fileName || `PL_${requestCode}.xlsx`;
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
    downloadTextFile(
      pl.fileName || `PL_${requestCode}.txt`,
      pl.fileContentPreview
    );
  }
}

export const AdvConsolidationView: React.FC<AdvConsolidationViewProps> = ({
  initialRequestId,
  requestTrigger,
  initialShipmentId,
  shipmentTrigger,
}) => {
  const {
    currentUser,
    registries,
    orders,
    shipments,
    consolidationRequests,
    createConsolidationRequest,
    confirmConsolidationAdvDetails,
    cancelConsolidationRequest,
  } = usePlanning();

  const allowedDestinations = useMemo(
    () =>
      (currentUser.allowedDestinations || [])
        .map((d) => d.trim().toUpperCase())
        .filter(Boolean),
    [currentUser.allowedDestinations]
  );

  const allowedSet = useMemo(
    () => new Set(allowedDestinations),
    [allowedDestinations]
  );

  const [advTab, setAdvTab] = useState<AdvTabMode>('orders');

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [destFilter, setDestFilter] = useState<string>('Todos');
  const [factoryFilter, setFactoryFilter] = useState<string>('Todas');
  const [dropFilter, setDropFilter] = useState<string>('Todos');
  const [xfFrom, setXfFrom] = useState('');
  const [xfTo, setXfTo] = useState('');
  const [onlyReleasedReview, setOnlyReleasedReview] = useState(false);
  const [hideFullyRequested, setHideFullyRequested] = useState(false);

  // Expanded POs
  const [expandedOrderIds, setExpandedOrderIds] = useState<Set<string>>(
    new Set()
  );

  // Selected SKU quantities: Map<skuId, requestedPairs>
  const [selectedSkuQtyMap, setSelectedSkuQtyMap] = useState<
    Map<string, number>
  >(new Map());

  // Request submission modal
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [reqDestinationHub, setReqDestinationHub] = useState('');
  const [reqModal, setReqModal] = useState<TransportModalType>('Marítimo');
  const [reqDesiredDate, setReqDesiredDate] = useState('');
  const [reqPriority, setReqPriority] = useState<'Normal' | 'Urgente'>(
    'Normal'
  );
  const [reqNotes, setReqNotes] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Requests history filter, search & master-detail state
  const [reqStatusFilter, setReqStatusFilter] =
    useState<AdvRequestStageFilter>('Todos');
  const [reqSearchQuery, setReqSearchQuery] = useState('');
  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(
    initialRequestId || null
  );
  const [expandedPlPreviewIds, setExpandedPlPreviewIds] = useState<Set<string>>(
    new Set()
  );
  const [confirmCancelReqId, setConfirmCancelReqId] = useState<string | null>(
    null
  );
  const [targetShipmentId, setTargetShipmentId] = useState<string | null>(
    initialShipmentId || null
  );
  const [localShipmentTrigger, setLocalShipmentTrigger] = useState(0);

  useEffect(() => {
    if (initialRequestId) {
      setAdvTab('requests');
      setReqStatusFilter('Todos');
      setSelectedRequestId(initialRequestId);
    }
  }, [initialRequestId, requestTrigger]);

  useEffect(() => {
    if (initialShipmentId) {
      setAdvTab('shipments');
      setTargetShipmentId(initialShipmentId);
      setLocalShipmentTrigger((n) => n + 1);
    }
  }, [initialShipmentId, shipmentTrigger]);

  // ADV Confirmation modal (Modal + Agente + Consignee)
  const [confirmModalReq, setConfirmModalReq] =
    useState<ConsolidationRequest | null>(null);
  const [confModal, setConfModal] = useState<TransportModalType>('Marítimo');
  const [confForwarderSelect, setConfForwarderSelect] = useState('');
  const [confForwarderCustom, setConfForwarderCustom] = useState('');
  const [confConsigneeName, setConfConsigneeName] = useState('');
  const [confConsigneeTaxId, setConfConsigneeTaxId] = useState('');
  const [confConsigneeAddress, setConfConsigneeAddress] = useState('');
  const [confConsigneeCity, setConfConsigneeCity] = useState('');
  const [confConsigneeCountry, setConfConsigneeCountry] = useState('');
  const [confConsigneeContactName, setConfConsigneeContactName] = useState('');
  const [confConsigneeContactEmail, setConfConsigneeContactEmail] =
    useState('');
  const [confConsigneeNotifyParty, setConfConsigneeNotifyParty] = useState('');
  const [confNotes, setConfNotes] = useState('');
  const [confError, setConfError] = useState<string | null>(null);

  const allocMaps = useMemo(() => buildAllocationMaps(shipments), [shipments]);

  // Pending requested pairs per SKU (only 'Pendente' requests reserve availability in the UI)
  const pendingRequestedBySku = useMemo(() => {
    const map = new Map<string, number>();
    consolidationRequests.forEach((req) => {
      if (req.status !== 'Pendente') return;
      req.items.forEach((item) => {
        map.set(
          item.skuId,
          (map.get(item.skuId) || 0) + item.requestedPairs
        );
      });
    });
    return map;
  }, [consolidationRequests]);

  // Scope strictly to orders in allowed destinations that still need shipping (remaining > 0)
  const scopedOrders = useMemo(() => {
    if (allowedSet.size === 0) return [];

    return orders
      .filter((order) => {
        const hub = (order.destinationHub || '').trim().toUpperCase();
        if (!allowedSet.has(hub)) return false;

        const hasRemaining = order.skus.some((sku) => {
          const allocated = allocMaps.skuAllocatedMap.get(sku.id) || 0;
          return sku.pairs - allocated > 0;
        });
        return hasRemaining;
      })
      .map((order) => {
        const skuEntries = order.skus
          .map((sku) => {
            const allocated = allocMaps.skuAllocatedMap.get(sku.id) || 0;
            const remainingToShip = Math.max(0, sku.pairs - allocated);
            const pendingRequested = pendingRequestedBySku.get(sku.id) || 0;
            const availableToRequest = Math.max(
              0,
              remainingToShip - pendingRequested
            );
            return {
              sku,
              allocated,
              remainingToShip,
              pendingRequested,
              availableToRequest,
            };
          })
          .filter((entry) => entry.remainingToShip > 0);

        const totalOrderPairs = order.skus.reduce((s, sk) => s + sk.pairs, 0);
        const totalRemaining = skuEntries.reduce(
          (s, e) => s + e.remainingToShip,
          0
        );
        const totalPendingReq = skuEntries.reduce(
          (s, e) => s + e.pendingRequested,
          0
        );
        const totalAvailableToReq = skuEntries.reduce(
          (s, e) => s + e.availableToRequest,
          0
        );
        const remainingCubage = skuEntries.reduce((s, e) => {
          const ratio = e.sku.pairs > 0 ? e.remainingToShip / e.sku.pairs : 0;
          return s + e.sku.cubageM3 * ratio;
        }, 0);
        const firstXf =
          skuEntries
            .map((e) => e.sku.firstXfDate)
            .filter(Boolean)
            .sort()[0] || '';
        const lastXf =
          skuEntries
            .map((e) => e.sku.lastXfDate)
            .filter(Boolean)
            .sort()
            .slice(-1)[0] || '';

        return {
          order,
          skuEntries,
          totalOrderPairs,
          totalRemaining,
          totalPendingReq,
          totalAvailableToReq,
          remainingCubage,
          firstXf,
          lastXf,
        };
      })
      .sort((a, b) => (a.lastXf || '').localeCompare(b.lastXf || ''));
  }, [orders, allowedSet, allocMaps, pendingRequestedBySku]);

  const availableFactories = useMemo(() => {
    return Array.from(
      new Set(scopedOrders.map((item) => item.order.vendor).filter(Boolean))
    ).sort();
  }, [scopedOrders]);

  const availableDrops = useMemo(() => {
    return Array.from(
      new Set(scopedOrders.map((item) => item.order.seasonDrop).filter(Boolean))
    ).sort();
  }, [scopedOrders]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedOrders.filter((item) => {
      const { order, skuEntries, totalAvailableToReq, lastXf } = item;
      const hub = (order.destinationHub || '').trim().toUpperCase();

      if (destFilter !== 'Todos' && hub !== destFilter) return false;
      if (factoryFilter !== 'Todas' && order.vendor !== factoryFilter)
        return false;
      if (dropFilter !== 'Todos' && order.seasonDrop !== dropFilter)
        return false;
      if (onlyReleasedReview && order.reviewStatus !== 'Liberada')
        return false;
      if (hideFullyRequested && totalAvailableToReq <= 0) return false;

      if (xfFrom && lastXf && lastXf < xfFrom) return false;
      if (xfTo && lastXf && lastXf > xfTo) return false;

      if (q) {
        const matchesOrder =
          order.poNumber.toLowerCase().includes(q) ||
          order.vendor.toLowerCase().includes(q) ||
          order.destinationHub.toLowerCase().includes(q) ||
          order.customer.toLowerCase().includes(q) ||
          order.segment.toLowerCase().includes(q) ||
          order.seasonDrop.toLowerCase().includes(q);
        const matchesSku = skuEntries.some(
          ({ sku }) =>
            sku.materialCode.toLowerCase().includes(q) ||
            sku.model.toLowerCase().includes(q) ||
            sku.color.toLowerCase().includes(q) ||
            sku.fabric.toLowerCase().includes(q)
        );
        if (!matchesOrder && !matchesSku) return false;
      }

      return true;
    });
  }, [
    scopedOrders,
    searchQuery,
    destFilter,
    factoryFilter,
    dropFilter,
    xfFrom,
    xfTo,
    onlyReleasedReview,
    hideFullyRequested,
  ]);

  const kpis = useMemo(() => {
    let totalRemainingPairs = 0;
    let totalPendingPairs = 0;
    let totalAvailableCubage = 0;
    scopedOrders.forEach((item) => {
      totalRemainingPairs += item.totalRemaining;
      totalPendingPairs += item.totalPendingReq;
      item.skuEntries.forEach((e) => {
        if (e.availableToRequest > 0 && e.sku.pairs > 0) {
          totalAvailableCubage +=
            e.sku.cubageM3 * (e.availableToRequest / e.sku.pairs);
        }
      });
    });
    return {
      orderCount: scopedOrders.length,
      totalRemainingPairs,
      totalPendingPairs,
      totalAvailableCubage,
    };
  }, [scopedOrders]);

  // Lookup map of scoped SKUs for quick calculation of selection summary
  const scopedSkuLookup = useMemo(() => {
    const map = new Map<
      string,
      {
        order: PurchaseOrder;
        sku: PurchaseOrderSku;
        availableToRequest: number;
      }
    >();
    scopedOrders.forEach((item) => {
      item.skuEntries.forEach((entry) => {
        map.set(entry.sku.id, {
          order: item.order,
          sku: entry.sku,
          availableToRequest: entry.availableToRequest,
        });
      });
    });
    return map;
  }, [scopedOrders]);

  const selectionSummary = useMemo(() => {
    const poSet = new Set<string>();
    const destSet = new Set<string>();
    const vendorSet = new Set<string>();
    let skuCount = 0;
    let totalPairs = 0;
    let totalCubage = 0;
    const items: ConsolidationRequestItem[] = [];

    selectedSkuQtyMap.forEach((qty, skuId) => {
      if (qty <= 0) return;
      const found = scopedSkuLookup.get(skuId);
      if (!found || found.availableToRequest <= 0) return;
      const validQty = Math.min(qty, found.availableToRequest);
      if (validQty <= 0) return;

      skuCount += 1;
      totalPairs += validQty;
      const ratio = found.sku.pairs > 0 ? validQty / found.sku.pairs : 0;
      const itemCubage = Number((found.sku.cubageM3 * ratio).toFixed(3));
      totalCubage += itemCubage;

      poSet.add(found.order.id);
      destSet.add((found.order.destinationHub || '').trim().toUpperCase());
      vendorSet.add(found.order.vendor);

      items.push({
        poId: found.order.id,
        poNumber: found.order.poNumber,
        skuId: found.sku.id,
        materialCode: found.sku.materialCode,
        model: found.sku.model,
        color: found.sku.color,
        vendor: found.order.vendor,
        destinationHub: found.order.destinationHub,
        seasonDrop: found.order.seasonDrop,
        requestedPairs: validQty,
        cubageM3: itemCubage,
      });
    });

    return {
      poCount: poSet.size,
      skuCount,
      totalPairs,
      totalCubage,
      destinations: Array.from(destSet).filter(Boolean),
      vendors: Array.from(vendorSet).filter(Boolean),
      items,
    };
  }, [selectedSkuQtyMap, scopedSkuLookup]);

  // Scoped requests visible to this ADV user
  const myRequests = useMemo(() => {
    return consolidationRequests.filter((req) => {
      const reqHub = (req.destinationHub || '').trim().toUpperCase();
      return (
        req.requestedByUserId === currentUser.id ||
        allowedSet.has(reqHub) ||
        req.items.some((i) =>
          allowedSet.has((i.destinationHub || '').trim().toUpperCase())
        )
      );
    });
  }, [consolidationRequests, currentUser.id, allowedSet]);

  const advActiveShipmentsCount = useMemo(() => {
    if (allowedSet.size === 0) return 0;
    const orderMap = new Map(orders.map((o) => [o.id, o]));
    const reqCodes = new Set(
      myRequests.map((r) => r.requestCode.trim().toUpperCase())
    );
    return shipments.filter((s) => {
      if (s.archived) return false;
      const hub = (s.destinationFacility || '').trim().toUpperCase();
      if (allowedSet.has(hub)) return true;
      if (
        s.consolidationRequestCode &&
        reqCodes.has(s.consolidationRequestCode.trim().toUpperCase())
      ) {
        return true;
      }
      return s.allocations.some((a) => {
        const po = orderMap.get(a.poId);
        return po && allowedSet.has((po.destinationHub || '').trim().toUpperCase());
      });
    }).length;
  }, [shipments, orders, myRequests, allowedSet]);

  const requestStageCounts = useMemo(() => {
    let pending = 0;
    let awaitingPl = 0;
    let plToConfirm = 0;
    let confirmed = 0;
    let accepted = 0;
    let closed = 0;
    myRequests.forEach((r) => {
      if (r.status === 'Pendente') {
        pending += 1;
        if (r.workflowStage === 'PL Compartilhado com ADV') plToConfirm += 1;
        else if (r.workflowStage === 'Confirmado pela ADV') confirmed += 1;
        else awaitingPl += 1;
      } else if (r.status === 'Aceita') {
        accepted += 1;
      } else {
        closed += 1;
      }
    });
    return { pending, awaitingPl, plToConfirm, confirmed, accepted, closed };
  }, [myRequests]);

  const pendingRequestsCount = requestStageCounts.pending;
  const plAwaitingAdvCount = requestStageCounts.plToConfirm;

  const filteredRequests = useMemo(() => {
    const q = reqSearchQuery.trim().toLowerCase();
    return myRequests.filter((r) => {
      if (reqStatusFilter === 'Pendente' && r.status !== 'Pendente') return false;
      if (reqStatusFilter === 'Aguardando PL') {
        if (
          r.status !== 'Pendente' ||
          r.workflowStage === 'PL Compartilhado com ADV' ||
          r.workflowStage === 'Confirmado pela ADV'
        ) {
          return false;
        }
      }
      if (
        reqStatusFilter === 'PL p/ Confirmar' &&
        (r.status !== 'Pendente' ||
          r.workflowStage !== 'PL Compartilhado com ADV')
      ) {
        return false;
      }
      if (
        reqStatusFilter === 'Confirmadas' &&
        (r.status !== 'Pendente' ||
          r.workflowStage !== 'Confirmado pela ADV')
      ) {
        return false;
      }
      if (reqStatusFilter === 'Aceita' && r.status !== 'Aceita') return false;
      if (
        reqStatusFilter === 'Encerradas' &&
        r.status !== 'Recusada' &&
        r.status !== 'Cancelada'
      ) {
        return false;
      }

      if (!q) return true;
      return (
        r.requestCode.toLowerCase().includes(q) ||
        r.destinationHub.toLowerCase().includes(q) ||
        (r.createdVejaReference || '').toLowerCase().includes(q) ||
        (r.consigneeInfo?.name || '').toLowerCase().includes(q) ||
        r.items.some(
          (i) =>
            i.poNumber.toLowerCase().includes(q) ||
            i.vendor.toLowerCase().includes(q) ||
            i.model.toLowerCase().includes(q) ||
            i.materialCode.toLowerCase().includes(q)
        )
      );
    });
  }, [myRequests, reqStatusFilter, reqSearchQuery]);

  const selectedRequest = useMemo(() => {
    if (!selectedRequestId) return null;
    return myRequests.find((r) => r.id === selectedRequestId) || null;
  }, [myRequests, selectedRequestId]);

  const openAdvConfirmModal = (req: ConsolidationRequest) => {
    const existingFwd = req.confirmedForwarder || '';
    const inRegistry = registries.forwarders.some(
      (f) => f.name.toLowerCase() === existingFwd.toLowerCase()
    );
    setConfirmModalReq(req);
    setConfModal(req.confirmedModal || req.suggestedModal || 'Marítimo');
    if (existingFwd && !inRegistry) {
      setConfForwarderSelect('__CUSTOM__');
      setConfForwarderCustom(existingFwd);
    } else {
      setConfForwarderSelect(
        existingFwd || registries.forwarders[0]?.name || '__CUSTOM__'
      );
      setConfForwarderCustom('');
    }
    setConfConsigneeName(req.consigneeInfo?.name || '');
    setConfConsigneeTaxId(req.consigneeInfo?.taxId || '');
    setConfConsigneeAddress(req.consigneeInfo?.address || '');
    setConfConsigneeCity(req.consigneeInfo?.city || '');
    setConfConsigneeCountry(req.consigneeInfo?.country || '');
    setConfConsigneeContactName(req.consigneeInfo?.contactName || '');
    setConfConsigneeContactEmail(req.consigneeInfo?.contactEmail || '');
    setConfConsigneeNotifyParty(req.consigneeInfo?.notifyParty || '');
    setConfNotes(req.advConfirmationNotes || '');
    setConfError(null);
  };

  const handleSubmitAdvConfirmation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmModalReq) return;
    setConfError(null);

    const chosenForwarder =
      confForwarderSelect === '__CUSTOM__'
        ? confForwarderCustom.trim()
        : confForwarderSelect.trim();

    if (!confConsigneeName.trim() || !confConsigneeAddress.trim()) {
      setConfError(
        'Informe ao menos a Razão Social e o Endereço completo do Consignee.'
      );
      return;
    }

    const ok = confirmConsolidationAdvDetails(confirmModalReq.id, {
      confirmedModal: confModal,
      confirmedForwarder: chosenForwarder,
      consigneeInfo: {
        name: confConsigneeName.trim(),
        taxId: confConsigneeTaxId.trim() || undefined,
        address: confConsigneeAddress.trim(),
        city: confConsigneeCity.trim() || undefined,
        country: confConsigneeCountry.trim() || undefined,
        contactName: confConsigneeContactName.trim() || undefined,
        contactEmail: confConsigneeContactEmail.trim() || undefined,
        notifyParty: confConsigneeNotifyParty.trim() || undefined,
      },
      notes: confNotes.trim() || undefined,
    });

    if (!ok) {
      setConfError('Não foi possível salvar a confirmação da solicitação.');
      return;
    }

    const code = confirmModalReq.requestCode;
    setConfirmModalReq(null);
    setFeedbackBanner({
      type: 'success',
      message: `Confirmação registrada para ${code} (${confModal} · ${chosenForwarder || 'Agente a definir'} · Consignee ${confConsigneeName.trim()}). Equipe de Embarque Internacional notificada.`,
    });
  };

  const toggleExpandOrder = (orderId: string) => {
    setExpandedOrderIds((prev) => {
      const next = new Set(prev);
      if (next.has(orderId)) next.delete(orderId);
      else next.add(orderId);
      return next;
    });
  };

  const toggleSelectOrder = (
    skuEntries: { sku: PurchaseOrderSku; availableToRequest: number }[]
  ) => {
    const eligible = skuEntries.filter((e) => e.availableToRequest > 0);
    if (eligible.length === 0) return;

    const allSelected = eligible.every(
      (e) => (selectedSkuQtyMap.get(e.sku.id) || 0) > 0
    );

    setSelectedSkuQtyMap((prev) => {
      const next = new Map(prev);
      eligible.forEach((e) => {
        if (allSelected) {
          next.delete(e.sku.id);
        } else {
          next.set(e.sku.id, e.availableToRequest);
        }
      });
      return next;
    });
  };

  const toggleSelectSku = (skuId: string, availableToRequest: number) => {
    if (availableToRequest <= 0) return;
    setSelectedSkuQtyMap((prev) => {
      const next = new Map(prev);
      if ((next.get(skuId) || 0) > 0) {
        next.delete(skuId);
      } else {
        next.set(skuId, availableToRequest);
      }
      return next;
    });
  };

  const updateSkuRequestedQty = (
    skuId: string,
    rawVal: string,
    maxAvailable: number
  ) => {
    const parsed = parseInt(rawVal, 10);
    setSelectedSkuQtyMap((prev) => {
      const next = new Map(prev);
      if (Number.isNaN(parsed) || parsed <= 0) {
        next.delete(skuId);
      } else {
        next.set(skuId, Math.min(parsed, maxAvailable));
      }
      return next;
    });
  };

  const handleOpenSubmitModal = () => {
    if (selectionSummary.items.length === 0) return;
    setReqDestinationHub(
      selectionSummary.destinations[0] || allowedDestinations[0] || ''
    );
    setReqModal('Marítimo');
    setReqDesiredDate('');
    setReqPriority('Normal');
    setReqNotes('');
    setSubmitError(null);
    setSubmitModalOpen(true);
  };

  const handleConfirmConsolidationRequest = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (selectionSummary.items.length === 0) {
      setSubmitError('Selecione ao menos um item disponível para solicitar.');
      return;
    }

    const chosenDest = (
      reqDestinationHub ||
      selectionSummary.destinations[0] ||
      ''
    )
      .trim()
      .toUpperCase();

    if (!chosenDest) {
      setSubmitError('Informe o destino da consolidação.');
      return;
    }

    const createdReq = createConsolidationRequest({
      destinationHub: chosenDest,
      suggestedModal: reqModal,
      desiredDate: reqDesiredDate || undefined,
      priority: reqPriority,
      notes: reqNotes.trim() || undefined,
      items: selectionSummary.items,
    });

    if (!createdReq) {
      setSubmitError(
        'Não foi possível registrar a solicitação de consolidação.'
      );
      return;
    }

    const totalPairs = createdReq.items.reduce(
      (s, i) => s + i.requestedPairs,
      0
    );

    setSubmitModalOpen(false);
    setSelectedSkuQtyMap(new Map());
    setFeedbackBanner({
      type: 'success',
      message: `Solicitação ${createdReq.requestCode} enviada para Embarque Internacional (${totalPairs.toLocaleString('pt-BR')} pares · ${createdReq.destinationHub}).`,
    });
  };

  if (allowedDestinations.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center max-w-2xl mx-auto mt-6 space-y-3">
        <div className="w-11 h-11 rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 mx-auto">
          <ShieldAlert className="w-5 h-5" />
        </div>
        <h2 className="text-base font-semibold text-slate-900">
          Nenhum destino atribuído ao seu perfil ADV
        </h2>
        <p className="text-xs text-slate-600 leading-relaxed">
          Para visualizar os pedidos pendentes de embarque e solicitar consolidações, peça ao Administrador Master para vincular os destinos da sua carteira em{' '}
          <strong>Gestão · Ajustes &amp; Cadastros · Usuários &amp; Acessos</strong>.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Solicitações de Consolidação de Embarque
          </h1>
          <p className="text-xs text-slate-600 mt-1">
            Carteira exclusiva{' '}
            <strong className="text-slate-800">{currentUser.name}</strong> ·
            Destinos habilitados:{' '}
            <span className="font-mono font-semibold text-[#0D5C56]">
              {allowedDestinations.join(' · ')}
            </span>{' '}
            · Visualização operacional sem informações financeiras ou de custos.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Modo de visualização ADV"
          className="inline-flex flex-wrap items-center bg-slate-200/70 p-1 rounded-lg self-start lg:self-auto shrink-0 gap-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={advTab === 'orders'}
            onClick={() => setAdvTab('orders')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              advTab === 'orders'
                ? 'bg-white text-slate-900 shadow-xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Pedidos a Embarcar ({scopedOrders.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={advTab === 'requests'}
            onClick={() => setAdvTab('requests')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              advTab === 'requests'
                ? 'bg-white text-slate-900 shadow-xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>Minhas Solicitações ({myRequests.length})</span>
            {plAwaitingAdvCount > 0 ? (
              <span className="font-mono text-[11px] font-semibold text-[#0F4C5C]">
                · {plAwaitingAdvCount} PL p/ confirmar
              </span>
            ) : pendingRequestsCount > 0 ? (
              <span className="font-mono text-[11px] font-semibold text-amber-700">
                · {pendingRequestsCount} pend.
              </span>
            ) : null}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={advTab === 'shipments'}
            onClick={() => setAdvTab('shipments')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              advTab === 'shipments'
                ? 'bg-white text-slate-900 shadow-xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Ship className="w-3.5 h-3.5 text-[#0F4C5C]" />
            <span>Embarques ({advActiveShipmentsCount})</span>
          </button>
        </div>
      </div>

      {plAwaitingAdvCount > 0 && advTab === 'orders' && (
        <div className="rounded-lg border border-teal-200 bg-teal-50/70 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-900">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-[#0F4C5C] shrink-0" />
            <span>
              <strong>
                {plAwaitingAdvCount} Packing List(s) compartilhado(s) pelo Embarque
              </strong>{' '}
              aguardando sua confirmação de Modal, Agente de Cargas e Consignee.
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setSelectedRequestId(null);
              setReqStatusFilter('PL p/ Confirmar');
              setAdvTab('requests');
            }}
            className="px-3 py-1.5 rounded-lg bg-[#0F4C5C] text-white text-xs font-medium hover:bg-[#0B3A47] whitespace-nowrap"
          >
            Revisar PL e Confirmar Consignee
          </button>
        </div>
      )}

      {feedbackBanner && (
        <div
          className={`rounded-lg border px-4 py-3 flex items-center justify-between gap-3 text-xs ${
            feedbackBanner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{feedbackBanner.message}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {feedbackBanner.type === 'success' && advTab === 'orders' && (
              <button
                type="button"
                onClick={() => {
                  setSelectedRequestId(null);
                  setAdvTab('requests');
                  setFeedbackBanner(null);
                }}
                className="px-2.5 py-1 rounded bg-emerald-700 text-white text-[11px] font-medium hover:bg-emerald-800 whitespace-nowrap"
              >
                Acompanhar Solicitações
              </button>
            )}
            <button
              type="button"
              onClick={() => setFeedbackBanner(null)}
              className="p-1 rounded hover:bg-black/5"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* KPI Strip (on Orders tab so Requests & Shipments keep clean viewport focus) */}
      {advTab === 'orders' && (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500">
            POs com Saldo a Embarcar
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {kpis.orderCount.toLocaleString('pt-BR')}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 truncate">
            {allowedDestinations.join(', ')}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500">
            Pares Pendentes de Embarque
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#0F4C5C] mt-1">
            {kpis.totalRemainingPairs.toLocaleString('pt-BR')}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Saldo total ainda não embarcado
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500">
            Em Solicitação Pendente
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-amber-700 mt-1">
            {kpis.totalPendingPairs.toLocaleString('pt-BR')}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Aguardando Embarque Internacional
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500">
            Cubagem Disponível p/ Solicitar
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {kpis.totalAvailableCubage.toFixed(1)} m³
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Volume livre para nova consolidação
          </div>
        </div>
      </div>
      )}

      {advTab === 'orders' ? (
        <div className="space-y-4">
          {/* Filters Bar */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
              <div className="lg:col-span-4">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Buscar PO, SKU, Modelo, Cor ou Cliente
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Ex: 450012, Campo, White, SDB..."
                    className="w-full pl-8 pr-7 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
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
              </div>

              <div className="lg:col-span-2">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Drop
                </label>
                <select
                  value={dropFilter}
                  onChange={(e) => setDropFilter(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Todos">Todos os Drops</option>
                  {availableDrops.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              <div className="lg:col-span-2">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Ex-Factory De
                </label>
                <input
                  type="date"
                  value={xfFrom}
                  onChange={(e) => setXfFrom(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>

              <div className="lg:col-span-2">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Ex-Factory Até
                </label>
                <input
                  type="date"
                  value={xfTo}
                  onChange={(e) => setXfTo(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>

              <div className="lg:col-span-2 flex flex-col gap-1.5 pb-0.5">
                <label className="inline-flex items-center gap-2 text-[11px] text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyReleasedReview}
                    onChange={(e) => setOnlyReleasedReview(e.target.checked)}
                    className="rounded border-slate-300 text-teal-700"
                  />
                  <span>Só Revisão Liberada</span>
                </label>
                <label className="inline-flex items-center gap-2 text-[11px] text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hideFullyRequested}
                    onChange={(e) => setHideFullyRequested(e.target.checked)}
                    className="rounded border-slate-300 text-teal-700"
                  />
                  <span>Ocultar já solicitados</span>
                </label>
              </div>
            </div>

            {/* Destination & Factory quick filter buttons */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-slate-500 mr-1">
                  Destino:
                </span>
                <button
                  type="button"
                  onClick={() => setDestFilter('Todos')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors whitespace-nowrap ${
                    destFilter === 'Todos'
                      ? 'bg-[#0F4C5C] text-white border-[#0F4C5C]'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  Todos ({allowedDestinations.length})
                </button>
                {allowedDestinations.map((dest) => (
                  <button
                    key={dest}
                    type="button"
                    onClick={() => setDestFilter(dest)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-mono font-medium border transition-colors whitespace-nowrap ${
                      destFilter === dest
                        ? 'bg-[#0F4C5C] text-white border-[#0F4C5C]'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {dest}
                  </button>
                ))}
              </div>

              {availableFactories.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium text-slate-500 mr-1">
                    Fábrica:
                  </span>
                  <button
                    type="button"
                    onClick={() => setFactoryFilter('Todas')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors whitespace-nowrap ${
                      factoryFilter === 'Todas'
                        ? 'bg-slate-800 text-white border-slate-800'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    Todas
                  </button>
                  {availableFactories.map((fac) => (
                    <button
                      key={fac}
                      type="button"
                      onClick={() => setFactoryFilter(fac)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors whitespace-nowrap ${
                        factoryFilter === fac
                          ? 'bg-slate-800 text-white border-slate-800'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {fac}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Selection Action Bar */}
          {selectionSummary.skuCount > 0 && (
            <div className="sticky top-16 z-20 bg-[#0F4C5C] text-white rounded-xl px-4 py-3 shadow-lg flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                <span className="font-semibold">
                  Selecionado para Consolidação:
                </span>
                <span className="font-mono tabular-nums">
                  {selectionSummary.poCount} PO(s) · {selectionSummary.skuCount}{' '}
                  SKU(s) ·{' '}
                  <strong>
                    {selectionSummary.totalPairs.toLocaleString('pt-BR')} pares
                  </strong>{' '}
                  · {selectionSummary.totalCubage.toFixed(2)} m³
                </span>
                <span className="text-teal-200 text-[11px]">
                  Destinos: {selectionSummary.destinations.join(', ')}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setSelectedSkuQtyMap(new Map())}
                  className="px-3 py-1.5 rounded-lg border border-white/30 text-xs font-medium text-white hover:bg-white/10 whitespace-nowrap"
                >
                  Limpar Seleção
                </button>
                <button
                  type="button"
                  onClick={handleOpenSubmitModal}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-400 text-slate-950 text-xs font-semibold hover:bg-emerald-300 transition-colors whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Solicitar Consolidação de Embarque</span>
                </button>
              </div>
            </div>
          )}

          {/* Read-only POs Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {filteredOrders.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Package className="w-8 h-8 text-slate-300 mx-auto" />
                <div className="text-sm font-medium text-slate-700">
                  Nenhum pedido pendente de embarque encontrado
                </div>
                <p className="text-xs text-slate-500">
                  Ajuste os filtros acima ou verifique se há pedidos em aberto para {allowedDestinations.join(', ')}.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs min-w-[1040px]">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
                      <th className="py-3 px-3 w-10 text-center">Sel.</th>
                      <th className="py-3 px-3">PO / Cliente</th>
                      <th className="py-3 px-3">Fábrica</th>
                      <th className="py-3 px-3">Destino</th>
                      <th className="py-3 px-3">Drop</th>
                      <th className="py-3 px-3">Ex-Factory</th>
                      <th className="py-3 px-3">Revisão</th>
                      <th className="py-3 px-3 text-right">Saldo Embarcar</th>
                      <th className="py-3 px-3 text-right">Solicitado</th>
                      <th className="py-3 px-3 text-right">Disponível</th>
                      <th className="py-3 px-3 text-right">Cubagem</th>
                      <th className="py-3 px-3 text-center w-20">SKUs</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredOrders.map((item) => {
                      const {
                        order,
                        skuEntries,
                        totalRemaining,
                        totalPendingReq,
                        totalAvailableToReq,
                        remainingCubage,
                        lastXf,
                      } = item;
                      const isExpanded = expandedOrderIds.has(order.id);
                      const eligibleSkus = skuEntries.filter(
                        (e) => e.availableToRequest > 0
                      );
                      const selectedCountInPo = eligibleSkus.filter(
                        (e) => (selectedSkuQtyMap.get(e.sku.id) || 0) > 0
                      ).length;
                      const allPoSelected =
                        eligibleSkus.length > 0 &&
                        selectedCountInPo === eligibleSkus.length;

                      return (
                        <React.Fragment key={order.id}>
                          <tr
                            className={`transition-colors ${
                              selectedCountInPo > 0
                                ? 'bg-teal-50/50 hover:bg-teal-50'
                                : 'hover:bg-slate-50'
                            }`}
                          >
                            <td className="py-3 px-3 text-center">
                              <input
                                type="checkbox"
                                checked={allPoSelected}
                                disabled={eligibleSkus.length === 0}
                                onChange={() => toggleSelectOrder(skuEntries)}
                                title={
                                  eligibleSkus.length === 0
                                    ? 'Todos os pares deste pedido já estão em solicitação pendente'
                                    : 'Selecionar saldo disponível deste pedido'
                                }
                                className="h-4 w-4 rounded border-slate-300 text-teal-700 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                              />
                            </td>
                            <td className="py-3 px-3">
                              <div className="font-mono font-semibold text-slate-900">
                                PO {order.poNumber}
                              </div>
                              <div className="text-[11px] text-slate-500 truncate max-w-[200px]">
                                {order.customer} · {order.segment}
                              </div>
                            </td>
                            <td className="py-3 px-3 font-medium text-slate-800">
                              {order.vendor}
                            </td>
                            <td className="py-3 px-3">
                              <div className="font-mono font-semibold text-slate-900">
                                {order.destinationHub}
                              </div>
                              <div className="text-[10px] text-slate-500">
                                {order.country}
                              </div>
                            </td>
                            <td className="py-3 px-3 font-mono text-slate-700">
                              {order.seasonDrop}
                            </td>
                            <td className="py-3 px-3 font-mono tabular-nums text-slate-800">
                              {formatDateBR(lastXf)}
                            </td>
                            <td className="py-3 px-3">
                              <span
                                className={`font-medium ${
                                  order.reviewStatus === 'Liberada'
                                    ? 'text-emerald-700'
                                    : 'text-amber-700'
                                }`}
                              >
                                {order.reviewStatus}
                              </span>
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-800">
                              {totalRemaining.toLocaleString('pt-BR')}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-amber-700">
                              {totalPendingReq > 0
                                ? totalPendingReq.toLocaleString('pt-BR')
                                : '—'}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-[#0F4C5C]">
                              {totalAvailableToReq.toLocaleString('pt-BR')}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">
                              {remainingCubage.toFixed(2)} m³
                            </td>
                            <td className="py-3 px-3 text-center">
                              <button
                                type="button"
                                onClick={() => toggleExpandOrder(order.id)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 bg-white text-[11px] font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                              >
                                {isExpanded ? (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronRight className="w-3.5 h-3.5" />
                                )}
                                <span>{skuEntries.length}</span>
                              </button>
                            </td>
                          </tr>

                          {isExpanded && (
                            <tr className="bg-slate-50/70">
                              <td colSpan={12} className="px-6 py-3">
                                <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                                  <table className="w-full text-left border-collapse text-[11px]">
                                    <thead>
                                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-semibold">
                                        <th className="py-2 px-3 w-8 text-center">
                                          Sel.
                                        </th>
                                        <th className="py-2 px-3">
                                          Referência / SKU
                                        </th>
                                        <th className="py-2 px-3">
                                          Modelo · Material · Cor
                                        </th>
                                        <th className="py-2 px-3">Last XF</th>
                                        <th className="py-2 px-3 text-right">
                                          Total PO
                                        </th>
                                        <th className="py-2 px-3 text-right">
                                          Embarcado
                                        </th>
                                        <th className="py-2 px-3 text-right">
                                          Em Solicitação
                                        </th>
                                        <th className="py-2 px-3 text-right">
                                          Disponível
                                        </th>
                                        <th className="py-2 px-3 text-right w-32">
                                          Qtd. Solicitar
                                        </th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                      {skuEntries.map((entry) => {
                                        const {
                                          sku,
                                          allocated,
                                          pendingRequested,
                                          availableToRequest,
                                        } = entry;
                                        const selectedQty =
                                          selectedSkuQtyMap.get(sku.id) || 0;
                                        const isSkuChecked = selectedQty > 0;
                                        return (
                                          <tr
                                            key={sku.id}
                                            className={
                                              isSkuChecked
                                                ? 'bg-teal-50/60'
                                                : 'hover:bg-slate-50'
                                            }
                                          >
                                            <td className="py-2 px-3 text-center">
                                              <input
                                                type="checkbox"
                                                checked={isSkuChecked}
                                                disabled={
                                                  availableToRequest <= 0
                                                }
                                                onChange={() =>
                                                  toggleSelectSku(
                                                    sku.id,
                                                    availableToRequest
                                                  )
                                                }
                                                className="h-3.5 w-3.5 rounded border-slate-300 text-teal-700 cursor-pointer disabled:opacity-40"
                                              />
                                            </td>
                                            <td className="py-2 px-3 font-mono">
                                              <div className="font-semibold text-slate-900">
                                                {sku.materialCode}
                                              </div>
                                              <div className="text-[10px] text-slate-500">
                                                Item {sku.itemNumber}
                                              </div>
                                            </td>
                                            <td className="py-2 px-3">
                                              <div className="font-medium text-slate-800">
                                                {sku.model}
                                              </div>
                                              <div className="text-[10px] text-slate-500">
                                                {sku.fabric} · {sku.color} ·{' '}
                                                {sku.department}
                                              </div>
                                            </td>
                                            <td className="py-2 px-3 font-mono tabular-nums text-slate-700">
                                              {formatDateBR(sku.lastXfDate)}
                                            </td>
                                            <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600">
                                              {sku.pairs.toLocaleString('pt-BR')}
                                            </td>
                                            <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600">
                                              {allocated.toLocaleString('pt-BR')}
                                            </td>
                                            <td className="py-2 px-3 text-right font-mono tabular-nums text-amber-700">
                                              {pendingRequested > 0
                                                ? pendingRequested.toLocaleString(
                                                    'pt-BR'
                                                  )
                                                : '—'}
                                            </td>
                                            <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-[#0F4C5C]">
                                              {availableToRequest.toLocaleString(
                                                'pt-BR'
                                              )}
                                            </td>
                                            <td className="py-2 px-3 text-right">
                                              <input
                                                type="number"
                                                min={0}
                                                max={availableToRequest}
                                                disabled={
                                                  availableToRequest <= 0
                                                }
                                                value={
                                                  selectedQty > 0
                                                    ? selectedQty
                                                    : ''
                                                }
                                                placeholder={
                                                  availableToRequest > 0
                                                    ? String(availableToRequest)
                                                    : '0'
                                                }
                                                onChange={(e) =>
                                                  updateSkuRequestedQty(
                                                    sku.id,
                                                    e.target.value,
                                                    availableToRequest
                                                  )
                                                }
                                                className="w-24 px-2 py-1 text-right font-mono tabular-nums border border-slate-300 rounded bg-white disabled:bg-slate-100"
                                              />
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : advTab === 'shipments' ? (
        <AdvShipmentsPanel
          allowedDestinations={allowedDestinations}
          myRequests={myRequests}
          initialShipmentId={targetShipmentId}
          shipmentTrigger={localShipmentTrigger}
          onOpenRequest={(reqId) => {
            setSelectedRequestId(reqId);
            setAdvTab('requests');
          }}
        />
      ) : selectedRequest ? (
        /* Master-Detail View of a Created Consolidation Request */
        (() => {
          const req = selectedRequest;
          const poCount = new Set(req.items.map((i) => i.poId)).size;
          const totalPairs = req.items.reduce((s, i) => s + i.requestedPairs, 0);
          const totalCubageM3 = req.items.reduce((s, i) => s + i.cubageM3, 0);
          const vendors = Array.from(new Set(req.items.map((i) => i.vendor)));
          const effectiveStage: ConsolidationWorkflowStage =
            req.status === 'Aceita' || req.createdShipmentId
              ? 'Embarque Criado'
              : req.workflowStage || 'Solicitação Enviada';
          const currentIdx = Math.max(
            0,
            ADV_WORKFLOW_STEPS.findIndex((x) => x.stage === effectiveStage)
          );
          const effectiveModal =
            req.confirmedModal || req.suggestedModal || 'Marítimo';

          return (
            <div className="space-y-5">
              {/* Top Action Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedRequestId(null)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Voltar para Solicitações</span>
                  </button>
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-mono font-bold text-slate-900">
                      {req.requestCode}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span className="font-mono font-semibold text-[#0F4C5C]">
                      {req.destinationHub}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span
                      className={`text-xs font-semibold ${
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
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700">
                        · <AlertTriangle className="w-3.5 h-3.5" /> Urgente
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {req.createdShipmentId && (
                    <button
                      type="button"
                      onClick={() => {
                        setTargetShipmentId(req.createdShipmentId!);
                        setLocalShipmentTrigger((n) => n + 1);
                        setAdvTab('shipments');
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0F4C5C] text-white text-xs font-medium hover:bg-[#0B3A47] whitespace-nowrap"
                    >
                      <Ship className="w-3.5 h-3.5" />
                      <span>
                        Acompanhar Embarque{' '}
                        {req.createdVejaReference || 'Vinculado'}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {req.status === 'Pendente' && (
                    <button
                      type="button"
                      onClick={() => openAdvConfirmModal(req)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
                        req.workflowStage === 'PL Compartilhado com ADV'
                          ? 'bg-[#0F4C5C] text-white hover:bg-[#0B3A47]'
                          : 'border border-teal-300 bg-teal-50 text-[#0F4C5C] hover:bg-teal-100'
                      }`}
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>
                        {req.advConfirmedAt
                          ? 'Editar Modal / Consignee'
                          : 'Confirmar Modal, Agente e Consignee'}
                      </span>
                    </button>
                  )}

                  {req.status === 'Pendente' &&
                    (confirmCancelReqId === req.id ? (
                      <div className="inline-flex items-center gap-1.5 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1">
                        <span className="text-[11px] text-red-900">
                          Cancelar?
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            cancelConsolidationRequest(req.id);
                            setConfirmCancelReqId(null);
                          }}
                          className="px-2 py-0.5 rounded bg-red-600 text-white text-[11px] font-medium hover:bg-red-700"
                        >
                          Sim
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmCancelReqId(null)}
                          className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700 text-[11px]"
                        >
                          Não
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmCancelReqId(req.id)}
                        className="px-3 py-1.5 rounded-lg border border-red-200 bg-white text-xs font-medium text-red-700 hover:bg-red-50 whitespace-nowrap"
                      >
                        Cancelar Solicitação
                      </button>
                    ))}
                </div>
              </div>

              {/* Next-step Banner when PL Shared */}
              {req.status === 'Pendente' &&
                req.workflowStage === 'PL Compartilhado com ADV' && (
                  <div className="rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-900">
                    <div className="flex items-center gap-2">
                      <FileSpreadsheet className="w-4 h-4 text-[#0F4C5C] shrink-0" />
                      <span>
                        <strong>Packing List recebido!</strong> Baixe a planilha abaixo e clique em{' '}
                        <strong>Confirmar Modal, Agente e Consignee</strong> para liberar o embarque.
                      </span>
                    </div>
                  </div>
                )}

              {/* 5-step Workflow Stepper */}
              {req.status !== 'Recusada' && req.status !== 'Cancelada' && (
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-900">
                      Fluxo da Solicitação
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Solicitado por {req.requestedByName} em{' '}
                      {formatDateTimeBR(req.createdAt)}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {ADV_WORKFLOW_STEPS.map((st, idx) => {
                      const isCurrent = idx === currentIdx;
                      const isDone = idx < currentIdx;
                      return (
                        <div
                          key={st.stage}
                          className={`px-3 py-2 rounded-lg border text-xs font-medium flex items-center gap-1.5 ${
                            isCurrent
                              ? 'bg-[#0F4C5C] border-[#0F4C5C] text-white'
                              : isDone
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                              : 'bg-slate-50 border-slate-200 text-slate-400'
                          }`}
                        >
                          {isDone && (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span className="truncate">{st.label}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {req.status === 'Recusada' && req.rejectionReason && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900 flex items-center gap-2">
                  <XCircle className="w-4 h-4 text-red-700 shrink-0" />
                  <span>
                    <strong>Motivo da Recusa:</strong> {req.rejectionReason}
                  </span>
                </div>
              )}

              {/* 2-Column Summary: Logistics Overview + PL & Consignee */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
                  <div className="font-semibold text-slate-900 flex items-center gap-2">
                    <Layers className="w-4 h-4 text-[#0F4C5C]" />
                    <span>Dados da Consolidação</span>
                  </div>
                  <dl className="grid grid-cols-2 gap-3">
                    <div>
                      <dt className="text-[11px] text-slate-500">Destino</dt>
                      <dd className="font-mono font-semibold text-slate-900 mt-0.5">
                        {req.destinationHub}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">Modal</dt>
                      <dd className="font-medium text-slate-900 mt-0.5">
                        {effectiveModal}
                        {req.confirmedModal
                          ? ' (Confirmado)'
                          : ' (Sugerido)'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">
                        Volume Solicitado
                      </dt>
                      <dd className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                        {totalPairs.toLocaleString('pt-BR')} pares ·{' '}
                        {totalCubageM3.toFixed(2)} m³
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">
                        Fábricas / Pedidos
                      </dt>
                      <dd className="font-medium text-slate-900 mt-0.5">
                        {vendors.join(' + ')} · {poCount} PO(s)
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">
                        Data Desejada
                      </dt>
                      <dd className="font-mono text-slate-800 mt-0.5">
                        {req.desiredDate ? formatDateBR(req.desiredDate) : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">
                        Agente de Cargas
                      </dt>
                      <dd className="font-medium text-slate-800 mt-0.5">
                        {req.confirmedForwarder || 'A definir'}
                      </dd>
                    </div>
                  </dl>
                  {req.notes && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                      <span className="font-medium text-slate-500">
                        Observação ADV:
                      </span>{' '}
                      {req.notes}
                    </div>
                  )}
                </div>

                {/* Right Card: Packing List + Consignee */}
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
                  <div className="font-semibold text-slate-900 flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4 text-[#0F4C5C]" />
                    <span>Packing List &amp; Consignee</span>
                  </div>

                  {req.packingList?.sharedAt ? (
                    <div className="rounded-lg border border-teal-200 bg-teal-50/40 p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[#0F4C5C]">
                          Packing List Compartilhado
                        </span>
                        <span className="text-[11px] text-slate-500">
                          por {req.packingList.sharedByName} em{' '}
                          {formatDateTimeBR(req.packingList.sharedAt)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono tabular-nums text-slate-700">
                        {req.packingList.totalCartons !== undefined && (
                          <span>
                            Caixas:{' '}
                            <strong>
                              {req.packingList.totalCartons.toLocaleString(
                                'pt-BR'
                              )}
                            </strong>
                          </span>
                        )}
                        {req.packingList.grossWeightKg !== undefined && (
                          <span>
                            Bruto:{' '}
                            <strong>
                              {req.packingList.grossWeightKg.toLocaleString(
                                'pt-BR'
                              )}{' '}
                              kg
                            </strong>
                          </span>
                        )}
                        {req.packingList.netWeightKg !== undefined && (
                          <span>
                            Líquido:{' '}
                            <strong>
                              {req.packingList.netWeightKg.toLocaleString(
                                'pt-BR'
                              )}{' '}
                              kg
                            </strong>
                          </span>
                        )}
                        {req.packingList.confirmedCubageM3 !== undefined && (
                          <span>
                            Cubagem Real:{' '}
                            <strong>
                              {req.packingList.confirmedCubageM3.toFixed(2)} m³
                            </strong>
                          </span>
                        )}
                      </div>

                      {req.packingList.notes && (
                        <div className="text-[11px] text-slate-700">
                          <strong>Obs. Embarque:</strong>{' '}
                          {req.packingList.notes}
                        </div>
                      )}

                      {(req.packingList.fileDataUrl ||
                        req.packingList.fileContentPreview) && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() =>
                              downloadStoredPackingListFile(
                                req.packingList!,
                                req.requestCode
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F4C5C] text-white text-[11px] font-medium hover:bg-[#0B3A47] whitespace-nowrap"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>
                              Baixar Packing List (
                              {req.packingList.fileName ||
                                `${req.requestCode}.xlsx`}
                              {req.packingList.fileSizeBytes
                                ? ` · ${Math.max(1, Math.round(req.packingList.fileSizeBytes / 1024))} KB`
                                : ''}
                              )
                            </span>
                          </button>

                          {req.packingList.fileContentPreview && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedPlPreviewIds((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(req.id)) next.delete(req.id);
                                  else next.add(req.id);
                                  return next;
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-teal-300 bg-white text-[11px] font-medium text-[#0F4C5C] hover:bg-teal-50"
                            >
                              <FileText className="w-3 h-3" />
                              <span>
                                {expandedPlPreviewIds.has(req.id)
                                  ? 'Ocultar Prévia'
                                  : 'Visualizar Prévia'}
                              </span>
                            </button>
                          )}
                        </div>
                      )}

                      {expandedPlPreviewIds.has(req.id) &&
                        req.packingList.fileContentPreview && (
                          <pre className="mt-2 p-2.5 rounded border border-slate-200 bg-white text-[11px] font-mono text-slate-800 overflow-x-auto max-h-44 whitespace-pre-wrap">
                            {req.packingList.fileContentPreview}
                          </pre>
                        )}
                    </div>
                  ) : (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-[11px] text-slate-600">
                      Aguardando envio do Packing List pela equipe de Embarque Internacional.
                    </div>
                  )}

                  {req.advConfirmedAt && req.consigneeInfo ? (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-emerald-900">
                        <span className="inline-flex items-center gap-1.5">
                          <Building2 className="w-3.5 h-3.5 text-emerald-700" />
                          <span>Consignee Confirmado</span>
                        </span>
                        <span className="text-[11px] font-normal text-emerald-800">
                          {req.advConfirmedByName} em{' '}
                          {formatDateTimeBR(req.advConfirmedAt)}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-800">
                        <strong>{req.consigneeInfo.name}</strong>
                        {req.consigneeInfo.taxId
                          ? ` (${req.consigneeInfo.taxId})`
                          : ''}
                        {' — '}
                        {req.consigneeInfo.address}
                        {req.consigneeInfo.city
                          ? `, ${req.consigneeInfo.city}`
                          : ''}
                        {req.consigneeInfo.country
                          ? ` (${req.consigneeInfo.country})`
                          : ''}
                      </div>
                      {req.consigneeInfo.notifyParty && (
                        <div className="text-[11px] text-slate-600">
                          <strong>Notify Party:</strong>{' '}
                          {req.consigneeInfo.notifyParty}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-[11px] text-slate-600">
                      Consignee e Agente de Cargas ainda não confirmados pela ADV.
                    </div>
                  )}
                </div>
              </div>

              {/* Items Table */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-900">
                    Itens Solicitados ({req.items.length} SKU(s) · {poCount} PO(s))
                  </h3>
                  <span className="font-mono text-xs font-semibold text-[#0F4C5C] tabular-nums">
                    {totalPairs.toLocaleString('pt-BR')} pares ·{' '}
                    {totalCubageM3.toFixed(2)} m³
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs min-w-[760px]">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-600 font-semibold">
                        <th className="py-2.5 px-3">PO</th>
                        <th className="py-2.5 px-3">Fábrica</th>
                        <th className="py-2.5 px-3">Drop</th>
                        <th className="py-2.5 px-3">Destino</th>
                        <th className="py-2.5 px-3">Referência</th>
                        <th className="py-2.5 px-3">Modelo · Cor</th>
                        <th className="py-2.5 px-3 text-right">
                          Pares Solicitados
                        </th>
                        <th className="py-2.5 px-3 text-right">Cubagem</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {req.items.map((item, idx) => (
                        <tr key={`${req.id}-${item.skuId}-${idx}`}>
                          <td className="py-2.5 px-3 font-mono font-semibold text-slate-900">
                            PO {item.poNumber}
                          </td>
                          <td className="py-2.5 px-3">{item.vendor}</td>
                          <td className="py-2.5 px-3 font-mono">
                            {item.seasonDrop}
                          </td>
                          <td className="py-2.5 px-3 font-mono font-semibold text-[#0F4C5C]">
                            {item.destinationHub}
                          </td>
                          <td className="py-2.5 px-3 font-mono">
                            {item.materialCode}
                          </td>
                          <td className="py-2.5 px-3">
                            {item.model} · {item.color}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                            {item.requestedPairs.toLocaleString('pt-BR')}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                            {item.cubageM3.toFixed(2)} m³
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          );
        })()
      ) : (
        /* Minhas Solicitações List (Clean Scannable Pipeline) */
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'Todos', label: `Todas (${myRequests.length})` },
                    {
                      id: 'Pendente',
                      label: `Em Aberto (${requestStageCounts.pending})`,
                    },
                    {
                      id: 'Aguardando PL',
                      label: `Aguardando PL (${requestStageCounts.awaitingPl})`,
                    },
                    {
                      id: 'PL p/ Confirmar',
                      label: `PL p/ Confirmar (${requestStageCounts.plToConfirm})`,
                    },
                    {
                      id: 'Confirmadas',
                      label: `Confirmadas (${requestStageCounts.confirmed})`,
                    },
                    {
                      id: 'Aceita',
                      label: `Embarque Criado (${requestStageCounts.accepted})`,
                    },
                    {
                      id: 'Encerradas',
                      label: `Recusadas / Canceladas (${requestStageCounts.closed})`,
                    },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setReqStatusFilter(st.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                      reqStatusFilter === st.id
                        ? 'bg-[#0F4C5C] text-white border-[#0F4C5C]'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full lg:w-64 shrink-0">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={reqSearchQuery}
                  onChange={(e) => setReqSearchQuery(e.target.value)}
                  placeholder="Buscar SOL, PO, fábrica, ref..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                />
              </div>
            </div>
          </div>

          {filteredRequests.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
              <Layers className="w-8 h-8 text-slate-300 mx-auto" />
              <div className="text-sm font-medium text-slate-700">
                Nenhuma solicitação encontrada
              </div>
              <p className="text-xs text-slate-500">
                Selecione pedidos na aba &ldquo;Pedidos a Embarcar&rdquo; para enviar uma solicitação de consolidação ou limpe os filtros acima.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredRequests.map((req) => {
                const poCount = new Set(req.items.map((i) => i.poId)).size;
                const totalPairs = req.items.reduce(
                  (s, i) => s + i.requestedPairs,
                  0
                );
                const totalCubageM3 = req.items.reduce(
                  (s, i) => s + i.cubageM3,
                  0
                );
                const vendors = Array.from(
                  new Set(req.items.map((i) => i.vendor))
                );
                const effectiveModal =
                  req.confirmedModal || req.suggestedModal || 'Marítimo';
                const stage =
                  req.status === 'Aceita' || req.createdShipmentId
                    ? 'Embarque Criado'
                    : req.workflowStage || 'Solicitação Enviada';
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

                const isNeedsAction =
                  req.status === 'Pendente' &&
                  req.workflowStage === 'PL Compartilhado com ADV';

                return (
                  <div
                    key={req.id}
                    onClick={() => setSelectedRequestId(req.id)}
                    className={`border rounded-xl px-4 py-3.5 transition-colors cursor-pointer flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
                      isNeedsAction
                        ? 'bg-teal-50/40 border-teal-300 hover:border-teal-500'
                        : 'bg-white border-slate-200 hover:border-teal-400'
                    }`}
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                        <ModalIcon className="w-4 h-4 text-[#0F4C5C] shrink-0" />
                        <span className="font-mono font-bold text-slate-900">
                          {req.requestCode}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="font-mono font-semibold text-[#0F4C5C]">
                          {req.destinationHub}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="font-medium text-slate-700">
                          {vendors.join(' + ')}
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
                              : isNeedsAction
                              ? 'text-[#0F4C5C]'
                              : 'text-amber-700'
                          }`}
                        >
                          {req.status === 'Pendente' ? stage : req.status}
                        </span>
                        {req.priority === 'Urgente' && (
                          <span className="inline-flex items-center gap-1 text-red-700 font-semibold">
                            · <AlertTriangle className="w-3 h-3" /> Urgente
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 font-mono tabular-nums pl-6">
                        <span>
                          {poCount} PO(s) ·{' '}
                          <strong className="text-slate-800">
                            {totalPairs.toLocaleString('pt-BR')}p
                          </strong>{' '}
                          · {totalCubageM3.toFixed(1)} m³
                        </span>
                        {req.desiredDate && (
                          <span>· Desejado {formatDateBR(req.desiredDate)}</span>
                        )}
                        <span className="font-sans">
                          · {formatDateTimeBR(req.createdAt)}
                        </span>
                        {req.createdVejaReference && (
                          <span className="text-emerald-700 font-semibold">
                            · Embarque {req.createdVejaReference}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 shrink-0 justify-end">
                      {req.packingList?.sharedAt &&
                        (req.packingList.fileDataUrl ||
                          req.packingList.fileContentPreview) && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              downloadStoredPackingListFile(
                                req.packingList!,
                                req.requestCode
                              );
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                          >
                            <Download className="w-3.5 h-3.5 text-[#0F4C5C]" />
                            <span>Baixar PL</span>
                          </button>
                        )}

                      {req.status === 'Pendente' && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openAdvConfirmModal(req);
                          }}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap ${
                            isNeedsAction
                              ? 'bg-[#0F4C5C] text-white hover:bg-[#0B3A47]'
                              : 'border border-teal-200 bg-teal-50 text-[#0F4C5C] hover:bg-teal-100'
                          }`}
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>
                            {req.advConfirmedAt
                              ? 'Editar Consignee'
                              : 'Confirmar Consignee'}
                          </span>
                        </button>
                      )}

                      {req.createdShipmentId && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setTargetShipmentId(req.createdShipmentId!);
                            setLocalShipmentTrigger((n) => n + 1);
                            setAdvTab('shipments');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-medium hover:bg-emerald-700 whitespace-nowrap"
                        >
                          <Ship className="w-3.5 h-3.5" />
                          <span>Ver Embarque</span>
                        </button>
                      )}

                      {req.status !== 'Recusada' &&
                        req.status !== 'Cancelada' && (
                          <div
                            className="hidden sm:flex items-center"
                            title={`Etapa: ${stage}`}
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
                                  className={`w-3.5 h-0.5 ${
                                    activeStep >= step
                                      ? 'bg-[#0D9488]'
                                      : 'bg-slate-200'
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
                              className={`w-3.5 h-0.5 ${
                                activeStep >= 4
                                  ? 'bg-[#0D9488]'
                                  : 'bg-slate-200'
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
                        )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Modal: Criar Solicitação de Consolidação de Embarque */}
      {submitModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[1px]">
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Nova Solicitação de Consolidação de Embarque
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Será enviada diretamente para a fila da equipe de Embarque Internacional
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubmitModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleConfirmConsolidationRequest}
              className="flex-1 overflow-y-auto p-5 space-y-4"
            >
              {submitError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900">
                  {submitError}
                </div>
              )}

              {/* Summary box */}
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-1.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">
                    Resumo da Carga Selecionada
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-[#0F4C5C]">
                    {selectionSummary.totalPairs.toLocaleString('pt-BR')} pares ·{' '}
                    {selectionSummary.totalCubage.toFixed(2)} m³
                  </span>
                </div>
                <div className="text-[11px] text-slate-600">
                  {selectionSummary.poCount} pedido(s) ·{' '}
                  {selectionSummary.skuCount} SKU(s) · Fábricas:{' '}
                  <strong>{selectionSummary.vendors.join(', ')}</strong>
                </div>
                {selectionSummary.destinations.length > 1 && (
                  <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5 mt-1">
                    Atenção: os itens selecionados pertencem a mais de um destino ({selectionSummary.destinations.join(', ')}). Informe o destino principal abaixo ou separe em solicitações distintas por destino.
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Destino Principal da Consolidação *
                  </label>
                  <select
                    value={reqDestinationHub}
                    onChange={(e) => setReqDestinationHub(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                  >
                    {Array.from(
                      new Set([
                        ...selectionSummary.destinations,
                        ...allowedDestinations,
                      ])
                    ).map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Modal Sugerido *
                  </label>
                  <select
                    value={reqModal}
                    onChange={(e) =>
                      setReqModal(e.target.value as TransportModalType)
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
                    Data Desejada de Embarque / Entrega
                  </label>
                  <input
                    type="date"
                    value={reqDesiredDate}
                    onChange={(e) => setReqDesiredDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Prioridade
                  </label>
                  <select
                    value={reqPriority}
                    onChange={(e) =>
                      setReqPriority(e.target.value as 'Normal' | 'Urgente')
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Normal">Normal</option>
                    <option value="Urgente">Urgente</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Observações para Embarque Internacional
                </label>
                <textarea
                  rows={3}
                  value={reqNotes}
                  onChange={(e) => setReqNotes(e.target.value)}
                  placeholder="Ex: Cliente solicitou consolidação prioritária para janela de entrega da semana..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white resize-none"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSubmitModalOpen(false)}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Voltar
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F4C5C] text-white text-xs font-medium hover:bg-[#0B3A47] whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Enviar Solicitação</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: ADV Confirmar Modal, Agente de Cargas & Dados de Consignee */}
      {confirmModalReq && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[1px]">
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Confirmar Modal, Agente e Consignee — {confirmModalReq.requestCode}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Destino {confirmModalReq.destinationHub} · Após confirmar, Embarque Internacional coordenará a emissão e reserva.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmModalReq(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSubmitAdvConfirmation}
              className="flex-1 overflow-y-auto p-5 space-y-4 text-xs"
            >
              {confError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-red-900">
                  {confError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Modal Confirmado pelo Cliente *
                  </label>
                  <select
                    value={confModal}
                    onChange={(e) =>
                      setConfModal(e.target.value as TransportModalType)
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Marítimo">Marítimo</option>
                    <option value="Aéreo">Aéreo</option>
                    <option value="Rodoviário">Rodoviário</option>
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Agente de Cargas (Freight Forwarder)
                  </label>
                  <select
                    value={confForwarderSelect}
                    onChange={(e) => setConfForwarderSelect(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">A definir pelo Embarque</option>
                    {registries.forwarders.map((fw) => (
                      <option key={fw.id} value={fw.name}>
                        {fw.name}
                      </option>
                    ))}
                    <option value="__CUSTOM__">Outro (informar nome)...</option>
                  </select>
                  {confForwarderSelect === '__CUSTOM__' && (
                    <input
                      type="text"
                      value={confForwarderCustom}
                      onChange={(e) => setConfForwarderCustom(e.target.value)}
                      placeholder="Nome do Agente de Cargas do cliente"
                      className="mt-2 w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  )}
                </div>
              </div>

              {registries.subsidiaries.length > 0 && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Preenchimento rápido a partir de Subsidiária cadastrada (opcional)
                  </label>
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      const sub = registries.subsidiaries.find(
                        (s) => s.id === e.target.value
                      );
                      if (!sub) return;
                      setConfConsigneeName(sub.name);
                      setConfConsigneeTaxId(sub.taxId);
                      setConfConsigneeAddress(sub.address);
                      setConfConsigneeCountry(sub.country);
                      if (sub.contactEmail) {
                        setConfConsigneeContactEmail(sub.contactEmail);
                      }
                    }}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">
                      Selecionar para preencher Consignee automaticamente...
                    </option>
                    {registries.subsidiaries.map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        {sub.name} ({sub.country} · {sub.taxId})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="border-t border-slate-200 pt-3 space-y-3">
                <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-[#0F4C5C]" />
                  <span>Dados de Consignee</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block font-medium text-slate-700 mb-1">
                      Razão Social / Nome do Consignee *
                    </label>
                    <input
                      type="text"
                      required
                      value={confConsigneeName}
                      onChange={(e) => setConfConsigneeName(e.target.value)}
                      placeholder="Ex: SDB TRADING APAC CO., LTD."
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Registro Fiscal (VAT / EIN / Tax ID / CNPJ)
                    </label>
                    <input
                      type="text"
                      value={confConsigneeTaxId}
                      onChange={(e) => setConfConsigneeTaxId(e.target.value)}
                      placeholder="Ex: 91310000MA1FL..."
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Notify Party (opcional)
                    </label>
                    <input
                      type="text"
                      value={confConsigneeNotifyParty}
                      onChange={(e) =>
                        setConfConsigneeNotifyParty(e.target.value)
                      }
                      placeholder="Ex: Same as Consignee"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block font-medium text-slate-700 mb-1">
                      Endereço Completo *
                    </label>
                    <input
                      type="text"
                      required
                      value={confConsigneeAddress}
                      onChange={(e) => setConfConsigneeAddress(e.target.value)}
                      placeholder="Rua, número, distrito / código postal"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Cidade / Estado
                    </label>
                    <input
                      type="text"
                      value={confConsigneeCity}
                      onChange={(e) => setConfConsigneeCity(e.target.value)}
                      placeholder="Ex: Shanghai"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      País
                    </label>
                    <input
                      type="text"
                      value={confConsigneeCountry}
                      onChange={(e) => setConfConsigneeCountry(e.target.value)}
                      placeholder="Ex: China"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Pessoa de Contato no Destino
                    </label>
                    <input
                      type="text"
                      value={confConsigneeContactName}
                      onChange={(e) =>
                        setConfConsigneeContactName(e.target.value)
                      }
                      placeholder="Nome do responsável"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      E-mail de Contato / Documentação
                    </label>
                    <input
                      type="email"
                      value={confConsigneeContactEmail}
                      onChange={(e) =>
                        setConfConsigneeContactEmail(e.target.value)
                      }
                      placeholder="imports@cliente.com"
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Observações adicionais para coordenação do embarque
                </label>
                <textarea
                  rows={2}
                  value={confNotes}
                  onChange={(e) => setConfNotes(e.target.value)}
                  placeholder="Ex: Cliente autorizou consolidação aérea/marítima conforme PL aprovado..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white resize-none"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmModalReq(null)}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Voltar
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F4C5C] text-white text-xs font-medium hover:bg-[#0B3A47] whitespace-nowrap"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Confirmar e Enviar ao Embarque</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
