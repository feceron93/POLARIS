import React, { useEffect, useMemo, useState } from 'react';
import {
  Anchor,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FolderPlus,
  MapPin,
  Search,
  Ship,
  X,
} from 'lucide-react';
import { usePlanning } from '../context/PlanningContext';
import {
  EquipmentType,
  FactoryCode,
  PurchaseOrder,
  PurchaseOrderSku,
  TransportModalType,
} from '../types/planning';
import {
  buildAllocationMaps,
  diffDays,
  formatCurrency,
  formatDateBR,
  generateNextVejaReference,
  getOrderAggregates,
} from '../utils/formatters';
import { TechReviewBadge } from './StatusIndicator';
import { ConsolidationRequestsPanel } from './ConsolidationRequestsPanel';

const PAGE_SIZE = 50;

interface UnallocatedPoolViewProps {
  onShipmentCreated: (shipmentId: string) => void;
  onOpenConsolidationQueue?: () => void;
}

interface PoolSkuEntry {
  order: PurchaseOrder;
  sku: PurchaseOrderSku;
  allocated: number;
  remaining: number;
}

interface PoolOrderGroup {
  order: PurchaseOrder;
  skus: PoolSkuEntry[];
  totalOrderPairs: number;
  totalAllocatedPairs: number;
  totalRemainingPairs: number;
  totalRemainingAmount: number;
  totalRemainingCubage: number;
  firstXf: string;
  lastXf: string;
  isDelayed: boolean;
}

