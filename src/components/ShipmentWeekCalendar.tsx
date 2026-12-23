import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  Package,
  Plane,
  Ship,
  Truck,
} from 'lucide-react';
import { Shipment } from '../types/planning';

type WeekEventCategory = 'all' | 'deadline' | 'etd' | 'eta' | 'delivery';

interface WeekEventItem {
  id: string;
  shipment: Shipment;
  category: Exclude<WeekEventCategory, 'all'>;
  categoryLabel: string;
  dateIso: string;
  locationCode: string;
}

interface ShipmentWeekCalendarProps {
  shipments: Shipment[];
  onSelectShipment: (shipmentId: string) => void;
}

const MONTH_PT_SHORT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

const WEEKDAY_PT_SHORT = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

function parseIsoUtc(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function toIsoUtc(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function getMondayUtc(date: Date): Date {
  const day = date.getUTCDay(); // 0=Sun, 1=Mon
  const diff = day === 0 ? -6 : 1 - day;
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + diff)
  );
}

function getIsoWeekNumber(date: Date): number {
  const d = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  );
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

function addDaysUtc(date: Date, days: number): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + days)
  );
}

function formatDayMonth(date: Date): string {
  return `${String(date.getUTCDate()).padStart(2, '0')} ${
    MONTH_PT_SHORT[date.getUTCMonth()]
  }`;
}

