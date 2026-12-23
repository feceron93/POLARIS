import React, { useState } from 'react';
import {
  Anchor,
  Building2,
  Check,
  Copy,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileCheck,
  Globe2,
  Mail,
  MapPin,
  Plus,
  RotateCcw,
  ShieldCheck,
  Ship,
  Trash2,
  Truck,
  Upload,
  Users,
  Warehouse,
  X,
} from 'lucide-react';
import { usePlanning } from '../context/PlanningContext';
import {
  AppUser,
  RegionPrefix,
  TransportModalType,
  UserPermissions,
  UserRole,
} from '../types/planning';

type SettingsSubTab =
  | 'factories'
  | 'forwarders'
  | 'carriers'
  | 'customsBrokers'
  | 'originPorts'
  | 'destinationPorts'
  | 'destinationWarehouses'
  | 'subsidiaries'
  | 'users';

const WORKSTREAM_COLUMNS: {
  key: keyof UserPermissions;
  label: string;
  hint: string;
  exclusivePriceList?: boolean;
}[] = [
  {
    key: 'canEditExFactory',
    label: 'Produção (Ex-Factory)',
    hint: 'Alterar datas Last XF e motivos nos pedidos',
  },
  {
    key: 'canEditReview',
    label: 'Revisão Técnica',
    hint: 'Liberar ou reter revisão técnica de POs',
  },
  {
    key: 'canManageShipments',
    label: 'Embarques & Instruções',
    hint: 'Criar embarques, editar booking, cotações e status',
  },
  {
    key: 'canEditPriceList',
    label: 'Lista de Preços (1)',
    hint: 'Administrador (Fernando), Cristina, Bruno ou usuários habilitados: alterar a Lista de Preços Oficial (1)',
  },
  {
    key: 'canRunCostAnalysis',
    label: 'Conferência Custos / SAP',
    hint: 'Importar relatório SAP (2) e analisar divergências com fábrica (3)',
  },
  {
    key: 'canManageFinance',
    label: 'Financeiro (Invoices)',
    hint: 'Acessar Portal Financeiro, confirmar status de pagamento, ref. bancária e Seguro de Crédito',
  },
  {
    key: 'canManageSettings',
    label: 'Ajustes & Cadastros',
    hint: 'Cadastrar fabricantes, parceiros e portos',
  },
  {
    key: 'canExportProduction',
    label: 'Exportar Produção',
    hint: 'Exportar planilhas de pedidos e produção',
  },
  {
    key: 'canExportShipments',
    label: 'Exportar Embarques',
    hint: 'Exportar planilhas de embarques',
  },
  {
    key: 'canExportReports',
    label: 'Exportar Relatórios',
    hint: 'Exportar relatórios de análise e logs',
  },
];

const USER_ROLES: UserRole[] = [
  'Coordenador de Planejamento',
  'Custos & Precificação',
  'Planejamento de Produção',
  'Embarque Internacional',
  'Consulta / LOGAMONT',
  'ADV',
  'Financeiro',
];

const ADV_DESTINATION_PRESETS: {
  id: string;
  label: string;
  facilities: string[];
}[] = [
  {
    id: 'apac',
    label: 'APAC (China · Coreia · Austrália)',
    facilities: ['CHINA', 'SDB KO', 'SDB AUS'],
  },
  {
    id: 'na',
    label: 'NA (EUA · México · Canadá)',
    facilities: ['SDB US', 'SDB MEX', 'SDB CAN'],
  },
  {
    id: 'eu',
    label: 'Europa (CLOG · LOGIN · UK)',
    facilities: ['CLOG', 'LOGIN', 'SDB UK'],
  },
];