export const UnallocatedPoolView: React.FC<UnallocatedPoolViewProps> = ({
  onShipmentCreated,
  onOpenConsolidationQueue,
}) => {
  const {
    currentUser,
    factories,
    registries,
    orders,
    shipments,
    createShipment,
    allocateSkusToExistingShipment,
  } = usePlanning();

  const canManageShipments = currentUser.permissions.canManageShipments;

  const [search, setSearch] = useState('');
  const [vendorFilter, setVendorFilter] = useState<'ALL' | FactoryCode>('ALL');
  const [destinationFilter, setDestinationFilter] = useState<string>('ALL');
  const [xfDateFrom, setXfDateFrom] = useState<string>('');
  const [xfDateTo, setXfDateTo] = useState<string>('');
  const [onlyTechApproved, setOnlyTechApproved] = useState(false);
  const [sortKey, setSortKey] = useState<
    | 'drop'
    | 'poNumber'
    | 'vendor'
    | 'destination'
    | 'xfDate'
    | 'reviewStatus'
    | 'totalOrderPairs'
    | 'remainingPairs'
    | 'remainingAmount'
    | 'skuCount'
  >('poNumber');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);

  // Expanded POs to view/edit SKU balances
  const [expandedPoIds, setExpandedPoIds] = useState<Record<string, boolean>>({});
  // Map of skuId -> selected pairs to ship
  const [selectedQtyMap, setSelectedQtyMap] = useState<Record<string, number>>({});

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [appendModalOpen, setAppendModalOpen] = useState(false);
  const [targetShipmentId, setTargetShipmentId] = useState('');

  // New Shipment form state (Veja Reference & Modal are mandatory; booking/inbound/vessel/dates are optional)
  const [modalType, setModalType] = useState<TransportModalType>('Marítimo');
  const [originPortId, setOriginPortId] = useState<string>(
    () => registries.originPorts[0]?.id || ''
  );
  const [destWarehouseId, setDestWarehouseId] = useState<string>(
    () => registries.destinationWarehouses[0]?.id || ''
  );
  const [destPortId, setDestPortId] = useState<string>(
    () =>
      registries.destinationWarehouses[0]?.defaultDestinationPortId ||
      registries.destinationPorts[0]?.id ||
      ''
  );
  const [vejaReference, setVejaReference] = useState<string>(() =>
    generateNextVejaReference(
      registries.originPorts[0],
      'Marítimo',
      registries.destinationWarehouses[0],
      shipments
    )
  );
  const [vejaRefManuallyEdited, setVejaRefManuallyEdited] = useState(false);
  const [freightBooking, setFreightBooking] = useState('');
  const [freightForwarder, setFreightForwarder] = useState('');
  const [carrierName, setCarrierName] = useState('');
  const [equipmentType, setEquipmentType] =
    useState<EquipmentType>("40' High Cube");
  const [equipmentCount, setEquipmentCount] = useState<number>(1);

  const allocMaps = useMemo(() => buildAllocationMaps(shipments), [shipments]);

  const destinationOptions = useMemo(() => {
    const set = new Set<string>();
    registries.destinationWarehouses.forEach((d) => {
      if (d.facility) set.add(d.facility);
    });
    orders.forEach((o) => {
      if (o.destinationHub) set.add(o.destinationHub);
    });
    return Array.from(set);
  }, [registries.destinationWarehouses, orders]);

  useEffect(() => {
    setPage(1);
  }, [
    search,
    vendorFilter,
    destinationFilter,
    xfDateFrom,
    xfDateTo,
    onlyTechApproved,
    sortKey,
    sortDir,
  ]);

  const handleSort = (key: typeof sortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  // Build PO groups containing ONLY SKUs with remaining unallocated pairs > 0
  const poolGroups: PoolOrderGroup[] = useMemo(() => {
    const q = search.trim().toLowerCase();

    const list = orders
      .map((order) => {
        if (vendorFilter !== 'ALL' && order.vendor !== vendorFilter) return null;
        if (
          destinationFilter !== 'ALL' &&
          order.destinationHub !== destinationFilter
        ) {
          return null;
        }
        if (onlyTechApproved && order.reviewStatus !== 'Liberada') return null;

        const agg = getOrderAggregates(order);

        const unallocatedSkus: PoolSkuEntry[] = order.skus
          .map((sku) => {
            const allocated = allocMaps.skuAllocatedMap.get(sku.id) || 0;
            const remaining = Math.max(0, sku.pairs - allocated);
            return { order, sku, allocated, remaining };
          })
          .filter((entry) => {
            if (entry.remaining <= 0) return false;
            if (xfDateFrom && entry.sku.lastXfDate < xfDateFrom) return false;
            if (xfDateTo && entry.sku.lastXfDate > xfDateTo) return false;
            return true;
          });

        if (unallocatedSkus.length === 0) return null;

        if (q) {
          const matchesOrder =
            order.poNumber.toLowerCase().includes(q) ||
            order.customer.toLowerCase().includes(q) ||
            order.destinationHub.toLowerCase().includes(q) ||
            order.country.toLowerCase().includes(q) ||
            order.seasonDrop.toLowerCase().includes(q) ||
            unallocatedSkus.some(
              (e) =>
                e.sku.materialCode.toLowerCase().includes(q) ||
                e.sku.model.toLowerCase().includes(q)
            );
          if (!matchesOrder) return null;
        }

        const totalAllocatedPairs = allocMaps.poAllocatedMap.get(order.id) || 0;
        const totalRemainingPairs = unallocatedSkus.reduce(
          (sum, e) => sum + e.remaining,
          0
        );
        const totalRemainingAmount = unallocatedSkus.reduce((sum, e) => {
          const ratio = e.sku.pairs > 0 ? e.remaining / e.sku.pairs : 0;
          return sum + e.sku.amount * ratio;
        }, 0);
        const totalRemainingCubage = unallocatedSkus.reduce((sum, e) => {
          const ratio = e.sku.pairs > 0 ? e.remaining / e.sku.pairs : 0;
          return sum + e.sku.cubageM3 * ratio;
        }, 0);

        const remFirstXfs = unallocatedSkus
          .map((e) => e.sku.firstXfDate)
          .sort();
        const remLastXfs = unallocatedSkus.map((e) => e.sku.lastXfDate).sort();
        const isDelayed = unallocatedSkus.some(
          (e) => diffDays(e.sku.plannedXfDate, e.sku.lastXfDate) > 0
        );

        return {
          order,
          skus: unallocatedSkus,
          totalOrderPairs: agg.totalPairs,
          totalAllocatedPairs,
          totalRemainingPairs,
          totalRemainingAmount,
          totalRemainingCubage,
          firstXf: remFirstXfs[0] || agg.firstXf,
          lastXf: remLastXfs[remLastXfs.length - 1] || agg.lastXf,
          isDelayed,
        };
      })
      .filter((g): g is PoolOrderGroup => g !== null);

    list.sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case 'drop':
          cmp = a.order.seasonDrop.localeCompare(b.order.seasonDrop, 'pt-BR');
          if (cmp === 0) {
            cmp = a.order.poNumber.localeCompare(b.order.poNumber, 'pt-BR', {
              numeric: true,
            });
          }
          break;
        case 'poNumber':
          cmp = a.order.poNumber.localeCompare(b.order.poNumber, 'pt-BR', {
            numeric: true,
          });
          break;
        case 'vendor':
          cmp = a.order.vendor.localeCompare(b.order.vendor, 'pt-BR');
          break;
        case 'destination':
          cmp = a.order.destinationHub.localeCompare(
            b.order.destinationHub,
            'pt-BR'
          );
          break;
        case 'xfDate':
          cmp = a.lastXf.localeCompare(b.lastXf);
          break;
        case 'reviewStatus':
          cmp = a.order.reviewStatus.localeCompare(
            b.order.reviewStatus,
            'pt-BR'
          );
          break;
        case 'totalOrderPairs':
          cmp = a.totalOrderPairs - b.totalOrderPairs;
          break;
        case 'remainingPairs':
          cmp = a.totalRemainingPairs - b.totalRemainingPairs;
          break;
        case 'remainingAmount':
          cmp = a.totalRemainingAmount - b.totalRemainingAmount;
          break;
        case 'skuCount':
          cmp = a.skus.length - b.skus.length;
          break;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return list;
  }, [
    orders,
    allocMaps,
    search,
    vendorFilter,
    destinationFilter,
    xfDateFrom,
    xfDateTo,
    onlyTechApproved,
    sortKey,
    sortDir,
  ]);

  const totalPages = Math.max(1, Math.ceil(poolGroups.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedPoolGroups = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return poolGroups.slice(start, start + PAGE_SIZE);
  }, [poolGroups, safePage]);

  const flatPoolSkus = useMemo(
    () => poolGroups.flatMap((g) => g.skus),
    [poolGroups]
  );

  const toggleExpandPo = (poId: string) => {
    setExpandedPoIds((prev) => ({ ...prev, [poId]: !prev[poId] }));
  };

  const toggleSkuSelection = (skuId: string, maxRemaining: number) => {
    setSelectedQtyMap((prev) => {
      if (prev[skuId] !== undefined) {
        const next = { ...prev };
        delete next[skuId];
        return next;
      }
      return { ...prev, [skuId]: maxRemaining };
    });
  };

  const toggleOrderSelection = (group: PoolOrderGroup) => {
    const allSelected = group.skus.every(
      (entry) => selectedQtyMap[entry.sku.id] !== undefined
    );
    setSelectedQtyMap((prev) => {
      const next = { ...prev };
      if (allSelected) {
        group.skus.forEach((entry) => {
          delete next[entry.sku.id];
        });
      } else {
        group.skus.forEach((entry) => {
          next[entry.sku.id] = entry.remaining;
        });
      }
      return next;
    });
  };

  const updateSelectedQty = (
    skuId: string,
    qty: number,
    maxRemaining: number
  ) => {
    const clamped = Math.max(1, Math.min(maxRemaining, Math.floor(qty || 1)));
    setSelectedQtyMap((prev) => ({ ...prev, [skuId]: clamped }));
  };

  const selectedEntries = useMemo(() => {
    return Object.entries(selectedQtyMap)
      .map(([skuId, qty]) => {
        const found = flatPoolSkus.find((entry) => entry.sku.id === skuId);
        if (!found) return null;
        return {
          ...found,
          selectedPairs: Math.min(qty, found.remaining),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [selectedQtyMap, flatPoolSkus]);

  const totalSelectedPairs = selectedEntries.reduce(
    (s, e) => s + e.selectedPairs,
    0
  );
  const totalSelectedCubage = selectedEntries.reduce((s, e) => {
    const ratio = e.sku.pairs > 0 ? e.selectedPairs / e.sku.pairs : 0;
    return s + e.sku.cubageM3 * ratio;
  }, 0);
  const selectedVendors = Array.from(
    new Set(selectedEntries.map((e) => e.order.vendor))
  );

  const openShipments = shipments.filter(
    (s) =>
      s.status === 'Planejado' ||
      s.status === 'Booking Confirmado' ||
      s.status === 'Instrução Enviada'
  );

  const selectedOriginPort =
    registries.originPorts.find((p) => p.id === originPortId) ||
    registries.originPorts[0];
  const selectedDestWarehouse =
    registries.destinationWarehouses.find((w) => w.id === destWarehouseId) ||
    registries.destinationWarehouses[0];
  const selectedDestPort =
    registries.destinationPorts.find((d) => d.id === destPortId) ||
    registries.destinationPorts.find(
      (d) => d.id === selectedDestWarehouse?.defaultDestinationPortId
    ) ||
    registries.destinationPorts[0];

  const syncVejaReference = (
    nextOriginId: string,
    nextModal: TransportModalType,
    nextWarehouseId: string,
    force = false
  ) => {
    if (vejaRefManuallyEdited && !force) return;
    const orig =
      registries.originPorts.find((p) => p.id === nextOriginId) ||
      registries.originPorts[0];
    const wh =
      registries.destinationWarehouses.find((w) => w.id === nextWarehouseId) ||
      registries.destinationWarehouses[0];
    setVejaReference(
      generateNextVejaReference(orig, nextModal, wh, shipments)
    );
  };

  const openCreateModal = () => {
    const defOrigin = registries.originPorts[0];
    const selectedDestHub =
      destinationFilter !== 'ALL'
        ? destinationFilter
        : selectedEntries[0]?.order.destinationHub;
    const matchedWarehouse = selectedDestHub
      ? registries.destinationWarehouses.find(
          (w) =>
            w.facility.toUpperCase() === selectedDestHub.toUpperCase() ||
            w.refCode.toUpperCase() === selectedDestHub.toUpperCase()
        )
      : undefined;
    const defWarehouse =
      matchedWarehouse || registries.destinationWarehouses[0];
    const defDestPort =
      registries.destinationPorts.find(
        (dp) => dp.id === defWarehouse?.defaultDestinationPortId
      ) || registries.destinationPorts[0];
    const defModal: TransportModalType = defOrigin?.defaultModal || 'Marítimo';
    setOriginPortId(defOrigin?.id || '');
    setDestWarehouseId(defWarehouse?.id || '');
    setDestPortId(defDestPort?.id || '');
    setModalType(defModal);
    setEquipmentType(
      defModal === 'Aéreo'
        ? 'Aéreo ULD'
        : defModal === 'Rodoviário'
        ? 'Carreta Baú'
        : "40' High Cube"
    );
    setVejaRefManuallyEdited(false);
    setVejaReference(
      generateNextVejaReference(defOrigin, defModal, defWarehouse, shipments)
    );
    setFreightBooking('');
    setFreightForwarder('');
    setCarrierName('');
    setEquipmentCount(1);
    setCreateModalOpen(true);
  };

  const handleModalTypeChange = (nextModal: TransportModalType) => {
    setModalType(nextModal);
    setEquipmentType(
      nextModal === 'Aéreo'
        ? 'Aéreo ULD'
        : nextModal === 'Rodoviário'
        ? 'Carreta Baú'
        : "40' High Cube"
    );
    if (nextModal === 'Rodoviário') {
      setFreightForwarder('');
    } else {
      setCarrierName('');
    }
    syncVejaReference(originPortId, nextModal, destWarehouseId);
  };

  const handleOriginChange = (nextOriginId: string) => {
    setOriginPortId(nextOriginId);
    const port = registries.originPorts.find((p) => p.id === nextOriginId);
    const nextModal = port ? port.defaultModal : modalType;
    if (port) {
      setModalType(nextModal);
      setEquipmentType(
        nextModal === 'Aéreo'
          ? 'Aéreo ULD'
          : nextModal === 'Rodoviário'
          ? 'Carreta Baú'
          : "40' High Cube"
      );
      if (nextModal === 'Rodoviário') {
        setFreightForwarder('');
      } else {
        setCarrierName('');
      }
    }
    syncVejaReference(nextOriginId, nextModal, destWarehouseId);
  };

  const handleWarehouseChange = (nextWarehouseId: string) => {
    setDestWarehouseId(nextWarehouseId);
    const wh = registries.destinationWarehouses.find(
      (w) => w.id === nextWarehouseId
    );
    if (wh?.defaultDestinationPortId) {
      setDestPortId(wh.defaultDestinationPortId);
    }
    syncVejaReference(originPortId, modalType, nextWarehouseId);
  };

  const handleCreateShipment = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedEntries.length === 0 || !vejaReference.trim()) return;

    const created = createShipment({
      vejaReference: vejaReference.trim(),
      modalType,
      freightBooking: freightBooking.trim() || undefined,
      originCode: selectedOriginPort?.code || 'BR/SUL-M',
      originName: selectedOriginPort?.city || 'Porto Sul Atlântico',
      destinationPortCode: selectedDestPort?.code,
      destinationPortName: selectedDestPort?.name,
      destinationFacility:
        selectedDestWarehouse?.facility || 'CLOG',
      destinationCity: selectedDestWarehouse?.city || 'Le Havre, França',
      destinationWarehouseAddress: selectedDestWarehouse?.address,
      freightForwarder:
        modalType === 'Rodoviário' ? '' : freightForwarder.trim(),
      carrierName:
        modalType === 'Rodoviário' ? carrierName.trim() || undefined : undefined,
      equipmentType,
      equipmentCount,
      allocations: selectedEntries.map((entry) => ({
        poId: entry.order.id,
        skuId: entry.sku.id,
        allocatedPairs: entry.selectedPairs,
        notes:
          entry.selectedPairs < entry.remaining
            ? `Alocação parcial de ${entry.selectedPairs} pares (saldo livre: ${
                entry.remaining - entry.selectedPairs
              })`
            : undefined,
      })),
    });

    setSelectedQtyMap({});
    setCreateModalOpen(false);
    if (created) {
      onShipmentCreated(created.id);
    }
  };

  const handleAppendToExisting = (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetShipmentId || selectedEntries.length === 0) return;

    allocateSkusToExistingShipment(
      targetShipmentId,
      selectedEntries.map((entry) => ({
        poId: entry.order.id,
        skuId: entry.sku.id,
        allocatedPairs: entry.selectedPairs,
        notes:
          entry.selectedPairs < entry.remaining
            ? `Alocação parcial de ${entry.selectedPairs} pares`
            : undefined,
      }))
    );

    const destId = targetShipmentId;
    setSelectedQtyMap({});
    setAppendModalOpen(false);
    onShipmentCreated(destId);
  };

  const totalAvailablePairs = poolGroups.reduce(
    (s, g) => s + g.totalRemainingPairs,
    0
  );
  const totalAvailableAmount = poolGroups.reduce(
    (s, g) => s + g.totalRemainingAmount,
    0
  );
  const totalAvailableCubage = poolGroups.reduce(
    (s, g) => s + g.totalRemainingCubage,
    0
  );

  return (
    <div className="space-y-4">
      {canManageShipments && (
        <ConsolidationRequestsPanel
          compactMode
          onOpenFullQueue={onOpenConsolidationQueue}
        />
      )}

      {/* Header + Filters */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-3 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Saldo a Embarcar — Pedidos e Saldos Parciais Sem Booking
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Exibe somente pedidos e SKUs ainda não associados a embarques, incluindo saldos parciais liberados
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs font-mono tabular-nums">
            {!canManageShipments && (
              <span className="font-sans text-xs text-slate-500 px-2.5 py-1.5 rounded-lg bg-slate-100">
                Modo Leitura ({currentUser.name})
              </span>
            )}
            <div>
              <div className="text-slate-500 font-sans">Saldo Disponível</div>
              <div className="text-base font-semibold text-blue-700">
                {totalAvailablePairs.toLocaleString('pt-BR')} pares
              </div>
            </div>
            <div>
              <div className="text-slate-500 font-sans">Valor do Saldo</div>
              <div className="text-base font-semibold text-slate-900">
                {formatCurrency(totalAvailableAmount, 'BRL')}
              </div>
            </div>
            <div>
              <div className="text-slate-500 font-sans">Cubagem Estimada</div>
              <div className="text-base font-semibold text-slate-900">
                {totalAvailableCubage.toFixed(1)} m³
              </div>
            </div>
          </div>
        </div>

        {/* Destinos em Botões para facilitar criação de embarque */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 uppercase tracking-wide">
              <MapPin className="w-3.5 h-3.5 text-blue-600" />
              <span>Filtrar por Destino</span>
            </span>
            {destinationFilter !== 'ALL' && (
              <button
                type="button"
                onClick={() => setDestinationFilter('ALL')}
                className="text-xs font-medium text-blue-600 hover:text-blue-700"
              >
                Ver todos os destinos
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setDestinationFilter('ALL')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                destinationFilter === 'ALL'
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              Todos Destinos
            </button>
            {destinationOptions.map((dest) => {
              const active = destinationFilter === dest;
              return (
                <button
                  key={dest}
                  type="button"
                  onClick={() =>
                    setDestinationFilter((prev) =>
                      prev === dest ? 'ALL' : dest
                    )
                  }
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    active
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {dest}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar pedido, DROP, SKU ou cliente..."
              className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg"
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

          {/* Filtro por período de Ex-Factory */}
          <div className="flex flex-wrap items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1 text-xs">
            <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span className="text-slate-600 font-medium">Ex-Factory:</span>
            <input
              type="date"
              value={xfDateFrom}
              onChange={(e) => setXfDateFrom(e.target.value)}
              title="Ex-Factory De"
              className="px-1.5 py-0.5 text-xs font-mono border border-slate-200 rounded bg-white text-slate-800"
            />
            <span className="text-slate-400">até</span>
            <input
              type="date"
              value={xfDateTo}
              onChange={(e) => setXfDateTo(e.target.value)}
              title="Ex-Factory Até"
              className="px-1.5 py-0.5 text-xs font-mono border border-slate-200 rounded bg-white text-slate-800"
            />
            {(xfDateFrom || xfDateTo) && (
              <button
                type="button"
                onClick={() => {
                  setXfDateFrom('');
                  setXfDateTo('');
                }}
                title="Limpar período Ex-Factory"
                className="p-0.5 text-slate-400 hover:text-slate-800"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer ml-auto">
            <input
              type="checkbox"
              checked={onlyTechApproved}
              onChange={(e) => setOnlyTechApproved(e.target.checked)}
              className="rounded border-slate-300 text-blue-600"
            />
            <span>Só Revisão Liberada</span>
          </label>
        </div>
      </div>

      {/* Selection Action Bar */}
      {canManageShipments && selectedEntries.length > 0 && (
        <div className="bg-slate-900 text-white rounded-lg px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-sm font-semibold tabular-nums">
              {selectedEntries.length} SKU(s) ·{' '}
              {totalSelectedPairs.toLocaleString('pt-BR')} pares selecionados ·{' '}
              {totalSelectedCubage.toFixed(1)} m³
            </div>
            <div className="text-xs text-slate-300">
              Fábricas: {selectedVendors.join(' + ')}
              {selectedVendors.length > 1 ? ' (Multi-Fabricante)' : ''}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {openShipments.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setTargetShipmentId(openShipments[0].id);
                  setAppendModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-600 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                <span>Adicionar a Booking</span>
              </button>
            )}
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 whitespace-nowrap"
            >
              <Anchor className="w-3.5 h-3.5" />
              <span>Criar Novo Embarque</span>
            </button>
          </div>
        </div>
      )}

      {/* Unallocated Pool Table Grouped by PO (DROP as 1st info column, all columns sortable, default sort PO) */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full text-left border-collapse min-w-[1160px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-3 px-3 w-10">Sel.</th>
                {(
                  [
                    { key: 'drop', label: 'DROP', align: 'left' },
                    { key: 'poNumber', label: 'Nº PEDIDO', align: 'left' },
                    { key: 'vendor', label: 'FÁBRICA', align: 'left' },
                    {
                      key: 'destination',
                      label: 'DESTINO · SEGMENTO · CLIENTE',
                      align: 'left',
                    },
                    { key: 'xfDate', label: 'EX-FACTORY (1º / LAST)', align: 'left' },
                    { key: 'reviewStatus', label: 'REVISÃO', align: 'left' },
                    {
                      key: 'totalOrderPairs',
                      label: 'PEDIDO / ALOC.',
                      align: 'right',
                    },
                    {
                      key: 'remainingPairs',
                      label: 'SALDO LIVRE',
                      align: 'right',
                    },
                    {
                      key: 'remainingAmount',
                      label: 'VALOR / M³',
                      align: 'right',
                    },
                    { key: 'skuCount', label: 'SKUs', align: 'right' },
                  ] as const
                ).map((col) => {
                  const isActive = sortKey === col.key;
                  return (
                    <th
                      key={col.key}
                      className={`py-3 px-3 select-none ${
                        col.align === 'right' ? 'text-right' : 'text-left'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSort(col.key)}
                        className={`inline-flex items-center gap-1 hover:text-slate-900 transition-colors ${
                          col.align === 'right' ? 'flex-row-reverse' : ''
                        } ${isActive ? 'text-blue-700 font-semibold' : ''}`}
                      >
                        <span>{col.label}</span>
                        {isActive ? (
                          sortDir === 'asc' ? (
                            <ArrowUp className="w-3 h-3 shrink-0" />
                          ) : (
                            <ArrowDown className="w-3 h-3 shrink-0" />
                          )
                        ) : (
                          <ArrowUpDown className="w-3 h-3 shrink-0 opacity-40" />
                        )}
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {paginatedPoolGroups.length === 0 ? (
                <tr>
                  <td
                    colSpan={11}
                    className="py-12 text-center text-sm text-slate-500"
                  >
                    Todos os pedidos filtrados já estão 100% alocados em embarques ou não correspondem ao período Ex-Factory.
                  </td>
                </tr>
              ) : (
                paginatedPoolGroups.map((group) => {
                  const { order } = group;
                  const isExpanded = Boolean(expandedPoIds[order.id]);
                  const allSelected = group.skus.every(
                    (e) => selectedQtyMap[e.sku.id] !== undefined
                  );
                  const someSelected = group.skus.some(
                    (e) => selectedQtyMap[e.sku.id] !== undefined
                  );
                  const isPartialOrder = group.totalAllocatedPairs > 0;

                  return (
                    <React.Fragment key={order.id}>
                      {/* PO Summary Row */}
                      <tr
                        className={`transition-colors ${
                          someSelected
                            ? 'bg-blue-50/40'
                            : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-3.5 px-3">
                          {canManageShipments ? (
                            <input
                              type="checkbox"
                              checked={allSelected}
                              onChange={() => toggleOrderSelection(group)}
                              className="rounded border-slate-300 text-blue-600"
                            />
                          ) : (
                            <span className="text-xs text-slate-300">—</span>
                          )}
                        </td>
                        <td className="py-3.5 px-3">
                          <div className="font-mono font-semibold text-slate-900">
                            {order.seasonDrop}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            {order.productionSeason}
                          </div>
                        </td>
                        <td className="py-3.5 px-3">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-slate-900">
                              {order.poNumber}
                            </span>
                            {isPartialOrder && (
                              <span className="text-[11px] font-medium text-amber-700">
                                Saldo Parcial
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-3">
                          <span className="font-semibold text-slate-800">
                            {order.vendor}
                          </span>
                        </td>
                        <td className="py-3.5 px-3">
                          <div className="font-medium text-slate-900">
                            {order.destinationHub} ·{' '}
                            <span className="font-mono text-xs text-slate-600">
                              {order.segment}
                            </span>
                          </div>
                          <div className="text-xs text-slate-500">
                            {order.country} · {order.customer}
                          </div>
                        </td>
                        <td className="py-3.5 px-3 font-mono tabular-nums text-xs">
                          <div className="text-slate-600">
                            1º: {formatDateBR(group.firstXf)}
                          </div>
                          <div
                            className={`font-semibold ${
                              group.isDelayed ? 'text-red-600' : 'text-slate-900'
                            }`}
                          >
                            Last: {formatDateBR(group.lastXf)}
                          </div>
                        </td>
                        <td className="py-3.5 px-3">
                          <TechReviewBadge status={order.reviewStatus} />
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono tabular-nums text-xs">
                          <div className="text-slate-900">
                            {group.totalOrderPairs.toLocaleString('pt-BR')}p
                          </div>
                          <div className="text-slate-500">
                            {group.totalAllocatedPairs > 0
                              ? `${group.totalAllocatedPairs.toLocaleString('pt-BR')}p emb.`
                              : '0 aloc.'}
                          </div>
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono tabular-nums">
                          <div className="font-semibold text-blue-700">
                            {group.totalRemainingPairs.toLocaleString('pt-BR')}p
                          </div>
                          <div className="text-xs text-slate-500">
                            {group.skus.length} SKU(s) livre(s)
                          </div>
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono tabular-nums text-xs">
                          <div className="font-medium text-slate-900">
                            {formatCurrency(
                              group.totalRemainingAmount,
                              order.currency
                            )}
                          </div>
                          <div className="text-slate-500">
                            {group.totalRemainingCubage.toFixed(1)} m³
                          </div>
                        </td>
                        <td className="py-3.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => toggleExpandPo(order.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                          >
                            {isExpanded ? (
                              <ChevronDown className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5" />
                            )}
                            <span>Ver SKUs ({group.skus.length})</span>
                          </button>
                        </td>
                      </tr>

                      {/* Nested Unallocated SKUs of this PO */}
                      {isExpanded && (
                        <tr className="bg-slate-50/70">
                          <td colSpan={11} className="px-6 py-3">
                            <div className="border border-slate-200 rounded-lg bg-white overflow-hidden">
                              <table className="w-full text-left border-collapse text-xs">
                                <thead>
                                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-medium">
                                    <th className="py-2 px-3 w-10">Sel.</th>
                                    <th className="py-2 px-3">Item · SKU</th>
                                    <th className="py-2 px-3">
                                      Modelo · Material · Cor
                                    </th>
                                    <th className="py-2 px-3">Last XF</th>
                                    <th className="py-2 px-3 text-right">
                                      Total / Alocado
                                    </th>
                                    <th className="py-2 px-3 text-right">
                                      Saldo Livre
                                    </th>
                                    <th className="py-2 px-3 text-right">
                                      Valor / m³
                                    </th>
                                    <th className="py-2 px-3 text-right w-44">
                                      Qtd a Embarcar
                                    </th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200">
                                  {group.skus.map((entry) => {
                                    const { sku, allocated, remaining } = entry;
                                    const isSkuSelected =
                                      selectedQtyMap[sku.id] !== undefined;
                                    const qtyValue = isSkuSelected
                                      ? selectedQtyMap[sku.id]
                                      : remaining;
                                    const ratio =
                                      sku.pairs > 0 ? remaining / sku.pairs : 0;
                                    const skuDelay = diffDays(
                                      sku.plannedXfDate,
                                      sku.lastXfDate
                                    );

                                    return (
                                      <tr
                                        key={sku.id}
                                        className={
                                          isSkuSelected
                                            ? 'bg-blue-50/40'
                                            : 'hover:bg-slate-50'
                                        }
                                      >
                                        <td className="py-2.5 px-3">
                                          {canManageShipments ? (
                                            <input
                                              type="checkbox"
                                              checked={isSkuSelected}
                                              onChange={() =>
                                                toggleSkuSelection(
                                                  sku.id,
                                                  remaining
                                                )
                                              }
                                              className="rounded border-slate-300 text-blue-600"
                                            />
                                          ) : (
                                            <span className="text-slate-300">
                                              —
                                            </span>
                                          )}
                                        </td>
                                        <td className="py-2.5 px-3 font-mono">
                                          <div className="font-semibold text-slate-900">
                                            {sku.materialCode}
                                          </div>
                                          <div className="text-slate-500">
                                            Item {sku.itemNumber} ·{' '}
                                            {sku.department}
                                          </div>
                                        </td>
                                        <td className="py-2.5 px-3">
                                          <div className="font-medium text-slate-900">
                                            {sku.model}
                                          </div>
                                          <div className="text-slate-500">
                                            {sku.fabric} · {sku.color}
                                          </div>
                                        </td>
                                        <td className="py-2.5 px-3 font-mono tabular-nums">
                                          <span
                                            className={`font-semibold ${
                                              skuDelay > 0
                                                ? 'text-red-600'
                                                : 'text-slate-900'
                                            }`}
                                          >
                                            {formatDateBR(sku.lastXfDate)}
                                          </span>
                                          <div className="text-slate-500 font-sans">
                                            {sku.confirmationReason}
                                          </div>
                                        </td>
                                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                                          <div>
                                            {sku.pairs.toLocaleString('pt-BR')}p
                                          </div>
                                          <div>
                                            {allocated > 0
                                              ? `${allocated.toLocaleString('pt-BR')}p alocado`
                                              : '0 alocado'}
                                          </div>
                                        </td>
                                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-blue-700">
                                          {remaining.toLocaleString('pt-BR')}p
                                        </td>
                                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                                          <div>
                                            {formatCurrency(
                                              sku.amount * ratio,
                                              order.currency
                                            )}
                                          </div>
                                          <div className="text-slate-500">
                                            {(sku.cubageM3 * ratio).toFixed(1)}{' '}
                                            m³
                                          </div>
                                        </td>
                                        <td className="py-2.5 px-3 text-right">
                                          {!canManageShipments ? (
                                            <span className="text-xs text-slate-400">
                                              Somente leitura
                                            </span>
                                          ) : isSkuSelected ? (
                                            <div className="inline-flex items-center gap-1.5">
                                              <input
                                                type="number"
                                                min={1}
                                                max={remaining}
                                                value={qtyValue}
                                                onChange={(e) =>
                                                  updateSelectedQty(
                                                    sku.id,
                                                    Number(e.target.value),
                                                    remaining
                                                  )
                                                }
                                                className="w-20 px-2 py-1 text-right text-xs font-mono border border-blue-400 rounded bg-white"
                                              />
                                              <span className="text-slate-500 font-mono">
                                                / {remaining}
                                              </span>
                                            </div>
                                          ) : (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                toggleSkuSelection(
                                                  sku.id,
                                                  remaining
                                                )
                                              }
                                              className="px-2.5 py-1 rounded border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100"
                                            >
                                              Selecionar
                                            </button>
                                          )}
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
                })
              )}
            </tbody>
          </table>
        </div>

        {poolGroups.length > PAGE_SIZE && (
          <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
            <div className="font-mono tabular-nums">
              Mostrando{' '}
              <span className="font-semibold text-slate-900">
                {(safePage - 1) * PAGE_SIZE + 1}–
                {Math.min(safePage * PAGE_SIZE, poolGroups.length)}
              </span>{' '}
              de{' '}
              <span className="font-semibold text-slate-900">
                {poolGroups.length}
              </span>{' '}
              pedidos com saldo livre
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

      {/* Create New Shipment Modal */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setCreateModalOpen(false)}
          />
          <div className="relative z-10 bg-white border border-slate-200 rounded-lg max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Criar Novo Embarque Internacional
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {selectedEntries.length} SKU(s) ·{' '}
                  {totalSelectedPairs.toLocaleString('pt-BR')} pares ·{' '}
                  {totalSelectedCubage.toFixed(1)} m³ · Fábricas:{' '}
                  {selectedVendors.join(' + ')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleCreateShipment}
              className="flex-1 overflow-y-auto p-6 space-y-5"
            >
              {/* 1. Modal + Local de Origem + Local de Destino */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Modal *
                  </label>
                  <select
                    value={modalType}
                    onChange={(e) =>
                      handleModalTypeChange(
                        e.target.value as TransportModalType
                      )
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-medium text-slate-900"
                  >
                    <option value="Marítimo">Marítimo (M)</option>
                    <option value="Aéreo">Aéreo (A)</option>
                    <option value="Rodoviário">Rodoviário (R)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Local de Origem *
                  </label>
                  <select
                    value={originPortId}
                    onChange={(e) => handleOriginChange(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {registries.originPorts.map((port) => (
                      <option key={port.id} value={port.id}>
                        [{port.regionPrefix}] {port.code} — {port.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    CD de Destino (Armazém) *
                  </label>
                  <select
                    value={destWarehouseId}
                    onChange={(e) => handleWarehouseChange(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {registries.destinationWarehouses.map((wh) => (
                      <option key={wh.id} value={wh.id}>
                        [{wh.refCode}] {wh.facility} ({wh.city})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 1b. Porto de Destino + Preview de Endereço do CD */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Porto / Aeroporto de Destino
                  </label>
                  <select
                    value={destPortId}
                    onChange={(e) => setDestPortId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">Selecionar porto</option>
                    {registries.destinationPorts.map((dp) => (
                      <option key={dp.id} value={dp.id}>
                        {dp.code} — {dp.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs">
                  <div className="text-[11px] font-medium text-slate-500">
                    Endereço do CD de Destino ({selectedDestWarehouse?.facility || 'CD'})
                  </div>
                  <div className="text-slate-800 mt-0.5 leading-snug">
                    {selectedDestWarehouse?.address ||
                      'Endereço não cadastrado em Ajustes → CDs de Destino.'}
                  </div>
                </div>
              </div>

              {/* 2. Veja Reference (Obrigatória) + Freight Booking (Opcional) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-800">
                      Veja Reference *
                    </label>
                    {vejaRefManuallyEdited && (
                      <button
                        type="button"
                        onClick={() => {
                          setVejaRefManuallyEdited(false);
                          syncVejaReference(
                            originPortId,
                            modalType,
                            destWarehouseId,
                            true
                          );
                        }}
                        className="text-[11px] font-medium text-blue-600 hover:text-blue-700"
                      >
                        Gerar Padrão
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    required
                    value={vejaReference}
                    onChange={(e) => {
                      setVejaReference(e.target.value.toUpperCase());
                      setVejaRefManuallyEdited(true);
                    }}
                    placeholder="Ex: SM CLO-1"
                    className="w-full px-3 py-2 text-sm font-mono font-semibold border border-blue-400 rounded-lg bg-blue-50/30 text-slate-900"
                  />
                  <div className="text-[11px] text-slate-500 mt-1 font-mono">
                    Padrão: {selectedOriginPort?.regionPrefix || 'S'}
                    {modalType === 'Aéreo'
                      ? 'A'
                      : modalType === 'Rodoviário'
                      ? 'R'
                      : 'M'}{' '}
                    {selectedDestWarehouse?.refCode || 'CLO'}-seq
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Freight Booking SAP (Opcional)
                  </label>
                  <input
                    type="text"
                    value={freightBooking}
                    onChange={(e) => setFreightBooking(e.target.value)}
                    placeholder="Nº doc. S/4HANA (opcional)"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {/* 3. Agente de Cargas (Marítimo/Aéreo) ou Transportador (Rodoviário) + Equipamento + Quantidade */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {modalType === 'Rodoviário' ? (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Transportador
                    </label>
                    <select
                      value={carrierName}
                      onChange={(e) => setCarrierName(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">
                        Sem transportador (Em Cotação)
                      </option>
                      {registries.carriers.map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Agente de Cargas
                    </label>
                    <select
                      value={freightForwarder}
                      onChange={(e) => setFreightForwarder(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">
                        Sem agente definido (Em Cotação)
                      </option>
                      {registries.forwarders.map((fwd) => (
                        <option key={fwd.id} value={fwd.name}>
                          {fwd.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Equipamento *
                  </label>
                  <select
                    value={equipmentType}
                    onChange={(e) =>
                      setEquipmentType(e.target.value as EquipmentType)
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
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
                    Quantidade de Equipamento *
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    required
                    value={equipmentCount}
                    onChange={(e) =>
                      setEquipmentCount(Math.max(1, Number(e.target.value)))
                    }
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700"
                >
                  <Ship className="w-3.5 h-3.5" />
                  <span>Confirmar Embarque</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Append to Existing Shipment Modal */}
      {appendModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setAppendModalOpen(false)}
          />
          <div className="relative z-10 bg-white border border-slate-200 rounded-lg max-w-lg w-full overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                Adicionar a Booking Existente
              </h2>
              <button
                type="button"
                onClick={() => setAppendModalOpen(false)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAppendToExisting} className="p-6 space-y-4">
              <p className="text-xs text-slate-600">
                Alocando {selectedEntries.length} SKU(s) (
                {totalSelectedPairs.toLocaleString('pt-BR')} pares):
              </p>
              <select
                value={targetShipmentId}
                onChange={(e) => setTargetShipmentId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {openShipments.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.vejaReference}
                    {s.freightBooking ? ` · FB SAP ${s.freightBooking}` : ''}
                    {s.carrierBooking ? ` · Bk ${s.carrierBooking}` : ' · Planejado'} (
                    {s.modalType}) — Deadline {formatDateBR(s.cargoDeadline)}
                  </option>
                ))}
              </select>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAppendModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Alocar no Booking</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
