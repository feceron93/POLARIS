import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  buildFallbackFactory,
  INITIAL_DESTINATION_PORTS,
  INITIAL_DESTINATION_WAREHOUSES,
  INITIAL_FACTORIES,
  INITIAL_REGISTRIES,
  INITIAL_SUBSIDIARIES,
} from '../data/registries';
import {
  INITIAL_NOTIFICATIONS,
  INITIAL_ORDERS,
  INITIAL_SHIPMENTS,
} from '../data/seedData';
import { APP_USERS, INITIAL_AUDIT_LOGS } from '../data/users';
import {
  AppNotification,
  AppUser,
  AuditArea,
  AuditLogEntry,
  ConfirmationReason,
  ConsolidationConsigneeInfo,
  ConsolidationPackingListData,
  ConsolidationPackingListFactoryLog,
  ConsolidationRequest,
  ConsolidationRequestItem,
  DestinationPort,
  DestinationWarehouse,
  EquipmentType,
  Factory,
  FactoryCode,
  FactoryCollectionForecast,
  FactoryCreditInsuranceConfig,
  FreightQuote,
  InvoicePaymentStatus,
  OriginPort,
  PlanningRegistries,
  PriceListEntry,
  PriceUploadMeta,
  PurchaseOrder,
  RegistryPartner,
  SapOrderPriceEntry,
  Shipment,
  ShipmentAllocation,
  ShipmentFactoryInvoice,
  ShipmentStatus,
  TechnicalReviewStatus,
  TransportModalType,
  UserId,
  UserPermissions,
  UserRole,
  VejaSubsidiary,
} from '../types/planning';
import { hashPassword, normalizeEmail, verifyPassword } from '../utils/authHash';
import { diffDays, formatCurrency, formatDateBR } from '../utils/formatters';

const STORAGE_KEY = 'polaris_planning_state_v11';
const LEGACY_STORAGE_KEY_V10 = 'polaris_planning_state_v10';
const LEGACY_STORAGE_KEY_V9 = 'polaris_planning_state_v9';
const LEGACY_STORAGE_KEY_V8 = 'polaris_planning_state_v8';
const LEGACY_STORAGE_KEY_V7 = 'passoflow_planning_state_v7';
const AUTH_SESSION_STORAGE_KEY = 'polaris_auth_session_v1';
const USERS_STORAGE_KEY = 'polaris_users_registry_v1';
const PRICE_LIST_STORAGE_KEY = 'polaris_price_list_state_v2';
const SAP_REPORT_STORAGE_KEY = 'polaris_sap_report_state_v2';

interface StoredPriceListState {
  mode: 'default' | 'merge' | 'replace';
  entries: PriceListEntry[];
  meta: PriceUploadMeta;
}

interface StoredSapReportState {
  mode: 'default' | 'merge' | 'replace';
  entries: SapOrderPriceEntry[];
  meta: PriceUploadMeta;
}

const DEFAULT_PRICE_META: PriceUploadMeta = {
  sourceType: 'default',
  uploadedRowsCount: 0,
};

