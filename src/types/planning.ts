export type FactoryCode = string;

export interface Factory {
  code: FactoryCode;
  shortName: string;
  name: string;
  city: string;
  state: string;
  contactName: string;
  contactEmail: string;
}

export interface RegistryPartner {
  id: string;
  name: string;
  contactName: string;
  email: string;
  documentOrNote?: string;
}

export type RegionPrefix = 'S' | 'N' | 'E' | 'C' | 'P';
export type TransportModalType = 'Marítimo' | 'Aéreo' | 'Rodoviário';

export interface OriginPort {
  id: string;
  code: string;
  name: string;
  city: string;
  regionPrefix: RegionPrefix; // S = Sul, N = Norte, E = Sudeste, C = Centro
  defaultModal: TransportModalType;
}

export interface DestinationPort {
  id: string;
  code: string; // e.g., FR/LEH, US/PHL
  name: string; // e.g., Porto de Le Havre
  city: string; // e.g., Le Havre · França
  country: string;
  defaultModal: TransportModalType;
}

export interface DestinationWarehouse {
  id: string;
  refCode: string; // e.g., CLO, LOG, US (usado na Veja Reference)
  facility: string; // e.g., CLOG, LOGIN, SDB US
  city: string; // e.g., Le Havre, França
  address: string; // Endereço completo do CD / Armazém
  defaultDestinationPortId?: string;
}

export interface VejaSubsidiary {
  id: string;
  name: string; // Razão social da subsidiária VEJA
  taxId: string; // CNPJ / VAT / EIN
  address: string; // Endereço completo da subsidiária
  country: string;
  plantCodes: string[]; // Códigos de plantas dos pedidos vinculados (ex: WHEU, ECRT, 1010)
  contactEmail?: string;
  notes?: string;
}

export interface PlanningRegistries {
  factories: Factory[];
  forwarders: RegistryPartner[];
  carriers: RegistryPartner[];
  customsBrokers: RegistryPartner[];
  originPorts: OriginPort[];
  destinationPorts: DestinationPort[];
  destinationWarehouses: DestinationWarehouse[];
  subsidiaries: VejaSubsidiary[];
}

export type TechnicalReviewStatus = 'Liberada' | 'Pendente';

export type ConfirmationReason =
  | 'On Time'
  | 'Operacional'
  | 'Qualidade'
  | 'Material'
  | 'Desenvolvimento'
  | 'Operational'
  | 'Atraso Matéria-Prima'
  | 'Capacidade Fabril'
  | 'Ajuste Técnico'
  | 'Aguardando Confirmação';

export type SalesChannel = 'Wholesale' | 'E-commerce' | 'Retail' | 'Distribuidor';

export interface PurchaseOrderSku {
  id: string;
  itemNumber: string; // 00010, 00020...
  materialCode: string; // BR0100110A
  model: string; // Boreal, Horizonte, Vértice...
  fabric: string; // COURO ECOLÓGICO, CAMURÇA, TÊXTIL
  color: string; // BRANCO-GELO, AREIA, PRETO
  department: 'Women' | 'Men' | 'Kids' | 'Unisex';
  pairs: number;
  amount: number;
  cubageM3: number;
  firstXfDate: string; // 1º XF (YYYY-MM-DD)
  plannedXfDate: string; // XF Planejado (YYYY-MM-DD)
  lastXfDate: string; // Last XF Confirmado (YYYY-MM-DD)
  confirmationReason: ConfirmationReason;
  notes?: string;
}

export interface PurchaseOrder {
  id: string;
  productionSeason: string; // AW27, SS27
  seasonDrop: string; // D01, D02, D03
  poNumber: string; // Nº Pedido
  segment: string; // ECRT, WHBR, WHEU, WHUS, WHAU
  vendor: FactoryCode; // Código da Fábrica
  salesChannel: SalesChannel;
  destinationHub: string; // Destino (e.g., CLOG, LOGINS, AURORA, PACIFICO)
  country: string;
  customer: string;
  whDate: string; // WH DATE (YYYY-MM-DD)
  currency: 'BRL' | 'USD' | 'EUR';
  reviewStatus: TechnicalReviewStatus; // Liberada ou Pendente
  reviewer?: string;
  reviewedAt?: string;
  technicalNotes?: string;
  qualityControlReq: string;
  shoeBoxSeal: string;
  specialLabelling: string;
  skus: PurchaseOrderSku[];
}