export const SettingsView: React.FC = () => {
  const {
    users,
    currentUser,
    authenticatedUser,
    orders,
    registries,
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
    updateUserPermissions,
    updateUserProfile,
    addUser,
    exportUsersSyncJson,
    exportUsersSyncCode,
    importUsersSyncData,
    resetUsersToDefault,
  } = usePlanning();

  const canEdit = currentUser.permissions.canManageSettings;
  const canManageUsers = Boolean(
    currentUser.isAdmin ||
      currentUser.id === 'fernando' ||
      currentUser.permissions.canManageUsers
  );
  const [subTab, setSubTab] = useState<SettingsSubTab>('factories');

  // New User Form
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [showNewUserPassword, setShowNewUserPassword] = useState(false);
  const [newUserRole, setNewUserRole] = useState<UserRole>(
    'Planejamento de Produção'
  );
  const [newUserCostAccess, setNewUserCostAccess] = useState(true);
  const [newUserIsAdmin, setNewUserIsAdmin] = useState(false);
  const [newUserAllowedDestinations, setNewUserAllowedDestinations] = useState<
    string[]
  >([]);
  const [confirmResetUsers, setConfirmResetUsers] = useState(false);
  const [showSyncImportBox, setShowSyncImportBox] = useState(false);
  const [syncImportText, setSyncImportText] = useState('');
  const [userFeedback, setUserFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Full Edit User Modal
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editUserName, setEditUserName] = useState('');
  const [editUserEmail, setEditUserEmail] = useState('');
  const [editUserPassword, setEditUserPassword] = useState('');
  const [showEditUserPassword, setShowEditUserPassword] = useState(false);
  const [editUserRole, setEditUserRole] = useState<UserRole>(
    'Planejamento de Produção'
  );
  const [editUserSummary, setEditUserSummary] = useState('');
  const [editUserIsAdmin, setEditUserIsAdmin] = useState(false);
  const [editUserPermissions, setEditUserPermissions] =
    useState<UserPermissions | null>(null);
  const [editUserAllowedDestinations, setEditUserAllowedDestinations] =
    useState<string[]>([]);
  const [editModalError, setEditModalError] = useState<string | null>(null);

  // Factory Form
  const [fCode, setFCode] = useState('');
  const [fName, setFName] = useState('');
  const [fCity, setFCity] = useState('');
  const [fState, setFState] = useState('');
  const [fContact, setFContact] = useState('');
  const [fEmail, setFEmail] = useState('');

  // Partner Form (Agente de Cargas / Transportador / Despachante)
  const [pName, setPName] = useState('');
  const [pContact, setPContact] = useState('');
  const [pEmail, setPEmail] = useState('');
  const [pNote, setPNote] = useState('');

  // Origin Port Form
  const [oCode, setOCode] = useState('');
  const [oName, setOName] = useState('');
  const [oCity, setOCity] = useState('');
  const [oRegion, setORegion] = useState<RegionPrefix>('S');
  const [oModal, setOModal] = useState<TransportModalType>('Marítimo');

  // Destination Port Form (Porto / Aeroporto de Destino)
  const [dpCode, setDpCode] = useState('');
  const [dpName, setDpName] = useState('');
  const [dpCity, setDpCity] = useState('');
  const [dpCountry, setDpCountry] = useState('');
  const [dpModal, setDpModal] = useState<TransportModalType>('Marítimo');

  // Destination Warehouse Form (CD de Destino / Armazém com Endereço)
  const [wRefCode, setWRefCode] = useState('');
  const [wFacility, setWFacility] = useState('');
  const [wCity, setWCity] = useState('');
  const [wAddress, setWAddress] = useState('');
  const [wDefaultPortId, setWDefaultPortId] = useState('');
  const [editingWarehouseId, setEditingWarehouseId] = useState<string | null>(
    null
  );
  const [editWRefCode, setEditWRefCode] = useState('');
  const [editWFacility, setEditWFacility] = useState('');
  const [editWCity, setEditWCity] = useState('');
  const [editWAddress, setEditWAddress] = useState('');
  const [editWPortId, setEditWPortId] = useState('');

  // VEJA Subsidiaries Form (vinculadas a códigos de plantas dos pedidos)
  const [subName, setSubName] = useState('');
  const [subTaxId, setSubTaxId] = useState('');
  const [subCountry, setSubCountry] = useState('');
  const [subAddress, setSubAddress] = useState('');
  const [subEmail, setSubEmail] = useState('');
  const [subNotes, setSubNotes] = useState('');
  const [subPlantCodes, setSubPlantCodes] = useState<string[]>([]);
  const [subPlantInput, setSubPlantInput] = useState('');

  const [editingSubId, setEditingSubId] = useState<string | null>(null);
  const [editSubName, setEditSubName] = useState('');
  const [editSubTaxId, setEditSubTaxId] = useState('');
  const [editSubCountry, setEditSubCountry] = useState('');
  const [editSubAddress, setEditSubAddress] = useState('');
  const [editSubEmail, setEditSubEmail] = useState('');
  const [editSubNotes, setEditSubNotes] = useState('');
  const [editSubPlantCodes, setEditSubPlantCodes] = useState<string[]>([]);
  const [editSubPlantInput, setEditSubPlantInput] = useState('');

  const availableOrderPlantCodes = React.useMemo(() => {
    const set = new Set<string>();
    orders.forEach((o) => {
      const code = (o.segment || '').trim().toUpperCase();
      if (code) set.add(code);
    });
    registries.subsidiaries.forEach((s) =>
      s.plantCodes.forEach((p) => {
        const clean = p.trim().toUpperCase();
        if (clean) set.add(clean);
      })
    );
    return Array.from(set).sort();
  }, [orders, registries.subsidiaries]);

  const availableDestinationHubs = React.useMemo(() => {
    const map = new Map<
      string,
      { facility: string; city: string; refCode: string }
    >();
    registries.destinationWarehouses.forEach((w) => {
      const facility = w.facility.trim().toUpperCase();
      if (!facility) return;
      map.set(facility, {
        facility,
        city: w.city || facility,
        refCode: w.refCode || '',
      });
    });
    orders.forEach((o) => {
      const facility = (o.destinationHub || '').trim().toUpperCase();
      if (!facility || map.has(facility)) return;
      map.set(facility, {
        facility,
        city: o.country || facility,
        refCode: '',
      });
    });
    return Array.from(map.values()).sort((a, b) =>
      a.facility.localeCompare(b.facility)
    );
  }, [registries.destinationWarehouses, orders]);

  const tabs: {
    id: SettingsSubTab;
    label: string;
    count: number;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    {
      id: 'factories',
      label: 'Fabricantes',
      count: registries.factories.length,
      icon: Building2,
    },
    {
      id: 'forwarders',
      label: 'Agentes de Carga',
      count: registries.forwarders.length,
      icon: Ship,
    },
    {
      id: 'carriers',
      label: 'Transportadores',
      count: registries.carriers.length,
      icon: Truck,
    },
    {
      id: 'customsBrokers',
      label: 'Despachantes',
      count: registries.customsBrokers.length,
      icon: FileCheck,
    },
    {
      id: 'originPorts',
      label: 'Portos de Origem',
      count: registries.originPorts.length,
      icon: Anchor,
    },
    {
      id: 'destinationPorts',
      label: 'Portos de Destino',
      count: registries.destinationPorts.length,
      icon: MapPin,
    },
    {
      id: 'destinationWarehouses',
      label: 'CDs de Destino',
      count: registries.destinationWarehouses.length,
      icon: Warehouse,
    },
    {
      id: 'subsidiaries',
      label: 'Subsidiárias VEJA',
      count: registries.subsidiaries.length,
      icon: Globe2,
    },
    {
      id: 'users',
      label: 'Usuários & Acessos',
      count: users.length,
      icon: Users,
    },
  ];

  const handleAddFactory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || !fCode.trim() || !fName.trim()) return;
    addFactory({
      code: fCode.trim().toUpperCase(),
      shortName: fName.trim().toUpperCase(),
      name: fName.trim().toUpperCase(),
      city: fCity.trim() || 'A definir',
      state: fState.trim().toUpperCase() || 'BR',
      contactName: fContact.trim() || 'PCP Fábrica',
      contactEmail: fEmail.trim() || 'pcp@fabrica.ind.br',
    });
    setFCode('');
    setFName('');
    setFCity('');
    setFState('');
    setFContact('');
    setFEmail('');
  };

  const handleAddPartner = (
    e: React.FormEvent,
    category: 'forwarders' | 'carriers' | 'customsBrokers'
  ) => {
    e.preventDefault();
    if (!canEdit || !pName.trim()) return;
    addPartner(category, {
      name: pName.trim(),
      contactName: pContact.trim() || 'Atendimento',
      email: pEmail.trim() || 'contato@parceiro.com.br',
      documentOrNote: pNote.trim() || undefined,
    });
    setPName('');
    setPContact('');
    setPEmail('');
    setPNote('');
  };

  const handleAddOrigin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || !oCode.trim() || !oName.trim()) return;
    addOriginPort({
      code: oCode.trim().toUpperCase(),
      name: oName.trim(),
      city: oCity.trim() || oName.trim(),
      regionPrefix: oRegion,
      defaultModal: oModal,
    });
    setOCode('');
    setOName('');
    setOCity('');
  };

  const handleAddDestinationPort = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || !dpCode.trim() || !dpName.trim()) return;
    addDestinationPort({
      code: dpCode.trim().toUpperCase(),
      name: dpName.trim(),
      city: dpCity.trim() || dpName.trim(),
      country: dpCountry.trim() || 'Internacional',
      defaultModal: dpModal,
    });
    setDpCode('');
    setDpName('');
    setDpCity('');
    setDpCountry('');
  };

  const handleAddWarehouse = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || !wRefCode.trim() || !wFacility.trim() || !wAddress.trim())
      return;
    addDestinationWarehouse({
      refCode: wRefCode.trim().toUpperCase().slice(0, 4),
      facility: wFacility.trim(),
      city: wCity.trim() || 'Internacional',
      address: wAddress.trim(),
      defaultDestinationPortId: wDefaultPortId || undefined,
    });
    setWRefCode('');
    setWFacility('');
    setWCity('');
    setWAddress('');
    setWDefaultPortId('');
  };

  const handleAddSubsidiary = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || !subName.trim() || !subTaxId.trim() || !subAddress.trim())
      return;
    const pendingInput = subPlantInput
      .split(/[,;\s]+/)
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    const mergedPlants = Array.from(new Set([...subPlantCodes, ...pendingInput]));
    addSubsidiary({
      name: subName.trim(),
      taxId: subTaxId.trim(),
      country: subCountry.trim() || 'Internacional',
      address: subAddress.trim(),
      plantCodes: mergedPlants,
      contactEmail: subEmail.trim() || undefined,
      notes: subNotes.trim() || undefined,
    });
    setSubName('');
    setSubTaxId('');
    setSubCountry('');
    setSubAddress('');
    setSubEmail('');
    setSubNotes('');
    setSubPlantCodes([]);
    setSubPlantInput('');
  };

  const renderPartnerTab = (
    category: 'forwarders' | 'carriers' | 'customsBrokers',
    title: string,
    subtitle: string,
    placeholderName: string
  ) => {
    const items = registries[category];
    return (
      <div className="space-y-4">
        {canEdit && (
          <form
            onSubmit={(e) => handleAddPartner(e, category)}
            className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3"
          >
            <div className="text-xs font-semibold text-slate-800">
              Novo Cadastro — {title}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
              <div className="lg:col-span-2">
                <label className="block text-xs text-slate-600 mb-1">
                  Nome / Razão Social *
                </label>
                <input
                  type="text"
                  required
                  value={pName}
                  onChange={(e) => setPName(e.target.value)}
                  placeholder={placeholderName}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  Contato
                </label>
                <input
                  type="text"
                  value={pContact}
                  onChange={(e) => setPContact(e.target.value)}
                  placeholder="Nome do contato"
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  E-mail
                </label>
                <input
                  type="email"
                  value={pEmail}
                  onChange={(e) => setPEmail(e.target.value)}
                  placeholder="operacao@empresa.com.br"
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={pNote}
                  onChange={(e) => setPNote(e.target.value)}
                  placeholder="Observação / Rota"
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Adicionar</span>
                </button>
              </div>
            </div>
          </form>
        )}

        <div className="border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">
              {title} ({items.length})
            </h3>
            <p className="text-xs text-slate-500">{subtitle}</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs min-w-[700px]">
              <thead>
                <tr className="border-b border-slate-200 bg-white text-slate-500 font-medium">
                  <th className="py-2.5 px-4">Empresa</th>
                  <th className="py-2.5 px-4">Contato</th>
                  <th className="py-2.5 px-4">E-mail</th>
                  <th className="py-2.5 px-4">Escopo / Observação</th>
                  {canEdit && <th className="py-2.5 px-4 text-right">Ação</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {items.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-semibold text-slate-900">
                      {item.name}
                    </td>
                    <td className="py-3 px-4 text-slate-700">
                      {item.contactName}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600">
                      {item.email}
                    </td>
                    <td className="py-3 px-4 text-slate-500">
                      {item.documentOrNote || '—'}
                    </td>
                    {canEdit && (
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => removePartner(category, item.id)}
                          className="p-1.5 rounded border border-slate-200 text-red-600 hover:bg-red-50"
                          title="Remover cadastro"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header + Nomenclature Reference Card */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Ajustes &amp; Cadastros Operacionais
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Manutenção de fabricantes, parceiros logísticos e portos de origem/destino utilizados na criação dos embarques
            </p>
          </div>
          {!canEdit && subTab !== 'users' && (
            <span className="text-xs text-slate-500 px-3 py-1.5 rounded-lg bg-slate-100 self-start">
              Somente Coordenador de Planejamento (Fernando) ou usuários autorizados podem editar cadastros
            </span>
          )}
          {!canManageUsers && subTab === 'users' && (
            <span className="text-xs text-slate-500 px-3 py-1.5 rounded-lg bg-slate-100 self-start">
              Somente usuários com perfil Administrador Master podem criar, editar usuários e gerenciar acessos
            </span>
          )}
        </div>

        <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="font-semibold text-slate-900">
              Regra Padrão de Veja Reference:
            </span>{' '}
            <span className="font-mono">
              [Região Origem: S/N/E/C][Modal: M/A/R] [Sigla Destino]-[Sequencial]
            </span>
          </div>
          <div className="font-mono text-slate-600">
            Ex: <strong className="text-slate-900">SM CLO-1</strong> (Sul
            Marítimo CLOG - 1) ·{' '}
            <strong className="text-slate-900">NA GIN-1</strong> (Norte Aéreo
            LOGINS - 1)
          </div>
        </div>

        {/* Sub-tab Navigation */}
        <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-lg">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
                <span className="font-mono text-[11px] text-slate-400">
                  ({t.count})
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Content Container */}
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        {subTab === 'factories' && (
          <div className="space-y-4">
            {canEdit && (
              <form
                onSubmit={handleAddFactory}
                className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3"
              >
                <div className="text-xs font-semibold text-slate-800">
                  Cadastrar Novo Fabricante
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">
                      Código Curto *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={10}
                      value={fCode}
                      onChange={(e) => setFCode(e.target.value)}
                      placeholder="Ex: BRISA"
                      className="w-full px-3 py-1.5 text-xs font-mono uppercase border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div className="lg:col-span-2">
                    <label className="block text-xs text-slate-600 mb-1">
                      Razão Social *
                    </label>
                    <input
                      type="text"
                      required
                      value={fName}
                      onChange={(e) => setFName(e.target.value)}
                      placeholder="Ex: CALÇADOS BRISA SUL LTDA"
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">
                      Cidade / UF
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={fCity}
                        onChange={(e) => setFCity(e.target.value)}
                        placeholder="Cidade"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      />
                      <input
                        type="text"
                        maxLength={2}
                        value={fState}
                        onChange={(e) => setFState(e.target.value)}
                        placeholder="UF"
                        className="w-14 px-2 py-1.5 text-xs font-mono uppercase border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">
                      Contato PCP
                    </label>
                    <input
                      type="text"
                      value={fContact}
                      onChange={(e) => setFContact(e.target.value)}
                      placeholder="Responsável"
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="email"
                      value={fEmail}
                      onChange={(e) => setFEmail(e.target.value)}
                      placeholder="E-mail instrução"
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Salvar</span>
                    </button>
                  </div>
                </div>
              </form>
            )}

            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs min-w-[780px]">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-medium">
                      <th className="py-2.5 px-4">Código</th>
                      <th className="py-2.5 px-4">Razão Social</th>
                      <th className="py-2.5 px-4">Localidade</th>
                      <th className="py-2.5 px-4">Contato PCP</th>
                      <th className="py-2.5 px-4">E-mail de Instrução</th>
                      {canEdit && (
                        <th className="py-2.5 px-4 text-right">Ação</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {registries.factories.map((f) => (
                      <tr key={f.code} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                          {f.code}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-900">
                          {f.name}
                        </td>
                        <td className="py-3 px-4 text-slate-600">
                          {f.city}/{f.state}
                        </td>
                        <td className="py-3 px-4 text-slate-700">
                          {f.contactName}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-600">
                          {f.contactEmail}
                        </td>
                        {canEdit && (
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => removeFactory(f.code)}
                              className="p-1.5 rounded border border-slate-200 text-red-600 hover:bg-red-50"
                              title="Remover fabricante"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {subTab === 'forwarders' &&
          renderPartnerTab(
            'forwarders',
            'Agentes de Carga',
            'Parceiros responsáveis por reserva de booking, frete internacional e emissão de BL/AWB',
            'Ex: Horizonte Global Logistics'
          )}

        {subTab === 'carriers' &&
          renderPartnerTab(
            'carriers',
            'Transportadores',
            'Transportadoras rodoviárias de coleta fabril e transferência até porto/aeroporto',
            'Ex: Expresso Atlântico Sul'
          )}

        {subTab === 'customsBrokers' &&
          renderPartnerTab(
            'customsBrokers',
            'Despachantes Aduaneiros',
            'Responsáveis por registro de DUE, certificados de origem e desembaraço',
            'Ex: Vértice Despachos Comex'
          )}

        {subTab === 'originPorts' && (
          <div className="space-y-4">
            {canEdit && (
              <form
                onSubmit={handleAddOrigin}
                className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3"
              >
                <div className="text-xs font-semibold text-slate-800">
                  Cadastrar Porto / Local de Origem
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">
                      Código *
                    </label>
                    <input
                      type="text"
                      required
                      value={oCode}
                      onChange={(e) => setOCode(e.target.value)}
                      placeholder="Ex: BR/SUL-R"
                      className="w-full px-3 py-1.5 text-xs font-mono uppercase border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div className="lg:col-span-2">
                    <label className="block text-xs text-slate-600 mb-1">
                      Nome do Terminal / Porto *
                    </label>
                    <input
                      type="text"
                      required
                      value={oName}
                      onChange={(e) => setOName(e.target.value)}
                      placeholder="Ex: Porto Sul Atlântico"
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">
                      Cidade / Região
                    </label>
                    <input
                      type="text"
                      value={oCity}
                      onChange={(e) => setOCity(e.target.value)}
                      placeholder="Cidade, Polo"
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">
                      Região (Veja Ref)
                    </label>
                    <select
                      value={oRegion}
                      onChange={(e) =>
                        setORegion(e.target.value as RegionPrefix)
                      }
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="S">S — Sul</option>
                      <option value="N">N — Norte</option>
                      <option value="E">E — Sudeste</option>
                      <option value="C">C — Centro</option>
                      <option value="P">P — Portugal</option>
                    </select>
                  </div>
                  <div className="flex gap-2">
                    <select
                      value={oModal}
                      onChange={(e) =>
                        setOModal(e.target.value as TransportModalType)
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Marítimo">Marítimo</option>
                      <option value="Aéreo">Aéreo</option>
                      <option value="Rodoviário">Rodoviário</option>
                    </select>
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Salvar</span>
                    </button>
                  </div>
                </div>
              </form>
            )}

            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs min-w-[720px]">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-medium">
                      <th className="py-2.5 px-4">Código</th>
                      <th className="py-2.5 px-4">Terminal / Porto de Origem</th>
                      <th className="py-2.5 px-4">Localidade</th>
                      <th className="py-2.5 px-4">Prefixo Região</th>
                      <th className="py-2.5 px-4">Modal Padrão</th>
                      {canEdit && (
                        <th className="py-2.5 px-4 text-right">Ação</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {registries.originPorts.map((o) => (
                      <tr key={o.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                          {o.code}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-900">
                          {o.name}
                        </td>
                        <td className="py-3 px-4 text-slate-600">{o.city}</td>
                        <td className="py-3 px-4 font-mono font-semibold text-blue-700">
                          {o.regionPrefix}
                        </td>
                        <td className="py-3 px-4 text-slate-700">
                          {o.defaultModal}
                        </td>
                        {canEdit && (
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => removeOriginPort(o.id)}
                              className="p-1.5 rounded border border-slate-200 text-red-600 hover:bg-red-50"
                              title="Remover origem"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {subTab === 'destinationPorts' && (
          <div className="space-y-4">
            {canEdit && (
              <form
                onSubmit={handleAddDestinationPort}
                className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3"
              >
                <div className="text-xs font-semibold text-slate-800">
                  Cadastrar Porto / Aeroporto de Destino
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">
                      Código Porto *
                    </label>
                    <input
                      type="text"
                      required
                      value={dpCode}
                      onChange={(e) => setDpCode(e.target.value)}
                      placeholder="Ex: FR/LEH"
                      className="w-full px-3 py-1.5 text-xs font-mono uppercase border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div className="lg:col-span-2">
                    <label className="block text-xs text-slate-600 mb-1">
                      Nome do Porto / Terminal *
                    </label>
                    <input
                      type="text"
                      required
                      value={dpName}
                      onChange={(e) => setDpName(e.target.value)}
                      placeholder="Ex: Porto de Le Havre"
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">
                      Cidade / Região
                    </label>
                    <input
                      type="text"
                      value={dpCity}
                      onChange={(e) => setDpCity(e.target.value)}
                      placeholder="Le Havre · França"
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">
                      País
                    </label>
                    <input
                      type="text"
                      value={dpCountry}
                      onChange={(e) => setDpCountry(e.target.value)}
                      placeholder="França"
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div className="flex gap-2">
                    <select
                      value={dpModal}
                      onChange={(e) =>
                        setDpModal(e.target.value as TransportModalType)
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Marítimo">Marítimo</option>
                      <option value="Aéreo">Aéreo</option>
                      <option value="Rodoviário">Rodoviário</option>
                    </select>
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Salvar</span>
                    </button>
                  </div>
                </div>
              </form>
            )}

            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs min-w-[720px]">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-medium">
                      <th className="py-2.5 px-4">Código</th>
                      <th className="py-2.5 px-4">Porto / Aeroporto de Destino</th>
                      <th className="py-2.5 px-4">Cidade / Região</th>
                      <th className="py-2.5 px-4">País</th>
                      <th className="py-2.5 px-4">Modal Padrão</th>
                      {canEdit && (
                        <th className="py-2.5 px-4 text-right">Ação</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {registries.destinationPorts.map((d) => (
                      <tr key={d.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-mono font-semibold text-blue-700">
                          {d.code}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-900">
                          {d.name}
                        </td>
                        <td className="py-3 px-4 text-slate-600">{d.city}</td>
                        <td className="py-3 px-4 text-slate-600">{d.country}</td>
                        <td className="py-3 px-4 text-slate-700">
                          {d.defaultModal}
                        </td>
                        {canEdit && (
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => removeDestinationPort(d.id)}
                              className="p-1.5 rounded border border-slate-200 text-red-600 hover:bg-red-50"
                              title="Remover porto de destino"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {subTab === 'destinationWarehouses' && (
          <div className="space-y-4">
            {canEdit && (
              <form
                onSubmit={handleAddWarehouse}
                className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3"
              >
                <div className="text-xs font-semibold text-slate-800">
                  Cadastrar CD de Destino (Armazém) &amp; Endereço de Entrega
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">
                      Sigla Veja Ref *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={4}
                      value={wRefCode}
                      onChange={(e) => setWRefCode(e.target.value)}
                      placeholder="Ex: CLO"
                      className="w-full px-3 py-1.5 text-xs font-mono uppercase border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div className="lg:col-span-2">
                    <label className="block text-xs text-slate-600 mb-1">
                      Nome do CD / Armazém *
                    </label>
                    <input
                      type="text"
                      required
                      value={wFacility}
                      onChange={(e) => setWFacility(e.target.value)}
                      placeholder="Ex: CLOG"
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">
                      Cidade / País *
                    </label>
                    <input
                      type="text"
                      required
                      value={wCity}
                      onChange={(e) => setWCity(e.target.value)}
                      placeholder="Le Havre, França"
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div className="lg:col-span-2">
                    <label className="block text-xs text-slate-600 mb-1">
                      Porto de Destino Padrão
                    </label>
                    <select
                      value={wDefaultPortId}
                      onChange={(e) => setWDefaultPortId(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">Opcional — Selecionar porto</option>
                      {registries.destinationPorts.map((dp) => (
                        <option key={dp.id} value={dp.id}>
                          {dp.code} — {dp.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2 lg:col-span-5">
                    <label className="block text-xs text-slate-600 mb-1">
                      Endereço Completo do Armazém / CD *
                    </label>
                    <input
                      type="text"
                      required
                      value={wAddress}
                      onChange={(e) => setWAddress(e.target.value)}
                      placeholder="Rua, número, parque logístico, CEP / Código Postal, cidade e país"
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <button
                      type="submit"
                      className="w-full inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Salvar CD</span>
                    </button>
                  </div>
                </div>
              </form>
            )}

            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs min-w-[920px]">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-medium">
                      <th className="py-2.5 px-4">Sigla Ref</th>
                      <th className="py-2.5 px-4">CD / Armazém</th>
                      <th className="py-2.5 px-4">Cidade</th>
                      <th className="py-2.5 px-4">Endereço Completo</th>
                      <th className="py-2.5 px-4">Porto Vinculado</th>
                      {canEdit && (
                        <th className="py-2.5 px-4 text-right">Ações</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {registries.destinationWarehouses.map((w) => {
                      const linkedPort = registries.destinationPorts.find(
                        (dp) => dp.id === w.defaultDestinationPortId
                      );
                      const isEditing = editingWarehouseId === w.id;
                      return (
                        <tr key={w.id} className="hover:bg-slate-50 align-top">
                          <td className="py-3 px-4 font-mono font-semibold text-blue-700">
                            {isEditing ? (
                              <input
                                type="text"
                                maxLength={4}
                                value={editWRefCode}
                                onChange={(e) =>
                                  setEditWRefCode(e.target.value)
                                }
                                className="w-20 px-2 py-1 text-xs font-mono uppercase border border-slate-300 rounded bg-white"
                              />
                            ) : (
                              w.refCode
                            )}
                          </td>
                          <td className="py-3 px-4 font-medium text-slate-900">
                            {isEditing ? (
                              <input
                                type="text"
                                value={editWFacility}
                                onChange={(e) =>
                                  setEditWFacility(e.target.value)
                                }
                                className="w-36 px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                              />
                            ) : (
                              w.facility
                            )}
                          </td>
                          <td className="py-3 px-4 text-slate-600">
                            {isEditing ? (
                              <input
                                type="text"
                                value={editWCity}
                                onChange={(e) => setEditWCity(e.target.value)}
                                className="w-40 px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                              />
                            ) : (
                              w.city
                            )}
                          </td>
                          <td className="py-3 px-4 text-slate-700 max-w-md">
                            {isEditing ? (
                              <input
                                type="text"
                                value={editWAddress}
                                onChange={(e) =>
                                  setEditWAddress(e.target.value)
                                }
                                className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                              />
                            ) : (
                              w.address || (
                                <span className="text-slate-400 italic">
                                  Endereço não cadastrado
                                </span>
                              )
                            )}
                          </td>
                          <td className="py-3 px-4 text-slate-600">
                            {isEditing ? (
                              <select
                                value={editWPortId}
                                onChange={(e) => setEditWPortId(e.target.value)}
                                className="w-44 px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                              >
                                <option value="">Sem vínculo</option>
                                {registries.destinationPorts.map((dp) => (
                                  <option key={dp.id} value={dp.id}>
                                    {dp.code} — {dp.name}
                                  </option>
                                ))}
                              </select>
                            ) : linkedPort ? (
                              <span className="font-mono text-[11px] text-slate-700">
                                {linkedPort.code} · {linkedPort.name}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          {canEdit && (
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              {isEditing ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      updateDestinationWarehouse(w.id, {
                                        refCode: editWRefCode,
                                        facility: editWFacility,
                                        city: editWCity,
                                        address: editWAddress,
                                        defaultDestinationPortId:
                                          editWPortId || undefined,
                                      });
                                      setEditingWarehouseId(null);
                                    }}
                                    className="px-2 py-1 rounded bg-blue-600 text-white text-[11px] font-medium hover:bg-blue-700"
                                  >
                                    Salvar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingWarehouseId(null)}
                                    className="px-2 py-1 rounded border border-slate-200 text-slate-600 text-[11px] hover:bg-slate-100"
                                  >
                                    Cancelar
                                  </button>
                                </div>
                              ) : (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingWarehouseId(w.id);
                                      setEditWRefCode(w.refCode);
                                      setEditWFacility(w.facility);
                                      setEditWCity(w.city);
                                      setEditWAddress(w.address || '');
                                      setEditWPortId(
                                        w.defaultDestinationPortId || ''
                                      );
                                    }}
                                    className="p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-100"
                                    title="Editar CD e endereço"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      removeDestinationWarehouse(w.id)
                                    }
                                    className="p-1.5 rounded border border-slate-200 text-red-600 hover:bg-red-50"
                                    title="Remover CD"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {subTab === 'subsidiaries' && (
          <div className="space-y-4">
            <div className="rounded-lg border border-blue-200 bg-blue-50/50 px-4 py-3 text-xs text-slate-700">
              Vincule cada <strong>Subsidiária VEJA</strong> aos{' '}
              <strong>códigos de plantas dos pedidos</strong> (ex: WHEU, ECRT, WHUS, WHBR). Ao gerar o{' '}
              <strong>E-mail Base de Instrução de Embarque</strong>, o sistema preencherá automaticamente os dados fiscais e endereço da subsidiária correspondente aos pedidos selecionados.
            </div>

            {canEdit && (
              <form
                onSubmit={handleAddSubsidiary}
                className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3"
              >
                <div className="text-xs font-semibold text-slate-800">
                  Cadastrar Nova Subsidiária VEJA
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="lg:col-span-2">
                    <label className="block text-xs text-slate-600 mb-1">
                      Razão Social / Nome da Subsidiária *
                    </label>
                    <input
                      type="text"
                      required
                      value={subName}
                      onChange={(e) => setSubName(e.target.value)}
                      placeholder="Ex: VEJA FAIR TRADE SAS"
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">
                      Registro Fiscal (VAT / EIN / CNPJ) *
                    </label>
                    <input
                      type="text"
                      required
                      value={subTaxId}
                      onChange={(e) => setSubTaxId(e.target.value)}
                      placeholder="Ex: FR44489805642"
                      className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">
                      País *
                    </label>
                    <input
                      type="text"
                      required
                      value={subCountry}
                      onChange={(e) => setSubCountry(e.target.value)}
                      placeholder="Ex: França"
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs text-slate-600 mb-1">
                      Endereço Completo (Faturamento / Consignee) *
                    </label>
                    <input
                      type="text"
                      required
                      value={subAddress}
                      onChange={(e) => setSubAddress(e.target.value)}
                      placeholder="Logradouro, número, complemento, CEP, cidade e país"
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">
                      E-mail da Subsidiária
                    </label>
                    <input
                      type="email"
                      value={subEmail}
                      onChange={(e) => setSubEmail(e.target.value)}
                      placeholder="import@veja.fr"
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">
                      Obs. Documentais (Invoice / BL)
                    </label>
                    <input
                      type="text"
                      value={subNotes}
                      onChange={(e) => setSubNotes(e.target.value)}
                      placeholder="Ex: Destacar EORI / HTS"
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                </div>

                <div className="pt-1 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-700">
                      Vincular Códigos de Plantas dos Pedidos:
                    </span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={subPlantInput}
                        onChange={(e) => setSubPlantInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            const code = subPlantInput.trim().toUpperCase();
                            if (code && !subPlantCodes.includes(code)) {
                              setSubPlantCodes((prev) => [...prev, code]);
                            }
                            setSubPlantInput('');
                          }
                        }}
                        placeholder="Adicionar código (ex: 1010)"
                        className="px-2.5 py-1 text-xs font-mono uppercase border border-slate-300 rounded-lg bg-white w-44"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const codes = subPlantInput
                            .split(/[,;\s]+/)
                            .map((s) => s.trim().toUpperCase())
                            .filter(Boolean);
                          if (codes.length > 0) {
                            setSubPlantCodes((prev) =>
                              Array.from(new Set([...prev, ...codes]))
                            );
                            setSubPlantInput('');
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        + Código
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {Array.from(
                      new Set([...availableOrderPlantCodes, ...subPlantCodes])
                    ).map((code) => {
                      const active = subPlantCodes.includes(code);
                      return (
                        <button
                          key={code}
                          type="button"
                          onClick={() =>
                            setSubPlantCodes((prev) =>
                              prev.includes(code)
                                ? prev.filter((c) => c !== code)
                                : [...prev, code]
                            )
                          }
                          className={`px-2.5 py-1 rounded border text-[11px] font-mono font-semibold transition-colors ${
                            active
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          {code}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Salvar Subsidiária</span>
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-3">
              {registries.subsidiaries.map((sub) => {
                const isEditing = editingSubId === sub.id;
                return (
                  <div
                    key={sub.id}
                    className="border border-slate-200 rounded-lg bg-white p-4 space-y-3"
                  >
                    {isEditing ? (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                          <div className="lg:col-span-2">
                            <label className="block text-[11px] text-slate-500 mb-1">
                              Razão Social
                            </label>
                            <input
                              type="text"
                              value={editSubName}
                              onChange={(e) => setEditSubName(e.target.value)}
                              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-500 mb-1">
                              VAT / EIN / CNPJ
                            </label>
                            <input
                              type="text"
                              value={editSubTaxId}
                              onChange={(e) => setEditSubTaxId(e.target.value)}
                              className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-500 mb-1">
                              País
                            </label>
                            <input
                              type="text"
                              value={editSubCountry}
                              onChange={(e) =>
                                setEditSubCountry(e.target.value)
                              }
                              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] text-slate-500 mb-1">
                              Endereço Completo
                            </label>
                            <input
                              type="text"
                              value={editSubAddress}
                              onChange={(e) =>
                                setEditSubAddress(e.target.value)
                              }
                              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-500 mb-1">
                              E-mail
                            </label>
                            <input
                              type="email"
                              value={editSubEmail}
                              onChange={(e) => setEditSubEmail(e.target.value)}
                              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-500 mb-1">
                              Obs. Documentais
                            </label>
                            <input
                              type="text"
                              value={editSubNotes}
                              onChange={(e) => setEditSubNotes(e.target.value)}
                              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                            />
                          </div>
                        </div>

                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-medium text-slate-600">
                              Plantas vinculadas:
                            </span>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={editSubPlantInput}
                                onChange={(e) =>
                                  setEditSubPlantInput(e.target.value)
                                }
                                placeholder="Novo código de planta"
                                className="px-2 py-1 text-[11px] font-mono uppercase border border-slate-300 rounded bg-white w-40"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const codes = editSubPlantInput
                                    .split(/[,;\s]+/)
                                    .map((s) => s.trim().toUpperCase())
                                    .filter(Boolean);
                                  if (codes.length > 0) {
                                    setEditSubPlantCodes((prev) =>
                                      Array.from(new Set([...prev, ...codes]))
                                    );
                                    setEditSubPlantInput('');
                                  }
                                }}
                                className="px-2 py-1 rounded border border-slate-300 bg-white text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                              >
                                + Adicionar
                              </button>
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {Array.from(
                              new Set([
                                ...availableOrderPlantCodes,
                                ...editSubPlantCodes,
                              ])
                            ).map((code) => {
                              const active = editSubPlantCodes.includes(code);
                              return (
                                <button
                                  key={code}
                                  type="button"
                                  onClick={() =>
                                    setEditSubPlantCodes((prev) =>
                                      prev.includes(code)
                                        ? prev.filter((c) => c !== code)
                                        : [...prev, code]
                                    )
                                  }
                                  className={`px-2 py-0.5 rounded border text-[11px] font-mono font-semibold ${
                                    active
                                      ? 'bg-blue-600 text-white border-blue-600'
                                      : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                                  }`}
                                >
                                  {code}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingSubId(null)}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-700 hover:bg-slate-50"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const pendingInput = editSubPlantInput
                                .split(/[,;\s]+/)
                                .map((s) => s.trim().toUpperCase())
                                .filter(Boolean);
                              updateSubsidiary(sub.id, {
                                name: editSubName,
                                taxId: editSubTaxId,
                                country: editSubCountry,
                                address: editSubAddress,
                                contactEmail: editSubEmail,
                                notes: editSubNotes,
                                plantCodes: Array.from(
                                  new Set([
                                    ...editSubPlantCodes,
                                    ...pendingInput,
                                  ])
                                ),
                              });
                              setEditingSubId(null);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700"
                          >
                            Salvar Alterações
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-slate-900">
                              {sub.name}
                            </span>
                            <span className="text-xs font-mono text-slate-500">
                              · {sub.taxId}
                            </span>
                            <span className="text-xs text-slate-500">
                              ({sub.country})
                            </span>
                          </div>
                          <div className="text-xs text-slate-700">
                            <span className="text-slate-500">Endereço:</span>{' '}
                            {sub.address}
                          </div>
                          {(sub.contactEmail || sub.notes) && (
                            <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-4 gap-y-1">
                              {sub.contactEmail && (
                                <span className="font-mono">
                                  E-mail: {sub.contactEmail}
                                </span>
                              )}
                              {sub.notes && <span>Obs.: {sub.notes}</span>}
                            </div>
                          )}
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            <span className="text-[11px] font-medium text-slate-500">
                              Plantas vinculadas:
                            </span>
                            {sub.plantCodes.length === 0 ? (
                              <span className="text-[11px] text-amber-700 italic">
                                Nenhuma planta vinculada
                              </span>
                            ) : (
                              sub.plantCodes.map((code) => (
                                <span
                                  key={code}
                                  className="px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-800 font-mono text-[11px] font-semibold"
                                >
                                  {code}
                                </span>
                              ))
                            )}
                          </div>
                        </div>

                        {canEdit && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingSubId(sub.id);
                                setEditSubName(sub.name);
                                setEditSubTaxId(sub.taxId);
                                setEditSubCountry(sub.country);
                                setEditSubAddress(sub.address);
                                setEditSubEmail(sub.contactEmail || '');
                                setEditSubNotes(sub.notes || '');
                                setEditSubPlantCodes([...sub.plantCodes]);
                                setEditSubPlantInput('');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-200 text-xs text-slate-700 hover:bg-slate-50"
                              title="Editar subsidiária e plantas"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Editar / Plantas</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => removeSubsidiary(sub.id)}
                              className="p-1.5 rounded border border-slate-200 text-red-600 hover:bg-red-50"
                              title="Remover subsidiária"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {subTab === 'users' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-blue-600" />
                  <h3 className="text-sm font-semibold text-slate-900">
                    Gestão de Usuários &amp; Acessos por Vertente de Trabalho
                  </h3>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Defina exatamente quais vertentes do sistema cada usuário pode editar, conferir ou exportar, incluindo a alteração da{' '}
                  <strong className="text-slate-700">
                    1 · Lista de Preços (Referência Oficial)
                  </strong>{' '}
                  (habilitada para <strong className="text-slate-700">Fernando</strong>,{' '}
                  <strong className="text-slate-700">Cristina</strong> e{' '}
                  <strong className="text-slate-700">Bruno</strong>).
                </p>
              </div>

              {canManageUsers && (
                <div className="flex items-center gap-2">
                  {!confirmResetUsers ? (
                    <button
                      type="button"
                      onClick={() => setConfirmResetUsers(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Restaurar Acessos Padrão</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1">
                      <span className="text-[11px] text-slate-700">
                        Confirmar restauração?
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          resetUsersToDefault();
                          setConfirmResetUsers(false);
                        }}
                        className="px-2 py-1 rounded bg-red-600 text-white text-[11px] font-medium hover:bg-red-700"
                      >
                        Sim
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmResetUsers(false)}
                        className="px-2 py-1 rounded bg-slate-200 text-slate-700 text-[11px] font-medium hover:bg-slate-300"
                      >
                        Não
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {canManageUsers && (
              <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3.5 space-y-2.5">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="text-xs text-slate-600 leading-relaxed">
                    <span className="font-semibold text-slate-800">
                      Sincronizar acessos com a versão publicada ou outro navegador:
                    </span>{' '}
                    sem banco em nuvem, alterações de e-mail, senha e novos usuários ficam salvas apenas neste navegador. Exporte ou copie o código de acessos abaixo para aplicar nos demais ambientes.
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={async () => {
                        const code = exportUsersSyncCode();
                        try {
                          await navigator.clipboard.writeText(code);
                          setUserFeedback({
                            type: 'success',
                            message:
                              'Código de acessos copiado! Cole na tela de login ou em Ajustes da versão publicada.',
                          });
                        } catch {
                          setShowSyncImportBox(true);
                          setSyncImportText(code);
                          setUserFeedback({
                            type: 'success',
                            message:
                              'Código gerado no campo abaixo para copiar manualmente.',
                          });
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copiar Código de Acessos</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const json = exportUsersSyncJson();
                        const blob = new Blob([json], {
                          type: 'application/json;charset=utf-8',
                        });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = `polaris_acessos_${new Date()
                          .toISOString()
                          .slice(0, 10)}.json`;
                        a.click();
                        URL.revokeObjectURL(url);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Exportar .JSON</span>
                    </button>

                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-xs font-medium text-blue-800 hover:bg-blue-100 cursor-pointer whitespace-nowrap">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Importar .JSON</span>
                      <input
                        type="file"
                        accept=".json,application/json"
                        className="sr-only"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const reader = new FileReader();
                          reader.onload = () => {
                            const content = String(reader.result || '');
                            const res = importUsersSyncData(content);
                            if (res.ok) {
                              setUserFeedback({
                                type: 'success',
                                message: `${res.count} usuário(s) sincronizado(s) com sucesso.`,
                              });
                            } else {
                              setUserFeedback({
                                type: 'error',
                                message:
                                  res.error ||
                                  'Falha ao importar arquivo de acessos.',
                              });
                            }
                          };
                          reader.readAsText(file);
                          e.target.value = '';
                        }}
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => setShowSyncImportBox((v) => !v)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                    >
                      {showSyncImportBox ? 'Fechar Código' : 'Colar Código'}
                    </button>
                  </div>
                </div>

                {showSyncImportBox && (
                  <div className="pt-2 border-t border-slate-200 flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                    <input
                      type="text"
                      value={syncImportText}
                      onChange={(e) => setSyncImportText(e.target.value)}
                      placeholder="Cole aqui o código POLARIS_ACCESS::... ou JSON exportado"
                      className="flex-1 px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const res = importUsersSyncData(syncImportText);
                        if (res.ok) {
                          setUserFeedback({
                            type: 'success',
                            message: `${res.count} usuário(s) aplicado(s) com sucesso.`,
                          });
                          setSyncImportText('');
                          setShowSyncImportBox(false);
                        } else {
                          setUserFeedback({
                            type: 'error',
                            message:
                              res.error || 'Código de acessos inválido.',
                          });
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 whitespace-nowrap"
                    >
                      Aplicar Acessos
                    </button>
                  </div>
                )}
              </div>
            )}

            {userFeedback && (
              <div
                className={`rounded-lg border px-4 py-2.5 flex items-center justify-between gap-3 text-xs ${
                  userFeedback.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-red-50 border-red-200 text-red-900'
                }`}
              >
                <span>{userFeedback.message}</span>
                <button
                  type="button"
                  onClick={() => setUserFeedback(null)}
                  className="p-1 rounded hover:bg-black/5"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {canManageUsers && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setUserFeedback(null);
                  const isAdvProfile =
                    newUserRole === 'ADV' && !newUserIsAdmin;
                  const isFinanceiroProfile =
                    newUserRole === 'Financeiro' && !newUserIsAdmin;
                  const isEmbarqueProfile =
                    newUserRole === 'Embarque Internacional';
                  if (isAdvProfile && newUserAllowedDestinations.length === 0) {
                    setUserFeedback({
                      type: 'error',
                      message:
                        'Selecione ao menos 1 destino permitido para o usuário ADV.',
                    });
                    return;
                  }
                  const res = addUser({
                    name: newUserName.trim(),
                    email: newUserEmail.trim(),
                    password: newUserPassword,
                    role: newUserRole,
                    isAdmin: newUserIsAdmin,
                    allowedDestinations:
                      isAdvProfile || isEmbarqueProfile
                        ? newUserAllowedDestinations
                        : undefined,
                    permissions: isAdvProfile
                      ? {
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
                        }
                      : isFinanceiroProfile
                        ? {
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
                          }
                        : {
                            canEditExFactory:
                              newUserIsAdmin ||
                              newUserRole === 'Planejamento de Produção',
                            canEditReview: newUserIsAdmin,
                            canManageShipments:
                              newUserIsAdmin ||
                              newUserRole === 'Embarque Internacional',
                            canEditPriceList:
                              newUserIsAdmin ||
                              newUserRole === 'Custos & Precificação',
                            canRunCostAnalysis:
                              newUserIsAdmin || newUserCostAccess,
                            canManageFinance: newUserIsAdmin,
                            canManageSettings: newUserIsAdmin,
                            canManageUsers: newUserIsAdmin,
                            canExportProduction:
                              newUserIsAdmin ||
                              newUserRole === 'Planejamento de Produção' ||
                              newUserRole === 'Consulta / LOGAMONT',
                            canExportShipments:
                              newUserIsAdmin ||
                              newUserRole === 'Embarque Internacional' ||
                              newUserRole === 'Consulta / LOGAMONT',
                            canExportReports: true,
                            canResetData: newUserIsAdmin,
                          },
                  });
                  if (!res.ok) {
                    setUserFeedback({
                      type: 'error',
                      message:
                        res.error || 'Não foi possível cadastrar o usuário.',
                    });
                    return;
                  }
                  setUserFeedback({
                    type: 'success',
                    message: `Usuário ${newUserName.trim()} (${newUserEmail
                      .trim()
                      .toLowerCase()}) cadastrado${
                      newUserIsAdmin
                        ? ' como Administrador Master'
                        : isAdvProfile
                          ? ` como ADV (${newUserAllowedDestinations.join(', ')})`
                          : isFinanceiroProfile
                            ? ' com acesso exclusivo ao Portal Financeiro'
                            : ''
                    } com sucesso.`,
                  });
                  setNewUserName('');
                  setNewUserEmail('');
                  setNewUserPassword('');
                  setNewUserIsAdmin(false);
                  setNewUserAllowedDestinations([]);
                  setShowNewUserPassword(false);
                }}
                className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-800">
                    Adicionar Novo Usuário à Equipe (E-mail Corporativo &amp; Senha)
                  </div>
                  {newUserIsAdmin && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 border border-amber-300 text-[10px] font-semibold text-amber-900">
                      <ShieldCheck className="w-3 h-3" />
                      Acesso Master Total Selecionado
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">
                      Nome do Usuário *
                    </label>
                    <input
                      type="text"
                      required
                      value={newUserName}
                      onChange={(e) => setNewUserName(e.target.value)}
                      placeholder="Ex: ADV APAC"
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">
                      E-mail Corporativo *
                    </label>
                    <input
                      type="email"
                      required
                      value={newUserEmail}
                      onChange={(e) => setNewUserEmail(e.target.value)}
                      placeholder="usuario@veja.fr"
                      className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">
                      Senha Inicial *
                    </label>
                    <div className="relative">
                      <input
                        type={showNewUserPassword ? 'text' : 'password'}
                        required
                        minLength={3}
                        value={newUserPassword}
                        onChange={(e) => setNewUserPassword(e.target.value)}
                        placeholder="Mín. 3 caracteres"
                        className="w-full pl-3 pr-8 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewUserPassword((v) => !v)}
                        title={
                          showNewUserPassword
                            ? 'Ocultar senha'
                            : 'Mostrar senha'
                        }
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                      >
                        {showNewUserPassword ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">
                      Área / Função Principal
                    </label>
                    <select
                      value={newUserRole}
                      onChange={(e) => {
                        const nextRole = e.target.value as UserRole;
                        setNewUserRole(nextRole);
                        if (nextRole === 'ADV' || nextRole === 'Financeiro') {
                          setNewUserIsAdmin(false);
                          setNewUserCostAccess(false);
                        }
                      }}
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      {USER_ROLES.map((role) => (
                        <option key={role} value={role}>
                          {role === 'ADV'
                            ? 'ADV (Atendimento Direto / Consolidação)'
                            : role === 'Financeiro'
                              ? 'Financeiro (Portal Exclusivo Invoices)'
                              : role}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label
                      className={`flex items-center gap-2 text-[11px] text-amber-900 font-medium ${
                        newUserRole === 'ADV' || newUserRole === 'Financeiro'
                          ? 'opacity-55 cursor-not-allowed'
                          : 'cursor-pointer'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={newUserIsAdmin}
                        disabled={
                          newUserRole === 'ADV' || newUserRole === 'Financeiro'
                        }
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setNewUserIsAdmin(checked);
                          if (checked) {
                            setNewUserCostAccess(true);
                          }
                        }}
                        className="rounded border-amber-400 text-amber-600"
                      />
                      <span>Administrador Master</span>
                    </label>
                    <label
                      className={`flex items-center gap-2 text-[11px] text-slate-700 ${
                        newUserIsAdmin ||
                        newUserRole === 'ADV' ||
                        newUserRole === 'Financeiro'
                          ? 'opacity-55 cursor-not-allowed'
                          : 'cursor-pointer'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={
                          newUserRole !== 'ADV' &&
                          newUserRole !== 'Financeiro' &&
                          (newUserIsAdmin || newUserCostAccess)
                        }
                        disabled={
                          newUserIsAdmin ||
                          newUserRole === 'ADV' ||
                          newUserRole === 'Financeiro'
                        }
                        onChange={(e) => setNewUserCostAccess(e.target.checked)}
                        className="rounded border-slate-300 text-blue-600"
                      />
                      <span>Conferência Custos / SAP</span>
                    </label>
                    <button
                      type="submit"
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Criar Usuário</span>
                    </button>
                  </div>
                </div>

                {((newUserRole === 'ADV' && !newUserIsAdmin) ||
                  newUserRole === 'Embarque Internacional') && (
                  <div className="rounded-lg border border-teal-200 bg-white p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-slate-900">
                          {newUserRole === 'Embarque Internacional'
                            ? 'Destinos de Responsabilidade — Prioridade de Notificações (Opcional)'
                            : 'Destinos Permitidos (Carteira ADV) *'}
                        </div>
                        <p className="text-[11px] text-slate-500">
                          {newUserRole === 'Embarque Internacional'
                            ? 'O usuário continua vendo e editando todos os embarques, mas recebe destaque e filtro prioritário de notificações e alertas para estes destinos.'
                            : 'Este usuário visualizará exclusivamente pedidos pendentes de embarque dos destinos marcados, sem acesso a preços, custos ou relatórios.'}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {ADV_DESTINATION_PRESETS.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() =>
                              setNewUserAllowedDestinations(preset.facilities)
                            }
                            className="px-2.5 py-1 rounded border border-teal-200 bg-teal-50/70 text-[11px] font-medium text-teal-900 hover:bg-teal-100 whitespace-nowrap"
                          >
                            {preset.label}
                          </button>
                        ))}
                        {newUserAllowedDestinations.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setNewUserAllowedDestinations([])}
                            className="px-2 py-1 rounded border border-slate-200 bg-white text-[11px] text-slate-600 hover:bg-slate-50 whitespace-nowrap"
                          >
                            Limpar
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                      {availableDestinationHubs.map((hub) => {
                        const checked = newUserAllowedDestinations.includes(
                          hub.facility
                        );
                        return (
                          <label
                            key={hub.facility}
                            className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                              checked
                                ? 'bg-teal-50 border-teal-300 text-teal-950 font-medium'
                                : 'bg-slate-50/60 border-slate-200 text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                const isChecked = e.target.checked;
                                setNewUserAllowedDestinations((prev) =>
                                  isChecked
                                    ? Array.from(
                                        new Set([...prev, hub.facility])
                                      )
                                    : prev.filter((d) => d !== hub.facility)
                                );
                              }}
                              className="rounded border-slate-300 text-teal-700"
                            />
                            <div className="min-w-0">
                              <div className="font-mono font-semibold text-[11px] truncate">
                                {hub.facility}
                              </div>
                              <div className="text-[10px] text-slate-500 truncate">
                                {hub.city}
                              </div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </form>
            )}

            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs min-w-[1260px]">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
                      <th className="py-3 px-4 sticky left-0 bg-slate-50 z-10 min-w-[280px]">
                        Usuário, E-mail &amp; Perfil
                      </th>
                      <th
                        title="Concede acesso total ao sistema, edição de usuários, lista de preços oficial, cadastros e reset"
                        className="py-3 px-2.5 text-center leading-tight min-w-[104px] bg-amber-50/60 text-amber-900"
                      >
                        <div className="inline-flex flex-col items-center gap-0.5">
                          <span className="inline-flex items-center gap-1">
                            <ShieldCheck className="w-3.5 h-3.5 text-amber-600" />
                            <span>Admin Master</span>
                          </span>
                        </div>
                      </th>
                      {WORKSTREAM_COLUMNS.map((col) => (
                        <th
                          key={col.key}
                          title={col.hint}
                          className="py-3 px-2.5 text-center leading-tight min-w-[96px]"
                        >
                          <div className="inline-flex flex-col items-center gap-0.5">
                            <span>{col.label}</span>
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {users.map((u) => {
                      const isCurrent = u.id === currentUser.id;
                      const isUserAdmin = Boolean(u.isAdmin || u.id === 'fernando');
                      const isAdvUser = u.role === 'ADV' && !isUserAdmin;
                      const isFinanceiroUser =
                        u.role === 'Financeiro' && !isUserAdmin;
                      const isAdminLocked =
                        !canManageUsers ||
                        u.id === 'fernando' ||
                        u.role === 'ADV' ||
                        u.role === 'Financeiro' ||
                        (isUserAdmin &&
                          u.id === (authenticatedUser?.id || currentUser.id));

                      const openEditUserModal = (targetUser: AppUser) => {
                        setEditingUserId(targetUser.id);
                        setEditUserName(targetUser.name);
                        setEditUserEmail(targetUser.email || '');
                        setEditUserPassword('');
                        setShowEditUserPassword(false);
                        setEditUserRole(targetUser.role);
                        setEditUserSummary(targetUser.roleSummary || '');
                        setEditUserIsAdmin(
                          Boolean(targetUser.isAdmin || targetUser.id === 'fernando')
                        );
                        setEditUserPermissions({ ...targetUser.permissions });
                        setEditUserAllowedDestinations([
                          ...(targetUser.allowedDestinations || []),
                        ]);
                        setEditModalError(null);
                        setUserFeedback(null);
                      };

                      return (
                        <tr
                          key={u.id}
                          className={
                            isCurrent ? 'bg-blue-50/40' : 'hover:bg-slate-50'
                          }
                        >
                          <td className="py-3 px-4 sticky left-0 bg-white z-10 border-r border-slate-100 align-top">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                                <span className="font-semibold text-slate-900 truncate">
                                  {u.name}
                                </span>
                                {isUserAdmin && (
                                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-[10px] font-semibold text-amber-900 shrink-0">
                                    <ShieldCheck className="w-2.5 h-2.5" />
                                    Master
                                  </span>
                                )}
                                {isCurrent && (
                                  <span className="text-[10px] font-medium text-blue-700 shrink-0">
                                    · Ativo
                                  </span>
                                )}
                              </div>
                              {canManageUsers && (
                                <button
                                  type="button"
                                  onClick={() => openEditUserModal(u)}
                                  title="Editar cadastro, senha, função, destinos ADV, flag Administrador Master e acessos"
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 bg-slate-50 text-[10px] font-medium text-slate-700 hover:bg-blue-50 hover:border-blue-200 hover:text-blue-700 shrink-0"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  <span>Editar</span>
                                </button>
                              )}
                            </div>

                            <div className="flex items-center gap-1 text-[11px] font-mono text-slate-500 mt-0.5 truncate">
                              <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                              <span className="truncate">{u.email}</span>
                            </div>

                            <div className="mt-1 space-y-0.5">
                              <span className="text-[11px] font-medium text-blue-700 block">
                                {u.role === 'ADV'
                                  ? 'ADV · Atendimento Direto (Portal Exclusivo)'
                                  : u.role === 'Financeiro'
                                    ? 'Financeiro · Invoices & Pagamentos (Portal Exclusivo)'
                                    : u.role}
                              </span>
                              {isAdvUser && (
                                <div className="text-[11px] text-teal-800 font-mono">
                                  Destinos:{' '}
                                  {u.allowedDestinations &&
                                  u.allowedDestinations.length > 0
                                    ? u.allowedDestinations.join(', ')
                                    : 'Nenhum destino definido'}
                                </div>
                              )}
                              {u.role === 'Embarque Internacional' &&
                                u.allowedDestinations &&
                                u.allowedDestinations.length > 0 && (
                                  <div className="text-[11px] text-teal-800 font-mono">
                                    Alertas foco: {u.allowedDestinations.join(', ')}
                                  </div>
                                )}
                            </div>
                          </td>

                          <td className="py-3 px-2.5 text-center bg-amber-50/30">
                            <label
                              title={
                                u.id === 'fernando'
                                  ? 'Administrador principal protegido'
                                  : u.role === 'ADV' || u.role === 'Financeiro'
                                    ? 'Altere a função no botão Editar para remover o perfil restrito antes de promover a Master'
                                    : isAdminLocked && isUserAdmin
                                      ? 'Não é possível remover o próprio acesso Administrador Master'
                                      : isUserAdmin
                                        ? 'Desmarcar acesso Administrador Master'
                                        : 'Promover a Administrador Master (acesso total)'
                              }
                              className={`inline-flex items-center justify-center p-1.5 rounded ${
                                isAdminLocked
                                  ? 'cursor-not-allowed opacity-75'
                                  : 'cursor-pointer hover:bg-amber-100/70'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isUserAdmin}
                                disabled={isAdminLocked}
                                onChange={(e) => {
                                  const nextAdmin = e.target.checked;
                                  const res = updateUserProfile(u.id, {
                                    isAdmin: nextAdmin,
                                  });
                                  if (!res.ok) {
                                    setUserFeedback({
                                      type: 'error',
                                      message:
                                        res.error ||
                                        'Não foi possível atualizar a flag Administrador Master.',
                                    });
                                    return;
                                  }
                                  setUserFeedback({
                                    type: 'success',
                                    message: nextAdmin
                                      ? `${u.name} agora possui acesso Administrador Master.`
                                      : `Acesso Administrador Master removido de ${u.name}.`,
                                  });
                                }}
                                className="h-4 w-4 rounded border-amber-400 text-amber-600"
                              />
                            </label>
                          </td>

                          {WORKSTREAM_COLUMNS.map((col) => {
                            const checked = isAdvUser
                              ? false
                              : isFinanceiroUser
                                ? col.key === 'canManageFinance'
                                : isUserAdmin || Boolean(u.permissions[col.key]);
                            const isLocked =
                              !canManageUsers ||
                              isUserAdmin ||
                              isAdvUser ||
                              isFinanceiroUser;
                            return (
                              <td
                                key={`${u.id}-${col.key}`}
                                className="py-3 px-2.5 text-center"
                              >
                                <label
                                  title={
                                    isAdvUser
                                      ? 'Perfil ADV possui acesso exclusivo à tela de pedidos a embarcar dos destinos atribuídos (sem acesso a preços, relatórios ou embarques)'
                                      : isFinanceiroUser
                                        ? 'Perfil Financeiro possui acesso exclusivo ao Portal Financeiro de Invoices, Pagamentos (90d) e Seguro de Crédito'
                                        : isUserAdmin
                                          ? 'Administrador Master possui acesso total. Desmarque Admin Master para personalizar vertentes.'
                                          : col.hint
                                  }
                                  className={`inline-flex items-center justify-center p-1.5 rounded ${
                                    isLocked
                                      ? 'cursor-not-allowed opacity-70'
                                      : 'cursor-pointer hover:bg-slate-100'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    disabled={isLocked}
                                    onChange={(e) =>
                                      updateUserPermissions(u.id, {
                                        [col.key]: e.target.checked,
                                      })
                                    }
                                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                                  />
                                </label>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Modal de Edição Completa de Usuário (exclusivo Administrador Master) */}
            {canManageUsers &&
              editingUserId &&
              editUserPermissions &&
              (() => {
                const editingUser = users.find((u) => u.id === editingUserId);
                if (!editingUser) return null;
                const isPrincipalAdmin = editingUser.id === 'fernando';
                const isSelfLoggedAdmin =
                  Boolean(editingUser.isAdmin) &&
                  editingUser.id === (authenticatedUser?.id || currentUser.id);
                const adminSwitchLocked = isPrincipalAdmin || isSelfLoggedAdmin;

                return (
                  <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[1px]">
                    <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
                      <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-700 shrink-0">
                            <Edit3 className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <h4 className="text-sm font-semibold text-slate-900 truncate">
                              Editar Usuário · {editingUser.name}
                            </h4>
                            <p className="text-[11px] text-slate-500">
                              Ajuste dados cadastrais, senha, função, flag de Administrador Master e acessos
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingUserId(null);
                            setEditModalError(null);
                          }}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          setEditModalError(null);
                          const isAdvEdit =
                            editUserRole === 'ADV' && !editUserIsAdmin;
                          const isEmbarqueEdit =
                            editUserRole === 'Embarque Internacional';
                          if (
                            isAdvEdit &&
                            editUserAllowedDestinations.length === 0
                          ) {
                            setEditModalError(
                              'Selecione ao menos 1 destino permitido para o usuário ADV.'
                            );
                            return;
                          }
                          const res = updateUserProfile(editingUser.id, {
                            name: editUserName,
                            email: editUserEmail,
                            password: editUserPassword,
                            role: editUserRole,
                            roleSummary: editUserSummary,
                            isAdmin: editUserIsAdmin,
                            allowedDestinations:
                              isAdvEdit || isEmbarqueEdit
                                ? editUserAllowedDestinations
                                : [],
                            permissions: editUserPermissions,
                          });
                          if (!res.ok) {
                            setEditModalError(
                              res.error || 'Não foi possível salvar as alterações.'
                            );
                            return;
                          }
                          setEditingUserId(null);
                          setEditUserPassword('');
                          setUserFeedback({
                            type: 'success',
                            message: `Cadastro de ${editUserName.trim()} atualizado com sucesso.`,
                          });
                        }}
                        className="flex-1 overflow-y-auto p-5 space-y-4"
                      >
                        {editModalError && (
                          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900">
                            {editModalError}
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                          <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">
                              Nome Completo *
                            </label>
                            <input
                              type="text"
                              required
                              value={editUserName}
                              onChange={(e) => setEditUserName(e.target.value)}
                              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">
                              E-mail Corporativo *
                            </label>
                            <input
                              type="email"
                              required
                              value={editUserEmail}
                              onChange={(e) => setEditUserEmail(e.target.value)}
                              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">
                              Área / Função Principal
                            </label>
                            <select
                              value={editUserRole}
                              onChange={(e) => {
                                const nextRole = e.target.value as UserRole;
                                setEditUserRole(nextRole);
                                if (
                                  (nextRole === 'ADV' ||
                                    nextRole === 'Financeiro') &&
                                  !adminSwitchLocked
                                ) {
                                  setEditUserIsAdmin(false);
                                }
                              }}
                              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                            >
                              {USER_ROLES.map((r) => (
                                <option key={r} value={r}>
                                  {r === 'ADV'
                                    ? 'ADV (Atendimento Direto / Consolidação)'
                                    : r === 'Financeiro'
                                      ? 'Financeiro (Portal Exclusivo Invoices)'
                                      : r}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">
                              Nova Senha (opcional)
                            </label>
                            <div className="relative">
                              <input
                                type={showEditUserPassword ? 'text' : 'password'}
                                value={editUserPassword}
                                onChange={(e) =>
                                  setEditUserPassword(e.target.value)
                                }
                                placeholder="Deixe vazio para manter a atual"
                                className="w-full pl-3 pr-9 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setShowEditUserPassword((v) => !v)
                                }
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                              >
                                {showEditUserPassword ? (
                                  <EyeOff className="w-3.5 h-3.5" />
                                ) : (
                                  <Eye className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Descrição / Resumo do Perfil
                          </label>
                          <textarea
                            rows={2}
                            value={editUserSummary}
                            onChange={(e) => setEditUserSummary(e.target.value)}
                            placeholder="Responsabilidades e escopo do usuário..."
                            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white resize-none"
                          />
                        </div>

                        {((editUserRole === 'ADV' && !editUserIsAdmin) ||
                          editUserRole === 'Embarque Internacional') && (
                          <div className="rounded-lg border border-teal-200 bg-teal-50/40 p-3.5 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <div className="text-xs font-semibold text-slate-900">
                                  {editUserRole === 'Embarque Internacional'
                                    ? 'Destinos de Responsabilidade — Prioridade de Notificações (Opcional)'
                                    : 'Destinos Permitidos (Carteira ADV) *'}
                                </div>
                                <p className="text-[11px] text-slate-600">
                                  {editUserRole === 'Embarque Internacional'
                                    ? 'O usuário continua com acesso completo a todos os embarques, mas recebe destaque e filtro prioritário de notificações para os destinos selecionados.'
                                    : 'Apenas pedidos pendentes de embarque destes destinos serão exibidos ao usuário ADV.'}
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {ADV_DESTINATION_PRESETS.map((preset) => (
                                  <button
                                    key={preset.id}
                                    type="button"
                                    onClick={() =>
                                      setEditUserAllowedDestinations(
                                        preset.facilities
                                      )
                                    }
                                    className="px-2 py-1 rounded border border-teal-200 bg-white text-[10px] font-medium text-teal-900 hover:bg-teal-100 whitespace-nowrap"
                                  >
                                    {preset.label}
                                  </button>
                                ))}
                                {editUserAllowedDestinations.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setEditUserAllowedDestinations([])
                                    }
                                    className="px-2 py-1 rounded border border-slate-200 bg-white text-[10px] text-slate-600 hover:bg-slate-50 whitespace-nowrap"
                                  >
                                    Limpar
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                              {availableDestinationHubs.map((hub) => {
                                const checked =
                                  editUserAllowedDestinations.includes(
                                    hub.facility
                                  );
                                return (
                                  <label
                                    key={hub.facility}
                                    className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                                      checked
                                        ? 'bg-white border-teal-400 text-teal-950 font-medium'
                                        : 'bg-white/70 border-slate-200 text-slate-700 hover:bg-white'
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={(e) => {
                                        const isChecked = e.target.checked;
                                        setEditUserAllowedDestinations((prev) =>
                                          isChecked
                                            ? Array.from(
                                                new Set([...prev, hub.facility])
                                              )
                                            : prev.filter(
                                                (d) => d !== hub.facility
                                              )
                                        );
                                      }}
                                      className="rounded border-slate-300 text-teal-700"
                                    />
                                    <div className="min-w-0">
                                      <div className="font-mono font-semibold text-[11px] truncate">
                                        {hub.facility}
                                      </div>
                                      <div className="text-[10px] text-slate-500 truncate">
                                        {hub.city}
                                      </div>
                                    </div>
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* Flag Administrador Master */}
                        <div
                          className={`rounded-lg border p-3.5 transition-colors ${
                            editUserIsAdmin
                              ? 'bg-amber-50/80 border-amber-300'
                              : 'bg-slate-50 border-slate-200'
                          }`}
                        >
                          <label
                            className={`flex items-start gap-3 ${
                              adminSwitchLocked ||
                              editUserRole === 'ADV' ||
                              editUserRole === 'Financeiro'
                                ? 'cursor-not-allowed'
                                : 'cursor-pointer'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={editUserIsAdmin}
                              disabled={
                                adminSwitchLocked ||
                                editUserRole === 'ADV' ||
                                editUserRole === 'Financeiro'
                              }
                              onChange={(e) =>
                                setEditUserIsAdmin(e.target.checked)
                              }
                              className="mt-0.5 h-4 w-4 rounded border-amber-400 text-amber-600"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs font-semibold text-slate-900 inline-flex items-center gap-1.5">
                                  <ShieldCheck className="w-4 h-4 text-amber-600" />
                                  Usuário Administrador Master (Acesso Total)
                                </span>
                                {editUserIsAdmin && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-200/70 text-[10px] font-semibold text-amber-950">
                                    Ativo
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                                Libera acesso master irrestrito a todos os módulos, incluindo edição da Lista de Preços Oficial, cadastros em Ajustes, criação/edição de usuários, simulação de perfis e restauração de dados.
                              </p>
                              {(adminSwitchLocked ||
                                editUserRole === 'ADV' ||
                                editUserRole === 'Financeiro') && (
                                <p className="text-[10px] font-medium text-amber-800 mt-1">
                                  {editUserRole === 'ADV'
                                    ? 'Usuários ADV possuem acesso restrito sem permissão Master.'
                                    : editUserRole === 'Financeiro'
                                      ? 'Usuários Financeiro possuem acesso exclusivo ao Portal Financeiro sem permissão Master.'
                                      : isPrincipalAdmin
                                        ? 'O administrador principal não pode perder o acesso Master.'
                                        : 'Você não pode remover sua própria flag Master enquanto estiver conectado.'}
                                </p>
                              )}
                            </div>
                          </label>
                        </div>

                        {/* Permissões individuais por vertente */}
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="text-xs font-semibold text-slate-800">
                              Acessos por Vertente de Trabalho
                            </span>
                            {editUserRole === 'ADV' && !editUserIsAdmin ? (
                              <span className="text-[10px] font-medium text-teal-800">
                                Bloqueado no perfil ADV (sem preços, custos, embarques ou relatórios)
                              </span>
                            ) : editUserRole === 'Financeiro' &&
                              !editUserIsAdmin ? (
                              <span className="text-[10px] font-medium text-teal-800">
                                Acesso exclusivo ao Portal Financeiro (invoices, vencimentos 90d e Seguro de Crédito)
                              </span>
                            ) : (
                              editUserIsAdmin && (
                                <span className="text-[10px] font-medium text-amber-800">
                                  Todas as vertentes liberadas automaticamente pelo perfil Master
                                </span>
                              )
                            )}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {WORKSTREAM_COLUMNS.map((col) => {
                              const isAdvRestricted =
                                editUserRole === 'ADV' && !editUserIsAdmin;
                              const isFinanceRestricted =
                                editUserRole === 'Financeiro' &&
                                !editUserIsAdmin;
                              const isChecked = isAdvRestricted
                                ? false
                                : isFinanceRestricted
                                  ? col.key === 'canManageFinance'
                                  : editUserIsAdmin ||
                                    Boolean(editUserPermissions[col.key]);
                              const isPermDisabled =
                                editUserIsAdmin ||
                                isAdvRestricted ||
                                isFinanceRestricted;
                              return (
                                <label
                                  key={col.key}
                                  title={col.hint}
                                  className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-xs ${
                                    isPermDisabled
                                      ? 'bg-slate-50 border-slate-200 opacity-70 cursor-not-allowed'
                                      : 'bg-white border-slate-200 hover:bg-slate-50 cursor-pointer'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    disabled={isPermDisabled}
                                    onChange={(e) =>
                                      setEditUserPermissions((prev) =>
                                        prev
                                          ? {
                                              ...prev,
                                              [col.key]: e.target.checked,
                                            }
                                          : prev
                                      )
                                    }
                                    className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                                  />
                                  <div className="min-w-0">
                                    <div className="font-medium text-slate-800">
                                      {col.label}
                                    </div>
                                    <div className="text-[10px] text-slate-500 leading-snug">
                                      {col.hint}
                                    </div>
                                  </div>
                                </label>
                              );
                            })}
                          </div>
                        </div>

                        <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingUserId(null);
                              setEditModalError(null);
                            }}
                            className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Cancelar
                          </button>
                          <button
                            type="submit"
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Salvar Alterações</span>
                          </button>
                        </div>
                      </form>
                    </div>
                  </div>
                );
              })()}
          </div>
        )}
      </div>
    </div>
  );
};