function loadStoredPriceList(): StoredPriceListState {
  try {
    const raw = localStorage.getItem(PRICE_LIST_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredPriceListState>;
      if (Array.isArray(parsed.entries) && parsed.mode) {
        return {
          mode: parsed.mode,
          entries: parsed.entries,
          meta: parsed.meta || DEFAULT_PRICE_META,
        };
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return { mode: 'default', entries: [], meta: DEFAULT_PRICE_META };
}

function loadStoredSapReport(): StoredSapReportState {
  try {
    const raw = localStorage.getItem(SAP_REPORT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredSapReportState>;
      if (Array.isArray(parsed.entries) && parsed.mode) {
        return {
          mode: parsed.mode,
          entries: parsed.entries,
          meta: parsed.meta || DEFAULT_PRICE_META,
        };
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return { mode: 'default', entries: [], meta: DEFAULT_PRICE_META };
}

interface StoredState {
  activeUserId: UserId;
  users: AppUser[];
  orders: PurchaseOrder[];
  shipments: Shipment[];
  notifications: AppNotification[];
  auditLogs: AuditLogEntry[];
  registries: PlanningRegistries;
  forecasts?: FactoryCollectionForecast[];
  consolidationRequests?: ConsolidationRequest[];
  creditInsuranceConfigs?: FactoryCreditInsuranceConfig[];
}

export interface CreateShipmentPayload {
  vejaReference: string;
  modalType: TransportModalType;
  freightBooking?: string;
  carrierBooking?: string;
  originCode: string;
  originName: string;
  destinationPortCode?: string;
  destinationPortName?: string;
  destinationFacility: string;
  destinationCity: string;
  destinationWarehouseAddress?: string;
  vessel?: string;
  voyage?: string;
  freightForwarder?: string;
  carrierName?: string;
  customsBroker?: string;
  equipmentType: EquipmentType;
  equipmentCount: number;
  containerNumbers?: string;
  cargoDeadline?: string;
  sailingDate?: string;
  etdDate?: string;
  etaDate?: string;
  plannedDeliveryDate?: string;
  arrivalWarehouseDate?: string;
  consolidationRequestCode?: string;
  consigneeInfo?: ConsolidationConsigneeInfo;
  allocations: {
    poId: string;
    skuId: string;
    allocatedPairs: number;
    notes?: string;
  }[];
  freightQuote?: Omit<FreightQuote, 'id'>;
}

type PartnerCategory = 'forwarders' | 'carriers' | 'customsBrokers';

interface PlanningContextValue {
  registries: PlanningRegistries;
  factories: Factory[];
  users: AppUser[];
  authenticatedUser: AppUser | null;
  currentUser: AppUser;
  isSimulating: boolean;
  canSimulateUsers: boolean;
  login: (email: string, password: string) => { ok: boolean; error?: string };
  logout: () => void;
  startSimulation: (userId: UserId) => void;
  stopSimulation: () => void;
  orders: PurchaseOrder[];
  shipments: Shipment[];
  notifications: AppNotification[];
  auditLogs: AuditLogEntry[];
  unreadCount: number;
  updateSkuExFactory: (
    poId: string,
    skuId: string,
    newLastXfDate: string,
    reason: ConfirmationReason,
    notes?: string
  ) => void;
  updateOrderReview: (
    poId: string,
    status: TechnicalReviewStatus,
    reviewer: string,
    notes?: string
  ) => void;
  createShipment: (payload: CreateShipmentPayload) => Shipment | null;
  allocateSkusToExistingShipment: (
    shipmentId: string,
    items: {
      poId: string;
      skuId: string;
      allocatedPairs: number;
      notes?: string;
    }[]
  ) => void;
  updateAllocationInShipment: (
    shipmentId: string,
    allocationId: string,
    newPairs: number,
    reasonNote?: string
  ) => void;
  removeAllocationFromShipment: (
    shipmentId: string,
    allocationId: string,
    reasonNote?: string
  ) => void;
  updateShipmentStatus: (
    shipmentId: string,
    nextStatus: ShipmentStatus,
    options?: { departureActualDate?: string }
  ) => void;
  archiveShipment: (shipmentId: string, deliveryDate?: string) => void;
  unarchiveShipment: (shipmentId: string) => void;
  updateShipmentDetails: (shipmentId: string, patch: Partial<Shipment>) => void;
  saveFreightQuote: (shipmentId: string, quote: Omit<FreightQuote, 'id'>) => void;
  recordShippingInstructionSent: (
    shipmentId: string,
    recipients: string[]
  ) => void;
  addFactory: (factory: Factory) => void;
  removeFactory: (code: string) => void;
  addPartner: (
    category: PartnerCategory,
    partner: Omit<RegistryPartner, 'id'>
  ) => void;
  removePartner: (category: PartnerCategory, id: string) => void;
  addOriginPort: (port: Omit<OriginPort, 'id'>) => void;
  removeOriginPort: (id: string) => void;
  addDestinationPort: (port: Omit<DestinationPort, 'id'>) => void;
  removeDestinationPort: (id: string) => void;
  addDestinationWarehouse: (wh: Omit<DestinationWarehouse, 'id'>) => void;
  updateDestinationWarehouse: (
    id: string,
    patch: Partial<Omit<DestinationWarehouse, 'id'>>
  ) => void;
  removeDestinationWarehouse: (id: string) => void;
  addSubsidiary: (sub: Omit<VejaSubsidiary, 'id'>) => void;
  updateSubsidiary: (
    id: string,
    patch: Partial<Omit<VejaSubsidiary, 'id'>>
  ) => void;
  removeSubsidiary: (id: string) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  priceList: PriceListEntry[];
  priceListMeta: PriceUploadMeta;
  sapOrders: SapOrderPriceEntry[];
  sapOrdersMeta: PriceUploadMeta;
  uploadPriceList: (
    entries: Omit<PriceListEntry, 'id' | 'updatedAt' | 'sourceFileName'>[],
    mode: 'merge' | 'replace',
    fileName: string
  ) => void;
  resetPriceList: () => void;
  uploadSapReport: (
    entries: Omit<SapOrderPriceEntry, 'id' | 'updatedAt' | 'sourceFileName'>[],
    mode: 'merge' | 'replace',
    fileName: string
  ) => void;
  resetSapReport: () => void;
  updateUserPermissions: (
    userId: UserId,
    patch: Partial<UserPermissions>
  ) => void;
  updateUserProfile: (
    userId: UserId,
    patch: {
      name?: string;
      email?: string;
      password?: string;
      role?: UserRole;
      roleSummary?: string;
      isAdmin?: boolean;
      allowedDestinations?: string[];
      permissions?: UserPermissions;
    }
  ) => { ok: boolean; error?: string };
  addUser: (payload: {
    name: string;
    email: string;
    password: string;
    role: UserRole;
    roleSummary?: string;
    isAdmin?: boolean;
    allowedDestinations?: string[];
    permissions: UserPermissions;
  }) => { ok: boolean; error?: string };
  forecasts: FactoryCollectionForecast[];
  upsertFactoryForecasts: (
    season: string,
    entries: { factoryCode: FactoryCode; forecastPairs: number }[]
  ) => void;
  consolidationRequests: ConsolidationRequest[];
  createConsolidationRequest: (payload: {
    destinationHub: string;
    suggestedModal: TransportModalType;
    desiredDate?: string;
    priority: 'Normal' | 'Urgente';
    notes?: string;
    items: ConsolidationRequestItem[];
  }) => ConsolidationRequest | null;
  acceptConsolidationRequest: (
    requestId: string,
    shipmentConfig: Omit<CreateShipmentPayload, 'allocations'>
  ) => Shipment | null;
  acceptConsolidationRequestIntoExisting: (
    requestId: string,
    shipmentId: string
  ) => boolean;
  rejectConsolidationRequest: (requestId: string, reason?: string) => void;
  cancelConsolidationRequest: (requestId: string) => void;
  markConsolidationPackingListRequested: (
    requestId: string,
    factoryCode: FactoryCode,
    recipientEmail?: string
  ) => void;
  shareConsolidationPackingListWithAdv: (
    requestId: string,
    plData: Omit<ConsolidationPackingListData, 'sharedAt' | 'sharedByName'>
  ) => void;
  confirmConsolidationAdvDetails: (
    requestId: string,
    payload: {
      confirmedModal: TransportModalType;
      confirmedForwarder: string;
      consigneeInfo: ConsolidationConsigneeInfo;
      notes?: string;
    }
  ) => boolean;
  creditInsuranceConfigs: FactoryCreditInsuranceConfig[];
  updateCreditInsuranceConfig: (
    factoryCode: 'LIGEIRINHO' | 'PORSCHE',
    patch: Partial<
      Pick<
        FactoryCreditInsuranceConfig,
        'limitAmount' | 'currency' | 'eurToUsdRate'
      >
    >
  ) => void;
  updateFactoryInvoicePayment: (
    shipmentId: string,
    factoryCode: FactoryCode,
    patch: {
      paymentStatus?: InvoicePaymentStatus;
      paidAt?: string;
      bankReference?: string;
    }
  ) => void;
  updateMasterInvoicePayment: (
    targets: { shipmentId: string; factoryCode: FactoryCode }[],
    patch: {
      paymentStatus?: InvoicePaymentStatus;
      paidAt?: string;
      bankReference?: string;
    },
    invoiceLabel?: string
  ) => void;
  exportUsersSyncJson: () => string;
  exportUsersSyncCode: () => string;
  importUsersSyncData: (
    rawInput: string
  ) => { ok: boolean; count?: number; error?: string };
  resetUsersToDefault: () => void;
  resetDemoData: () => void;
}

const PlanningContext = createContext<PlanningContextValue | null>(null);

function shipmentRefLabel(s: Pick<Shipment, 'freightBooking' | 'vejaReference'>) {
  return s.freightBooking?.trim()
    ? `Booking ${s.freightBooking}`
    : s.vejaReference;
}

function isOfficialPriceListOwner(userId: string): boolean {
  return userId === 'fernando' || userId === 'cristina' || userId === 'bruno';
}

const DEFAULT_CREDIT_INSURANCE: FactoryCreditInsuranceConfig[] = [
  {
    factoryCode: 'LIGEIRINHO',
    limitAmount: 500000,
    currency: 'USD',
    eurToUsdRate: 1.08,
  },
  {
    factoryCode: 'PORSCHE',
    limitAmount: 650000,
    currency: 'USD',
    eurToUsdRate: 1.08,
  },
];

function normalizeCreditInsuranceConfigs(
  raw?: FactoryCreditInsuranceConfig[]
): FactoryCreditInsuranceConfig[] {
  const byFactory = new Map<string, FactoryCreditInsuranceConfig>();
  if (Array.isArray(raw)) {
    raw.forEach((item) => {
      if (
        item &&
        (item.factoryCode === 'LIGEIRINHO' || item.factoryCode === 'PORSCHE')
      ) {
        byFactory.set(item.factoryCode, item);
      }
    });
  }
  return DEFAULT_CREDIT_INSURANCE.map((def) => {
    const existing = byFactory.get(def.factoryCode);
    if (!existing) return { ...def };
    return {
      factoryCode: def.factoryCode,
      limitAmount:
        typeof existing.limitAmount === 'number' && existing.limitAmount >= 0
          ? existing.limitAmount
          : def.limitAmount,
      currency:
        existing.currency === 'EUR' || existing.currency === 'USD'
          ? existing.currency
          : def.currency,
      eurToUsdRate:
        typeof existing.eurToUsdRate === 'number' && existing.eurToUsdRate > 0
          ? existing.eurToUsdRate
          : def.eurToUsdRate,
      updatedAt: existing.updatedAt,
      updatedBy: existing.updatedBy,
    };
  });
}

function createMasterPermissions(): UserPermissions {
  return {
    canEditExFactory: true,
    canEditReview: true,
    canManageShipments: true,
    canEditPriceList: true,
    canRunCostAnalysis: true,
    canManageFinance: true,
    canManageSettings: true,
    canManageUsers: true,
    canExportProduction: true,
    canExportShipments: true,
    canExportReports: true,
    canResetData: true,
  };
}

function createRestrictedAdvPermissions(): UserPermissions {
  return {
    canEditExFactory: false,
    canEditReview: false,
    canManageShipments: false,
    canEditPriceList: false,
    canRunCostAnalysis: false,
    canManageFinance: false,
    canManageSettings: false,
    canManageUsers: false,
    canExportProduction: false,
    canExportShipments: false,
    canExportReports: false,
    canResetData: false,
  };
}

function createRestrictedFinanceiroPermissions(): UserPermissions {
  return {
    canEditExFactory: false,
    canEditReview: false,
    canManageShipments: false,
    canEditPriceList: false,
    canRunCostAnalysis: false,
    canManageFinance: true,
    canManageSettings: false,
    canManageUsers: false,
    canExportProduction: false,
    canExportShipments: false,
    canExportReports: false,
    canResetData: false,
  };
}

function normalizeAllowedDestinations(destinations?: string[]): string[] {
  if (!Array.isArray(destinations)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  destinations.forEach((d) => {
    const clean = d.trim();
    const key = clean.toUpperCase();
    if (clean && !seen.has(key)) {
      seen.add(key);
      result.push(clean);
    }
  });
  return result;
}

function isMasterAdminUser(
  user?: Pick<AppUser, 'id' | 'isAdmin' | 'permissions'> | null
): boolean {
  if (!user) return false;
  return Boolean(
    user.id === 'fernando' ||
      user.isAdmin ||
      (user.permissions?.canManageUsers && user.permissions?.canResetData)
  );
}

function mergeUsersWithDefaults(storedUsers?: AppUser[]): AppUser[] {
  const defaultMap = new Map(APP_USERS.map((u) => [u.id, u]));
  if (!Array.isArray(storedUsers) || storedUsers.length === 0) {
    return APP_USERS.map((u) => ({
      ...u,
      isAdmin: Boolean(u.isAdmin || u.id === 'fernando'),
      permissions: { ...u.permissions },
    }));
  }

  const normalizedStored = storedUsers.map((u) => {
    const def = defaultMap.get(u.id);
    const rawRole = u.role as string;
    const migratedRole: UserRole =
      u.id === 'fernando' && rawRole === 'Gestor Geral'
        ? 'Coordenador de Planejamento'
        : u.role;
    const basePerms = def ? def.permissions : u.permissions;
    const resolvedIsAdmin =
      u.id === 'fernando'
        ? true
        : Boolean(
            u.isAdmin ??
              def?.isAdmin ??
              (u.permissions?.canManageUsers && u.permissions?.canResetData)
          );
    const mergedPerms: UserPermissions = resolvedIsAdmin
      ? createMasterPermissions()
      : migratedRole === 'ADV'
        ? createRestrictedAdvPermissions()
        : migratedRole === 'Financeiro'
          ? createRestrictedFinanceiroPermissions()
          : {
              ...basePerms,
              ...u.permissions,
              canEditPriceList:
                u.permissions?.canEditPriceList ??
                basePerms.canEditPriceList ??
                isOfficialPriceListOwner(u.id),
              canRunCostAnalysis:
                u.permissions?.canRunCostAnalysis ??
                basePerms.canRunCostAnalysis ??
                false,
              canManageFinance:
                u.permissions?.canManageFinance ??
                basePerms.canManageFinance ??
                false,
              canManageUsers:
                u.permissions?.canManageUsers ??
                basePerms.canManageUsers ??
                false,
            };

    const hasCustomEmail = Boolean(u.emailCustomized);
    const isLegacyGabriela =
      !hasCustomEmail &&
      u.id === 'gabriela' &&
      normalizeEmail(u.email || '') === 'gabriela@veja.fr';
    const resolvedEmail = isLegacyGabriela
      ? 'gabriela.moller@veja.fr'
      : u.email?.trim() ||
        def?.email ||
        `${u.id.replace(/[^a-z0-9._-]/gi, '').toLowerCase() || 'usuario'}@veja.fr`;
    const resolvedPasswordHash =
      isLegacyGabriela &&
      (!u.passwordHash || u.passwordHash === hashPassword('Veja@2027')) &&
      def?.passwordHash
        ? def.passwordHash
        : u.passwordHash || def?.passwordHash || hashPassword('Veja@2027');

    return {
      ...u,
      email: normalizeEmail(resolvedEmail),
      passwordHash: resolvedPasswordHash,
      role: migratedRole,
      roleSummary:
        u.id === 'fernando' &&
        rawRole === 'Gestor Geral' &&
        def
          ? def.roleSummary
          : u.roleSummary,
      isAdmin: resolvedIsAdmin,
      allowedDestinations:
        migratedRole === 'ADV' || migratedRole === 'Embarque Internacional'
          ? normalizeAllowedDestinations(u.allowedDestinations)
          : undefined,
      permissions: mergedPerms,
    };
  });

  const existingIds = new Set(normalizedStored.map((u) => u.id));
  const missingDefaults = APP_USERS.filter((u) => !existingIds.has(u.id)).map(
    (u) => ({
      ...u,
      permissions: { ...u.permissions },
    })
  );

  // Place new default users right after Fernando if missing
  if (missingDefaults.length === 0) {
    return normalizedStored;
  }
  const fernandoIdx = normalizedStored.findIndex((u) => u.id === 'fernando');
  if (fernandoIdx >= 0) {
    return [
      ...normalizedStored.slice(0, fernandoIdx + 1),
      ...missingDefaults,
      ...normalizedStored.slice(fernandoIdx + 1),
    ];
  }
  return [...missingDefaults, ...normalizedStored];
}

function resolveUser(usersList: AppUser[], userId: UserId): AppUser {
  return usersList.find((u) => u.id === userId) || usersList[0] || APP_USERS[0];
}

function syncFactoriesWithPriceList(
  currentFactories: Factory[],
  entries: Pick<PriceListEntry, 'factoryCode'>[]
): Factory[] {
  const orderedCodes: string[] = [];
  const seen = new Set<string>();
  entries.forEach((e) => {
    const code = e.factoryCode?.trim().toUpperCase();
    if (code && !seen.has(code)) {
      seen.add(code);
      orderedCodes.push(code);
    }
  });
  if (orderedCodes.length === 0) {
    return currentFactories;
  }

  const existingMap = new Map(
    currentFactories.map((f) => [f.code.trim().toUpperCase(), f])
  );
  return orderedCodes.map(
    (code) => existingMap.get(code) || buildFallbackFactory(code)
  );
}

function migrateRegistriesFromStored(
  rawRegistries?: Partial<PlanningRegistries>,
  options?: { resetFactoriesToPriceList?: boolean }
): PlanningRegistries {
  if (!rawRegistries?.factories) {
    return INITIAL_REGISTRIES;
  }
  const rawDestPorts = rawRegistries.destinationPorts as
    | (DestinationPort | Record<string, unknown>)[]
    | undefined;
  const hasLegacyWarehousePorts =
    Array.isArray(rawDestPorts) &&
    rawDestPorts.some((p) => p && 'facility' in p);

  const migratedWarehouses: DestinationWarehouse[] = Array.isArray(
    rawRegistries.destinationWarehouses
  )
    ? rawRegistries.destinationWarehouses
    : hasLegacyWarehousePorts
    ? (rawDestPorts || []).map((legacy, idx) => {
        const obj = legacy as Record<string, unknown>;
        const matchSeed = INITIAL_DESTINATION_WAREHOUSES.find(
          (w) =>
            w.id === obj.id ||
            w.facility === obj.facility ||
            w.refCode === obj.refCode
        );
        return {
          id: String(obj.id || `dest-${idx}`),
          refCode: String(obj.refCode || 'CLO'),
          facility: String(obj.facility || 'CD'),
          city: String(obj.city || ''),
          address:
            typeof obj.address === 'string' && obj.address
              ? obj.address
              : matchSeed?.address || '',
          defaultDestinationPortId:
            typeof obj.defaultDestinationPortId === 'string'
              ? obj.defaultDestinationPortId
              : matchSeed?.defaultDestinationPortId,
        };
      })
    : INITIAL_DESTINATION_WAREHOUSES;

  const normalizedDestPorts: DestinationPort[] =
    !hasLegacyWarehousePorts && Array.isArray(rawDestPorts)
      ? (rawDestPorts as DestinationPort[])
      : INITIAL_DESTINATION_PORTS;

  let resolvedFactories = rawRegistries.factories;
  if (options?.resetFactoriesToPriceList) {
    const storedMap = new Map(
      rawRegistries.factories.map((f) => [f.code.trim().toUpperCase(), f])
    );
    const mergedOfficial = INITIAL_FACTORIES.map((f) => {
      const existing = storedMap.get(f.code.toUpperCase());
      return existing
        ? { ...existing, city: f.city, state: f.state }
        : f;
    });
    const storedPriceList = loadStoredPriceList();
    resolvedFactories =
      storedPriceList.entries.length > 0
        ? syncFactoriesWithPriceList(
            [...mergedOfficial, ...rawRegistries.factories],
            storedPriceList.entries
          )
        : mergedOfficial;
  }

  return {
    factories: resolvedFactories,
    forwarders: rawRegistries.forwarders || INITIAL_REGISTRIES.forwarders,
    carriers: rawRegistries.carriers || INITIAL_REGISTRIES.carriers,
    customsBrokers:
      rawRegistries.customsBrokers || INITIAL_REGISTRIES.customsBrokers,
    originPorts: rawRegistries.originPorts || INITIAL_REGISTRIES.originPorts,
    destinationPorts: normalizedDestPorts,
    destinationWarehouses: migratedWarehouses,
    subsidiaries: Array.isArray(rawRegistries.subsidiaries)
      ? rawRegistries.subsidiaries
      : INITIAL_SUBSIDIARIES,
  };
}

function loadDedicatedStoredUsers(): AppUser[] | undefined {
  try {
    const raw = localStorage.getItem(USERS_STORAGE_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed as AppUser[];
    }
    if (
      parsed &&
      typeof parsed === 'object' &&
      Array.isArray((parsed as { users?: unknown }).users)
    ) {
      return (parsed as { users: AppUser[] }).users;
    }
  } catch {
    // Ignore storage read errors
  }
  return undefined;
}

function loadInitialState(): StoredState {
  const dedicatedUsers = loadDedicatedStoredUsers();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredState>;
      if (Array.isArray(parsed.orders) && Array.isArray(parsed.shipments)) {
        const users = mergeUsersWithDefaults(
          dedicatedUsers && dedicatedUsers.length > 0
            ? dedicatedUsers
            : parsed.users
        );
        const validUser = users.some((u) => u.id === parsed.activeUserId)
          ? (parsed.activeUserId as UserId)
          : 'fernando';
        return {
          activeUserId: validUser,
          users,
          orders: parsed.orders,
          shipments: parsed.shipments,
          notifications: Array.isArray(parsed.notifications)
            ? parsed.notifications
            : INITIAL_NOTIFICATIONS,
          auditLogs: Array.isArray(parsed.auditLogs)
            ? parsed.auditLogs.map((log) =>
                log.userId === 'fernando' &&
                (log.userRole as string) === 'Gestor Geral'
                  ? { ...log, userRole: 'Coordenador de Planejamento' }
                  : log
              )
            : INITIAL_AUDIT_LOGS,
          registries: migrateRegistriesFromStored(parsed.registries),
          forecasts: Array.isArray(parsed.forecasts) ? parsed.forecasts : [],
          consolidationRequests: Array.isArray(parsed.consolidationRequests)
            ? parsed.consolidationRequests
            : [],
          creditInsuranceConfigs: normalizeCreditInsuranceConfigs(
            parsed.creditInsuranceConfigs
          ),
        };
      }
    }

    // Na transição para v11, preserva cadastros e usuários, atualiza regiões das fábricas (CE/RS/PT)
    // e carrega os embarques simulados de DROP 1 e DROP 2 para todos os destinos e fábricas.
    const legacyRaw =
      localStorage.getItem(LEGACY_STORAGE_KEY_V10) ||
      localStorage.getItem(LEGACY_STORAGE_KEY_V9) ||
      localStorage.getItem(LEGACY_STORAGE_KEY_V8) ||
      localStorage.getItem(LEGACY_STORAGE_KEY_V7);
    if (legacyRaw) {
      const legacyParsed = JSON.parse(legacyRaw) as Partial<StoredState>;
      const users = mergeUsersWithDefaults(
        dedicatedUsers && dedicatedUsers.length > 0
          ? dedicatedUsers
          : legacyParsed.users
      );
      const validUser = users.some((u) => u.id === legacyParsed.activeUserId)
        ? (legacyParsed.activeUserId as UserId)
        : 'fernando';
      return {
        activeUserId: validUser,
        users,
        orders: INITIAL_ORDERS,
        shipments: INITIAL_SHIPMENTS,
        notifications: INITIAL_NOTIFICATIONS,
        auditLogs: [],
        registries: migrateRegistriesFromStored(legacyParsed.registries, {
          resetFactoriesToPriceList: true,
        }),
        forecasts: Array.isArray(legacyParsed.forecasts)
          ? legacyParsed.forecasts
          : [],
        consolidationRequests: Array.isArray(
          legacyParsed.consolidationRequests
        )
          ? legacyParsed.consolidationRequests
          : [],
        creditInsuranceConfigs: normalizeCreditInsuranceConfigs(
          legacyParsed.creditInsuranceConfigs
        ),
      };
    }
  } catch {
    // Ignore storage read errors and fall back to seed data
  }
  const storedPriceList = loadStoredPriceList();
  const initialRegistries =
    storedPriceList.entries.length > 0
      ? {
          ...INITIAL_REGISTRIES,
          factories: syncFactoriesWithPriceList(
            INITIAL_FACTORIES,
            storedPriceList.entries
          ),
        }
      : INITIAL_REGISTRIES;
  return {
    activeUserId: 'fernando',
    users: mergeUsersWithDefaults(dedicatedUsers),
    orders: INITIAL_ORDERS,
    shipments: INITIAL_SHIPMENTS,
    notifications: INITIAL_NOTIFICATIONS,
    auditLogs: INITIAL_AUDIT_LOGS,
    registries: initialRegistries,
    forecasts: [],
    consolidationRequests: [],
    creditInsuranceConfigs: DEFAULT_CREDIT_INSURANCE.map((c) => ({ ...c })),
  };
}

function loadStoredAuthUserId(usersList: AppUser[]): UserId | null {
  try {
    const raw = localStorage.getItem(AUTH_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { authenticatedUserId?: string };
    if (
      parsed.authenticatedUserId &&
      usersList.some((u) => u.id === parsed.authenticatedUserId)
    ) {
      return parsed.authenticatedUserId;
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

export const PlanningProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [state, setState] = useState<StoredState>(loadInitialState);
  const [authenticatedUserId, setAuthenticatedUserId] = useState<UserId | null>(
    () => loadStoredAuthUserId(loadInitialState().users)
  );
  const [simulatedUserId, setSimulatedUserId] = useState<UserId | null>(null);
  const [priceListState, setPriceListState] =
    useState<StoredPriceListState>(loadStoredPriceList);
  const [sapReportState, setSapReportState] =
    useState<StoredSapReportState>(loadStoredSapReport);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state]);

  useEffect(() => {
    try {
      localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(state.users));
    } catch {
      // Ignore storage quota errors
    }
  }, [state.users]);

  useEffect(() => {
    try {
      if (authenticatedUserId) {
        localStorage.setItem(
          AUTH_SESSION_STORAGE_KEY,
          JSON.stringify({ authenticatedUserId })
        );
      } else {
        localStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [authenticatedUserId]);

  useEffect(() => {
    try {
      localStorage.setItem(
        PRICE_LIST_STORAGE_KEY,
        JSON.stringify(priceListState)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [priceListState]);

  useEffect(() => {
    try {
      localStorage.setItem(
        SAP_REPORT_STORAGE_KEY,
        JSON.stringify(sapReportState)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [sapReportState]);

  const authenticatedUser = useMemo(() => {
    if (!authenticatedUserId) return null;
    return state.users.find((u) => u.id === authenticatedUserId) || null;
  }, [state.users, authenticatedUserId]);

  const canSimulateUsers = Boolean(
    authenticatedUser && isMasterAdminUser(authenticatedUser)
  );

  const isSimulating = Boolean(
    canSimulateUsers &&
      simulatedUserId &&
      authenticatedUser &&
      simulatedUserId !== authenticatedUser.id &&
      state.users.some((u) => u.id === simulatedUserId)
  );

  const effectiveUserId =
    isSimulating && simulatedUserId
      ? simulatedUserId
      : authenticatedUser?.id || state.activeUserId;

  const currentUser = resolveUser(state.users, effectiveUserId);

  useEffect(() => {
    if (authenticatedUser && state.activeUserId !== effectiveUserId) {
      setState((prev) => ({
        ...prev,
        activeUserId: effectiveUserId,
      }));
    }
  }, [authenticatedUser, effectiveUserId, state.activeUserId]);

  const login: PlanningContextValue['login'] = (email, password) => {
    const cleanEmail = normalizeEmail(email);
    if (!cleanEmail || !password) {
      return {
        ok: false,
        error: 'Informe seu e-mail corporativo e sua senha.',
      };
    }

    const matched = state.users.find(
      (u) => normalizeEmail(u.email || '') === cleanEmail
    );
    if (!matched || !verifyPassword(password, matched.passwordHash)) {
      return {
        ok: false,
        error: 'E-mail corporativo ou senha inválidos.',
      };
    }

    setSimulatedUserId(null);
    setAuthenticatedUserId(matched.id);
    setState((prev) => ({
      ...prev,
      activeUserId: matched.id,
    }));
    return { ok: true };
  };

  const logout = () => {
    setSimulatedUserId(null);
    setAuthenticatedUserId(null);
    try {
      localStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  };

  const startSimulation = (userId: UserId) => {
    if (!canSimulateUsers || !authenticatedUser) return;
    if (!state.users.some((u) => u.id === userId)) return;

    if (userId === authenticatedUser.id) {
      setSimulatedUserId(null);
      setState((prev) => ({
        ...prev,
        activeUserId: authenticatedUser.id,
      }));
      return;
    }

    setSimulatedUserId(userId);
    setState((prev) => ({
      ...prev,
      activeUserId: userId,
    }));
  };

  const stopSimulation = () => {
    setSimulatedUserId(null);
    if (authenticatedUser) {
      setState((prev) => ({
        ...prev,
        activeUserId: authenticatedUser.id,
      }));
    }
  };

  const pushNotification = (
    draft: Omit<AppNotification, 'id' | 'createdAt' | 'read'>
  ): AppNotification => ({
    ...draft,
    id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
    read: false,
  });

  const buildAuditEntry = (
    user: AppUser,
    area: AuditArea,
    action: string,
    entityRef: string,
    details: string
  ): AuditLogEntry => ({
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    userId: user.id,
    userName: user.name,
    userRole: user.role,
    area,
    action,
    entityRef,
    details,
  });

  const updateSkuExFactory: PlanningContextValue['updateSkuExFactory'] = (
    poId,
    skuId,
    newLastXfDate,
    reason,
    notes
  ) => {
    const activeUser = resolveUser(state.users, state.activeUserId);
    if (!activeUser.permissions.canEditExFactory) return;

    setState((prev) => {
      const user =
        resolveUser(prev.users, prev.activeUserId);
      if (!user.permissions.canEditExFactory) return prev;

      const order = prev.orders.find((o) => o.id === poId);
      const sku = order?.skus.find((s) => s.id === skuId);
      if (!order || !sku) return prev;

      const linkedShipments = prev.shipments.filter((s) =>
        s.allocations.some((a) => a.skuId === skuId)
      );

      const activeConflicts = linkedShipments.filter(
        (s) =>
          Boolean(s.cargoDeadline) &&
          s.status !== 'Em Trânsito' &&
          s.status !== 'No Destino' &&
          s.status !== 'Entregue no CD' &&
          newLastXfDate > (s.cargoDeadline as string)
      );

      const dateMovedLater = newLastXfDate > sku.lastXfDate;
      const todayStr = new Date().toISOString().slice(0, 10);
      const daysUntilNewXf = diffDays(todayStr, newLastXfDate);
      const hasPendingInstruction =
        linkedShipments.length === 0 ||
        linkedShipments.some((s) => s.instructionStatus === 'Pendente');

      const updatedOrders = prev.orders.map((o) => {
        if (o.id !== poId) return o;
        return {
          ...o,
          skus: o.skus.map((s) =>
            s.id === skuId
              ? {
                  ...s,
                  lastXfDate: newLastXfDate,
                  confirmationReason: reason,
                  notes: notes !== undefined ? notes : s.notes,
                }
              : s
          ),
        };
      });

      const newNotifs: AppNotification[] = [];

      if (activeConflicts.length > 0) {
        const refs = activeConflicts
          .map((s) => shipmentRefLabel(s))
          .join(', ');
        newNotifs.push(
          pushNotification({
            title: `ALERTA CRÍTICO: Ex-Factory impacta ${refs}`,
            message: `PO ${order.poNumber} · SKU ${sku.materialCode} (${order.vendor}) alterado para ${formatDateBR(newLastXfDate)} (${reason}) por ${user.name}, ultrapassando Deadline (${refs}).`,
            severity: 'critical',
            audience: 'Embarque Internacional',
            relatedPoNumber: order.poNumber,
            relatedBooking:
              activeConflicts[0].freightBooking ||
              activeConflicts[0].vejaReference,
            relatedShipmentId: activeConflicts[0].id,
            destinationHub:
              activeConflicts[0].destinationFacility || order.destinationHub,
            category: 'Ex-Factory',
          })
        );
      } else if (hasPendingInstruction && daysUntilNewXf <= 14) {
        newNotifs.push(
          pushNotification({
            title: `Pronto em <= 2 semanas sem Instrução (${order.poNumber})`,
            message: `SKU ${sku.materialCode} (${order.vendor}) ficará pronto em ${formatDateBR(newLastXfDate)} e está sem instrução de embarque.`,
            severity: 'warning',
            audience: 'Embarque Internacional',
            relatedPoNumber: order.poNumber,
            destinationHub: order.destinationHub,
            category: 'Instrução',
          })
        );
      } else if (linkedShipments.length > 0 && dateMovedLater) {
        const refs = linkedShipments
          .map((s) => shipmentRefLabel(s))
          .join(', ');
        newNotifs.push(
          pushNotification({
            title: `Last XF atualizado em pedido alocado (${order.poNumber})`,
            message: `SKU ${sku.materialCode} atualizado para ${formatDateBR(newLastXfDate)} (${reason}) por ${user.name}. Vinculado a ${refs}.`,
            severity: 'warning',
            audience: 'Embarque Internacional',
            relatedPoNumber: order.poNumber,
            relatedBooking:
              linkedShipments[0].freightBooking ||
              linkedShipments[0].vejaReference,
            relatedShipmentId: linkedShipments[0].id,
            destinationHub:
              linkedShipments[0].destinationFacility || order.destinationHub,
            category: 'Ex-Factory',
          })
        );
      } else if (newLastXfDate !== sku.lastXfDate) {
        newNotifs.push(
          pushNotification({
            title: `Ex-Factory atualizado — PO ${order.poNumber}`,
            message: `SKU ${sku.materialCode} (${order.vendor}) alterado de ${formatDateBR(sku.lastXfDate)} para ${formatDateBR(newLastXfDate)} (${reason}) por ${user.name}.`,
            severity: dateMovedLater ? 'warning' : 'info',
            audience: 'Planejamento de Produção',
            relatedPoNumber: order.poNumber,
            destinationHub: order.destinationHub,
            category: 'Ex-Factory',
          })
        );
      }

      const logEntry = buildAuditEntry(
        user,
        'Produção',
        'Ex-Factory Atualizado',
        `PO ${order.poNumber} · SKU ${sku.materialCode}`,
        `Last XF alterado de ${formatDateBR(sku.lastXfDate)} para ${formatDateBR(newLastXfDate)} (${reason})${notes ? ` — Obs: ${notes}` : ''}.`
      );

      return {
        ...prev,
        orders: updatedOrders,
        notifications: [...newNotifs, ...prev.notifications],
        auditLogs: [logEntry, ...prev.auditLogs],
      };
    });
  };

  const updateOrderReview: PlanningContextValue['updateOrderReview'] = (
    poId,
    status,
    reviewer,
    notes
  ) => {
    if (!currentUser.permissions.canEditReview) return;

    setState((prev) => {
      const user =
        resolveUser(prev.users, prev.activeUserId);
      if (!user.permissions.canEditReview) return prev;

      const order = prev.orders.find((o) => o.id === poId);
      if (!order) return prev;

      const updatedOrders = prev.orders.map((o) =>
        o.id === poId
          ? {
              ...o,
              reviewStatus: status,
              reviewer,
              reviewedAt: new Date().toISOString().slice(0, 10),
              technicalNotes: notes !== undefined ? notes : o.technicalNotes,
            }
          : o
      );

      const notif = pushNotification({
        title: `Revisão ${status} — PO ${order.poNumber}`,
        message: `Pedido ${order.poNumber} (${order.vendor}) marcado como Revisão ${status} por ${reviewer}.`,
        severity: status === 'Liberada' ? 'success' : 'warning',
        audience: 'Planejamento de Produção',
        relatedPoNumber: order.poNumber,
        destinationHub: order.destinationHub,
        category: 'Revisão Técnica',
      });

      const logEntry = buildAuditEntry(
        user,
        'Revisão Técnica',
        `Revisão ${status}`,
        `PO ${order.poNumber} (${order.vendor})`,
        `Status alterado de ${order.reviewStatus} para ${status} · Responsável: ${reviewer}.`
      );

      return {
        ...prev,
        orders: updatedOrders,
        notifications: [notif, ...prev.notifications],
        auditLogs: [logEntry, ...prev.auditLogs],
      };
    });
  };

  const createShipment: PlanningContextValue['createShipment'] = (payload) => {
    if (!currentUser.permissions.canManageShipments) return null;
    if (!payload.vejaReference.trim()) return null;

    const now = new Date().toISOString();
    const shipmentId = `ship-${Date.now()}`;
    const cleanFreightBooking = payload.freightBooking?.trim() || undefined;
    const cleanCarrierBooking = payload.carrierBooking?.trim() || undefined;
    const cleanForwarder =
      payload.modalType === 'Rodoviário'
        ? ''
        : payload.freightForwarder?.trim() || '';
    const cleanCarrier =
      payload.modalType === 'Rodoviário'
        ? payload.carrierName?.trim() || ''
        : payload.carrierName?.trim() || undefined;
    const hasPartner =
      payload.modalType === 'Rodoviário'
        ? Boolean(cleanCarrier)
        : Boolean(cleanForwarder);
    const newAllocations: ShipmentAllocation[] = payload.allocations.map(
      (a, idx) => ({
        id: `alloc-${Date.now()}-${idx}`,
        poId: a.poId,
        skuId: a.skuId,
        allocatedPairs: a.allocatedPairs,
        allocatedAt: now.slice(0, 10),
        notes: a.notes,
      })
    );

    const newShipment: Shipment = {
      id: shipmentId,
      vejaReference: payload.vejaReference.trim(),
      modalType: payload.modalType,
      freightBooking: cleanFreightBooking,
      carrierBooking: cleanCarrierBooking,
      bookingState: cleanCarrierBooking ? 'Confirmado' : 'Pendente',
      draftStatus: 'Pendente',
      instructionStatus: 'Pendente',
      instructionQuoting: !hasPartner,
      originCode: payload.originCode,
      originName: payload.originName,
      destinationPortCode: payload.destinationPortCode?.trim() || undefined,
      destinationPortName: payload.destinationPortName?.trim() || undefined,
      destinationFacility: payload.destinationFacility,
      destinationCity: payload.destinationCity,
      destinationWarehouseAddress:
        payload.destinationWarehouseAddress?.trim() || undefined,
      vessel: payload.vessel?.trim() || undefined,
      voyage: payload.voyage?.trim() || undefined,
      freightForwarder: cleanForwarder,
      carrierName: cleanCarrier || undefined,
      customsBroker: payload.customsBroker?.trim() || undefined,
      equipmentType: payload.equipmentType,
      equipmentCount: payload.equipmentCount,
      containerNumbers: payload.containerNumbers?.trim() || undefined,
      cargoDeadline: payload.cargoDeadline || undefined,
      sailingDate: payload.sailingDate || undefined,
      etdDate: payload.etdDate || undefined,
      etaDate: payload.etaDate || undefined,
      plannedDeliveryDate:
        payload.plannedDeliveryDate || payload.etaDate || undefined,
      arrivalWarehouseDate: payload.arrivalWarehouseDate || undefined,
      status: cleanCarrierBooking ? 'Booking Confirmado' : 'Planejado',
      consolidationRequestCode: payload.consolidationRequestCode?.trim() || undefined,
      consigneeInfo: payload.consigneeInfo,
      allocations: newAllocations,
      freightQuote: payload.freightQuote
        ? { ...payload.freightQuote, id: `fq-${Date.now()}` }
        : undefined,
      createdAt: now,
      updatedAt: now,
    };

    setState((prev) => {
      const user =
        resolveUser(prev.users, prev.activeUserId);
      if (!user.permissions.canManageShipments) return prev;

      const totalPairs = newAllocations.reduce(
        (s, a) => s + a.allocatedPairs,
        0
      );
      const refLabel = shipmentRefLabel(newShipment);
      const quoteNote =
        payload.modalType === 'Rodoviário'
          ? cleanCarrier
            ? `Transportador: ${cleanCarrier} (sem cotação)`
            : 'Sem transportador definido (Em Cotação)'
          : cleanForwarder
          ? `Agente: ${cleanForwarder} (sem cotação)`
          : 'Sem agente definido (Em Cotação)';
      const notif = pushNotification({
        title: `Novo Embarque Criado — ${newShipment.vejaReference}`,
        message: `${refLabel} (${newShipment.modalType} · ${newShipment.originCode} → ${newShipment.destinationCity}) criado por ${user.name} com ${totalPairs.toLocaleString('pt-BR')} pares · ${quoteNote}.`,
        severity: 'info',
        audience: 'Ambas Equipes',
        relatedBooking:
          cleanFreightBooking ||
          cleanCarrierBooking ||
          newShipment.vejaReference,
        relatedShipmentId: newShipment.id,
        destinationHub: newShipment.destinationFacility,
        category: 'Embarque',
      });

      const logEntry = buildAuditEntry(
        user,
        'Embarques',
        'Novo Embarque Criado',
        `${newShipment.vejaReference}${cleanFreightBooking ? ` · FB SAP ${cleanFreightBooking}` : ''}`,
        `Modal ${newShipment.modalType} · ${newShipment.equipmentCount}×${newShipment.equipmentType} · ${totalPairs.toLocaleString('pt-BR')} pares (${newAllocations.length} SKU(s)) · ${quoteNote}.`
      );

      return {
        ...prev,
        shipments: [newShipment, ...prev.shipments],
        notifications: [notif, ...prev.notifications],
        auditLogs: [logEntry, ...prev.auditLogs],
      };
    });

    return newShipment;
  };

  const allocateSkusToExistingShipment: PlanningContextValue['allocateSkusToExistingShipment'] =
    (shipmentId, items) => {
      if (!currentUser.permissions.canManageShipments) return;

      setState((prev) => {
        const user =
          resolveUser(prev.users, prev.activeUserId);
        if (!user.permissions.canManageShipments) return prev;

        const targetShipment = prev.shipments.find((s) => s.id === shipmentId);
        if (!targetShipment) return prev;
        const now = new Date().toISOString().slice(0, 10);

        const updatedShipments = prev.shipments.map((s) => {
          if (s.id !== shipmentId) return s;
          const nextAllocs = [...s.allocations];
          items.forEach((incoming, idx) => {
            const existingIdx = nextAllocs.findIndex(
              (a) => a.skuId === incoming.skuId
            );
            if (existingIdx >= 0) {
              nextAllocs[existingIdx] = {
                ...nextAllocs[existingIdx],
                allocatedPairs:
                  nextAllocs[existingIdx].allocatedPairs +
                  incoming.allocatedPairs,
                notes: incoming.notes || nextAllocs[existingIdx].notes,
              };
            } else {
              nextAllocs.push({
                id: `alloc-${Date.now()}-${idx}`,
                poId: incoming.poId,
                skuId: incoming.skuId,
                allocatedPairs: incoming.allocatedPairs,
                allocatedAt: now,
                notes: incoming.notes,
              });
            }
          });
          return {
            ...s,
            allocations: nextAllocs,
            updatedAt: new Date().toISOString(),
          };
        });

        const addedPairs = items.reduce((sum, i) => sum + i.allocatedPairs, 0);
        const refLabel = shipmentRefLabel(targetShipment);
        const notif = pushNotification({
          title: `SKUs alocados em ${refLabel}`,
          message: `${addedPairs.toLocaleString('pt-BR')} pares vinculados ao embarque ${targetShipment.vejaReference} por ${user.name}.`,
          severity: 'info',
          audience: 'Embarque Internacional',
          relatedBooking:
            targetShipment.freightBooking || targetShipment.vejaReference,
          relatedShipmentId: targetShipment.id,
          destinationHub: targetShipment.destinationFacility,
          category: 'Embarque',
        });

        const logEntry = buildAuditEntry(
          user,
          'Embarques',
          'SKUs Alocados ao Embarque',
          refLabel,
          `${items.length} SKU(s) adicionados (${addedPairs.toLocaleString('pt-BR')} pares).`
        );

        return {
          ...prev,
          shipments: updatedShipments,
          notifications: [notif, ...prev.notifications],
          auditLogs: [logEntry, ...prev.auditLogs],
        };
      });
    };

  const updateAllocationInShipment: PlanningContextValue['updateAllocationInShipment'] =
    (shipmentId, allocationId, newPairs, reasonNote) => {
      if (!currentUser.permissions.canManageShipments) return;

      setState((prev) => {
        const user =
          resolveUser(prev.users, prev.activeUserId);
        if (!user.permissions.canManageShipments) return prev;

        const shipment = prev.shipments.find((s) => s.id === shipmentId);
        const alloc = shipment?.allocations.find((a) => a.id === allocationId);
        const order = prev.orders.find((o) => o.id === alloc?.poId);
        const sku = order?.skus.find((s) => s.id === alloc?.skuId);
        if (!shipment || !alloc || !order || !sku) return prev;

        const updatedShipments = prev.shipments.map((s) => {
          if (s.id !== shipmentId) return s;
          return {
            ...s,
            updatedAt: new Date().toISOString(),
            allocations: s.allocations.map((a) =>
              a.id === allocationId
                ? {
                    ...a,
                    allocatedPairs: newPairs,
                    notes: reasonNote || a.notes,
                  }
                : a
            ),
          };
        });

        const diff = alloc.allocatedPairs - newPairs;
        const refLabel = shipmentRefLabel(shipment);
        const notif = pushNotification({
          title: `Embarque Parcial Ajustado — ${refLabel}`,
          message: `PO ${order.poNumber} · SKU ${sku.materialCode} ajustado para ${newPairs} pares por ${user.name}.${diff > 0 ? ` Saldo de ${diff} pares voltou para Saldo a Embarcar.` : ''}`,
          severity: 'warning',
          audience: 'Ambas Equipes',
          relatedPoNumber: order.poNumber,
          relatedBooking: shipment.freightBooking || shipment.vejaReference,
          relatedShipmentId: shipment.id,
          destinationHub: shipment.destinationFacility,
          category: 'Embarque',
        });

        const logEntry = buildAuditEntry(
          user,
          'Embarques',
          'Embarque Parcial Ajustado',
          `${refLabel} · PO ${order.poNumber}`,
          `SKU ${sku.materialCode} alterado de ${alloc.allocatedPairs} para ${newPairs} pares.${reasonNote ? ` Motivo: ${reasonNote}` : ''}`
        );

        return {
          ...prev,
          shipments: updatedShipments,
          notifications: [notif, ...prev.notifications],
          auditLogs: [logEntry, ...prev.auditLogs],
        };
      });
    };

  const removeAllocationFromShipment: PlanningContextValue['removeAllocationFromShipment'] =
    (shipmentId, allocationId, reasonNote) => {
      if (!currentUser.permissions.canManageShipments) return;

      setState((prev) => {
        const user =
          resolveUser(prev.users, prev.activeUserId);
        if (!user.permissions.canManageShipments) return prev;

        const shipment = prev.shipments.find((s) => s.id === shipmentId);
        const alloc = shipment?.allocations.find((a) => a.id === allocationId);
        const order = prev.orders.find((o) => o.id === alloc?.poId);
        const sku = order?.skus.find((s) => s.id === alloc?.skuId);
        if (!shipment || !alloc || !order || !sku) return prev;

        const updatedShipments = prev.shipments.map((s) => {
          if (s.id !== shipmentId) return s;
          return {
            ...s,
            updatedAt: new Date().toISOString(),
            allocations: s.allocations.filter((a) => a.id !== allocationId),
          };
        });

        const refLabel = shipmentRefLabel(shipment);
        const notif = pushNotification({
          title: `SKU retirado — ${refLabel}`,
          message: `PO ${order.poNumber} · SKU ${sku.materialCode} (${alloc.allocatedPairs} pares) removido do embarque por ${user.name}.${reasonNote ? ` Motivo: ${reasonNote}.` : ''}`,
          severity: 'warning',
          audience: 'Ambas Equipes',
          relatedPoNumber: order.poNumber,
          relatedBooking: shipment.freightBooking || shipment.vejaReference,
          relatedShipmentId: shipment.id,
          destinationHub: shipment.destinationFacility,
          category: 'Embarque',
        });

        const logEntry = buildAuditEntry(
          user,
          'Embarques',
          'SKU Removido do Embarque',
          `${refLabel} · PO ${order.poNumber}`,
          `SKU ${sku.materialCode} (${alloc.allocatedPairs} pares) removido e devolvido para Saldo a Embarcar.${reasonNote ? ` Motivo: ${reasonNote}` : ''}`
        );

        return {
          ...prev,
          shipments: updatedShipments,
          notifications: [notif, ...prev.notifications],
          auditLogs: [logEntry, ...prev.auditLogs],
        };
      });
    };

  const updateShipmentStatus: PlanningContextValue['updateShipmentStatus'] = (
    shipmentId,
    nextStatus,
    options
  ) => {
    if (!currentUser.permissions.canManageShipments) return;

    setState((prev) => {
      const user =
        resolveUser(prev.users, prev.activeUserId);
      if (!user.permissions.canManageShipments) return prev;

      const target = prev.shipments.find((s) => s.id === shipmentId);
      if (!target) return prev;
      const today = new Date().toISOString().slice(0, 10);
      const confirmedEtd =
        nextStatus === 'Em Trânsito' && options?.departureActualDate
          ? options.departureActualDate
          : undefined;

      const updatedShipments = prev.shipments.map((s) => {
        if (s.id !== shipmentId) return s;
        return {
          ...s,
          status: nextStatus,
          instructionStatus:
            nextStatus === 'Instrução Enviada' ||
            nextStatus === 'Booking Confirmado' ||
            nextStatus === 'Em Trânsito' ||
            nextStatus === 'No Destino' ||
            nextStatus === 'Entregue no CD'
              ? 'Enviada'
              : s.instructionStatus,
          instructionQuoting:
            nextStatus === 'Planejado' || nextStatus === 'Instrução Enviada'
              ? s.instructionQuoting
              : false,
          departureActualDate:
            confirmedEtd ||
            (nextStatus === 'Em Trânsito' && !s.departureActualDate
              ? today
              : s.departureActualDate),
          actualEtaDate:
            nextStatus === 'No Destino' && !s.actualEtaDate
              ? today
              : s.actualEtaDate,
          arrivalWarehouseDate:
            nextStatus === 'Entregue no CD' && !s.arrivalWarehouseDate
              ? today
              : s.arrivalWarehouseDate,
          updatedAt: new Date().toISOString(),
        };
      });

      const refLabel = shipmentRefLabel(target);
      const etdNote = confirmedEtd
        ? ` (ETD confirmado: ${formatDateBR(confirmedEtd)})`
        : '';
      const notif = pushNotification({
        title: `Status: ${nextStatus} — ${refLabel}`,
        message: `${target.vejaReference}${target.vessel ? ` (${target.vessel})` : ''} avançou para "${nextStatus}"${etdNote} por ${user.name}.`,
        severity: nextStatus === 'Entregue no CD' ? 'success' : 'info',
        audience: 'Ambas Equipes',
        relatedBooking: target.freightBooking || target.vejaReference,
        relatedShipmentId: target.id,
        destinationHub: target.destinationFacility,
        category: 'Embarque',
      });

      const logEntry = buildAuditEntry(
        user,
        'Embarques',
        'Status do Embarque Alterado',
        refLabel,
        `Status alterado de "${target.status}" para "${nextStatus}"${etdNote}.`
      );

      return {
        ...prev,
        shipments: updatedShipments,
        notifications: [notif, ...prev.notifications],
        auditLogs: [logEntry, ...prev.auditLogs],
      };
    });
  };

  const archiveShipment: PlanningContextValue['archiveShipment'] = (
    shipmentId,
    deliveryDate
  ) => {
    if (!currentUser.permissions.canManageShipments) return;

    setState((prev) => {
      const user = resolveUser(prev.users, prev.activeUserId);
      if (!user.permissions.canManageShipments) return prev;

      const target = prev.shipments.find((s) => s.id === shipmentId);
      if (!target || target.archived) return prev;
      if (target.status !== 'Entregue no CD') return prev;

      const now = new Date().toISOString();
      const confirmedDelivery =
        deliveryDate || target.arrivalWarehouseDate || now.slice(0, 10);

      const updatedShipments = prev.shipments.map((s) =>
        s.id === shipmentId
          ? {
              ...s,
              arrivalWarehouseDate: confirmedDelivery,
              archived: true,
              archivedAt: now,
              archivedBy: user.name,
              updatedAt: now,
            }
          : s
      );

      const refLabel = shipmentRefLabel(target);
      const logEntry = buildAuditEntry(
        user,
        'Embarques',
        'Embarque Arquivado',
        refLabel,
        `Entrega no CD confirmada (${formatDateBR(confirmedDelivery)}) e embarque arquivado por ${user.name}.`
      );

      return {
        ...prev,
        shipments: updatedShipments,
        auditLogs: [logEntry, ...prev.auditLogs],
      };
    });
  };

  const unarchiveShipment: PlanningContextValue['unarchiveShipment'] = (
    shipmentId
  ) => {
    if (!currentUser.permissions.canManageShipments) return;

    setState((prev) => {
      const user = resolveUser(prev.users, prev.activeUserId);
      if (!user.permissions.canManageShipments) return prev;

      const target = prev.shipments.find((s) => s.id === shipmentId);
      if (!target || !target.archived) return prev;

      const now = new Date().toISOString();
      const updatedShipments = prev.shipments.map((s) =>
        s.id === shipmentId
          ? {
              ...s,
              archived: false,
              archivedAt: undefined,
              archivedBy: undefined,
              updatedAt: now,
            }
          : s
      );

      const refLabel = shipmentRefLabel(target);
      const logEntry = buildAuditEntry(
        user,
        'Embarques',
        'Embarque Desarquivado',
        refLabel,
        `Embarque restaurado para a lista de embarques ativos por ${user.name}.`
      );

      return {
        ...prev,
        shipments: updatedShipments,
        auditLogs: [logEntry, ...prev.auditLogs],
      };
    });
  };

  const updateShipmentDetails: PlanningContextValue['updateShipmentDetails'] = (
    shipmentId,
    patch
  ) => {
    const isInvoiceCheckOnly =
      Object.keys(patch).length === 1 && 'invoiceCheck' in patch;
    const canEdit =
      currentUser.permissions.canManageShipments ||
      (isInvoiceCheckOnly && currentUser.permissions.canRunCostAnalysis);
    if (!canEdit) return;

    setState((prev) => {
      const user =
        resolveUser(prev.users, prev.activeUserId);
      const userCanEdit =
        user.permissions.canManageShipments ||
        (isInvoiceCheckOnly && user.permissions.canRunCostAnalysis);
      if (!userCanEdit) return prev;

      const target = prev.shipments.find((s) => s.id === shipmentId);
      if (!target) return prev;

      const changes: string[] = [];
      if (
        patch.freightBooking !== undefined &&
        patch.freightBooking !== target.freightBooking
      ) {
        changes.push(
          `Freight Booking (SAP): ${target.freightBooking || '—'} → ${patch.freightBooking || '—'}`
        );
      }
      if (
        patch.carrierBooking !== undefined &&
        patch.carrierBooking !== target.carrierBooking
      ) {
        changes.push(
          `Booking Cia: ${target.carrierBooking || '—'} → ${patch.carrierBooking || '—'}`
        );
      }
      if (
        patch.shippingLine !== undefined &&
        patch.shippingLine !== target.shippingLine
      ) {
        changes.push(
          `Cia Marítima/Aérea: ${target.shippingLine || '—'} → ${patch.shippingLine || '—'}`
        );
      }
      if (
        patch.invoiceNumber !== undefined &&
        patch.invoiceNumber !== target.invoiceNumber
      ) {
        changes.push(
          `Invoice: ${target.invoiceNumber || '—'} → ${patch.invoiceNumber || '—'}`
        );
      }
      if (
        patch.ptaxRate !== undefined &&
        patch.ptaxRate !== target.ptaxRate
      ) {
        changes.push(
          `PTAX: ${target.ptaxRate ?? '—'} → ${patch.ptaxRate ?? '—'}`
        );
      }
      if (
        patch.invoiceCurrency !== undefined &&
        patch.invoiceCurrency !== target.invoiceCurrency
      ) {
        changes.push(
          `Moeda Invoice: ${target.invoiceCurrency || 'USD'} → ${patch.invoiceCurrency}`
        );
      }
      if (patch.modalType && patch.modalType !== target.modalType) {
        changes.push(`Modal: ${target.modalType} → ${patch.modalType}`);
      }
      if (patch.bookingState && patch.bookingState !== target.bookingState) {
        changes.push(`Booking: ${target.bookingState} → ${patch.bookingState}`);
      }
      if (patch.draftStatus && patch.draftStatus !== target.draftStatus) {
        changes.push(`Draft: ${target.draftStatus} → ${patch.draftStatus}`);
      }
      if (
        (patch.equipmentType && patch.equipmentType !== target.equipmentType) ||
        (patch.equipmentCount && patch.equipmentCount !== target.equipmentCount)
      ) {
        changes.push(
          `Equipamento: ${patch.equipmentCount || target.equipmentCount}×${patch.equipmentType || target.equipmentType}`
        );
      }
      if (patch.vessel !== undefined && patch.vessel !== target.vessel) {
        changes.push(`Navio: ${target.vessel || '—'} → ${patch.vessel || '—'}`);
      }
      if (patch.voyage !== undefined && patch.voyage !== target.voyage) {
        changes.push(`Viagem: ${target.voyage || '—'} → ${patch.voyage || '—'}`);
      }
      if (
        patch.containerNumbers !== undefined &&
        patch.containerNumbers !== target.containerNumbers
      ) {
        changes.push(
          `Containers/Equipamento: ${target.containerNumbers || '—'} → ${patch.containerNumbers || '—'}`
        );
      }
      if (
        patch.transportDocNumber !== undefined &&
        patch.transportDocNumber !== target.transportDocNumber
      ) {
        changes.push(
          `AWB/HBL/CRT: ${target.transportDocNumber || '—'} → ${patch.transportDocNumber || '—'}`
        );
      }
      if (patch.factoryInvoices !== undefined) {
        const factorySummary = Object.values(patch.factoryInvoices)
          .map(
            (fi) =>
              `${fi.factoryCode}: ${fi.invoiceNumber || '—'} (${fi.invoiceCurrency}${fi.ptaxRate ? ` @ ${fi.ptaxRate}` : ''})`
          )
          .join(' | ');
        if (factorySummary) {
          changes.push(`Invoices por Fábrica: ${factorySummary}`);
        }
      }
      if (
        patch.freightForwarder !== undefined &&
        patch.freightForwarder !== target.freightForwarder
      ) {
        changes.push(
          `Agente Origem: ${target.freightForwarder || 'Sem agente'} → ${patch.freightForwarder || 'Sem agente'}`
        );
      }
      if (
        patch.destinationForwarder !== undefined &&
        patch.destinationForwarder !== target.destinationForwarder
      ) {
        changes.push(
          `Agente Destino: ${target.destinationForwarder || '—'} → ${patch.destinationForwarder || '—'}`
        );
      }
      if (
        patch.cargoDeadline !== undefined &&
        patch.cargoDeadline !== target.cargoDeadline
      ) {
        changes.push(
          `Deadline Draft Previsto: ${formatDateBR(target.cargoDeadline)} → ${formatDateBR(patch.cargoDeadline)}`
        );
      }
      if (
        patch.actualCargoDeadline !== undefined &&
        patch.actualCargoDeadline !== target.actualCargoDeadline
      ) {
        changes.push(
          `Deadline Draft Realizado: ${formatDateBR(target.actualCargoDeadline)} → ${formatDateBR(patch.actualCargoDeadline)}`
        );
      }
      if (
        patch.sailingDate !== undefined &&
        patch.sailingDate !== target.sailingDate
      ) {
        changes.push(
          `Sailing Previsto: ${formatDateBR(target.sailingDate)} → ${formatDateBR(patch.sailingDate)}`
        );
      }
      if (
        patch.actualSailingDate !== undefined &&
        patch.actualSailingDate !== target.actualSailingDate
      ) {
        changes.push(
          `Sailing Realizado: ${formatDateBR(target.actualSailingDate)} → ${formatDateBR(patch.actualSailingDate)}`
        );
      }
      if (patch.etdDate !== undefined && patch.etdDate !== target.etdDate) {
        changes.push(
          `ETD Previsto: ${formatDateBR(target.etdDate)} → ${formatDateBR(patch.etdDate)}`
        );
      }
      if (
        patch.departureActualDate !== undefined &&
        patch.departureActualDate !== target.departureActualDate
      ) {
        changes.push(
          `ETD Realizado: ${formatDateBR(target.departureActualDate)} → ${formatDateBR(patch.departureActualDate)}`
        );
      }
      if (patch.etaDate !== undefined && patch.etaDate !== target.etaDate) {
        changes.push(
          `ETA Previsto: ${formatDateBR(target.etaDate)} → ${formatDateBR(patch.etaDate)}`
        );
      }
      if (
        patch.actualEtaDate !== undefined &&
        patch.actualEtaDate !== target.actualEtaDate
      ) {
        changes.push(
          `ETA Realizado: ${formatDateBR(target.actualEtaDate)} → ${formatDateBR(patch.actualEtaDate)}`
        );
      }
      if (
        patch.plannedDeliveryDate !== undefined &&
        patch.plannedDeliveryDate !== target.plannedDeliveryDate
      ) {
        changes.push(
          `Delivery CD Previsto: ${formatDateBR(target.plannedDeliveryDate)} → ${formatDateBR(patch.plannedDeliveryDate)}`
        );
      }
      if (
        patch.arrivalWarehouseDate !== undefined &&
        patch.arrivalWarehouseDate !== target.arrivalWarehouseDate
      ) {
        changes.push(
          `Delivery CD Realizado: ${formatDateBR(target.arrivalWarehouseDate)} → ${formatDateBR(patch.arrivalWarehouseDate)}`
        );
      }

      if (
        patch.instructionQuoting !== undefined &&
        patch.instructionQuoting !== target.instructionQuoting
      ) {
        changes.push(
          `Cotação na Instrução: ${patch.instructionQuoting ? 'Em Cotação ativado' : 'Em Cotação concluído'}`
        );
      }
      if ('invoiceCheck' in patch) {
        changes.push(
          patch.invoiceCheck
            ? `Conferência de Invoice anexada (${patch.invoiceCheck.fileName} · ${patch.invoiceCheck.entries.length} item(ns))`
            : 'Conferência de Invoice removida do embarque'
        );
      }

      const nextFreightBooking =
        patch.freightBooking !== undefined
          ? patch.freightBooking
          : target.freightBooking;
      const nextCarrierBooking =
        patch.carrierBooking !== undefined
          ? patch.carrierBooking
          : target.carrierBooking;
      const nextBookingState = patch.bookingState ?? target.bookingState;

      const logEntry = buildAuditEntry(
        user,
        'Embarques',
        'Dados do Embarque Editados',
        shipmentRefLabel({
          freightBooking: nextFreightBooking,
          vejaReference: patch.vejaReference || target.vejaReference,
        }),
        changes.length > 0
          ? changes.join(' · ')
          : 'Atualização cadastral / programação do embarque.'
      );

      return {
        ...prev,
        shipments: prev.shipments.map((s) =>
          s.id === shipmentId
            ? {
                ...s,
                ...patch,
                status:
                  (nextCarrierBooking && nextBookingState === 'Confirmado') &&
                  (s.status === 'Planejado' || s.status === 'Instrução Enviada')
                    ? 'Booking Confirmado'
                    : s.status,
                updatedAt: new Date().toISOString(),
              }
            : s
        ),
        auditLogs: [logEntry, ...prev.auditLogs],
      };
    });
  };

  const saveFreightQuote: PlanningContextValue['saveFreightQuote'] = (
    shipmentId,
    quote
  ) => {
    if (!currentUser.permissions.canManageShipments) return;

    setState((prev) => {
      const user = resolveUser(prev.users, prev.activeUserId);
      if (!user.permissions.canManageShipments) return prev;

      const target = prev.shipments.find((s) => s.id === shipmentId);
      if (!target) return prev;
      const freightUsd = Math.max(0, quote.oceanOrAirFreight || 0);
      const updatedShipments = prev.shipments.map((s) =>
        s.id === shipmentId
          ? {
              ...s,
              freightQuote: {
                ...quote,
                id: s.freightQuote?.id || `fq-${Date.now()}`,
                quoteReference: s.vejaReference,
                currency: 'USD' as const,
                exchangeRateToBrl: 1,
                oceanOrAirFreight: freightUsd,
                originCharges: 0,
                destinationCharges: 0,
                insuranceCost: 0,
              },
              updatedAt: new Date().toISOString(),
            }
          : s
      );

      const refLabel = shipmentRefLabel(target);

      const notif = pushNotification({
        title: `Frete Atualizado — ${refLabel}`,
        message: `Valor de frete ${formatCurrency(
          freightUsd,
          'USD'
        )} salvo por ${user.name}.`,
        severity: 'success',
        audience: 'Embarque Internacional',
        relatedBooking: target.freightBooking || target.vejaReference,
        relatedShipmentId: target.id,
        destinationHub: target.destinationFacility,
        category: 'Embarque',
      });

      const logEntry = buildAuditEntry(
        user,
        'Cotações',
        'Frete Internacional Salvo',
        refLabel,
        `Frete internacional: ${formatCurrency(freightUsd, 'USD')} (${
          quote.forwarder || target.freightForwarder || 'A definir'
        }).`
      );

      return {
        ...prev,
        shipments: updatedShipments,
        notifications: [notif, ...prev.notifications],
        auditLogs: [logEntry, ...prev.auditLogs],
      };
    });
  };

  const recordShippingInstructionSent: PlanningContextValue['recordShippingInstructionSent'] =
    (shipmentId, recipients) => {
      if (!currentUser.permissions.canManageShipments) return;

      setState((prev) => {
        const user =
          resolveUser(prev.users, prev.activeUserId);
        if (!user.permissions.canManageShipments) return prev;

        const target = prev.shipments.find((s) => s.id === shipmentId);
        if (!target) return prev;
        const now = new Date().toISOString();

        const updatedShipments = prev.shipments.map((s) =>
          s.id === shipmentId
            ? {
                ...s,
                instructionStatus: 'Enviada' as const,
                instructionSentAt: now,
                instructionRecipients: recipients,
                draftStatus:
                  s.draftStatus === 'Pendente'
                    ? ('Enviado' as const)
                    : s.draftStatus,
                status:
                  s.status === 'Planejado'
                    ? ('Instrução Enviada' as const)
                    : s.status,
                updatedAt: now,
              }
            : s
        );

        const refLabel = shipmentRefLabel(target);
        const notif = pushNotification({
          title: `Instrução Enviada — ${refLabel}`,
          message: `Instrução de embarque disparada por ${user.name} para ${recipients.join(', ')}.`,
          severity: 'success',
          audience: 'Ambas Equipes',
          relatedBooking: target.freightBooking || target.vejaReference,
          relatedShipmentId: target.id,
          destinationHub: target.destinationFacility,
          category: 'Instrução',
        });

        const logEntry = buildAuditEntry(
          user,
          'Instruções',
          target.instructionStatus === 'Enviada'
            ? 'Instrução de Embarque Reenviada'
            : 'Instrução de Embarque Enviada',
          refLabel,
          `Enviada para ${recipients.join(', ')}.`
        );

        return {
          ...prev,
          shipments: updatedShipments,
          notifications: [notif, ...prev.notifications],
          auditLogs: [logEntry, ...prev.auditLogs],
        };
      });
    };

  // --- AJUSTES / CADASTROS MESTRES ---
  const addFactory: PlanningContextValue['addFactory'] = (factory) => {
    if (!currentUser.permissions.canManageSettings) return;
    const cleanCode = factory.code.trim().toUpperCase();
    if (!cleanCode) return;

    setState((prev) => {
      const user =
        resolveUser(prev.users, prev.activeUserId);
      if (!user.permissions.canManageSettings) return prev;
      if (prev.registries.factories.some((f) => f.code === cleanCode)) {
        return prev;
      }

      const item: Factory = { ...factory, code: cleanCode };
      const logEntry = buildAuditEntry(
        user,
        'Ajustes',
        'Fabricante Cadastrado',
        cleanCode,
        `${item.name} (${item.city}/${item.state}) — Contato: ${item.contactName} (${item.contactEmail}).`
      );

      return {
        ...prev,
        registries: {
          ...prev.registries,
          factories: [...prev.registries.factories, item],
        },
        auditLogs: [logEntry, ...prev.auditLogs],
      };
    });
  };

  const removeFactory: PlanningContextValue['removeFactory'] = (code) => {
    if (!currentUser.permissions.canManageSettings) return;
    setState((prev) => {
      const user =
        resolveUser(prev.users, prev.activeUserId);
      if (!user.permissions.canManageSettings) return prev;
      const target = prev.registries.factories.find((f) => f.code === code);
      if (!target) return prev;

      const logEntry = buildAuditEntry(
        user,
        'Ajustes',
        'Fabricante Removido',
        code,
        `Cadastro de ${target.name} removido.`
      );

      return {
        ...prev,
        registries: {
          ...prev.registries,
          factories: prev.registries.factories.filter((f) => f.code !== code),
        },
        auditLogs: [logEntry, ...prev.auditLogs],
      };
    });
  };

  const addPartner: PlanningContextValue['addPartner'] = (
    category,
    partner
  ) => {
    if (!currentUser.permissions.canManageSettings) return;
    const categoryLabel =
      category === 'forwarders'
        ? 'Agente de Cargas'
        : category === 'carriers'
        ? 'Transportador'
        : 'Despachante';

    setState((prev) => {
      const user =
        resolveUser(prev.users, prev.activeUserId);
      if (!user.permissions.canManageSettings) return prev;

      const entry: RegistryPartner = {
        ...partner,
        id: `${category}-${Date.now()}`,
      };
      const logEntry = buildAuditEntry(
        user,
        'Ajustes',
        `${categoryLabel} Cadastrado`,
        entry.name,
        `Contato: ${entry.contactName} (${entry.email}).`
      );

      return {
        ...prev,
        registries: {
          ...prev.registries,
          [category]: [...prev.registries[category], entry],
        },
        auditLogs: [logEntry, ...prev.auditLogs],
      };
    });
  };

  const removePartner: PlanningContextValue['removePartner'] = (
    category,
    id
  ) => {
    if (!currentUser.permissions.canManageSettings) return;
    const categoryLabel =
      category === 'forwarders'
        ? 'Agente de Cargas'
        : category === 'carriers'
        ? 'Transportador'
        : 'Despachante';

    setState((prev) => {
      const user =
        resolveUser(prev.users, prev.activeUserId);
      if (!user.permissions.canManageSettings) return prev;
      const target = prev.registries[category].find((p) => p.id === id);
      if (!target) return prev;

      const logEntry = buildAuditEntry(
        user,
        'Ajustes',
        `${categoryLabel} Removido`,
        target.name,
        `Parceiro removido dos cadastros operacionais.`
      );

      return {
        ...prev,
        registries: {
          ...prev.registries,
          [category]: prev.registries[category].filter((p) => p.id !== id),
        },
        auditLogs: [logEntry, ...prev.auditLogs],
      };
    });
  };

  const addOriginPort: PlanningContextValue['addOriginPort'] = (port) => {
    if (!currentUser.permissions.canManageSettings) return;
    setState((prev) => {
      const user =
        resolveUser(prev.users, prev.activeUserId);
      if (!user.permissions.canManageSettings) return prev;

      const entry: OriginPort = {
        ...port,
        id: `orig-${Date.now()}`,
        code: port.code.trim().toUpperCase(),
      };
      const logEntry = buildAuditEntry(
        user,
        'Ajustes',
        'Origem Cadastrada',
        entry.code,
        `${entry.name} (${entry.city}) · Prefixo Veja Ref: ${entry.regionPrefix} · Modal padrão: ${entry.defaultModal}.`
      );

      return {
        ...prev,
        registries: {
          ...prev.registries,
          originPorts: [...prev.registries.originPorts, entry],
        },
        auditLogs: [logEntry, ...prev.auditLogs],
      };
    });
  };

  const removeOriginPort: PlanningContextValue['removeOriginPort'] = (id) => {
    if (!currentUser.permissions.canManageSettings) return;
    setState((prev) => {
      const user =
        resolveUser(prev.users, prev.activeUserId);
      if (!user.permissions.canManageSettings) return prev;
      const target = prev.registries.originPorts.find((o) => o.id === id);
      if (!target) return prev;

      const logEntry = buildAuditEntry(
        user,
        'Ajustes',
        'Origem Removida',
        target.code,
        `Local de origem ${target.name} removido.`
      );

      return {
        ...prev,
        registries: {
          ...prev.registries,
          originPorts: prev.registries.originPorts.filter((o) => o.id !== id),
        },
        auditLogs: [logEntry, ...prev.auditLogs],
      };
    });
  };

  const addDestinationPort: PlanningContextValue['addDestinationPort'] = (
    port
  ) => {
    if (!currentUser.permissions.canManageSettings) return;
    setState((prev) => {
      const user = resolveUser(prev.users, prev.activeUserId);
      if (!user.permissions.canManageSettings) return prev;

      const entry: DestinationPort = {
        ...port,
        id: `dport-${Date.now()}`,
        code: port.code.trim().toUpperCase(),
        name: port.name.trim(),
        city: port.city.trim(),
        country: port.country.trim(),
      };
      const logEntry = buildAuditEntry(
        user,
        'Ajustes',
        'Porto de Destino Cadastrado',
        entry.code,
        `${entry.name} (${entry.city}) · Modal padrão: ${entry.defaultModal}.`
      );

      return {
        ...prev,
        registries: {
          ...prev.registries,
          destinationPorts: [...prev.registries.destinationPorts, entry],
        },
        auditLogs: [logEntry, ...prev.auditLogs],
      };
    });
  };

  const removeDestinationPort: PlanningContextValue['removeDestinationPort'] = (
    id
  ) => {
    if (!currentUser.permissions.canManageSettings) return;
    setState((prev) => {
      const user = resolveUser(prev.users, prev.activeUserId);
      if (!user.permissions.canManageSettings) return prev;
      const target = prev.registries.destinationPorts.find((d) => d.id === id);
      if (!target) return prev;

      const logEntry = buildAuditEntry(
        user,
        'Ajustes',
        'Porto de Destino Removido',
        target.code,
        `Porto de destino ${target.name} removido.`
      );

      return {
        ...prev,
        registries: {
          ...prev.registries,
          destinationPorts: prev.registries.destinationPorts.filter(
            (d) => d.id !== id
          ),
        },
        auditLogs: [logEntry, ...prev.auditLogs],
      };
    });
  };

  const addDestinationWarehouse: PlanningContextValue['addDestinationWarehouse'] =
    (wh) => {
      if (!currentUser.permissions.canManageSettings) return;
      setState((prev) => {
        const user = resolveUser(prev.users, prev.activeUserId);
        if (!user.permissions.canManageSettings) return prev;

        const entry: DestinationWarehouse = {
          ...wh,
          id: `dest-${Date.now()}`,
          refCode: wh.refCode.trim().toUpperCase().slice(0, 4),
          facility: wh.facility.trim(),
          city: wh.city.trim(),
          address: wh.address.trim(),
        };
        const logEntry = buildAuditEntry(
          user,
          'Ajustes',
          'CD de Destino Cadastrado',
          entry.refCode,
          `${entry.facility} (${entry.city}) — Endereço: ${entry.address || 'Não informado'}.`
        );

        return {
          ...prev,
          registries: {
            ...prev.registries,
            destinationWarehouses: [
              ...prev.registries.destinationWarehouses,
              entry,
            ],
          },
          auditLogs: [logEntry, ...prev.auditLogs],
        };
      });
    };

  const updateDestinationWarehouse: PlanningContextValue['updateDestinationWarehouse'] =
    (id, patch) => {
      if (!currentUser.permissions.canManageSettings) return;
      setState((prev) => {
        const user = resolveUser(prev.users, prev.activeUserId);
        if (!user.permissions.canManageSettings) return prev;
        const target = prev.registries.destinationWarehouses.find(
          (w) => w.id === id
        );
        if (!target) return prev;

        const updated: DestinationWarehouse = {
          ...target,
          ...patch,
          refCode:
            patch.refCode !== undefined
              ? patch.refCode.trim().toUpperCase().slice(0, 4)
              : target.refCode,
          facility:
            patch.facility !== undefined
              ? patch.facility.trim()
              : target.facility,
          city: patch.city !== undefined ? patch.city.trim() : target.city,
          address:
            patch.address !== undefined ? patch.address.trim() : target.address,
        };

        const logEntry = buildAuditEntry(
          user,
          'Ajustes',
          'CD de Destino Atualizado',
          updated.refCode,
          `${updated.facility} (${updated.city}) — Endereço: ${updated.address || 'Não informado'}.`
        );

        return {
          ...prev,
          registries: {
            ...prev.registries,
            destinationWarehouses: prev.registries.destinationWarehouses.map(
              (w) => (w.id === id ? updated : w)
            ),
          },
          auditLogs: [logEntry, ...prev.auditLogs],
        };
      });
    };

  const removeDestinationWarehouse: PlanningContextValue['removeDestinationWarehouse'] =
    (id) => {
      if (!currentUser.permissions.canManageSettings) return;
      setState((prev) => {
        const user = resolveUser(prev.users, prev.activeUserId);
        if (!user.permissions.canManageSettings) return prev;
        const target = prev.registries.destinationWarehouses.find(
          (w) => w.id === id
        );
        if (!target) return prev;

        const logEntry = buildAuditEntry(
          user,
          'Ajustes',
          'CD de Destino Removido',
          target.refCode,
          `CD de destino ${target.facility} removido.`
        );

        return {
          ...prev,
          registries: {
            ...prev.registries,
            destinationWarehouses: prev.registries.destinationWarehouses.filter(
              (w) => w.id !== id
            ),
          },
          auditLogs: [logEntry, ...prev.auditLogs],
        };
      });
    };

  const addSubsidiary: PlanningContextValue['addSubsidiary'] = (sub) => {
    if (!currentUser.permissions.canManageSettings) return;
    setState((prev) => {
      const user = resolveUser(prev.users, prev.activeUserId);
      if (!user.permissions.canManageSettings) return prev;

      const normalizedPlants = Array.from(
        new Set(
          sub.plantCodes.map((p) => p.trim().toUpperCase()).filter(Boolean)
        )
      );
      const entry: VejaSubsidiary = {
        ...sub,
        id: `sub-${Date.now()}`,
        name: sub.name.trim(),
        taxId: sub.taxId.trim(),
        address: sub.address.trim(),
        country: sub.country.trim(),
        plantCodes: normalizedPlants,
        contactEmail: sub.contactEmail?.trim() || undefined,
        notes: sub.notes?.trim() || undefined,
      };
      const logEntry = buildAuditEntry(
        user,
        'Ajustes',
        'Subsidiária VEJA Cadastrada',
        entry.name,
        `Tax ID: ${entry.taxId} · Plantas vinculadas: ${normalizedPlants.join(', ') || 'Nenhuma'}.`
      );

      return {
        ...prev,
        registries: {
          ...prev.registries,
          subsidiaries: [...prev.registries.subsidiaries, entry],
        },
        auditLogs: [logEntry, ...prev.auditLogs],
      };
    });
  };

  const updateSubsidiary: PlanningContextValue['updateSubsidiary'] = (
    id,
    patch
  ) => {
    if (!currentUser.permissions.canManageSettings) return;
    setState((prev) => {
      const user = resolveUser(prev.users, prev.activeUserId);
      if (!user.permissions.canManageSettings) return prev;
      const target = prev.registries.subsidiaries.find((s) => s.id === id);
      if (!target) return prev;

      const normalizedPlants =
        patch.plantCodes !== undefined
          ? Array.from(
              new Set(
                patch.plantCodes
                  .map((p) => p.trim().toUpperCase())
                  .filter(Boolean)
              )
            )
          : target.plantCodes;

      const updated: VejaSubsidiary = {
        ...target,
        ...patch,
        name: patch.name !== undefined ? patch.name.trim() : target.name,
        taxId: patch.taxId !== undefined ? patch.taxId.trim() : target.taxId,
        address:
          patch.address !== undefined ? patch.address.trim() : target.address,
        country:
          patch.country !== undefined ? patch.country.trim() : target.country,
        plantCodes: normalizedPlants,
        contactEmail:
          patch.contactEmail !== undefined
            ? patch.contactEmail.trim() || undefined
            : target.contactEmail,
        notes:
          patch.notes !== undefined
            ? patch.notes.trim() || undefined
            : target.notes,
      };

      const logEntry = buildAuditEntry(
        user,
        'Ajustes',
        'Subsidiária VEJA Atualizada',
        updated.name,
        `Plantas vinculadas: ${updated.plantCodes.join(', ') || 'Nenhuma'} · Tax ID: ${updated.taxId}.`
      );

      return {
        ...prev,
        registries: {
          ...prev.registries,
          subsidiaries: prev.registries.subsidiaries.map((s) =>
            s.id === id ? updated : s
          ),
        },
        auditLogs: [logEntry, ...prev.auditLogs],
      };
    });
  };

  const removeSubsidiary: PlanningContextValue['removeSubsidiary'] = (id) => {
    if (!currentUser.permissions.canManageSettings) return;
    setState((prev) => {
      const user = resolveUser(prev.users, prev.activeUserId);
      if (!user.permissions.canManageSettings) return prev;
      const target = prev.registries.subsidiaries.find((s) => s.id === id);
      if (!target) return prev;

      const logEntry = buildAuditEntry(
        user,
        'Ajustes',
        'Subsidiária VEJA Removida',
        target.name,
        `Subsidiária ${target.name} removida dos cadastros.`
      );

      return {
        ...prev,
        registries: {
          ...prev.registries,
          subsidiaries: prev.registries.subsidiaries.filter((s) => s.id !== id),
        },
        auditLogs: [logEntry, ...prev.auditLogs],
      };
    });
  };

  const markNotificationRead = (id: string) => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.id === id ? { ...n, read: true } : n
      ),
    }));
  };

  const markAllNotificationsRead = () => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => ({ ...n, read: true })),
    }));
  };

  const priceList = useMemo<PriceListEntry[]>(() => {
    return priceListState.entries;
  }, [priceListState.entries]);

  const defaultSapOrders = useMemo<SapOrderPriceEntry[]>(() => {
    const list: SapOrderPriceEntry[] = [];
    state.orders.forEach((order) => {
      order.skus.forEach((sku) => {
        const unitPrice =
          sku.pairs > 0 ? Number((sku.amount / sku.pairs).toFixed(2)) : 0;
        list.push({
          id: `sap-${order.poNumber}::${order.vendor}::${sku.materialCode}`,
          poNumber: order.poNumber,
          factoryCode: order.vendor,
          drop: order.seasonDrop,
          skuCode: sku.materialCode,
          model: sku.model,
          pairs: sku.pairs,
          unitPrice,
          totalAmount: sku.amount,
          currency: order.currency,
          updatedAt: '2026-12-01T09:00:00.000Z',
          sourceFileName: 'Pedidos SAP (Sistema)',
        });
      });
    });
    return list;
  }, [state.orders]);

  const sapOrders = useMemo<SapOrderPriceEntry[]>(() => {
    if (sapReportState.mode === 'replace') {
      return sapReportState.entries;
    }
    if (sapReportState.entries.length === 0) {
      return defaultSapOrders;
    }
    const merged = new Map<string, SapOrderPriceEntry>();
    defaultSapOrders.forEach((item) => {
      const key = `${item.poNumber.toUpperCase()}::${item.factoryCode.toUpperCase()}::${item.skuCode.toUpperCase()}`;
      merged.set(key, item);
    });
    sapReportState.entries.forEach((item) => {
      const key = `${item.poNumber.toUpperCase()}::${item.factoryCode.toUpperCase()}::${item.skuCode.toUpperCase()}`;
      merged.set(key, item);
    });
    return Array.from(merged.values());
  }, [defaultSapOrders, sapReportState]);

  const uploadPriceList: PlanningContextValue['uploadPriceList'] = (
    entries,
    mode,
    fileName
  ) => {
    const activeUser = resolveUser(state.users, state.activeUserId);
    if (!activeUser.permissions.canEditPriceList) {
      return;
    }
    const now = new Date().toISOString();
    const stampedMap = new Map<string, PriceListEntry>();

    if (mode === 'merge') {
      priceListState.entries.forEach((item) => {
        const key = `${item.factoryCode.toUpperCase()}::${item.drop.toUpperCase()}::${(
          item.sapReference || item.skuCode
        ).toUpperCase()}`;
        stampedMap.set(key, item);
      });
    }

    entries.forEach((e) => {
      const key = `${e.factoryCode.toUpperCase()}::${e.drop.toUpperCase()}::${(
        e.sapReference || e.skuCode
      ).toUpperCase()}`;
      stampedMap.set(key, {
        ...e,
        id: `pl-${key}`,
        updatedAt: now,
        sourceFileName: fileName,
      });
    });

    const nextEntries = Array.from(stampedMap.values());
    setPriceListState({
      mode,
      entries: nextEntries,
      meta: {
        sourceType: 'uploaded',
        lastFileName: fileName,
        lastUpdatedAt: now,
        uploadedRowsCount: entries.length,
        mode,
      },
    });

    setState((prev) => {
      const syncedFactories = syncFactoriesWithPriceList(
        prev.registries.factories,
        nextEntries
      );
      const nextCodes = new Set(
        syncedFactories.map((f) => f.code.toUpperCase())
      );
      const removedFactories = prev.registries.factories
        .filter((f) => !nextCodes.has(f.code.toUpperCase()))
        .map((f) => f.code);

      const logEntry = buildAuditEntry(
        activeUser,
        'Custos',
        mode === 'replace'
          ? 'Lista de Preços Substituída'
          : 'Lista de Preços Atualizada',
        fileName,
        `${entries.length} referência(s) importada(s) na lista vigente (${
          mode === 'replace' ? 'sobrescrita total' : 'mesclada'
        }). Fábricas ativas: ${syncedFactories
          .map((f) => f.code)
          .join(', ')}${
          removedFactories.length > 0
            ? ` · Excluídas por não constarem na lista: ${removedFactories.join(', ')}`
            : ''
        }.`
      );

      return {
        ...prev,
        registries: {
          ...prev.registries,
          factories: syncedFactories,
        },
        auditLogs: [logEntry, ...prev.auditLogs],
      };
    });
  };

  const resetPriceList = () => {
    const activeUser = resolveUser(state.users, state.activeUserId);
    if (!activeUser.permissions.canEditPriceList) {
      return;
    }
    setPriceListState({
      mode: 'default',
      entries: [],
      meta: DEFAULT_PRICE_META,
    });
    localStorage.removeItem(PRICE_LIST_STORAGE_KEY);
    const logEntry = buildAuditEntry(
      activeUser,
      'Custos',
      'Lista de Preços Zerada',
      '1 · Lista de Preços Oficial',
      'Tabela oficial de preços zerada para nova importação.'
    );
    setState((prev) => ({
      ...prev,
      auditLogs: [logEntry, ...prev.auditLogs],
    }));
  };

  const uploadSapReport: PlanningContextValue['uploadSapReport'] = (
    entries,
    mode,
    fileName
  ) => {
    const activeUser = resolveUser(state.users, state.activeUserId);
    if (!activeUser.permissions.canRunCostAnalysis) return;
    const now = new Date().toISOString();
    const stampedMap = new Map<string, SapOrderPriceEntry>();

    if (mode === 'merge') {
      sapReportState.entries.forEach((item) => {
        const key = `${item.poNumber.toUpperCase()}::${item.factoryCode.toUpperCase()}::${item.skuCode.toUpperCase()}`;
        stampedMap.set(key, item);
      });
    }

    entries.forEach((e) => {
      const key = `${e.poNumber.toUpperCase()}::${e.factoryCode.toUpperCase()}::${e.skuCode.toUpperCase()}`;
      stampedMap.set(key, {
        ...e,
        id: `sap-${key}`,
        updatedAt: now,
        sourceFileName: fileName,
      });
    });

    const nextEntries = Array.from(stampedMap.values());
    setSapReportState({
      mode,
      entries: nextEntries,
      meta: {
        sourceType: 'uploaded',
        lastFileName: fileName,
        lastUpdatedAt: now,
        uploadedRowsCount: entries.length,
        mode,
      },
    });

    const logEntry = buildAuditEntry(
      activeUser,
      'Custos',
      mode === 'replace'
        ? 'Relatório SAP Substituído'
        : 'Relatório SAP Atualizado',
      fileName,
      `${entries.length} linha(s) de pedido/preço SAP gravadas (${
        mode === 'replace' ? 'sobrescrita total' : 'mesclada'
      }).`
    );
    setState((prev) => ({
      ...prev,
      auditLogs: [logEntry, ...prev.auditLogs],
    }));
  };

  const resetSapReport = () => {
    const activeUser = resolveUser(state.users, state.activeUserId);
    if (!activeUser.permissions.canRunCostAnalysis) return;
    setSapReportState({
      mode: 'default',
      entries: [],
      meta: DEFAULT_PRICE_META,
    });
    localStorage.removeItem(SAP_REPORT_STORAGE_KEY);
  };

  const updateUserPermissions: PlanningContextValue['updateUserPermissions'] = (
    userId,
    patch
  ) => {
    if (!isMasterAdminUser(currentUser) && !currentUser.permissions.canManageUsers)
      return;
    setState((prev) => {
      const actor = resolveUser(prev.users, prev.activeUserId);
      if (!isMasterAdminUser(actor) && !actor.permissions.canManageUsers)
        return prev;

      const target = prev.users.find((u) => u.id === userId);
      if (!target) return prev;
      if (target.id === 'fernando' || target.isAdmin) {
        // Usuários com flag Administrador Master mantêm todas as permissões ativas
        return prev;
      }

      const nextPerms: UserPermissions = {
        ...target.permissions,
        ...patch,
      };

      const changedKeys = (
        Object.keys(patch) as (keyof UserPermissions)[]
      ).filter((k) => nextPerms[k] !== target.permissions[k]);
      if (changedKeys.length === 0) return prev;

      const updatedUsers = prev.users.map((u) =>
        u.id === userId ? { ...u, permissions: nextPerms } : u
      );

      const logEntry = buildAuditEntry(
        actor,
        'Ajustes',
        'Acessos do Usuário Atualizados',
        target.name,
        changedKeys
          .map((k) => `${k}: ${nextPerms[k] ? 'Liberado' : 'Restrito'}`)
          .join(' · ')
      );

      return {
        ...prev,
        users: updatedUsers,
        auditLogs: [logEntry, ...prev.auditLogs],
      };
    });
  };

  const updateUserProfile: PlanningContextValue['updateUserProfile'] = (
    userId,
    patch
  ) => {
    if (!isMasterAdminUser(currentUser) && !currentUser.permissions.canManageUsers) {
      return { ok: false, error: 'Sem permissão para gerenciar usuários.' };
    }
    const target = state.users.find((u) => u.id === userId);
    if (!target) {
      return { ok: false, error: 'Usuário não encontrado.' };
    }

    if (patch.name !== undefined && !patch.name.trim()) {
      return { ok: false, error: 'Informe o nome do usuário.' };
    }

    const nextEmail =
      patch.email !== undefined ? normalizeEmail(patch.email) : target.email;
    if (patch.email !== undefined) {
      if (!nextEmail || !nextEmail.includes('@')) {
        return {
          ok: false,
          error: 'Informe um e-mail corporativo válido.',
        };
      }
      const duplicate = state.users.some(
        (u) => u.id !== userId && normalizeEmail(u.email) === nextEmail
      );
      if (duplicate) {
        return {
          ok: false,
          error: 'Já existe outro usuário cadastrado com este e-mail.',
        };
      }
    }

    const newRawPassword = patch.password?.trim() || '';
    if (
      patch.password !== undefined &&
      newRawPassword.length > 0 &&
      newRawPassword.length < 3
    ) {
      return {
        ok: false,
        error: 'A senha deve ter pelo menos 3 caracteres.',
      };
    }

    const actorCheck = authenticatedUser || currentUser;
    if (patch.isAdmin === false) {
      if (target.id === 'fernando') {
        return {
          ok: false,
          error:
            'O administrador principal (Fernando) não pode perder o acesso Administrador Master.',
        };
      }
      if (target.id === actorCheck.id) {
        return {
          ok: false,
          error:
            'Você não pode remover seu próprio acesso Administrador Master enquanto estiver conectado.',
        };
      }
    }

    setState((prev) => {
      const actor = resolveUser(
        prev.users,
        authenticatedUser?.id || prev.activeUserId
      );
      if (!isMasterAdminUser(actor) && !actor.permissions.canManageUsers)
        return prev;

      const prevTarget = prev.users.find((u) => u.id === userId);
      if (!prevTarget) return prev;

      const resolvedNextEmail =
        patch.email !== undefined ? normalizeEmail(patch.email) : prevTarget.email;
      const nextName =
        patch.name !== undefined ? patch.name.trim() : prevTarget.name;
      const nextRole = patch.role || prevTarget.role;
      const nextSummary =
        patch.roleSummary !== undefined
          ? patch.roleSummary.trim()
          : prevTarget.roleSummary;

      const resolvedIsAdmin =
        prevTarget.id === 'fernando'
          ? true
          : patch.isAdmin !== undefined
            ? patch.isAdmin
            : Boolean(prevTarget.isAdmin);

      let nextPermissions: UserPermissions;
      if (resolvedIsAdmin) {
        nextPermissions = createMasterPermissions();
      } else if (nextRole === 'ADV') {
        nextPermissions = createRestrictedAdvPermissions();
      } else if (nextRole === 'Financeiro') {
        nextPermissions = createRestrictedFinanceiroPermissions();
      } else if (patch.permissions) {
        nextPermissions = {
          ...patch.permissions,
          canManageUsers: false,
          canResetData: false,
        };
      } else if (patch.isAdmin === false && prevTarget.isAdmin) {
        nextPermissions = {
          ...prevTarget.permissions,
          canManageUsers: false,
          canResetData: false,
        };
      } else {
        nextPermissions = prevTarget.permissions;
      }

      const keepDestScope =
        (nextRole === 'ADV' && !resolvedIsAdmin) ||
        nextRole === 'Embarque Internacional';
      const nextAllowedDestinations = keepDestScope
        ? normalizeAllowedDestinations(
            patch.allowedDestinations !== undefined
              ? patch.allowedDestinations
              : prevTarget.allowedDestinations
          )
        : undefined;

      const updatedUsers = prev.users.map((u) =>
        u.id === userId
          ? {
              ...u,
              name: nextName,
              email: resolvedNextEmail,
              emailCustomized:
                patch.email !== undefined ? true : u.emailCustomized,
              passwordHash:
                newRawPassword.length > 0
                  ? hashPassword(newRawPassword)
                  : u.passwordHash,
              role: nextRole,
              roleSummary: nextSummary,
              isAdmin: resolvedIsAdmin,
              allowedDestinations: nextAllowedDestinations,
              permissions: nextPermissions,
            }
          : u
      );

      try {
        localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(updatedUsers));
      } catch {
        // Ignore storage quota errors
      }

      const detailsParts: string[] = [];
      if (patch.name !== undefined && nextName !== prevTarget.name) {
        detailsParts.push(`Nome: ${nextName}`);
      }
      if (patch.email !== undefined && resolvedNextEmail !== prevTarget.email) {
        detailsParts.push(`E-mail: ${resolvedNextEmail}`);
      }
      if (patch.role && patch.role !== prevTarget.role) {
        detailsParts.push(`Função: ${patch.role}`);
      }
      if (keepDestScope) {
        const destLabel =
          nextRole === 'Embarque Internacional'
            ? 'Destinos de Alerta (Embarque)'
            : 'Destinos ADV';
        detailsParts.push(
          `${destLabel}: ${
            nextAllowedDestinations && nextAllowedDestinations.length > 0
              ? nextAllowedDestinations.join(', ')
              : 'Todos'
          }`
        );
      }
      if (newRawPassword.length > 0) {
        detailsParts.push('Senha de acesso redefinida');
      }
      if (
        patch.isAdmin !== undefined &&
        resolvedIsAdmin !== Boolean(prevTarget.isAdmin)
      ) {
        detailsParts.push(
          resolvedIsAdmin
            ? 'Flag Administrador Master ATIVADA (acesso total)'
            : 'Flag Administrador Master removida'
        );
      }

      const logEntry = buildAuditEntry(
        actor,
        'Ajustes',
        'Cadastro de Usuário Atualizado',
        nextName,
        detailsParts.join(' · ') || `Função: ${nextRole}.`
      );

      return {
        ...prev,
        users: updatedUsers,
        auditLogs: [logEntry, ...prev.auditLogs],
      };
    });

    return { ok: true };
  };

  const addUser: PlanningContextValue['addUser'] = (payload) => {
    if (!isMasterAdminUser(currentUser) && !currentUser.permissions.canManageUsers) {
      return { ok: false, error: 'Sem permissão para criar usuários.' };
    }
    const cleanName = payload.name.trim();
    const cleanEmail = normalizeEmail(payload.email);
    const cleanPassword = payload.password.trim();

    if (!cleanName) {
      return { ok: false, error: 'Informe o nome do usuário.' };
    }
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return { ok: false, error: 'Informe um e-mail corporativo válido.' };
    }
    if (cleanPassword.length < 3) {
      return {
        ok: false,
        error: 'Defina uma senha inicial com pelo menos 3 caracteres.',
      };
    }
    if (state.users.some((u) => normalizeEmail(u.email) === cleanEmail)) {
      return {
        ok: false,
        error: 'Já existe um usuário cadastrado com este e-mail.',
      };
    }

    setState((prev) => {
      const actor = resolveUser(prev.users, prev.activeUserId);
      if (!isMasterAdminUser(actor) && !actor.permissions.canManageUsers)
        return prev;

      const slug = cleanName
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      const uniqueId = prev.users.some((u) => u.id === slug)
        ? `${slug}-${Date.now().toString(36).slice(-4)}`
        : slug || `user-${Date.now()}`;

      const asAdmin = Boolean(payload.isAdmin);
      const isAdvRole = !asAdmin && payload.role === 'ADV';
      const isFinanceiroRole = !asAdmin && payload.role === 'Financeiro';
      const isEmbarqueRole = payload.role === 'Embarque Internacional';
      const normalizedAdvDests =
        isAdvRole || isEmbarqueRole
          ? normalizeAllowedDestinations(payload.allowedDestinations)
          : undefined;
      const newUser: AppUser = {
        id: uniqueId,
        name: cleanName,
        email: cleanEmail,
        passwordHash: hashPassword(cleanPassword),
        role: payload.role,
        roleSummary:
          payload.roleSummary?.trim() ||
          (asAdmin
            ? 'Administrador Master com acesso irrestrito a todos os módulos, lista de preços e gestão de usuários.'
            : isAdvRole
              ? `Atendimento direto ADV (${normalizedAdvDests?.join(', ') || 'sem destino vinculado'}). Visualiza apenas pedidos a embarcar dos seus destinos e envia solicitações de consolidação.`
              : isFinanceiroRole
                ? 'Acesso exclusivo ao Portal Financeiro: invoices de fábricas, vencimentos (90d), status de pagamento, referências bancárias e seguro de crédito.'
                : 'Acessos configurados pelo Administrador Master.'),
        isAdmin: asAdmin,
        allowedDestinations: normalizedAdvDests,
        permissions: asAdmin
          ? createMasterPermissions()
          : isAdvRole
            ? createRestrictedAdvPermissions()
            : isFinanceiroRole
              ? createRestrictedFinanceiroPermissions()
              : {
                  ...payload.permissions,
                  canEditPriceList: Boolean(payload.permissions.canEditPriceList),
                  canManageUsers: false,
                  canResetData: false,
                },
      };

      const logEntry = buildAuditEntry(
        actor,
        'Ajustes',
        'Novo Usuário Criado',
        cleanName,
        `E-mail: ${cleanEmail} · Função: ${payload.role}${
          asAdmin
            ? ' · Administrador Master'
            : isAdvRole
              ? ` · Destinos ADV: ${normalizedAdvDests?.join(', ') || 'Nenhum'}`
              : isEmbarqueRole && normalizedAdvDests && normalizedAdvDests.length > 0
                ? ` · Destinos de Alerta: ${normalizedAdvDests.join(', ')}`
                : ''
        }.`
      );

      return {
        ...prev,
        users: [...prev.users, newUser],
        auditLogs: [logEntry, ...prev.auditLogs],
      };
    });

    return { ok: true };
  };

  const exportUsersSyncJson = (): string => {
    return JSON.stringify(
      {
        type: 'polaris_users_sync_v1',
        exportedAt: new Date().toISOString(),
        users: state.users,
      },
      null,
      2
    );
  };

  const exportUsersSyncCode = (): string => {
    const json = JSON.stringify({
      type: 'polaris_users_sync_v1',
      users: state.users,
    });
    const bytes = new TextEncoder().encode(json);
    let binary = '';
    bytes.forEach((b) => {
      binary += String.fromCharCode(b);
    });
    return `POLARIS_ACCESS::${btoa(binary)}`;
  };

  const importUsersSyncData: PlanningContextValue['importUsersSyncData'] = (
    rawInput
  ) => {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      return {
        ok: false,
        error: 'Cole o código de acessos ou selecione um arquivo .json válido.',
      };
    }

    try {
      let jsonStr = trimmed;
      if (trimmed.startsWith('POLARIS_ACCESS::')) {
        const b64 = trimmed.slice('POLARIS_ACCESS::'.length).trim();
        const binary = atob(b64);
        const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
        jsonStr = new TextDecoder().decode(bytes);
      }

      const parsed = JSON.parse(jsonStr) as unknown;
      const rawUsers = Array.isArray(parsed)
        ? parsed
        : parsed &&
            typeof parsed === 'object' &&
            Array.isArray((parsed as { users?: unknown }).users)
          ? (parsed as { users: unknown[] }).users
          : null;

      if (!rawUsers || rawUsers.length === 0) {
        return {
          ok: false,
          error: 'O arquivo ou código informado não contém usuários válidos.',
        };
      }

      const validRoles: UserRole[] = [
        'Coordenador de Planejamento',
        'Custos & Precificação',
        'Planejamento de Produção',
        'Embarque Internacional',
        'Consulta / LOGAMONT',
        'ADV',
        'Financeiro',
      ];

      const sanitized: AppUser[] = rawUsers
        .filter((item): item is Record<string, unknown> =>
          Boolean(item && typeof item === 'object')
        )
        .filter(
          (item) =>
            typeof item.id === 'string' &&
            item.id.trim().length > 0 &&
            typeof item.email === 'string' &&
            item.email.includes('@') &&
            typeof item.name === 'string' &&
            item.name.trim().length > 0
        )
        .map((item) => {
          const roleCandidate = String(item.role || '') as UserRole;
          const role: UserRole = validRoles.includes(roleCandidate)
            ? roleCandidate
            : 'Consulta / LOGAMONT';
          const permsObj =
            item.permissions && typeof item.permissions === 'object'
              ? (item.permissions as UserPermissions)
              : createRestrictedAdvPermissions();
          return {
            id: String(item.id).trim(),
            name: String(item.name).trim(),
            email: normalizeEmail(String(item.email)),
            emailCustomized: true,
            passwordHash:
              typeof item.passwordHash === 'string' && item.passwordHash
                ? item.passwordHash
                : undefined,
            role,
            roleSummary:
              typeof item.roleSummary === 'string' ? item.roleSummary : '',
            isAdmin: Boolean(item.isAdmin),
            allowedDestinations: Array.isArray(item.allowedDestinations)
              ? item.allowedDestinations.map((d) => String(d))
              : undefined,
            permissions: permsObj,
          };
        });

      if (sanitized.length === 0) {
        return {
          ok: false,
          error: 'Nenhum usuário válido foi encontrado para importação.',
        };
      }

      const mergedUsers = mergeUsersWithDefaults(sanitized);
      try {
        localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(mergedUsers));
      } catch {
        // Ignore storage quota errors
      }

      setState((prev) => {
        const actor = authenticatedUser
          ? resolveUser(mergedUsers, authenticatedUser.id)
          : null;
        const logEntry = actor
          ? buildAuditEntry(
              actor,
              'Ajustes',
              'Acessos Importados',
              'Equipe POLARIS',
              `${mergedUsers.length} usuário(s) sincronizado(s) via importação de acessos.`
            )
          : null;
        return {
          ...prev,
          users: mergedUsers,
          activeUserId: mergedUsers.some((u) => u.id === prev.activeUserId)
            ? prev.activeUserId
            : 'fernando',
          auditLogs: logEntry ? [logEntry, ...prev.auditLogs] : prev.auditLogs,
        };
      });

      return { ok: true, count: mergedUsers.length };
    } catch {
      return {
        ok: false,
        error:
          'Não foi possível ler os dados de acesso. Verifique se o arquivo .json ou código está completo.',
      };
    }
  };

  const resetUsersToDefault = () => {
    if (!currentUser.permissions.canManageUsers) return;
    setState((prev) => {
      const actor = resolveUser(prev.users, prev.activeUserId);
      if (!actor.permissions.canManageUsers) return prev;
      const defaultUsers = APP_USERS.map((u) => ({
        ...u,
        permissions: { ...u.permissions },
      }));
      try {
        localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(defaultUsers));
      } catch {
        // Ignore storage errors
      }
      const logEntry = buildAuditEntry(
        actor,
        'Ajustes',
        'Permissões Restauradas',
        'Equipe POLARIS',
        'Perfis e acessos restaurados para a configuração padrão.'
      );
      return {
        ...prev,
        activeUserId: defaultUsers.some((u) => u.id === prev.activeUserId)
          ? prev.activeUserId
          : 'fernando',
        users: defaultUsers,
        auditLogs: [logEntry, ...prev.auditLogs],
      };
    });
  };

  const upsertFactoryForecasts: PlanningContextValue['upsertFactoryForecasts'] = (
    season,
    entries
  ) => {
    const canManageForecast = Boolean(
      currentUser.isAdmin ||
        currentUser.permissions.canEditExFactory ||
        currentUser.permissions.canManageSettings ||
        currentUser.permissions.canEditPriceList
    );
    if (!canManageForecast) return;
    const cleanSeason = season.trim().toUpperCase();
    if (!cleanSeason) return;

    const now = new Date().toISOString();
    setState((prev) => {
      const actor = resolveUser(prev.users, prev.activeUserId);
      const existingList = Array.isArray(prev.forecasts) ? prev.forecasts : [];
      const others = existingList.filter(
        (f) => f.season.trim().toUpperCase() !== cleanSeason
      );
      const nextSeasonItems: FactoryCollectionForecast[] = entries
        .filter((e) => e.factoryCode.trim())
        .map((e) => ({
          id: `fc-${cleanSeason}-${e.factoryCode.trim().toUpperCase()}`,
          season: cleanSeason,
          factoryCode: e.factoryCode.trim().toUpperCase(),
          forecastPairs: Math.max(0, Math.round(e.forecastPairs || 0)),
          updatedAt: now,
          updatedBy: actor.name,
        }));

      const totalPairs = nextSeasonItems.reduce(
        (s, item) => s + item.forecastPairs,
        0
      );
      const logEntry = buildAuditEntry(
        actor,
        'Produção',
        'Forecast de Coleção Atualizado',
        cleanSeason,
        `Total cadastrado: ${totalPairs.toLocaleString('pt-BR')} pares em ${nextSeasonItems.length} fábrica(s).`
      );

      return {
        ...prev,
        forecasts: [...others, ...nextSeasonItems],
        auditLogs: [logEntry, ...prev.auditLogs],
      };
    });
  };

  const createConsolidationRequest: PlanningContextValue['createConsolidationRequest'] =
    (payload) => {
      const activeUser = resolveUser(state.users, state.activeUserId);
      const isAdvOrAdmin =
        activeUser.role === 'ADV' || isMasterAdminUser(activeUser);
      if (!isAdvOrAdmin || payload.items.length === 0) return null;

      const existingList = Array.isArray(state.consolidationRequests)
        ? state.consolidationRequests
        : [];
      let maxNum = 0;
      existingList.forEach((r) => {
        const m = r.requestCode.match(/SOL-(\d+)/i);
        if (m) {
          const n = parseInt(m[1], 10);
          if (!Number.isNaN(n) && n > maxNum) maxNum = n;
        }
      });
      const requestCode = `SOL-${String(maxNum + 1).padStart(3, '0')}`;
      const now = new Date().toISOString();

      const newReq: ConsolidationRequest = {
        id: `sol-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        requestCode,
        requestedByUserId: activeUser.id,
        requestedByName: activeUser.name,
        requestedByEmail: activeUser.email,
        createdAt: now,
        status: 'Pendente',
        workflowStage: 'Solicitação Enviada',
        destinationHub: payload.destinationHub,
        suggestedModal: payload.suggestedModal,
        desiredDate: payload.desiredDate || undefined,
        priority: payload.priority,
        notes: payload.notes?.trim() || undefined,
        items: payload.items,
      };

      const totalPairs = payload.items.reduce((s, i) => s + i.requestedPairs, 0);
      const poCount = new Set(payload.items.map((i) => i.poId)).size;
      const vendors = Array.from(new Set(payload.items.map((i) => i.vendor)));

      setState((prev) => {
        const actor = resolveUser(prev.users, prev.activeUserId);
        const currentReqs = Array.isArray(prev.consolidationRequests)
          ? prev.consolidationRequests
          : [];

        const notif = pushNotification({
          title: `Solicitação de Consolidação ${requestCode} — ${payload.destinationHub}`,
          message: `${actor.name} (ADV) solicitou consolidação de ${poCount} pedido(s) · ${totalPairs.toLocaleString('pt-BR')} pares (${vendors.join(' + ')}) para ${payload.destinationHub} (${payload.suggestedModal}).`,
          severity: payload.priority === 'Urgente' ? 'warning' : 'info',
          audience: 'Embarque Internacional',
          destinationHub: payload.destinationHub,
          relatedRequestId: newReq.id,
          relatedRequestCode: requestCode,
          category: 'Consolidação ADV',
        });

        const logEntry = buildAuditEntry(
          actor,
          'Consolidação ADV',
          'Solicitação de Consolidação Criada',
          `${requestCode} · ${payload.destinationHub}`,
          `${poCount} PO(s) · ${payload.items.length} SKU(s) · ${totalPairs.toLocaleString('pt-BR')} pares · Modal sugerido: ${payload.suggestedModal}.`
        );

        return {
          ...prev,
          consolidationRequests: [newReq, ...currentReqs],
          notifications: [notif, ...prev.notifications],
          auditLogs: [logEntry, ...prev.auditLogs],
        };
      });

      return newReq;
    };

  const markConsolidationPackingListRequested: PlanningContextValue['markConsolidationPackingListRequested'] =
    (requestId, factoryCode, recipientEmail) => {
      if (!currentUser.permissions.canManageShipments && !isMasterAdminUser(currentUser)) {
        return;
      }
      const now = new Date().toISOString();
      setState((prev) => {
        const actor = resolveUser(prev.users, prev.activeUserId);
        if (!actor.permissions.canManageShipments && !isMasterAdminUser(actor)) {
          return prev;
        }
        const currentReqs = Array.isArray(prev.consolidationRequests)
          ? prev.consolidationRequests
          : [];
        const target = currentReqs.find((r) => r.id === requestId);
        if (!target || target.status !== 'Pendente') return prev;

        const nextLog: ConsolidationPackingListFactoryLog = {
          factoryCode,
          requestedAt: now,
          requestedByName: actor.name,
          recipientEmail: recipientEmail?.trim() || undefined,
        };
        const currentStage = target.workflowStage || 'Solicitação Enviada';
        const nextStage =
          currentStage === 'Solicitação Enviada'
            ? ('PL Solicitado à Fábrica' as const)
            : currentStage;

        const notif = pushNotification({
          title: `Packing List Solicitado (${target.requestCode}) — ${factoryCode}`,
          message: `${actor.name} registrou a solicitação de Packing List para ${factoryCode} referente à consolidação ${target.requestCode} (${target.destinationHub}).`,
          severity: 'info',
          audience: 'Embarque Internacional',
          destinationHub: target.destinationHub,
          relatedRequestId: target.id,
          relatedRequestCode: target.requestCode,
          category: 'Consolidação ADV',
        });

        const logEntry = buildAuditEntry(
          actor,
          'Consolidação ADV',
          'Packing List Solicitado à Fábrica',
          `${target.requestCode} · ${factoryCode}`,
          `Solicitação de Packing List enviada${recipientEmail ? ` para ${recipientEmail}` : ''}.`
        );

        return {
          ...prev,
          consolidationRequests: currentReqs.map((r) =>
            r.id === requestId
              ? {
                  ...r,
                  workflowStage: nextStage,
                  packingListFactoryRequests: {
                    ...(r.packingListFactoryRequests || {}),
                    [factoryCode]: nextLog,
                  },
                }
              : r
          ),
          notifications: [notif, ...prev.notifications],
          auditLogs: [logEntry, ...prev.auditLogs],
        };
      });
    };

  const shareConsolidationPackingListWithAdv: PlanningContextValue['shareConsolidationPackingListWithAdv'] =
    (requestId, plData) => {
      if (!currentUser.permissions.canManageShipments && !isMasterAdminUser(currentUser)) {
        return;
      }
      const now = new Date().toISOString();
      setState((prev) => {
        const actor = resolveUser(prev.users, prev.activeUserId);
        if (!actor.permissions.canManageShipments && !isMasterAdminUser(actor)) {
          return prev;
        }
        const currentReqs = Array.isArray(prev.consolidationRequests)
          ? prev.consolidationRequests
          : [];
        const target = currentReqs.find((r) => r.id === requestId);
        if (!target || target.status !== 'Pendente') return prev;

        const existingStage = target.workflowStage || 'Solicitação Enviada';
        const nextStage =
          existingStage === 'Confirmado pela ADV' || existingStage === 'Embarque Criado'
            ? existingStage
            : ('PL Compartilhado com ADV' as const);

        const fullPl: ConsolidationPackingListData = {
          ...plData,
          sharedAt: now,
          sharedByName: actor.name,
        };

        const notif = pushNotification({
          title: `Packing List Compartilhado (${target.requestCode}) — Aguardando ADV`,
          message: `${actor.name} compartilhou o Packing List da solicitação ${target.requestCode} (${target.destinationHub}). Confirme o Modal, Agente de Cargas e dados de Consignee na tela ADV.`,
          severity: 'info',
          audience: 'ADV',
          destinationHub: target.destinationHub,
          relatedRequestId: target.id,
          relatedRequestCode: target.requestCode,
          category: 'Consolidação ADV',
        });

        const logEntry = buildAuditEntry(
          actor,
          'Consolidação ADV',
          'Packing List Compartilhado com ADV',
          `${target.requestCode} · ${target.destinationHub}`,
          `PL compartilhado${fullPl.fileName ? ` (${fullPl.fileName})` : ''}${fullPl.totalCartons ? ` · ${fullPl.totalCartons} cx` : ''}${fullPl.confirmedCubageM3 ? ` · ${fullPl.confirmedCubageM3.toFixed(2)} m³` : ''}.`
        );

        return {
          ...prev,
          consolidationRequests: currentReqs.map((r) =>
            r.id === requestId
              ? {
                  ...r,
                  workflowStage: nextStage,
                  packingList: fullPl,
                }
              : r
          ),
          notifications: [notif, ...prev.notifications],
          auditLogs: [logEntry, ...prev.auditLogs],
        };
      });
    };

  const confirmConsolidationAdvDetails: PlanningContextValue['confirmConsolidationAdvDetails'] =
    (requestId, payload) => {
      const actor = resolveUser(state.users, state.activeUserId);
      const isAdvOrAdmin = actor.role === 'ADV' || isMasterAdminUser(actor);
      if (!isAdvOrAdmin) return false;
      if (!payload.consigneeInfo?.name?.trim() || !payload.consigneeInfo?.address?.trim()) {
        return false;
      }
      const reqList = Array.isArray(state.consolidationRequests)
        ? state.consolidationRequests
        : [];
      const target = reqList.find((r) => r.id === requestId);
      if (!target || target.status !== 'Pendente') return false;

      const now = new Date().toISOString();
      const cleanConsignee: ConsolidationConsigneeInfo = {
        name: payload.consigneeInfo.name.trim(),
        taxId: payload.consigneeInfo.taxId?.trim() || undefined,
        address: payload.consigneeInfo.address.trim(),
        city: payload.consigneeInfo.city?.trim() || undefined,
        country: payload.consigneeInfo.country?.trim() || undefined,
        contactName: payload.consigneeInfo.contactName?.trim() || undefined,
        contactEmail: payload.consigneeInfo.contactEmail?.trim() || undefined,
        notifyParty: payload.consigneeInfo.notifyParty?.trim() || undefined,
      };
      const cleanForwarder = payload.confirmedForwarder.trim();

      setState((prev) => {
        const currentActor = resolveUser(prev.users, prev.activeUserId);
        const currentReqs = Array.isArray(prev.consolidationRequests)
          ? prev.consolidationRequests
          : [];

        const notif = pushNotification({
          title: `ADV Confirmou Modal & Consignee — ${target.requestCode}`,
          message: `${currentActor.name} confirmou Modal (${payload.confirmedModal}), Agente (${cleanForwarder || 'A definir'}) e Consignee (${cleanConsignee.name}) para ${target.requestCode}. Pronto para coordenação do embarque.`,
          severity: 'success',
          audience: 'Embarque Internacional',
          destinationHub: target.destinationHub,
          relatedRequestId: target.id,
          relatedRequestCode: target.requestCode,
          category: 'Consolidação ADV',
        });

        const logEntry = buildAuditEntry(
          currentActor,
          'Consolidação ADV',
          'Modal e Consignee Confirmados pela ADV',
          `${target.requestCode} · ${target.destinationHub}`,
          `Modal: ${payload.confirmedModal} · Agente: ${cleanForwarder || 'A definir'} · Consignee: ${cleanConsignee.name}.`
        );

        return {
          ...prev,
          consolidationRequests: currentReqs.map((r) =>
            r.id === requestId
              ? {
                  ...r,
                  workflowStage: 'Confirmado pela ADV' as const,
                  confirmedModal: payload.confirmedModal,
                  confirmedForwarder: cleanForwarder || undefined,
                  consigneeInfo: cleanConsignee,
                  advConfirmedAt: now,
                  advConfirmedByName: currentActor.name,
                  advConfirmationNotes: payload.notes?.trim() || undefined,
                }
              : r
          ),
          notifications: [notif, ...prev.notifications],
          auditLogs: [logEntry, ...prev.auditLogs],
        };
      });

      return true;
    };

  const acceptConsolidationRequest: PlanningContextValue['acceptConsolidationRequest'] =
    (requestId, shipmentConfig) => {
      if (!currentUser.permissions.canManageShipments) return null;
      const reqList = Array.isArray(state.consolidationRequests)
        ? state.consolidationRequests
        : [];
      const req = reqList.find((r) => r.id === requestId);
      if (!req || req.status !== 'Pendente') return null;

      const created = createShipment({
        ...shipmentConfig,
        consolidationRequestCode:
          shipmentConfig.consolidationRequestCode || req.requestCode,
        consigneeInfo: shipmentConfig.consigneeInfo || req.consigneeInfo,
        allocations: req.items.map((item) => ({
          poId: item.poId,
          skuId: item.skuId,
          allocatedPairs: item.requestedPairs,
          notes: `Consolidação ADV ${req.requestCode} (${req.requestedByName})`,
        })),
      });

      if (!created) return null;
      const now = new Date().toISOString();

      setState((prev) => {
        const actor = resolveUser(prev.users, prev.activeUserId);
        const currentReqs = Array.isArray(prev.consolidationRequests)
          ? prev.consolidationRequests
          : [];
        const totalPairs = req.items.reduce((s, i) => s + i.requestedPairs, 0);

        const notif = pushNotification({
          title: `Consolidação ${req.requestCode} Aceita — ${created.vejaReference}`,
          message: `${actor.name} aceitou a solicitação ${req.requestCode} (${req.destinationHub} · ${totalPairs.toLocaleString('pt-BR')} pares) e criou o embarque ${created.vejaReference}.`,
          severity: 'success',
          audience: 'ADV',
          relatedBooking: created.freightBooking || created.vejaReference,
          relatedShipmentId: created.id,
          relatedRequestId: req.id,
          relatedRequestCode: req.requestCode,
          destinationHub: req.destinationHub,
          category: 'Consolidação ADV',
        });

        const logEntry = buildAuditEntry(
          actor,
          'Consolidação ADV',
          'Solicitação ADV Aceita',
          `${req.requestCode} → ${created.vejaReference}`,
          `Embarque ${created.vejaReference} criado automaticamente a partir da solicitação de ${req.requestedByName} (${totalPairs.toLocaleString('pt-BR')} pares).`
        );

        return {
          ...prev,
          consolidationRequests: currentReqs.map((r) =>
            r.id === requestId
              ? {
                  ...r,
                  status: 'Aceita' as const,
                  workflowStage: 'Embarque Criado' as const,
                  resolvedAt: now,
                  resolvedByName: actor.name,
                  createdShipmentId: created.id,
                  createdVejaReference: created.vejaReference,
                }
              : r
          ),
          notifications: [notif, ...prev.notifications],
          auditLogs: [logEntry, ...prev.auditLogs],
        };
      });

      return created;
    };

  const acceptConsolidationRequestIntoExisting: PlanningContextValue['acceptConsolidationRequestIntoExisting'] =
    (requestId, shipmentId) => {
      if (!currentUser.permissions.canManageShipments) return false;
      const reqList = Array.isArray(state.consolidationRequests)
        ? state.consolidationRequests
        : [];
      const req = reqList.find((r) => r.id === requestId);
      const targetShipment = state.shipments.find((s) => s.id === shipmentId);
      if (!req || req.status !== 'Pendente' || !targetShipment) return false;

      allocateSkusToExistingShipment(
        shipmentId,
        req.items.map((item) => ({
          poId: item.poId,
          skuId: item.skuId,
          allocatedPairs: item.requestedPairs,
          notes: `Consolidação ADV ${req.requestCode} (${req.requestedByName})`,
        }))
      );

      const now = new Date().toISOString();
      setState((prev) => {
        const actor = resolveUser(prev.users, prev.activeUserId);
        const currentReqs = Array.isArray(prev.consolidationRequests)
          ? prev.consolidationRequests
          : [];
        const totalPairs = req.items.reduce((s, i) => s + i.requestedPairs, 0);

        const notif = pushNotification({
          title: `Consolidação ${req.requestCode} Alocada em ${targetShipment.vejaReference}`,
          message: `${actor.name} aceitou a solicitação ${req.requestCode} (${totalPairs.toLocaleString('pt-BR')} pares) e vinculou ao embarque ${targetShipment.vejaReference}.`,
          severity: 'success',
          audience: 'ADV',
          relatedBooking:
            targetShipment.freightBooking || targetShipment.vejaReference,
          relatedShipmentId: targetShipment.id,
          relatedRequestId: req.id,
          relatedRequestCode: req.requestCode,
          destinationHub: targetShipment.destinationFacility || req.destinationHub,
          category: 'Consolidação ADV',
        });

        const logEntry = buildAuditEntry(
          actor,
          'Consolidação ADV',
          'Solicitação ADV Vinculada a Embarque',
          `${req.requestCode} → ${targetShipment.vejaReference}`,
          `${totalPairs.toLocaleString('pt-BR')} pares adicionados ao embarque existente ${targetShipment.vejaReference}.`
        );

        return {
          ...prev,
          shipments: prev.shipments.map((s) =>
            s.id === shipmentId
              ? {
                  ...s,
                  consolidationRequestCode:
                    s.consolidationRequestCode || req.requestCode,
                  consigneeInfo: s.consigneeInfo || req.consigneeInfo,
                  freightForwarder:
                    s.freightForwarder || req.confirmedForwarder || s.freightForwarder,
                }
              : s
          ),
          consolidationRequests: currentReqs.map((r) =>
            r.id === requestId
              ? {
                  ...r,
                  status: 'Aceita' as const,
                  workflowStage: 'Embarque Criado' as const,
                  resolvedAt: now,
                  resolvedByName: actor.name,
                  createdShipmentId: targetShipment.id,
                  createdVejaReference: targetShipment.vejaReference,
                }
              : r
          ),
          notifications: [notif, ...prev.notifications],
          auditLogs: [logEntry, ...prev.auditLogs],
        };
      });

      return true;
    };

  const rejectConsolidationRequest: PlanningContextValue['rejectConsolidationRequest'] =
    (requestId, reason) => {
      if (!currentUser.permissions.canManageShipments) return;
      const now = new Date().toISOString();
      setState((prev) => {
        const actor = resolveUser(prev.users, prev.activeUserId);
        if (!actor.permissions.canManageShipments) return prev;
        const currentReqs = Array.isArray(prev.consolidationRequests)
          ? prev.consolidationRequests
          : [];
        const target = currentReqs.find((r) => r.id === requestId);
        if (!target || target.status !== 'Pendente') return prev;

        const cleanReason = reason?.trim() || 'Recusada pela equipe de Embarque Internacional.';
        const notif = pushNotification({
          title: `Consolidação ${target.requestCode} Recusada`,
          message: `${actor.name} recusou a solicitação ${target.requestCode} (${target.destinationHub}). Motivo: ${cleanReason}`,
          severity: 'warning',
          audience: 'ADV',
          destinationHub: target.destinationHub,
          relatedRequestId: target.id,
          relatedRequestCode: target.requestCode,
          category: 'Consolidação ADV',
        });

        const logEntry = buildAuditEntry(
          actor,
          'Consolidação ADV',
          'Solicitação ADV Recusada',
          `${target.requestCode} · ${target.destinationHub}`,
          `Motivo: ${cleanReason}`
        );

        return {
          ...prev,
          consolidationRequests: currentReqs.map((r) =>
            r.id === requestId
              ? {
                  ...r,
                  status: 'Recusada' as const,
                  resolvedAt: now,
                  resolvedByName: actor.name,
                  rejectionReason: cleanReason,
                }
              : r
          ),
          notifications: [notif, ...prev.notifications],
          auditLogs: [logEntry, ...prev.auditLogs],
        };
      });
    };

  const cancelConsolidationRequest: PlanningContextValue['cancelConsolidationRequest'] =
    (requestId) => {
      const now = new Date().toISOString();
      setState((prev) => {
        const actor = resolveUser(prev.users, prev.activeUserId);
        const currentReqs = Array.isArray(prev.consolidationRequests)
          ? prev.consolidationRequests
          : [];
        const target = currentReqs.find((r) => r.id === requestId);
        if (!target || target.status !== 'Pendente') return prev;
        const canCancel =
          isMasterAdminUser(actor) ||
          actor.role === 'ADV' ||
          actor.id === target.requestedByUserId;
        if (!canCancel) return prev;

        const logEntry = buildAuditEntry(
          actor,
          'Consolidação ADV',
          'Solicitação ADV Cancelada',
          `${target.requestCode} · ${target.destinationHub}`,
          `Solicitação cancelada por ${actor.name}.`
        );

        return {
          ...prev,
          consolidationRequests: currentReqs.map((r) =>
            r.id === requestId
              ? {
                  ...r,
                  status: 'Cancelada' as const,
                  resolvedAt: now,
                  resolvedByName: actor.name,
                }
              : r
          ),
          auditLogs: [logEntry, ...prev.auditLogs],
        };
      });
    };

  const updateCreditInsuranceConfig: PlanningContextValue['updateCreditInsuranceConfig'] =
    (factoryCode, patch) => {
      if (
        !currentUser.permissions.canManageFinance &&
        !isMasterAdminUser(currentUser)
      ) {
        return;
      }
      const now = new Date().toISOString();
      setState((prev) => {
        const actor = resolveUser(prev.users, prev.activeUserId);
        if (
          !actor.permissions.canManageFinance &&
          !isMasterAdminUser(actor)
        ) {
          return prev;
        }
        const currentList = normalizeCreditInsuranceConfigs(
          prev.creditInsuranceConfigs
        );
        const nextList = currentList.map((cfg) => {
          if (cfg.factoryCode !== factoryCode) return cfg;
          return {
            ...cfg,
            limitAmount:
              patch.limitAmount !== undefined &&
              Number.isFinite(patch.limitAmount)
                ? Math.max(0, patch.limitAmount)
                : cfg.limitAmount,
            currency: patch.currency ?? cfg.currency,
            eurToUsdRate:
              patch.eurToUsdRate !== undefined &&
              Number.isFinite(patch.eurToUsdRate) &&
              patch.eurToUsdRate > 0
                ? patch.eurToUsdRate
                : cfg.eurToUsdRate,
            updatedAt: now,
            updatedBy: actor.name,
          };
        });
        const updatedItem = nextList.find((c) => c.factoryCode === factoryCode);
        const logEntry = buildAuditEntry(
          actor,
          'Financeiro',
          'Seguro de Crédito Atualizado',
          factoryCode,
          updatedItem
            ? `Limite: ${formatCurrency(updatedItem.limitAmount, updatedItem.currency)} · Câmbio EUR/USD: ${updatedItem.eurToUsdRate.toFixed(2)}.`
            : 'Parâmetros atualizados.'
        );
        return {
          ...prev,
          creditInsuranceConfigs: nextList,
          auditLogs: [logEntry, ...prev.auditLogs],
        };
      });
    };

  const updateFactoryInvoicePayment: PlanningContextValue['updateFactoryInvoicePayment'] =
    (shipmentId, factoryCode, patch) => {
      if (
        !currentUser.permissions.canManageFinance &&
        !isMasterAdminUser(currentUser)
      ) {
        return;
      }
      const now = new Date().toISOString();
      setState((prev) => {
        const actor = resolveUser(prev.users, prev.activeUserId);
        if (
          !actor.permissions.canManageFinance &&
          !isMasterAdminUser(actor)
        ) {
          return prev;
        }
        const targetShipment = prev.shipments.find((s) => s.id === shipmentId);
        if (!targetShipment) return prev;

        const existingMap = targetShipment.factoryInvoices || {};
        const prevEntry = existingMap[factoryCode];
        const vendorKey = factoryCode.toUpperCase();
        const inferredCurrency: 'USD' | 'EUR' =
          prevEntry?.invoiceCurrency ||
          (vendorKey === 'LUSITANA' ||
          targetShipment.destinationFacility === 'CLOG' ||
          targetShipment.destinationFacility === 'LOGIN' ||
          targetShipment.destinationFacility === 'SDB UK'
            ? 'EUR'
            : targetShipment.invoiceCurrency || 'USD');

        const shipmentVendors = Array.from(
          new Set(
            targetShipment.allocations
              .map((a) => prev.orders.find((o) => o.id === a.poId)?.vendor)
              .filter((v): v is string => Boolean(v))
          )
        );
        const isPrimaryVendor = shipmentVendors[0] === factoryCode;

        const prevStatus: InvoicePaymentStatus =
          prevEntry?.paymentStatus || 'Pendente';
        const nextStatus: InvoicePaymentStatus =
          patch.paymentStatus !== undefined ? patch.paymentStatus : prevStatus;

        const nextPaidAt =
          nextStatus === 'Pago'
            ? patch.paidAt || prevEntry?.paidAt || now.slice(0, 10)
            : undefined;
        const nextPaidBy =
          nextStatus === 'Pago'
            ? prevEntry?.paidBy || actor.name
            : undefined;

        const nextBankRef =
          patch.bankReference !== undefined
            ? patch.bankReference.trim() || undefined
            : prevEntry?.bankReference;

        const updatedEntry: ShipmentFactoryInvoice = {
          factoryCode,
          invoiceNumber:
            prevEntry?.invoiceNumber ??
            (isPrimaryVendor ? targetShipment.invoiceNumber : undefined),
          ptaxRate:
            prevEntry?.ptaxRate ??
            (isPrimaryVendor ? targetShipment.ptaxRate : undefined),
          invoiceCurrency: inferredCurrency,
          paymentStatus: nextStatus,
          paidAt: nextPaidAt,
          paidBy: nextPaidBy,
          bankReference: nextBankRef,
          paymentUpdatedAt: now,
          paymentUpdatedBy: actor.name,
        };

        const detailsParts: string[] = [];
        if (nextStatus !== prevStatus) {
          detailsParts.push(`Status: ${prevStatus} → ${nextStatus}`);
          if (nextStatus === 'Pago' && nextPaidAt) {
            detailsParts.push(`Pago em ${formatDateBR(nextPaidAt)}`);
          }
        }
        if (
          patch.bankReference !== undefined &&
          (patch.bankReference.trim() || '') !== (prevEntry?.bankReference || '')
        ) {
          detailsParts.push(
            nextBankRef
              ? `Ref. Banco: ${nextBankRef}`
              : 'Ref. Banco removida'
          );
        }

        const invoiceLabel =
          updatedEntry.invoiceNumber || `S/N (${factoryCode})`;
        const logEntry = buildAuditEntry(
          actor,
          'Financeiro',
          nextStatus !== prevStatus
            ? `Pagamento Invoice: ${nextStatus}`
            : 'Referência Bancária Atualizada',
          `${invoiceLabel} · ${targetShipment.vejaReference} (${factoryCode})`,
          detailsParts.join(' · ') || 'Registro financeiro atualizado.'
        );

        return {
          ...prev,
          shipments: prev.shipments.map((s) =>
            s.id === shipmentId
              ? {
                  ...s,
                  factoryInvoices: {
                    ...existingMap,
                    [factoryCode]: updatedEntry,
                  },
                  updatedAt: now,
                }
              : s
          ),
          auditLogs: [logEntry, ...prev.auditLogs],
        };
      });
    };

  const updateMasterInvoicePayment: PlanningContextValue['updateMasterInvoicePayment'] =
    (targets, patch, invoiceLabel) => {
      if (
        !currentUser.permissions.canManageFinance &&
        !isMasterAdminUser(currentUser)
      ) {
        return;
      }
      if (!Array.isArray(targets) || targets.length === 0) return;

      const now = new Date().toISOString();
      setState((prev) => {
        const actor = resolveUser(prev.users, prev.activeUserId);
        if (
          !actor.permissions.canManageFinance &&
          !isMasterAdminUser(actor)
        ) {
          return prev;
        }

        const targetsByShipment = new Map<string, Set<string>>();
        targets.forEach((t) => {
          const set = targetsByShipment.get(t.shipmentId) || new Set<string>();
          set.add(t.factoryCode);
          targetsByShipment.set(t.shipmentId, set);
        });

        let summaryLabel = invoiceLabel || '';
        const shipmentRefs: string[] = [];
        let firstPrevStatus: InvoicePaymentStatus | undefined;
        let resolvedNextStatus: InvoicePaymentStatus =
          patch.paymentStatus ?? 'Pendente';
        let resolvedPaidAt: string | undefined;
        let resolvedNextBankRef: string | undefined;
        let prevBankRefSnapshot = '';

        const updatedShipments = prev.shipments.map((s) => {
          const targetVendors = targetsByShipment.get(s.id);
          if (!targetVendors || targetVendors.size === 0) return s;

          shipmentRefs.push(s.vejaReference);
          const existingMap = { ...(s.factoryInvoices || {}) };

          const shipmentVendors = Array.from(
            new Set(
              s.allocations
                .map((a) => prev.orders.find((o) => o.id === a.poId)?.vendor)
                .filter((v): v is string => Boolean(v))
            )
          );

          targetVendors.forEach((rawFactoryCode) => {
            const matchedKey =
              Object.keys(existingMap).find(
                (k) =>
                  k.trim().toUpperCase() ===
                  rawFactoryCode.trim().toUpperCase()
              ) || rawFactoryCode;
            const prevEntry = existingMap[matchedKey];
            const vendorKey = matchedKey.trim().toUpperCase();
            const isPrimaryVendor =
              shipmentVendors[0]?.trim().toUpperCase() === vendorKey;

            const inferredCurrency: 'USD' | 'EUR' =
              prevEntry?.invoiceCurrency ||
              (vendorKey === 'LUSITANA' ||
              s.destinationFacility === 'CLOG' ||
              s.destinationFacility === 'LOGIN' ||
              s.destinationFacility === 'SDB UK'
                ? 'EUR'
                : s.invoiceCurrency || 'USD');

            const prevStatus: InvoicePaymentStatus =
              prevEntry?.paymentStatus || 'Pendente';
            if (firstPrevStatus === undefined) {
              firstPrevStatus = prevStatus;
              prevBankRefSnapshot = prevEntry?.bankReference || '';
            }
            const nextStatus: InvoicePaymentStatus =
              patch.paymentStatus !== undefined ? patch.paymentStatus : prevStatus;
            resolvedNextStatus = nextStatus;

            const nextPaidAt =
              nextStatus === 'Pago'
                ? patch.paidAt || prevEntry?.paidAt || now.slice(0, 10)
                : undefined;
            resolvedPaidAt = nextPaidAt;

            const nextPaidBy =
              nextStatus === 'Pago'
                ? prevEntry?.paidBy || actor.name
                : undefined;

            const nextBankRef =
              patch.bankReference !== undefined
                ? patch.bankReference.trim() || undefined
                : prevEntry?.bankReference;
            resolvedNextBankRef = nextBankRef;

            const resolvedInvNumber =
              prevEntry?.invoiceNumber ??
              (isPrimaryVendor ? s.invoiceNumber : undefined);
            if (!summaryLabel && resolvedInvNumber) {
              summaryLabel = resolvedInvNumber;
            }

            existingMap[matchedKey] = {
              factoryCode: matchedKey,
              invoiceNumber: resolvedInvNumber,
              ptaxRate:
                prevEntry?.ptaxRate ??
                (isPrimaryVendor ? s.ptaxRate : undefined),
              invoiceCurrency: inferredCurrency,
              paymentStatus: nextStatus,
              paidAt: nextPaidAt,
              paidBy: nextPaidBy,
              bankReference: nextBankRef,
              paymentUpdatedAt: now,
              paymentUpdatedBy: actor.name,
            };
          });

          return {
            ...s,
            factoryInvoices: existingMap,
            updatedAt: now,
          };
        });

        const detailsParts: string[] = [];
        if (
          patch.paymentStatus !== undefined &&
          resolvedNextStatus !== firstPrevStatus
        ) {
          detailsParts.push(
            `Status: ${firstPrevStatus || 'Pendente'} → ${resolvedNextStatus}`
          );
          if (resolvedNextStatus === 'Pago' && resolvedPaidAt) {
            detailsParts.push(`Pago em ${formatDateBR(resolvedPaidAt)}`);
          }
        }
        if (
          patch.bankReference !== undefined &&
          (patch.bankReference.trim() || '') !== prevBankRefSnapshot
        ) {
          detailsParts.push(
            resolvedNextBankRef
              ? `Ref. Banco: ${resolvedNextBankRef}`
              : 'Ref. Banco removida'
          );
        }

        const logEntry = buildAuditEntry(
          actor,
          'Financeiro',
          patch.paymentStatus !== undefined &&
            resolvedNextStatus !== firstPrevStatus
            ? `Pagamento Invoice: ${resolvedNextStatus}`
            : 'Referência Bancária Atualizada',
          `${summaryLabel || 'Invoice S/N'} · ${shipmentRefs.join(', ')}`,
          detailsParts.join(' · ') || 'Registro financeiro atualizado.'
        );

        return {
          ...prev,
          shipments: updatedShipments,
          auditLogs: [logEntry, ...prev.auditLogs],
        };
      });
    };

  const resetDemoData = () => {
    const canReset =
      authenticatedUser?.permissions.canResetData ??
      currentUser.permissions.canResetData;
    if (!canReset) return;
    setSimulatedUserId(null);
    const nextActiveId = authenticatedUser?.id || 'fernando';
    setState((prev) => {
      const preservedUsers =
        prev.users && prev.users.length > 0
          ? prev.users
          : APP_USERS.map((u) => ({
              ...u,
              permissions: { ...u.permissions },
            }));
      const fresh: StoredState = {
        activeUserId: preservedUsers.some((u) => u.id === nextActiveId)
          ? nextActiveId
          : 'fernando',
        users: preservedUsers,
        orders: INITIAL_ORDERS,
        shipments: INITIAL_SHIPMENTS,
        notifications: INITIAL_NOTIFICATIONS,
        auditLogs: INITIAL_AUDIT_LOGS,
        registries: INITIAL_REGISTRIES,
        forecasts: [],
        consolidationRequests: [],
        creditInsuranceConfigs: DEFAULT_CREDIT_INSURANCE.map((c) => ({ ...c })),
      };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
      } catch {
        // Ignore quota errors
      }
      return fresh;
    });
    setPriceListState({
      mode: 'default',
      entries: [],
      meta: DEFAULT_PRICE_META,
    });
    localStorage.removeItem(PRICE_LIST_STORAGE_KEY);
    setSapReportState({
      mode: 'default',
      entries: [],
      meta: DEFAULT_PRICE_META,
    });
    localStorage.removeItem(SAP_REPORT_STORAGE_KEY);
  };

  const unreadCount = state.notifications.filter((n) => !n.read).length;

  return (
    <PlanningContext.Provider
      value={{
        registries: state.registries,
        factories: state.registries.factories,
        users: state.users,
        authenticatedUser,
        currentUser,
        isSimulating,
        canSimulateUsers,
        login,
        logout,
        startSimulation,
        stopSimulation,
        orders: state.orders,
        shipments: state.shipments,
        notifications: state.notifications,
        auditLogs: state.auditLogs,
        unreadCount,
        updateSkuExFactory,
        updateOrderReview,
        createShipment,
        allocateSkusToExistingShipment,
        updateAllocationInShipment,
        removeAllocationFromShipment,
        updateShipmentStatus,
        archiveShipment,
        unarchiveShipment,
        updateShipmentDetails,
        saveFreightQuote,
        recordShippingInstructionSent,
        addFactory,
        removeFactory,
        addPartner,
        removePartner,
        addOriginPort,
        removeOriginPort,
        addDestinationPort,
        removeDestinationPort,
        addDestinationWarehouse,
        updateDestinationWarehouse,
        removeDestinationWarehouse,
        addSubsidiary,
        updateSubsidiary,
        removeSubsidiary,
        markNotificationRead,
        markAllNotificationsRead,
        priceList,
        priceListMeta: priceListState.meta,
        sapOrders,
        sapOrdersMeta: sapReportState.meta,
        uploadPriceList,
        resetPriceList,
        uploadSapReport,
        resetSapReport,
        updateUserPermissions,
        updateUserProfile,
        addUser,
        forecasts: state.forecasts || [],
        upsertFactoryForecasts,
        consolidationRequests: state.consolidationRequests || [],
        createConsolidationRequest,
        acceptConsolidationRequest,
        acceptConsolidationRequestIntoExisting,
        rejectConsolidationRequest,
        cancelConsolidationRequest,
        markConsolidationPackingListRequested,
        shareConsolidationPackingListWithAdv,
        confirmConsolidationAdvDetails,
        creditInsuranceConfigs: normalizeCreditInsuranceConfigs(
          state.creditInsuranceConfigs
        ),
        updateCreditInsuranceConfig,
        updateFactoryInvoicePayment,
        updateMasterInvoicePayment,
        exportUsersSyncJson,
        exportUsersSyncCode,
        importUsersSyncData,
        resetUsersToDefault,
        resetDemoData,
      }}
    >
      {children}
    </PlanningContext.Provider>
  );
};

export function usePlanning() {
  const ctx = useContext(PlanningContext);
  if (!ctx) throw new Error('usePlanning must be used inside PlanningProvider');
  return ctx;
}