export type ShipmentStatus =
  | 'Planejado'
  | 'Instrução Enviada'
  | 'Booking Confirmado'
  | 'Em Trânsito'
  | 'No Destino'
  | 'Entregue no CD';

export type EquipmentType =
  | "40' High Cube"
  | "20' Standard"
  | "40' Standard"
  | 'LCL Consolidado'
  | 'Aéreo ULD'
  | 'Carreta Baú';

export type BookingConfirmState = 'Confirmado' | 'Solicitado' | 'Pendente';
export type DraftStatus = 'Aprovado' | 'Enviado' | 'Em Revisão' | 'Pendente';
export type InstructionStatus = 'Pendente' | 'Enviada';

export interface FreightQuote {
  id: string;
  quoteReference: string;
  forwarder: string;
  currency: 'USD' | 'EUR' | 'BRL';
  exchangeRateToBrl: number;
  oceanOrAirFreight: number;
  originCharges: number;
  destinationCharges: number;
  insuranceCost: number;
  validUntil?: string;
  notes?: string;
}

export interface ShipmentAllocation {
  id: string;
  poId: string;
  skuId: string;
  allocatedPairs: number;
  allocatedAt: string;
  notes?: string;
}

export type InvoicePaymentStatus = 'Pendente' | 'Em Processamento' | 'Pago';

export interface ShipmentFactoryInvoice {
  factoryCode: FactoryCode;
  invoiceNumber?: string;
  ptaxRate?: number;
  invoiceCurrency: 'USD' | 'EUR';
  paymentStatus?: InvoicePaymentStatus;
  paidAt?: string;
  paidBy?: string;
  bankReference?: string;
  paymentUpdatedAt?: string;
  paymentUpdatedBy?: string;
}

export interface FactoryCreditInsuranceConfig {
  factoryCode: 'LIGEIRINHO' | 'PORSCHE';
  limitAmount: number;
  currency: 'USD' | 'EUR';
  eurToUsdRate: number;
  updatedAt?: string;
  updatedBy?: string;
}

export interface ShipmentInvoiceCheckEntry {
  poNumber: string;
  factoryCode: string;
  drop?: string;
  skuCode: string;
  model?: string;
  pairs?: number;
  unitPrice: number;
  currency?: string;
  invoiceNumber?: string;
}

export interface ShipmentInvoiceCheck {
  fileName: string;
  uploadedAt: string;
  uploadedBy: string;
  targetFactory: string; // 'ALL' ou código específico da fábrica
  entries: ShipmentInvoiceCheckEntry[];
}

