import {
  DestinationWarehouse,
  FreightQuote,
  OriginPort,
  PurchaseOrder,
  PurchaseOrderSku,
  Shipment,
  TransportModalType,
} from '../types/planning';

export function formatDateBR(isoDate?: string): string {
  if (!isoDate) return '—';
  const clean = isoDate.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatDateTimeBR(isoDateTime?: string): string {
  if (!isoDateTime) return '—';
  const date = new Date(isoDateTime);
  if (Number.isNaN(date.getTime())) return isoDateTime;
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatCurrency(
  amount: number,
  currency: 'BRL' | 'USD' | 'EUR' = 'BRL'
): string {
  const locale =
    currency === 'BRL' ? 'pt-BR' : currency === 'EUR' ? 'de-DE' : 'en-US';
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatPairs(pairs: number): string {
  return `${new Intl.NumberFormat('pt-BR').format(pairs)} pares`;
}

export function diffDays(dateStrA?: string, dateStrB?: string): number {
  if (!dateStrA || !dateStrB) return 0;
  const a = new Date(dateStrA.slice(0, 10) + 'T00:00:00');
  const b = new Date(dateStrB.slice(0, 10) + 'T00:00:00');
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return 0;
  return Math.round((b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24));
}

export function generateNextVejaReference(
  originPort?: OriginPort,
  modalType: TransportModalType = 'Marítimo',
  destWarehouse?: Pick<DestinationWarehouse, 'refCode'>,
  shipments: Shipment[] = []
): string {
  const regionChar = originPort?.regionPrefix || 'S';
  const modalChar =
    modalType === 'Aéreo' ? 'A' : modalType === 'Rodoviário' ? 'R' : 'M';
  const destCode = (destWarehouse?.refCode || 'CLO').toUpperCase().slice(0, 4);
  const prefix = `${regionChar}${modalChar} ${destCode}`;

  let maxSeq = 0;
  shipments.forEach((s) => {
    const ref = (s.vejaReference || '').trim().toUpperCase();
    if (ref.startsWith(`${prefix}-`)) {
      const rest = ref.slice(prefix.length + 1);
      const match = rest.match(/^(\d+)/);
      if (match) {
        const num = parseInt(match[1], 10);
        if (!Number.isNaN(num) && num > maxSeq) {
          maxSeq = num;
        }
      }
    }
  });

  return `${prefix}-${maxSeq + 1}`;
}

export function getOrderAggregates(order: PurchaseOrder) {
  const totalPairs = order.skus.reduce((s, sku) => s + sku.pairs, 0);
  const totalAmount = order.skus.reduce((s, sku) => s + sku.amount, 0);
  const totalCubage = order.skus.reduce((s, sku) => s + sku.cubageM3, 0);

  const firstXfDates = order.skus.map((s) => s.firstXfDate).sort();
  const lastXfDates = order.skus.map((s) => s.lastXfDate).sort();

  const firstXf = firstXfDates[0] || '';
  const lastXf = lastXfDates[lastXfDates.length - 1] || '';

  const maxDelayDays = order.skus.reduce((max, sku) => {
    const d = Math.max(0, diffDays(sku.plannedXfDate, sku.lastXfDate));
    return Math.max(max, d);
  }, 0);

  return {
    totalPairs,
    totalAmount,
    totalCubage,
    firstXf,
    lastXf,
    maxDelayDays,
    isDelayed: maxDelayDays > 0,
  };
}

export interface AllocationMaps {
  skuAllocatedMap: Map<string, number>;
  poAllocatedMap: Map<string, number>;
  poLinkedShipmentsMap: Map<
    string,
    { shipment: Shipment; pairs: number; allocations: Shipment['allocations'] }[]
  >;
  skuShipmentsMap: Map<string, Shipment[]>;
}

export function buildAllocationMaps(shipments: Shipment[]): AllocationMaps {
  const skuAllocatedMap = new Map<string, number>();
  const poAllocatedMap = new Map<string, number>();
  const poLinkedShipmentsMap = new Map<
    string,
    { shipment: Shipment; pairs: number; allocations: Shipment['allocations'] }[]
  >();
  const skuShipmentsMap = new Map<string, Shipment[]>();

  shipments.forEach((shipment) => {
    const byPoInShipment = new Map<
      string,
      { pairs: number; allocations: Shipment['allocations'] }
    >();

    shipment.allocations.forEach((a) => {
      skuAllocatedMap.set(
        a.skuId,
        (skuAllocatedMap.get(a.skuId) || 0) + a.allocatedPairs
      );
      poAllocatedMap.set(
        a.poId,
        (poAllocatedMap.get(a.poId) || 0) + a.allocatedPairs
      );

      const existingSkuSh = skuShipmentsMap.get(a.skuId);
      if (existingSkuSh) {
        if (!existingSkuSh.includes(shipment)) existingSkuSh.push(shipment);
      } else {
        skuShipmentsMap.set(a.skuId, [shipment]);
      }

      const poEntry = byPoInShipment.get(a.poId);
      if (poEntry) {
        poEntry.pairs += a.allocatedPairs;
        poEntry.allocations.push(a);
      } else {
        byPoInShipment.set(a.poId, {
          pairs: a.allocatedPairs,
          allocations: [a],
        });
      }
    });

    byPoInShipment.forEach((info, poId) => {
      const list = poLinkedShipmentsMap.get(poId) || [];
      list.push({ shipment, pairs: info.pairs, allocations: info.allocations });
      poLinkedShipmentsMap.set(poId, list);
    });
  });

  return {
    skuAllocatedMap,
    poAllocatedMap,
    poLinkedShipmentsMap,
    skuShipmentsMap,
  };
}

export function getAllocatedPairsForSku(
  shipments: Shipment[],
  skuId: string
): number {
  return shipments.reduce((total, shipment) => {
    const sum = shipment.allocations
      .filter((a) => a.skuId === skuId)
      .reduce((s, a) => s + a.allocatedPairs, 0);
    return total + sum;
  }, 0);
}

export function getAllocatedPairsForOrder(
  shipments: Shipment[],
  poId: string
): number {
  return shipments.reduce((total, shipment) => {
    const sum = shipment.allocations
      .filter((a) => a.poId === poId)
      .reduce((s, a) => s + a.allocatedPairs, 0);
    return total + sum;
  }, 0);
}

export function getOrderLinkedShipments(shipments: Shipment[], poId: string) {
  return shipments
    .map((s) => {
      const allocs = s.allocations.filter((a) => a.poId === poId);
      if (allocs.length === 0) return null;
      const pairs = allocs.reduce((sum, a) => sum + a.allocatedPairs, 0);
      return { shipment: s, pairs, allocations: allocs };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);
}

export function hasSkuShipmentConflict(
  sku: PurchaseOrderSku,
  shipment: Shipment
): { hasConflict: boolean; daysPastDeadline: number } {
  if (
    !shipment.cargoDeadline ||
    shipment.status === 'Em Trânsito' ||
    shipment.status === 'No Destino' ||
    shipment.status === 'Entregue no CD'
  ) {
    return { hasConflict: false, daysPastDeadline: 0 };
  }
  const delta = diffDays(shipment.cargoDeadline, sku.lastXfDate);
  return {
    hasConflict: delta > 0,
    daysPastDeadline: Math.max(0, delta),
  };
}

export function getShipmentMetrics(
  shipment: Shipment,
  orders: PurchaseOrder[],
  orderMap?: Map<string, PurchaseOrder>
) {
  let totalPairs = 0;
  let totalValue = 0;
  let totalCubage = 0;
  const vendorSet = new Set<string>();
  let hasConflict = false;

  const lookup =
    orderMap || new Map<string, PurchaseOrder>(orders.map((o) => [o.id, o]));

  shipment.allocations.forEach((alloc) => {
    const order = lookup.get(alloc.poId);
    const sku = order?.skus.find((s) => s.id === alloc.skuId);
    if (!order || !sku) return;

    vendorSet.add(order.vendor);
    totalPairs += alloc.allocatedPairs;

    const ratio = sku.pairs > 0 ? alloc.allocatedPairs / sku.pairs : 0;
    totalValue += sku.amount * ratio;
    totalCubage += sku.cubageM3 * ratio;

    if (hasSkuShipmentConflict(sku, shipment).hasConflict) {
      hasConflict = true;
    }
  });

  const equipmentLabel = `${shipment.equipmentCount} × ${shipment.equipmentType}`;
  return {
    totalPairs,
    totalValue,
    totalCubage,
    vendors: Array.from(vendorSet),
    equipmentLabel,
    hasConflict,
  };
}

export function calculateQuoteTotals(quote?: FreightQuote) {
  if (!quote) {
    return {
      totalOriginal: 0,
      totalUsd: 0,
      intlFreightUsd: 0,
    };
  }
  const totalUsd = Math.max(0, quote.oceanOrAirFreight || 0);
  return {
    totalOriginal: totalUsd,
    totalUsd,
    intlFreightUsd: totalUsd,
  };
}

export function exportToCsv(
  filename: string,
  headers: string[],
  rows: (string | number)[][]
) {
  const escape = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(';') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent =
    '\uFEFF' +
    [headers.map(escape).join(';'), ...rows.map((r) => r.map(escape).join(';'))].join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export interface VolumeBreakdown {
  totalPairs: number;
  reviewedPairs: number;
  pendingReviewPairs: number;
  deliveredPairs: number;
  shippedPairs: number;
  instructedPairs: number;
  allocatedPendingInstructionPairs: number;
  unallocatedPairs: number;
  withoutInstructionPairs: number;
}

export function getVolumeBreakdown(
  orders: PurchaseOrder[],
  shipments: Shipment[]
): VolumeBreakdown {
  let totalPairs = 0;
  let reviewedPairs = 0;

  orders.forEach((order) => {
    const orderPairs = order.skus.reduce((s, sku) => s + sku.pairs, 0);
    totalPairs += orderPairs;
    if (order.reviewStatus === 'Liberada') {
      reviewedPairs += orderPairs;
    }
  });

  let deliveredPairs = 0;
  let shippedPairs = 0;
  let instructedPairs = 0;
  let allocatedPendingInstructionPairs = 0;

  shipments.forEach((s) => {
    const pairs = s.allocations.reduce((sum, a) => sum + a.allocatedPairs, 0);
    if (s.status === 'Entregue no CD') {
      deliveredPairs += pairs;
    } else if (s.status === 'Em Trânsito' || s.status === 'No Destino') {
      shippedPairs += pairs;
    } else if (
      s.status === 'Instrução Enviada' ||
      s.status === 'Booking Confirmado' ||
      s.instructionStatus === 'Enviada'
    ) {
      instructedPairs += pairs;
    } else {
      allocatedPendingInstructionPairs += pairs;
    }
  });

  const allocatedTotal =
    deliveredPairs +
    shippedPairs +
    instructedPairs +
    allocatedPendingInstructionPairs;
  const unallocatedPairs = Math.max(0, totalPairs - allocatedTotal);
  const withoutInstructionPairs =
    unallocatedPairs + allocatedPendingInstructionPairs;

  return {
    totalPairs,
    reviewedPairs,
    pendingReviewPairs: Math.max(0, totalPairs - reviewedPairs),
    deliveredPairs,
    shippedPairs,
    instructedPairs,
    allocatedPendingInstructionPairs,
    unallocatedPairs,
    withoutInstructionPairs,
  };
}

export interface TwoWeekReadyAlert {
  order: PurchaseOrder;
  totalOrderPairs: number;
  pairsWithoutInstruction: number;
  freePairs: number;
  bookedWithoutInstrPairs: number;
  isPartial: boolean;
  earliestReadyXf: string;
  daysUntilReady: number;
  linkedPendingBookings: { shipmentId: string; freightBooking: string }[];
  affectedSkus: {
    sku: PurchaseOrderSku;
    freePairs: number;
    bookedWithoutInstrPairs: number;
    daysUntilReady: number;
  }[];
}

export function getTwoWeekReadyAlerts(
  orders: PurchaseOrder[],
  shipments: Shipment[],
  referenceDateStr: string = new Date().toISOString().slice(0, 10)
): TwoWeekReadyAlert[] {
  const alerts: TwoWeekReadyAlert[] = [];
  const skuAllocatedMap = new Map<string, number>();
  const skuPendingInstrMap = new Map<
    string,
    { shipmentId: string; label: string; pairs: number }[]
  >();

  shipments.forEach((sh) => {
    const isPendingInstr =
      sh.status === 'Planejado' && sh.instructionStatus === 'Pendente';
    const label = sh.freightBooking || sh.vejaReference;

    sh.allocations.forEach((a) => {
      skuAllocatedMap.set(
        a.skuId,
        (skuAllocatedMap.get(a.skuId) || 0) + a.allocatedPairs
      );
      if (isPendingInstr) {
        const list = skuPendingInstrMap.get(a.skuId) || [];
        list.push({ shipmentId: sh.id, label, pairs: a.allocatedPairs });
        skuPendingInstrMap.set(a.skuId, list);
      }
    });
  });

  orders.forEach((order) => {
    let totalOrderPairs = 0;
    const affectedSkus: TwoWeekReadyAlert['affectedSkus'] = [];
    const pendingBookingMap = new Map<string, string>();

    let totalFree = 0;
    let totalBookedPending = 0;

    order.skus.forEach((sku) => {
      totalOrderPairs += sku.pairs;
      const allocated = skuAllocatedMap.get(sku.id) || 0;
      const freePairs = Math.max(0, sku.pairs - allocated);

      let bookedWithoutInstrPairs = 0;
      const pendingList = skuPendingInstrMap.get(sku.id);
      if (pendingList) {
        pendingList.forEach((item) => {
          bookedWithoutInstrPairs += item.pairs;
          pendingBookingMap.set(item.shipmentId, item.label);
        });
      }

      const skuWithoutInstr = freePairs + bookedWithoutInstrPairs;
      if (skuWithoutInstr <= 0) return;

      const daysUntilReady = diffDays(referenceDateStr, sku.lastXfDate);
      if (daysUntilReady <= 14) {
        affectedSkus.push({
          sku,
          freePairs,
          bookedWithoutInstrPairs,
          daysUntilReady,
        });
        totalFree += freePairs;
        totalBookedPending += bookedWithoutInstrPairs;
      }
    });

    if (affectedSkus.length === 0) return;

    const pairsWithoutInstruction = totalFree + totalBookedPending;
    const sortedDates = affectedSkus.map((a) => a.sku.lastXfDate).sort();
    const earliestReadyXf = sortedDates[0];
    const daysUntilReady = diffDays(referenceDateStr, earliestReadyXf);

    alerts.push({
      order,
      totalOrderPairs,
      pairsWithoutInstruction,
      freePairs: totalFree,
      bookedWithoutInstrPairs: totalBookedPending,
      isPartial: pairsWithoutInstruction < totalOrderPairs,
      earliestReadyXf,
      daysUntilReady,
      linkedPendingBookings: Array.from(pendingBookingMap.entries()).map(
        ([shipmentId, freightBooking]) => ({ shipmentId, freightBooking })
      ),
      affectedSkus,
    });
  });

  return alerts.sort((a, b) => a.daysUntilReady - b.daysUntilReady);
}