export const ShipmentWeekCalendar: React.FC<ShipmentWeekCalendarProps> = ({
  shipments,
  onSelectShipment,
}) => {
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [weekStart, setWeekStart] = useState<Date>(() =>
    getMondayUtc(parseIsoUtc(new Date().toISOString().slice(0, 10)))
  );
  const [categoryFilter, setCategoryFilter] =
    useState<WeekEventCategory>('all');
  const [expanded, setExpanded] = useState(false);

  const weekDays = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const date = addDaysUtc(weekStart, i);
      return {
        iso: toIsoUtc(date),
        weekdayLabel: WEEKDAY_PT_SHORT[i],
        dayNum: date.getUTCDate(),
        isToday: toIsoUtc(date) === todayIso,
      };
    });
  }, [weekStart, todayIso]);

  const weekEnd = weekDays[6] ? parseIsoUtc(weekDays[6].iso) : weekStart;
  const weekNumber = getIsoWeekNumber(weekStart);

  // Build all weekly events from active shipments
  const allWeekEvents = useMemo(() => {
    const startIso = weekDays[0].iso;
    const endIso = weekDays[6].iso;
    const events: WeekEventItem[] = [];

    shipments.forEach((s) => {
      const deadlineIso = s.actualCargoDeadline || s.cargoDeadline;
      if (deadlineIso && deadlineIso >= startIso && deadlineIso <= endIso) {
        events.push({
          id: `${s.id}-deadline-${deadlineIso}`,
          shipment: s,
          category: 'deadline',
          categoryLabel: 'Deadline Draft',
          dateIso: deadlineIso,
          locationCode: s.originCode,
        });
      }

      const etdIso = s.departureActualDate || s.etdDate;
      if (etdIso && etdIso >= startIso && etdIso <= endIso) {
        events.push({
          id: `${s.id}-etd-${etdIso}`,
          shipment: s,
          category: 'etd',
          categoryLabel: 'ETD',
          dateIso: etdIso,
          locationCode: s.originCode,
        });
      }

      const etaIso = s.actualEtaDate || s.etaDate;
      if (etaIso && etaIso >= startIso && etaIso <= endIso) {
        events.push({
          id: `${s.id}-eta-${etaIso}`,
          shipment: s,
          category: 'eta',
          categoryLabel: 'ETA',
          dateIso: etaIso,
          locationCode: s.destinationFacility,
        });
      }

      const deliveryIso = s.arrivalWarehouseDate || s.plannedDeliveryDate;
      if (deliveryIso && deliveryIso >= startIso && deliveryIso <= endIso) {
        events.push({
          id: `${s.id}-del-${deliveryIso}`,
          shipment: s,
          category: 'delivery',
          categoryLabel: 'Entrega CD',
          dateIso: deliveryIso,
          locationCode: s.destinationFacility,
        });
      }
    });

    return events;
  }, [shipments, weekDays]);

  const counts = useMemo(() => {
    return {
      all: allWeekEvents.length,
      deadline: allWeekEvents.filter((e) => e.category === 'deadline').length,
      etd: allWeekEvents.filter((e) => e.category === 'etd').length,
      eta: allWeekEvents.filter((e) => e.category === 'eta').length,
      delivery: allWeekEvents.filter((e) => e.category === 'delivery').length,
    };
  }, [allWeekEvents]);

  const visibleEventsByDay = useMemo(() => {
    const map = new Map<string, WeekEventItem[]>();
    weekDays.forEach((d) => map.set(d.iso, []));
    allWeekEvents.forEach((ev) => {
      if (categoryFilter !== 'all' && ev.category !== categoryFilter) return;
      const list = map.get(ev.dateIso);
      if (list) list.push(ev);
    });
    return map;
  }, [allWeekEvents, categoryFilter, weekDays]);

  const renderModalIcon = (modalType: Shipment['modalType']) => {
    if (modalType === 'Aéreo') {
      return <Plane className="w-3 h-3 text-slate-600 shrink-0" />;
    }
    if (modalType === 'Rodoviário') {
      return <Truck className="w-3 h-3 text-slate-600 shrink-0" />;
    }
    return <Ship className="w-3 h-3 text-slate-600 shrink-0" />;
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      {/* Header Row */}
      <div className="px-4 pt-4 pb-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setWeekStart((prev) => addDaysUtc(prev, -7))}
              title="Semana anterior"
              className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="text-sm font-semibold text-slate-900 tabular-nums">
              Semana {String(weekNumber).padStart(2, '0')} ·{' '}
              {formatDayMonth(weekStart)} - {formatDayMonth(weekEnd)}
            </div>
            <button
              type="button"
              onClick={() => setWeekStart((prev) => addDaysUtc(prev, 7))}
              title="Próxima semana"
              className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setWeekStart(getMondayUtc(parseIsoUtc(todayIso)))}
              className="ml-1 px-2 py-0.5 rounded border border-slate-200 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
            >
              Hoje
            </button>
          </div>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            title={expanded ? 'Recolher agenda' : 'Expandir agenda'}
            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100"
          >
            {expanded ? (
              <Minimize2 className="w-4 h-4" />
            ) : (
              <Maximize2 className="w-4 h-4" />
            )}
          </button>
        </div>

        {/* Category Filter Tabs matching screenshot */}
        <div className="inline-flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-lg">
          {(
            [
              { id: 'all', label: 'Todos', count: counts.all },
              { id: 'deadline', label: 'Deadline Draft', count: counts.deadline },
              { id: 'etd', label: 'Embarques (ETD)', count: counts.etd },
              { id: 'eta', label: 'Chegadas (ETA)', count: counts.eta },
              { id: 'delivery', label: 'Entregas CD', count: counts.delivery },
            ] as const
          ).map((tab) => {
            const active = categoryFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategoryFilter(tab.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold tabular-nums ${
                    active
                      ? 'bg-[#D6F5EA] text-[#0D5C56]'
                      : 'bg-slate-200/80 text-slate-600'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 7-Day Grid */}
      <div className="border-t border-slate-200 overflow-x-auto">
        <div className="grid grid-cols-7 min-w-[700px] divide-x divide-slate-200">
          {weekDays.map((day) => {
            const items = visibleEventsByDay.get(day.iso) || [];
            return (
              <div key={day.iso} className="flex flex-col">
                <div className="px-2 py-2 border-b border-slate-200 bg-slate-50/70 flex items-center justify-center gap-1.5 text-xs">
                  <span
                    className={
                      day.isToday
                        ? 'font-semibold text-[#0D5C56]'
                        : 'font-medium text-slate-600'
                    }
                  >
                    {day.weekdayLabel}
                  </span>
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      day.isToday
                        ? 'px-1.5 py-0.5 rounded bg-[#D6F5EA] text-[#0D5C56] font-semibold'
                        : 'text-slate-500'
                    }`}
                  >
                    {day.dayNum}
                  </span>
                </div>

                <div
                  className={`p-2 space-y-2 overflow-y-auto ${
                    expanded ? 'min-h-[260px] max-h-[360px]' : 'min-h-[150px] max-h-[200px]'
                  }`}
                >
                  {items.length === 0 ? (
                    <div className="h-full min-h-[110px]" />
                  ) : (
                    items.map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => onSelectShipment(ev.shipment.id)}
                        className="w-full text-left p-2 rounded-lg border border-slate-200 bg-slate-50/70 hover:bg-[#D6F5EA]/40 hover:border-[#0D9488]/50 transition-colors space-y-1"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <div className="flex items-center gap-1 min-w-0">
                            {renderModalIcon(ev.shipment.modalType)}
                            <span className="text-[11px] font-mono font-semibold text-slate-900 truncate">
                              {ev.shipment.vejaReference}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-1 text-[10px]">
                          <span className="font-mono text-slate-500 truncate">
                            {ev.locationCode}
                          </span>
                          <span className="font-medium text-[#0D5C56] shrink-0">
                            {ev.categoryLabel}
                          </span>
                        </div>

                        <div className="flex items-center gap-1 text-[10px] font-mono text-slate-500">
                          <Package className="w-3 h-3 shrink-0" />
                          <span>{ev.shipment.equipmentCount}</span>
                          {ev.shipment.freightBooking && (
                            <span className="truncate text-slate-400">
                              · {ev.shipment.freightBooking}
                            </span>
                          )}
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