export interface Shipment {
  id: string;
  vejaReference: string; // Obrigatório: SM CLO-1, NA GIN-1...
  modalType: TransportModalType; // Marítimo | Aéreo | Rodoviário
  freightBooking?: string; // Nº documento Freight Booking no SAP S/4HANA
  carrierBooking?: string; // Nº do Booking (reserva) na Cia Marítima / Aérea
  shippingLine?: string; // Cia Marítima / Aérea
  invoiceNumber?: string; // Número da Invoice (legado / 1 fábrica)
  ptaxRate?: number; // Taxa PTAX para conversão (legado / 1 fábrica)
  invoiceCurrency?: 'USD' | 'EUR'; // Moeda da Invoice convertida (legado / 1 fábrica)
  factoryInvoices?: Record<FactoryCode, ShipmentFactoryInvoice>; // Invoices e PTAX por fábrica
  invoiceCheck?: ShipmentInvoiceCheck; // Planilha de invoice enviada para conferência de preço
  bookingState: BookingConfirmState;
  draftStatus: DraftStatus;
  instructionStatus: InstructionStatus;
  instructionQuoting?: boolean; // Sub-opção "Em Cotação" dentro de Instrução Enviada
  instructionSentAt?: string;
  instructionRecipients?: string[];
  originCode: string;
  originName: string;
  destinationPortCode?: string;
  destinationPortName?: string;
  destinationFacility: string;
  destinationCity: string;
  destinationWarehouseAddress?: string;
  vessel?: string; // Opcional na criação
  voyage?: string; // Opcional na criação (Viagem / Voo Nº)
  freightForwarder: string; // Agente de Cargas Origem
  destinationForwarder?: string; // Agente de Cargas Destino
  carrierName?: string; // Transportador
  customsBroker?: string; // Despachante
  equipmentType: EquipmentType;
  equipmentCount: number;
  containerNumbers?: string; // Resumo textual dos containers / placas
  containerList?: string[]; // Lista individual de containers (um campo por equipamento)
  transportDocNumber?: string; // Nº HBL / AWB / CRT (separado do container/equipamento)
  cargoDeadline?: string; // Previsto: Deadline Draft
  sailingDate?: string; // Previsto: Sailing Date
  etdDate?: string; // Previsto: ETD
  etaDate?: string; // Previsto: ETA
  plannedDeliveryDate?: string; // Previsto: Delivery CD
  actualCargoDeadline?: string; // Realizado: Deadline Carga/Doc
  actualSailingDate?: string; // Realizado: Sailing Date
  departureActualDate?: string; // Realizado: Saída Real (ETD)
  actualEtaDate?: string; // Realizado: Chegada Real (ETA)
  arrivalWarehouseDate?: string; // Realizado: Entrega Real CD
  status: ShipmentStatus;
  archived?: boolean;
  archivedAt?: string;
  archivedBy?: string;
  consolidationRequestCode?: string;
  consigneeInfo?: ConsolidationConsigneeInfo;
  allocations: ShipmentAllocation[];
  freightQuote?: FreightQuote;
  createdAt: string;
  updatedAt: string;
}

export type NotificationSeverity = 'critical' | 'warning' | 'info' | 'success';
export type NotificationAudience =
  | 'Embarque Internacional'
  | 'Planejamento de Produção'
  | 'ADV'
  | 'Financeiro'
  | 'Ambas Equipes';

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  severity: NotificationSeverity;
  audience: NotificationAudience;
  createdAt: string;
  read: boolean;
  relatedPoNumber?: string;
  relatedBooking?: string;
  destinationHub?: string;
  relatedShipmentId?: string;
  relatedRequestId?: string;
  relatedRequestCode?: string;
  category:
    | 'Ex-Factory'
    | 'Revisão Técnica'
    | 'Embarque'
    | 'Instrução'
    | 'Consolidação ADV';
}

export type UserId = string;

export type UserRole =
  | 'Coordenador de Planejamento'
  | 'Custos & Precificação'
  | 'Planejamento de Produção'
  | 'Embarque Internacional'
  | 'Consulta / LOGAMONT'
  | 'ADV'
  | 'Financeiro';

export interface UserPermissions {
  canEditExFactory: boolean;
  canEditReview: boolean;
  canManageShipments: boolean;
  canEditPriceList: boolean;
  canRunCostAnalysis: boolean;
  canManageFinance?: boolean;
  canManageSettings: boolean;
  canManageUsers: boolean;
  canExportProduction: boolean;
  canExportShipments: boolean;
  canExportReports: boolean;
  canResetData: boolean;
}

export interface AppUser {
  id: UserId;
  name: string;
  email: string;
  emailCustomized?: boolean;
  passwordHash?: string;
  role: UserRole;
  roleSummary: string;
  isAdmin?: boolean;
  allowedDestinations?: string[];
  permissions: UserPermissions;
}

export type AuditArea =
  | 'Produção'
  | 'Embarques'
  | 'Instruções'
  | 'Cotações'
  | 'Revisão Técnica'
  | 'Custos'
  | 'Financeiro'
  | 'Consolidação ADV'
  | 'Ajustes'
  | 'Sistema';

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  userId: UserId;
  userName: string;
  userRole: UserRole;
  area: AuditArea;
  action: string;
  entityRef: string;
  details: string;
}

