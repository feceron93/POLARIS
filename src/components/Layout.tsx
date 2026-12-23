import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  Bell,
  Building2,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  DollarSign,
  Eye,
  Factory,
  History,
  Info,
  LogOut,
  MapPin,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Ship,
  User,
  X,
} from 'lucide-react';
import { usePlanning } from '../context/PlanningContext';
import {
  ActiveTab,
  AppNotification,
  NotificationAudience,
  ReportsSubTab,
} from '../types/planning';
import { formatDateTimeBR } from '../utils/formatters';
import { PolarisBackdrop, PolarisMark } from './PolarisBackdrop';

interface LayoutProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  onOpenShipment: (shipmentId: string) => void;
  onOpenOrder: (orderId: string) => void;
  onOpenRequest: (requestId: string) => void;
  reportsSubTab: ReportsSubTab;
  onSelectReportsSubTab: (sub: ReportsSubTab) => void;
  onStartNewShipment: () => void;
  children: React.ReactNode;
}

const REPORTS_SUBMENU_LABELS: Record<ReportsSubTab, string> = {
  producao: 'Produção',
  logistica: 'Logística',
  custos: 'Custos',
};

type NotifDrawerFilter = 'Todas' | 'Meus Destinos' | NotificationAudience;

function getUserInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'US';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const Layout: React.FC<LayoutProps> = ({
  activeTab,
  onSelectTab,
  onOpenShipment,
  onOpenOrder,
  onOpenRequest,
  reportsSubTab,
  onSelectReportsSubTab,
  onStartNewShipment,
  children,
}) => {
  const {
    users,
    authenticatedUser,
    currentUser,
    isSimulating,
    canSimulateUsers,
    startSimulation,
    stopSimulation,
    logout,
    orders,
    shipments,
    consolidationRequests,
    registries,
    notifications,
    auditLogs,
    unreadCount,
    markNotificationRead,
    markAllNotificationsRead,
    resetDemoData,
  } = usePlanning();

  const isAdvRestrictedUser =
    currentUser.role === 'ADV' && !currentUser.isAdmin;

  const isFinanceiroRestrictedUser =
    currentUser.role === 'Financeiro' && !currentUser.isAdmin;

  const isPortalLockedUser = isAdvRestrictedUser || isFinanceiroRestrictedUser;

  const isEmbarqueDestScoped =
    currentUser.role === 'Embarque Internacional' &&
    (currentUser.allowedDestinations?.length || 0) > 0;

  const [notifDrawerOpen, setNotifDrawerOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [managementMenuOpen, setManagementMenuOpen] = useState(false);
  const [notifFilter, setNotifFilter] = useState<NotifDrawerFilter>('Todas');
  const [confirmReset, setConfirmReset] = useState(false);

  // Busca Geral no Site
  const [globalQuery, setGlobalQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);

  const [fontScale, setFontScale] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('polaris_font_scale_v1');
      if (saved !== null) {
        const parsed = Number(saved);
        if (parsed >= 80 && parsed <= 130) return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      return 80;
    }
    return 100;
  });

  useEffect(() => {
    document.documentElement.style.fontSize = `${fontScale}%`;
    try {
      localStorage.setItem('polaris_font_scale_v1', String(fontScale));
    } catch {
      // Ignore storage errors
    }
  }, [fontScale]);

  const globalResults = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    if (q.length < 2) {
      return {
        shipments: [] as typeof shipments,
        orders: [] as typeof orders,
        registries: [] as { kind: string; title: string; subtitle: string }[],
      };
    }

    const matchedShipments = shipments
      .filter((s) =>
        [
          s.vejaReference,
          s.freightBooking,
          s.carrierBooking,
          s.originCode,
          s.originName,
          s.destinationFacility,
          s.destinationCity,
          s.vessel,
          s.shippingLine,
          s.freightForwarder,
          s.carrierName,
          s.invoiceNumber,
          s.transportDocNumber,
        ]
          .filter(Boolean)
          .some((field) => field!.toLowerCase().includes(q))
      )
      .slice(0, 6);

    const matchedOrders = orders
      .filter(
        (o) =>
          o.poNumber.toLowerCase().includes(q) ||
          o.vendor.toLowerCase().includes(q) ||
          o.destinationHub.toLowerCase().includes(q) ||
          o.segment.toLowerCase().includes(q) ||
          o.customer.toLowerCase().includes(q) ||
          o.skus.some(
            (sku) =>
              sku.materialCode.toLowerCase().includes(q) ||
              sku.model.toLowerCase().includes(q)
          )
      )
      .slice(0, 6);

    const regMatches: { kind: string; title: string; subtitle: string }[] = [];
    registries.factories.forEach((f) => {
      if (
        f.code.toLowerCase().includes(q) ||
        f.name.toLowerCase().includes(q) ||
        f.city.toLowerCase().includes(q)
      ) {
        regMatches.push({
          kind: 'Fábrica',
          title: `${f.code} · ${f.shortName}`,
          subtitle: `${f.city}, ${f.state}`,
        });
      }
    });
    registries.destinationWarehouses.forEach((w) => {
      if (
        w.facility.toLowerCase().includes(q) ||
        w.refCode.toLowerCase().includes(q) ||
        w.city.toLowerCase().includes(q) ||
        w.address.toLowerCase().includes(q)
      ) {
        regMatches.push({
          kind: 'CD Destino',
          title: `[${w.refCode}] ${w.facility}`,
          subtitle: w.address || w.city,
        });
      }
    });
    registries.subsidiaries.forEach((sub) => {
      if (
        sub.name.toLowerCase().includes(q) ||
        sub.taxId.toLowerCase().includes(q) ||
        sub.plantCodes.some((p) => p.toLowerCase().includes(q))
      ) {
        regMatches.push({
          kind: 'Subsidiária',
          title: sub.name,
          subtitle: `Plantas: ${sub.plantCodes.join(', ')} · ${sub.taxId}`,
        });
      }
    });
    registries.originPorts.forEach((op) => {
      if (
        op.code.toLowerCase().includes(q) ||
        op.name.toLowerCase().includes(q)
      ) {
        regMatches.push({
          kind: 'Porto Origem',
          title: `${op.code} · ${op.name}`,
          subtitle: op.city,
        });
      }
    });
    registries.destinationPorts.forEach((dp) => {
      if (
        dp.code.toLowerCase().includes(q) ||
        dp.name.toLowerCase().includes(q)
      ) {
        regMatches.push({
          kind: 'Porto Destino',
          title: `${dp.code} · ${dp.name}`,
          subtitle: dp.city,
        });
      }
    });

    return {
      shipments: matchedShipments,
      orders: matchedOrders,
      registries: regMatches.slice(0, 5),
    };
  }, [globalQuery, shipments, orders, registries]);

  const totalGlobalHits =
    globalResults.shipments.length +
    globalResults.orders.length +
    globalResults.registries.length;

  const navItems: {
    id: ActiveTab;
    label: string;
  }[] = [
    { id: 'overview', label: 'Visão Geral' },
    { id: 'production', label: 'Pedidos' },
    { id: 'shipments', label: 'Embarques' },
    { id: 'reports', label: 'Relatórios' },
  ];

  const userDestSet = useMemo(
    () =>
      new Set(
        (currentUser.allowedDestinations || [])
          .map((d) => d.trim().toUpperCase())
          .filter(Boolean)
      ),
    [currentUser.allowedDestinations]
  );

  useEffect(() => {
    if (!isEmbarqueDestScoped && notifFilter === 'Meus Destinos') {
      setNotifFilter('Todas');
    }
  }, [isEmbarqueDestScoped, notifFilter]);

  const resolveNotificationContext = (n: AppNotification) => {
    const haystack = `${n.title} ${n.message}`;
    const solMatch = haystack.match(/\b(SOL-\d+)\b/i);
    const matchedRequest =
      (n.relatedRequestId
        ? consolidationRequests.find((r) => r.id === n.relatedRequestId)
        : undefined) ||
      (n.relatedRequestCode
        ? consolidationRequests.find(
            (r) => r.requestCode.toUpperCase() === n.relatedRequestCode!.toUpperCase()
          )
        : undefined) ||
      (solMatch
        ? consolidationRequests.find(
            (r) => r.requestCode.toUpperCase() === solMatch[1].toUpperCase()
          )
        : undefined);

    const matchedShipment =
      (n.relatedShipmentId
        ? shipments.find((s) => s.id === n.relatedShipmentId)
        : undefined) ||
      (n.relatedBooking
        ? shipments.find(
            (s) =>
              s.vejaReference === n.relatedBooking ||
              s.freightBooking === n.relatedBooking ||
              s.carrierBooking === n.relatedBooking
          )
        : undefined) ||
      (matchedRequest?.createdShipmentId
        ? shipments.find((s) => s.id === matchedRequest.createdShipmentId)
        : undefined) ||
      shipments.find(
        (s) =>
          (s.vejaReference && haystack.includes(s.vejaReference)) ||
          (s.freightBooking && haystack.includes(s.freightBooking))
      );

    const poMatch = haystack.match(/\bPO\s+(\d+)\b/i);
    const poNum = n.relatedPoNumber || (poMatch ? poMatch[1] : undefined);
    const matchedOrder = poNum
      ? orders.find((o) => o.poNumber === poNum)
      : undefined;

    const destinationHub = (
      n.destinationHub ||
      matchedRequest?.destinationHub ||
      matchedShipment?.destinationFacility ||
      matchedOrder?.destinationHub ||
      ''
    )
      .trim()
      .toUpperCase();

    return {
      matchedRequest,
      matchedShipment,
      matchedOrder,
      destinationHub,
    };
  };

  const getNotificationActionLabel = (n: AppNotification): string => {
    const ctx = resolveNotificationContext(n);
    if (
      ctx.matchedRequest &&
      (ctx.matchedRequest.status === 'Pendente' || !ctx.matchedShipment)
    ) {
      return `Abrir solicitação ${ctx.matchedRequest.requestCode}`;
    }
    if (ctx.matchedShipment && !isFinanceiroRestrictedUser) {
      return `Abrir embarque ${ctx.matchedShipment.vejaReference}`;
    }
    if (ctx.matchedOrder && !isPortalLockedUser) {
      return `Abrir PO ${ctx.matchedOrder.poNumber}`;
    }
    if (isFinanceiroRestrictedUser) return 'Ver Portal Financeiro';
    if (isAdvRestrictedUser) return 'Ver minhas solicitações';
    if (
      n.category === 'Embarque' ||
      n.category === 'Instrução' ||
      n.category === 'Consolidação ADV'
    ) {
      return 'Ir para Embarques';
    }
    return 'Ir para Pedidos';
  };

  const handleNotificationClick = (n: AppNotification) => {
    markNotificationRead(n.id);
    const ctx = resolveNotificationContext(n);
    setNotifDrawerOpen(false);

    if (isFinanceiroRestrictedUser) return;

    if (
      ctx.matchedRequest &&
      (ctx.matchedRequest.status === 'Pendente' || !ctx.matchedShipment)
    ) {
      onOpenRequest(ctx.matchedRequest.id);
      return;
    }
    if (ctx.matchedShipment) {
      onOpenShipment(ctx.matchedShipment.id);
      return;
    }
    if (ctx.matchedRequest) {
      onOpenRequest(ctx.matchedRequest.id);
      return;
    }
    if (ctx.matchedOrder && !isAdvRestrictedUser) {
      onOpenOrder(ctx.matchedOrder.id);
      return;
    }
    if (isAdvRestrictedUser) return;
    if (
      n.category === 'Embarque' ||
      n.category === 'Instrução' ||
      n.category === 'Consolidação ADV'
    ) {
      onSelectTab('shipments');
    } else {
      onSelectTab('production');
    }
  };

  const scopedNotifications = useMemo(() => {
    if (isFinanceiroRestrictedUser) {
      return notifications.filter((n) => n.audience === 'Financeiro');
    }
    if (!isAdvRestrictedUser) return notifications;
    return notifications.filter((n) => {
      const isAdvAudience = n.audience === 'ADV';
      const isSafeStatusUpdate =
        n.audience === 'Ambas Equipes' &&
        n.category === 'Embarque' &&
        n.title.startsWith('Status:');
      if (!isAdvAudience && !isSafeStatusUpdate) return false;
      if (userDestSet.size === 0) return true;
      const { destinationHub } = resolveNotificationContext(n);
      return !destinationHub || userDestSet.has(destinationHub);
    });
  }, [
    notifications,
    isFinanceiroRestrictedUser,
    isAdvRestrictedUser,
    userDestSet,
    consolidationRequests,
    shipments,
    orders,
  ]);

  const myDestinationMatches = useMemo(() => {
    const map = new Map<string, string>();
    if (!isEmbarqueDestScoped) return map;
    scopedNotifications.forEach((n) => {
      const { destinationHub } = resolveNotificationContext(n);
      if (destinationHub && userDestSet.has(destinationHub)) {
        map.set(n.id, destinationHub);
      }
    });
    return map;
  }, [
    isEmbarqueDestScoped,
    scopedNotifications,
    userDestSet,
    consolidationRequests,
    shipments,
    orders,
  ]);

  const myDestUnreadCount = useMemo(() => {
    if (!isEmbarqueDestScoped) return 0;
    return scopedNotifications.filter(
      (n) => !n.read && myDestinationMatches.has(n.id)
    ).length;
  }, [isEmbarqueDestScoped, scopedNotifications, myDestinationMatches]);

  const effectiveUnreadCount = useMemo(() => {
    if (!isPortalLockedUser) return unreadCount;
    return scopedNotifications.filter((n) => !n.read).length;
  }, [isPortalLockedUser, unreadCount, scopedNotifications]);

  const filteredNotifications = useMemo(() => {
    const list = scopedNotifications.filter((n) => {
      if (isPortalLockedUser) return true;
      if (notifFilter === 'Meus Destinos') {
        return myDestinationMatches.has(n.id);
      }
      return notifFilter === 'Todas'
        ? true
        : n.audience === notifFilter || n.audience === 'Ambas Equipes';
    });

    if (!isEmbarqueDestScoped) return list;
    return [...list].sort((a, b) => {
      const aMatch = myDestinationMatches.has(a.id) ? 1 : 0;
      const bMatch = myDestinationMatches.has(b.id) ? 1 : 0;
      const aPriority = !a.read && aMatch ? 2 : aMatch ? 1 : 0;
      const bPriority = !b.read && bMatch ? 2 : bMatch ? 1 : 0;
      if (aPriority !== bPriority) return bPriority - aPriority;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [
    scopedNotifications,
    isPortalLockedUser,
    notifFilter,
    isEmbarqueDestScoped,
    myDestinationMatches,
  ]);

  const isManagementActive = activeTab === 'audit' || activeTab === 'settings';
  const userInitials = getUserInitials(currentUser.name);

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F9FB] text-slate-900 relative">
      <PolarisBackdrop />

      {/* Top Header inspired by clean maritime logistics control bar */}
      <header className="sticky top-0 z-40 bg-white border-b border-slate-200/90">
        <div className="max-w-[1600px] w-full mx-auto px-3 sm:px-6 lg:px-8">
          <div className="h-14 flex items-center justify-between gap-2 sm:gap-4">
            {/* Left Zone: Brand Icon + Global Search + Nav Links */}
            <div className="flex items-center gap-2 sm:gap-3 lg:gap-4 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => {
                  if (!isPortalLockedUser) onSelectTab('overview');
                }}
                className="flex items-center gap-2 shrink-0 group focus:outline-none"
                title={
                  isFinanceiroRestrictedUser
                    ? 'POLARIS — Portal Financeiro'
                    : isAdvRestrictedUser
                      ? 'POLARIS — Portal ADV'
                      : 'POLARIS — Visão Geral'
                }
              >
                <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#0F4C5C] via-[#136F7A] to-[#2AA198] flex items-center justify-center shadow-xs">
                  <PolarisMark className="w-5 h-5 text-white" />
                </div>
                <span className="hidden 2xl:inline text-sm font-bold tracking-[0.14em] text-slate-900 whitespace-nowrap">
                  POLARIS
                </span>
              </button>

              {isFinanceiroRestrictedUser ? (
                <div className="flex items-center gap-2 text-xs text-slate-600 min-w-0">
                  <span className="font-semibold text-[#0F4C5C] truncate">
                    Portal Financeiro
                    <span className="hidden sm:inline">
                      {' '}
                      · Invoices de Fábricas &amp; Pagamentos (90d)
                    </span>
                  </span>
                </div>
              ) : isAdvRestrictedUser ? (
                <div className="flex items-center gap-2 text-xs text-slate-600 min-w-0">
                  <span className="font-semibold text-[#0F4C5C] truncate">
                    Portal ADV
                    <span className="hidden sm:inline">
                      {' '}
                      · Atendimento Direto
                    </span>
                  </span>
                  {currentUser.allowedDestinations &&
                    currentUser.allowedDestinations.length > 0 && (
                      <span className="hidden md:inline font-mono text-[11px] text-slate-500 truncate">
                        · {currentUser.allowedDestinations.join(' · ')}
                      </span>
                    )}
                </div>
              ) : (
                <>
                  {/* Busca Geral no Site */}
                  <div className="relative flex-1 min-w-[110px] max-w-[230px] sm:max-w-[260px] lg:flex-none lg:w-44 xl:w-56 2xl:w-64 shrink-0">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={globalQuery}
                  onFocus={() => {
                    setUserMenuOpen(false);
                    setManagementMenuOpen(false);
                    setSearchFocused(true);
                  }}
                  onChange={(e) => {
                    setUserMenuOpen(false);
                    setManagementMenuOpen(false);
                    setGlobalQuery(e.target.value);
                    setSearchFocused(true);
                  }}
                  placeholder="Buscar..."
                  aria-label="Busca geral no sistema"
                  className="w-full pl-8 pr-7 py-1.5 text-xs border border-slate-200 rounded-full bg-slate-50/70 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 transition-colors"
                />
                {globalQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setGlobalQuery('');
                      setSearchFocused(false);
                    }}
                    aria-label="Limpar busca"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}

                {searchFocused && globalQuery.trim().length >= 2 && (
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => setSearchFocused(false)}
                    />
                    <div className="fixed left-4 right-4 top-14 sm:absolute sm:left-0 sm:right-auto sm:top-full sm:mt-2 sm:w-[440px] bg-white border border-slate-200 rounded-xl shadow-xl z-50 overflow-hidden max-h-[70vh] overflow-y-auto">
                      <div className="px-4 py-2.5 border-b border-slate-100 bg-slate-50 flex items-center justify-between text-[11px] text-slate-500">
                        <span>
                          Resultados para &ldquo;{globalQuery.trim()}&rdquo;
                        </span>
                        <span className="font-mono">{totalGlobalHits} item(ns)</span>
                      </div>

                      {totalGlobalHits === 0 ? (
                        <div className="p-6 text-center text-xs text-slate-500">
                          Nenhum embarque, pedido, SKU ou cadastro encontrado.
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-100">
                          {globalResults.shipments.length > 0 && (
                            <div className="p-2">
                              <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                Embarques
                              </div>
                              {globalResults.shipments.map((s) => (
                                <button
                                  key={s.id}
                                  type="button"
                                  onClick={() => {
                                    setSearchFocused(false);
                                    setGlobalQuery('');
                                    onOpenShipment(s.id);
                                  }}
                                  className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-slate-50 flex items-center justify-between gap-3 transition-colors"
                                >
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2 text-xs">
                                      <Ship className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                                      <span className="font-mono font-semibold text-slate-900 truncate">
                                        {s.vejaReference}
                                      </span>
                                      {s.freightBooking && (
                                        <span className="font-mono text-[11px] text-slate-500">
                                          · FB {s.freightBooking}
                                        </span>
                                      )}
                                      {s.archived && (
                                        <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-slate-500">
                                          <Archive className="w-3 h-3" />
                                          Arquivado
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[11px] text-slate-500 truncate mt-0.5 pl-5">
                                      {s.originCode} → {s.destinationFacility} ({s.destinationCity}) · {s.status}
                                    </div>
                                  </div>
                                </button>
                              ))}
                            </div>
                          )}

                          {globalResults.orders.length > 0 && (
                            <div className="p-2">
                              <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                Pedidos (POs)
                              </div>
                              {globalResults.orders.map((o) => (
                                <button
                                  key={o.id}
                                  type="button"
                                  onClick={() => {
                                    setSearchFocused(false);
                                    setGlobalQuery('');
                                    onOpenOrder(o.id);
                                  }}
                                  className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-slate-50 flex items-center justify-between gap-3 transition-colors"
                                >
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2 text-xs">
                                      <ClipboardList className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                                      <span className="font-mono font-semibold text-slate-900">
                                        PO {o.poNumber}
                                      </span>
                                      <span className="text-slate-600 font-medium">
                                        · {o.vendor}
                                      </span>
                                      <span className="font-mono text-[11px] text-slate-500">
                                        · {o.segment}
                                      </span>
                                    </div>
                                    <div className="text-[11px] text-slate-500 truncate mt-0.5 pl-5">
                                      {o.destinationHub} · {o.customer} · {o.skus.length} SKUs
                                    </div>
                                  </div>
                                </button>
                              ))}
                            </div>
                          )}

                          {globalResults.registries.length > 0 && (
                            <div className="p-2">
                              <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                Cadastros &amp; Parceiros
                              </div>
                              {globalResults.registries.map((reg, idx) => (
                                <button
                                  key={`${reg.kind}-${idx}`}
                                  type="button"
                                  onClick={() => {
                                    setSearchFocused(false);
                                    setGlobalQuery('');
                                    onSelectTab('settings');
                                  }}
                                  className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-slate-50 flex items-center justify-between gap-3 transition-colors"
                                >
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2 text-xs">
                                      <Building2 className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                      <span className="font-semibold text-slate-900 truncate">
                                        {reg.title}
                                      </span>
                                      <span className="text-[10px] font-medium text-slate-500">
                                        ({reg.kind})
                                      </span>
                                    </div>
                                    <div className="text-[11px] text-slate-500 truncate mt-0.5 pl-5">
                                      {reg.subtitle}
                                    </div>
                                  </div>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>

              {/* Clean Single-Row Navigation Links (desktop lg+ only; tablets/mobile use dedicated secondary row so dropdown never collides) */}
              <nav
                aria-label="Navegação Principal"
                className="hidden lg:flex items-center gap-1 shrink-0"
              >
                {navItems.map((item) => {
                  const isActive =
                    activeTab === item.id ||
                    (item.id === 'production' && activeTab === 'unallocated');
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setManagementMenuOpen(false);
                        onSelectTab(item.id);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        isActive
                          ? 'bg-[#D6F5EA] text-[#0D5C56] font-semibold'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}

                {/* Gestão Dropdown (Ajustes + Log) */}
                <div className="relative">
                  <button
                    type="button"
                    aria-expanded={managementMenuOpen}
                    aria-haspopup="menu"
                    onClick={() => {
                      setUserMenuOpen(false);
                      setSearchFocused(false);
                      setManagementMenuOpen((v) => !v);
                    }}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      isManagementActive
                        ? 'bg-[#D6F5EA] text-[#0D5C56] font-semibold'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
                    }`}
                  >
                    <span>Gestão</span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 opacity-75 transition-transform ${
                        managementMenuOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {managementMenuOpen && (
                    <>
                      <div
                        className="fixed inset-0 z-40"
                        onClick={() => setManagementMenuOpen(false)}
                      />
                      <div
                        role="menu"
                        className="absolute left-0 top-full mt-2 w-60 bg-white border border-slate-200 rounded-xl shadow-xl z-50 py-1.5"
                      >
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setManagementMenuOpen(false);
                            onSelectTab('settings');
                          }}
                          className={`w-full text-left px-3.5 py-2.5 text-xs flex items-center gap-2.5 hover:bg-slate-50 ${
                            activeTab === 'settings'
                              ? 'text-[#0D5C56] font-semibold bg-emerald-50/50'
                              : 'text-slate-700'
                          }`}
                        >
                          <Settings className="w-4 h-4 text-slate-500 shrink-0" />
                          <span>Ajustes &amp; Cadastros</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setManagementMenuOpen(false);
                            onSelectTab('audit');
                          }}
                          className={`w-full text-left px-3.5 py-2.5 text-xs flex items-center justify-between gap-2.5 hover:bg-slate-50 ${
                            activeTab === 'audit'
                              ? 'text-[#0D5C56] font-semibold bg-emerald-50/50'
                              : 'text-slate-700'
                          }`}
                        >
                          <span className="inline-flex items-center gap-2.5">
                            <History className="w-4 h-4 text-slate-500 shrink-0" />
                            <span>Log de Alterações</span>
                          </span>
                          <span className="font-mono text-[11px] text-slate-400">
                            {auditLogs.length}
                          </span>
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </nav>
                </>
              )}
            </div>

            {/* Right Zone: Font Scale + User Session + Primary Action + Alerts */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {/* Compact Font Scale Control (visible on tablet/desktop top bar; also inside User Menu for small phones) */}
              <div
                className="hidden sm:inline-flex items-center rounded-lg border border-slate-200 bg-slate-50/70 overflow-hidden shrink-0"
                role="group"
                aria-label="Ajustar tamanho da fonte"
              >
                <button
                  type="button"
                  onClick={() => setFontScale((s) => Math.max(80, s - 5))}
                  disabled={fontScale <= 80}
                  title="Diminuir fonte"
                  className="px-1.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-white disabled:opacity-40 transition-colors"
                >
                  A-
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setFontScale(
                      typeof window !== 'undefined' && window.innerWidth < 1024
                        ? 80
                        : 100
                    )
                  }
                  title="Restaurar tamanho padrão da fonte"
                  className="px-1.5 py-1 text-[11px] font-mono tabular-nums text-slate-600 border-x border-slate-200 hover:bg-white transition-colors"
                >
                  {fontScale}%
                </button>
                <button
                  type="button"
                  onClick={() => setFontScale((s) => Math.min(130, s + 5))}
                  disabled={fontScale >= 130}
                  title="Aumentar fonte"
                  className="px-1.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-white disabled:opacity-40 transition-colors"
                >
                  A+
                </button>
              </div>

              {/* User Profile (Initials-only on mobile & tablet; full name on xl desktop) */}
              <div className="relative flex items-center">
                <button
                  type="button"
                  title={
                    isSimulating
                      ? `Simulando: ${currentUser.name}`
                      : currentUser.name
                  }
                  aria-label={`Menu do usuário ${currentUser.name}`}
                  onClick={() => {
                    setManagementMenuOpen(false);
                    setSearchFocused(false);
                    setUserMenuOpen((v) => !v);
                    setConfirmReset(false);
                  }}
                  className={`inline-flex items-center gap-1.5 xl:gap-2 px-2 xl:px-2.5 py-1.5 rounded-full border text-xs transition-colors whitespace-nowrap ${
                    isSimulating
                      ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                      : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <span className="w-6 h-6 rounded-full bg-[#0F4C5C] text-white inline-flex items-center justify-center text-[10px] font-bold tracking-tight shrink-0">
                    {isSimulating ? (
                      <Eye className="w-3.5 h-3.5" />
                    ) : (
                      userInitials
                    )}
                  </span>
                  <span className="hidden xl:inline font-medium max-w-[120px] truncate">
                    {isSimulating
                      ? `Simulando: ${currentUser.name}`
                      : currentUser.name}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </button>

                {userMenuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => {
                        setUserMenuOpen(false);
                        setConfirmReset(false);
                      }}
                    />
                    <div className="fixed left-4 right-4 top-14 sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:w-80 bg-white border border-slate-200 rounded-xl shadow-xl z-50 overflow-hidden max-h-[80vh] overflow-y-auto">
                      <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 space-y-1">
                        <div className="text-[11px] font-medium text-slate-500">
                          Sessão Autenticada
                        </div>
                        <div className="text-xs font-semibold text-slate-900">
                          {authenticatedUser?.name || currentUser.name} ·{' '}
                          <span className="text-[#0D5C56]">
                            {authenticatedUser?.role || currentUser.role}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 truncate">
                          {authenticatedUser?.email || currentUser.email}
                        </div>
                      </div>

                      {/* Accessible Font Scale Inside User Menu (always reachable on phones) */}
                      <div className="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between gap-2 bg-white">
                        <span className="text-xs font-medium text-slate-700">
                          Tamanho da Fonte
                        </span>
                        <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 overflow-hidden shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setFontScale((s) => Math.max(80, s - 5))
                            }
                            disabled={fontScale <= 80}
                            className="px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-white disabled:opacity-40"
                          >
                            A-
                          </button>
                          <span className="px-2 py-1 text-[11px] font-mono tabular-nums text-slate-700 border-x border-slate-200">
                            {fontScale}%
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setFontScale((s) => Math.min(130, s + 5))
                            }
                            disabled={fontScale >= 130}
                            className="px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-white disabled:opacity-40"
                          >
                            A+
                          </button>
                        </div>
                      </div>

                      {canSimulateUsers ? (
                        <>
                          <div className="px-4 py-2 border-b border-slate-200 bg-teal-50/50 flex items-center justify-between gap-2">
                            <div>
                              <div className="text-xs font-semibold text-slate-900">
                                Simular Acesso (Teste)
                              </div>
                              <div className="text-[11px] text-slate-500">
                                Visualize permissões e telas de qualquer usuário
                              </div>
                            </div>
                            {isSimulating && (
                              <button
                                type="button"
                                onClick={() => {
                                  stopSimulation();
                                  setUserMenuOpen(false);
                                }}
                                className="px-2 py-1 rounded bg-amber-600 text-white text-[10px] font-medium hover:bg-amber-700 whitespace-nowrap"
                              >
                                Encerrar
                              </button>
                            )}
                          </div>
                          <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                            {users.map((u) => {
                              const isSelected = u.id === currentUser.id;
                              return (
                                <button
                                  key={u.id}
                                  type="button"
                                  onClick={() => {
                                    startSimulation(u.id);
                                    setUserMenuOpen(false);
                                  }}
                                  className={`w-full text-left px-4 py-2.5 hover:bg-slate-50 flex items-start justify-between gap-2 transition-colors ${
                                    isSelected ? 'bg-teal-50/50' : ''
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 text-xs">
                                      <span className="font-semibold text-slate-900">
                                        {u.name}
                                      </span>
                                      <span className="text-slate-400">·</span>
                                      <span className="text-[#0D5C56] font-medium">
                                        {u.role}
                                      </span>
                                    </div>
                                    <div className="text-[10px] font-mono text-slate-400 truncate">
                                      {u.email}
                                    </div>
                                    <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                                      {u.roleSummary}
                                    </div>
                                  </div>
                                  {isSelected && (
                                    <Check className="w-4 h-4 text-[#0D5C56] shrink-0 mt-0.5" />
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </>
                      ) : (
                        <div className="px-4 py-3 text-xs text-slate-600 leading-relaxed">
                          {currentUser.roleSummary}
                          <div className="mt-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
                            Para acessar com outro usuário, faça logout e entre com o e-mail corporativo e senha desejados.
                          </div>
                        </div>
                      )}

                      <div className="p-3 border-t border-slate-200 bg-slate-50 space-y-2">
                        {authenticatedUser?.permissions.canResetData && (
                          <>
                            {!confirmReset ? (
                              <button
                                type="button"
                                onClick={() => setConfirmReset(true)}
                                className="w-full flex items-center justify-center gap-2 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors"
                              >
                                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                                <span>Restaurar Dados Base</span>
                              </button>
                            ) : (
                              <div className="space-y-2">
                                <p className="text-[11px] text-slate-700">
                                  Reiniciar pedidos e embarques para o padrão inicial?
                                </p>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      resetDemoData();
                                      setConfirmReset(false);
                                      setUserMenuOpen(false);
                                    }}
                                    className="flex-1 px-2.5 py-1.5 rounded bg-red-600 text-white text-xs font-medium hover:bg-red-700"
                                  >
                                    Confirmar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmReset(false)}
                                    className="flex-1 px-2.5 py-1.5 rounded bg-slate-200 text-slate-700 text-xs font-medium hover:bg-slate-300"
                                  >
                                    Cancelar
                                  </button>
                                </div>
                              </div>
                            )}
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            setUserMenuOpen(false);
                            logout();
                          }}
                          className="w-full flex items-center justify-center gap-2 px-3 py-1.5 rounded-lg border border-red-200 bg-white text-xs font-medium text-red-700 hover:bg-red-50 transition-colors"
                        >
                          <LogOut className="w-3.5 h-3.5 shrink-0" />
                          <span>Sair da Conta (Logout)</span>
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>

              {!isPortalLockedUser &&
                currentUser.permissions.canManageShipments && (
                  <button
                    type="button"
                    onClick={onStartNewShipment}
                    title="Novo Embarque"
                    aria-label="Novo Embarque"
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 lg:px-3.5 py-1.5 rounded-lg bg-[#0F4C5C] text-white text-xs font-medium hover:bg-[#0B3A47] transition-colors whitespace-nowrap shrink-0 shadow-xs"
                  >
                    <Plus className="w-4 h-4 lg:w-3.5 lg:h-3.5 shrink-0" />
                    <span className="hidden lg:inline">Novo Embarque</span>
                  </button>
                )}

              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  setManagementMenuOpen(false);
                  setSearchFocused(false);
                  setNotifDrawerOpen(true);
                }}
                title={
                  isEmbarqueDestScoped && myDestUnreadCount > 0
                    ? `Central de Alertas · ${myDestUnreadCount} não lida(s) nos seus destinos (${currentUser.allowedDestinations?.join(', ')})`
                    : 'Central de Alertas'
                }
                aria-label={`Alertas (${effectiveUnreadCount})`}
                className="relative inline-flex items-center gap-1 p-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors shrink-0"
              >
                <Bell className="w-4 h-4 shrink-0" />
                {effectiveUnreadCount > 0 && (
                  <span className="text-[11px] font-mono tabular-nums font-semibold text-red-600">
                    {effectiveUnreadCount}
                  </span>
                )}
                {isEmbarqueDestScoped && myDestUnreadCount > 0 && (
                  <span className="hidden xl:inline text-[10px] font-mono font-semibold text-[#0D5C56]">
                    ({myDestUnreadCount} foco)
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={logout}
                title="Sair (Logout)"
                aria-label="Sair do sistema"
                className="hidden sm:inline-flex p-2 rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-700 transition-colors shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Mobile & Tablet Compact Nav Row (< lg so tablet dropdowns never collide with user controls) */}
          {!isPortalLockedUser && (
            <nav
              aria-label="Navegação Mobile e Tablet"
              className="flex lg:hidden items-center gap-1.5 py-1.5 border-t border-slate-200/80 overflow-x-auto custom-scrollbar"
            >
              {navItems.map((item) => {
                const isActive =
                  activeTab === item.id ||
                  (item.id === 'production' && activeTab === 'unallocated');
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectTab(item.id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'bg-[#D6F5EA] text-[#0D5C56] font-semibold'
                        : 'text-slate-600'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => onSelectTab('settings')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
                  activeTab === 'settings'
                    ? 'bg-[#D6F5EA] text-[#0D5C56] font-semibold'
                    : 'text-slate-600'
                }`}
              >
                Gestão · Ajustes
              </button>
              <button
                type="button"
                onClick={() => onSelectTab('audit')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
                  activeTab === 'audit'
                    ? 'bg-[#D6F5EA] text-[#0D5C56] font-semibold'
                    : 'text-slate-600'
                }`}
              >
                Gestão · Log
              </button>
            </nav>
          )}

          {/* Submenu for Relatórios & Análises */}
          {!isPortalLockedUser && activeTab === 'reports' && (
            <div
              role="navigation"
              aria-label="Submenu Relatórios e Análises"
              className="flex items-center gap-2 py-1.5 border-t border-slate-200/70 bg-slate-50/70 -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 overflow-x-auto custom-scrollbar"
            >
              <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap mr-1">
                Análises ({REPORTS_SUBMENU_LABELS[reportsSubTab]}):
              </span>
              {(
                [
                  {
                    id: 'producao',
                    label: 'Produção',
                    icon: Factory,
                  },
                  {
                    id: 'logistica',
                    label: 'Logística',
                    icon: Ship,
                  },
                  {
                    id: 'custos',
                    label: 'Custos',
                    icon: DollarSign,
                  },
                ] as const
              ).map((sub) => {
                const SubIcon = sub.icon;
                const isActive = reportsSubTab === sub.id;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => onSelectReportsSubTab(sub.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'bg-[#0F4C5C] text-white shadow-xs'
                        : 'text-slate-600 hover:bg-white hover:text-slate-900 border border-transparent hover:border-slate-200'
                    }`}
                  >
                    <SubIcon className="w-3.5 h-3.5 shrink-0" />
                    <span>{sub.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </header>

      {isSimulating && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 sm:px-6 lg:px-8 py-2">
          <div className="max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
            <div className="flex items-center gap-2">
              <Eye className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                <strong>Modo Simulação Ativo:</strong> visualizando acessos como{' '}
                <strong>{currentUser.name}</strong> ({currentUser.role} ·{' '}
                <span className="font-mono">{currentUser.email}</span>). Sessão autenticada:{' '}
                <span className="font-mono">{authenticatedUser?.email}</span>.
              </span>
            </div>
            <button
              type="button"
              onClick={stopSimulation}
              className="px-3 py-1 rounded-md bg-amber-700 text-white font-medium hover:bg-amber-800 transition-colors"
            >
              Encerrar Simulação
            </button>
          </div>
        </div>
      )}

      <main className="relative flex-1 p-4 sm:p-6 lg:p-8 max-w-[1600px] w-full mx-auto">
        {children}
      </main>

      {notifDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setNotifDrawerOpen(false)}
          />
          <aside className="relative z-10 w-full max-w-md bg-white h-full border-l border-slate-200 flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Central de Notificações
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isFinanceiroRestrictedUser
                    ? 'Vencimentos e pagamentos de invoices de fábricas'
                    : isAdvRestrictedUser
                      ? 'Atualizações das suas solicitações de consolidação'
                      : 'Alertas automáticos entre Produção, ADV e Embarque'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNotifDrawerOpen(false)}
                aria-label="Fechar notificações"
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 py-3 border-b border-slate-200 space-y-2 bg-slate-50">
              {isEmbarqueDestScoped && (
                <div className="text-[11px] text-[#0D5C56] flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 font-medium truncate">
                    <MapPin className="w-3 h-3 shrink-0" />
                    <span className="truncate">
                      Seus destinos prioritários:{' '}
                      <strong className="font-mono">
                        {currentUser.allowedDestinations?.join(', ')}
                      </strong>
                    </span>
                  </span>
                  {myDestUnreadCount > 0 && (
                    <span className="font-mono font-semibold shrink-0">
                      {myDestUnreadCount} nova(s)
                    </span>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between gap-2">
                {!isPortalLockedUser ? (
                  <div className="flex items-center gap-1 bg-slate-200/70 p-1 rounded-lg overflow-x-auto">
                    {(
                      [
                        'Todas',
                        ...(isEmbarqueDestScoped ? (['Meus Destinos'] as const) : []),
                        'Embarque Internacional',
                        'Planejamento de Produção',
                        'ADV',
                      ] as const
                    ).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setNotifFilter(f)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                          notifFilter === f
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {f === 'Embarque Internacional'
                          ? 'Embarque'
                          : f === 'Planejamento de Produção'
                            ? 'Produção'
                            : f === 'Meus Destinos'
                              ? `Meus Destinos (${myDestinationMatches.size})`
                              : f}
                      </button>
                    ))}
                  </div>
                ) : (
                  <span className="text-xs font-medium text-slate-600">
                    {isFinanceiroRestrictedUser
                      ? 'Notificações Financeiro'
                      : 'Notificações ADV'}
                  </span>
                )}
                {effectiveUnreadCount > 0 && (
                  <button
                    type="button"
                    onClick={markAllNotificationsRead}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#0D5C56] hover:underline whitespace-nowrap shrink-0"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    <span>Ler todas</span>
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-200">
              {filteredNotifications.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  Nenhuma notificação para este filtro.
                </div>
              ) : (
                filteredNotifications.map((notif) => {
                  const Icon =
                    notif.severity === 'critical' || notif.severity === 'warning'
                      ? AlertTriangle
                      : notif.severity === 'success'
                      ? CheckCircle2
                      : Info;
                  const iconColor =
                    notif.severity === 'critical'
                      ? 'text-red-600'
                      : notif.severity === 'warning'
                      ? 'text-amber-600'
                      : notif.severity === 'success'
                      ? 'text-emerald-600'
                      : 'text-blue-600';
                  const matchedHub = myDestinationMatches.get(notif.id);
                  const actionLabel = getNotificationActionLabel(notif);

                  return (
                    <div
                      key={notif.id}
                      onClick={() => handleNotificationClick(notif)}
                      className={`p-4 cursor-pointer transition-colors ${
                        matchedHub && !notif.read
                          ? 'bg-teal-50/80 hover:bg-teal-100/70'
                          : !notif.read
                          ? 'bg-teal-50/35 hover:bg-teal-50/60'
                          : matchedHub
                          ? 'bg-slate-50/70 hover:bg-slate-100/70'
                          : 'bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <Icon
                          className={`w-4 h-4 mt-0.5 shrink-0 ${iconColor}`}
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                            <span className="truncate">
                              {notif.category} · {notif.audience}
                              {matchedHub ? (
                                <strong className="text-[#0D5C56] font-mono">
                                  {' '}
                                  · Foco {matchedHub}
                                </strong>
                              ) : null}
                            </span>
                            {!notif.read && (
                              <span className="font-semibold text-[#0D5C56] shrink-0">
                                Novo
                              </span>
                            )}
                          </div>
                          <p className="text-sm font-semibold text-slate-900 leading-snug">
                            {notif.title}
                          </p>
                          <p className="text-xs text-slate-600 leading-relaxed">
                            {notif.message}
                          </p>
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-slate-400 font-mono tabular-nums">
                              <span>{formatDateTimeBR(notif.createdAt)}</span>
                              {notif.relatedPoNumber && (
                                <span>PO {notif.relatedPoNumber}</span>
                              )}
                              {notif.relatedBooking && (
                                <span>Booking {notif.relatedBooking}</span>
                              )}
                            </div>
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0D5C56]">
                              <span>{actionLabel}</span>
                              <ArrowRight className="w-3 h-3" />
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};