export interface PriceListEntry {
  id: string;
  factoryCode: string;
  drop: string;
  skuCode: string;
  sapReference?: string;
  genericRef?: string;
  target?: string;
  model?: string;
  unitPrice: number;
  currency: 'BRL' | 'USD' | 'EUR';
  updatedAt: string;
  sourceFileName?: string;
}

export interface SapOrderPriceEntry {
  id: string;
  poNumber: string;
  factoryCode: string;
  drop: string;
  skuCode: string;
  model?: string;
  pairs: number;
  unitPrice: number;
  totalAmount: number;
  currency: 'BRL' | 'USD' | 'EUR';
  updatedAt: string;
  sourceFileName?: string;
}

export interface FactoryReportPriceEntry {
  poNumber: string;
  factoryCode: string;
  drop?: string;
  skuCode: string;
  model?: string;
  pairs?: number;
  unitPrice: number;
  currency?: string;
}

export interface PriceUploadMeta {
  sourceType: 'default' | 'uploaded';
  lastFileName?: string;
  lastUpdatedAt?: string;
  uploadedRowsCount: number;
  mode?: 'merge' | 'replace';
}

export interface FactoryCollectionForecast {
  id: string;
  season: string; // e.g., AW27, SS28
  factoryCode: FactoryCode;
  forecastPairs: number;
  updatedAt: string;
  updatedBy?: string;
}

export type ConsolidationRequestStatus =
  | 'Pendente'
  | 'Aceita'
  | 'Recusada'
  | 'Cancelada';

export type ConsolidationWorkflowStage =
  | 'Solicitação Enviada'
  | 'PL Solicitado à Fábrica'
  | 'PL Compartilhado com ADV'
  | 'Confirmado pela ADV'
  | 'Embarque Criado';

export interface ConsolidationPackingListFactoryLog {
  factoryCode: FactoryCode;
  requestedAt?: string;
  requestedByName?: string;
  recipientEmail?: string;
}

export interface ConsolidationPackingListData {
  fileName?: string;
  fileDataUrl?: string;
  fileMimeType?: string;
  fileSizeBytes?: number;
  fileContentPreview?: string;
  totalCartons?: number;
  grossWeightKg?: number;
  netWeightKg?: number;
  confirmedCubageM3?: number;
  notes?: string;
  sharedAt?: string;
  sharedByName?: string;
}

export interface ConsolidationConsigneeInfo {
  name: string;
  taxId?: string;
  address: string;
  city?: string;
  country?: string;
  contactName?: string;
  contactEmail?: string;
  notifyParty?: string;
}

export interface ConsolidationRequestItem {
  poId: string;
  poNumber: string;
  skuId: string;
  materialCode: string;
  model: string;
  color: string;
  vendor: FactoryCode;
  destinationHub: string;
  seasonDrop: string;
  requestedPairs: number;
  cubageM3: number;
}

export interface ConsolidationRequest {
  id: string;
  requestCode: string; // e.g., SOL-001
  requestedByUserId: UserId;
  requestedByName: string;
  requestedByEmail: string;
  createdAt: string;
  status: ConsolidationRequestStatus;
  workflowStage?: ConsolidationWorkflowStage;
  destinationHub: string;
  suggestedModal: TransportModalType;
  desiredDate?: string;
  priority: 'Normal' | 'Urgente';
  notes?: string;
  items: ConsolidationRequestItem[];
  packingListFactoryRequests?: Record<
    FactoryCode,
    ConsolidationPackingListFactoryLog
  >;
  packingList?: ConsolidationPackingListData;
  confirmedModal?: TransportModalType;
  confirmedForwarder?: string;
  consigneeInfo?: ConsolidationConsigneeInfo;
  advConfirmedAt?: string;
  advConfirmedByName?: string;
  advConfirmationNotes?: string;
  resolvedAt?: string;
  resolvedByName?: string;
  rejectionReason?: string;
  createdShipmentId?: string;
  createdVejaReference?: string;
}

export type ActiveTab =
  | 'overview'
  | 'production'
  | 'unallocated'
  | 'shipments'
  | 'reports'
  | 'audit'
  | 'settings';

export type ReportsSubTab = 'producao' | 'logistica' | 'custos';

