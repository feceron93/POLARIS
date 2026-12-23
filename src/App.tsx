/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { AdvConsolidationView } from './components/AdvConsolidationView';
import { AuditLogView } from './components/AuditLogView';
import { FinanceiroInvoicesView } from './components/FinanceiroInvoicesView';
import { Layout } from './components/Layout';
import { LoginView } from './components/LoginView';
import { OverviewView } from './components/OverviewView';
import { ProductionView } from './components/ProductionView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { ShipmentsView } from './components/ShipmentsView';
import { PlanningProvider, usePlanning } from './context/PlanningContext';
import { ActiveTab, ReportsSubTab } from './types/planning';

function AuthenticatedWorkspace() {
  const { authenticatedUser, currentUser } = usePlanning();
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [reportsSubTab, setReportsSubTab] =
    useState<ReportsSubTab>('producao');
  const [selectedShipmentId, setSelectedShipmentId] = useState<string | null>(
    null
  );
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(
    null
  );
  const [requestTrigger, setRequestTrigger] = useState(0);
  const [advTrigger, setAdvTrigger] = useState(0);
  const [shipmentTrigger, setShipmentTrigger] = useState(0);
  const [productionMode, setProductionMode] = useState<'orders' | 'pool'>(
    'orders'
  );
  const [productionViewTrigger, setProductionViewTrigger] = useState(0);

  if (!authenticatedUser) {
    return <LoginView />;
  }

  const isAdvRestrictedUser =
    currentUser.role === 'ADV' && !currentUser.isAdmin;

  const isFinanceiroRestrictedUser =
    currentUser.role === 'Financeiro' && !currentUser.isAdmin;

  const handleOpenShipment = (shipmentId: string) => {
    setSelectedOrderId(null);
    setSelectedRequestId(null);
    setSelectedShipmentId(shipmentId);
    if (isAdvRestrictedUser) {
      setShipmentTrigger((n) => n + 1);
      return;
    }
    setActiveTab('shipments');
  };

  const handleOpenRequest = (requestId: string) => {
    setSelectedOrderId(null);
    setSelectedShipmentId(null);
    setSelectedRequestId(requestId);
    if (isAdvRestrictedUser) {
      setAdvTrigger((n) => n + 1);
      return;
    }
    setRequestTrigger((n) => n + 1);
    setActiveTab('shipments');
  };

  const handleOpenOrder = (orderId: string) => {
    setSelectedShipmentId(null);
    setSelectedRequestId(null);
    setProductionMode('orders');
    setSelectedOrderId(orderId);
    setProductionViewTrigger((n) => n + 1);
    setActiveTab('production');
  };

  const handleOpenPoolInsideOrders = () => {
    setSelectedShipmentId(null);
    setSelectedOrderId(null);
    setSelectedRequestId(null);
    setProductionMode('pool');
    setProductionViewTrigger((n) => n + 1);
    setActiveTab('production');
  };

  const handleSelectTab = (tab: ActiveTab) => {
    setSelectedShipmentId(null);
    setSelectedOrderId(null);
    setSelectedRequestId(null);
    if (tab === 'unallocated') {
      handleOpenPoolInsideOrders();
      return;
    }
    if (tab === 'production') {
      setProductionMode('orders');
      setProductionViewTrigger((n) => n + 1);
    }
    setActiveTab(tab);
  };

  return (
    <Layout
      activeTab={activeTab}
      onSelectTab={handleSelectTab}
      onOpenShipment={handleOpenShipment}
      onOpenOrder={handleOpenOrder}
      onOpenRequest={handleOpenRequest}
      reportsSubTab={reportsSubTab}
      onSelectReportsSubTab={setReportsSubTab}
      onStartNewShipment={handleOpenPoolInsideOrders}
    >
      {isFinanceiroRestrictedUser ? (
        <FinanceiroInvoicesView />
      ) : isAdvRestrictedUser ? (
        <AdvConsolidationView
          initialRequestId={selectedRequestId}
          requestTrigger={advTrigger}
          initialShipmentId={selectedShipmentId}
          shipmentTrigger={shipmentTrigger}
        />
      ) : (
        <>
          {activeTab === 'overview' && <OverviewView />}
          {(activeTab === 'production' || activeTab === 'unallocated') && (
            <ProductionView
              initialOrderId={selectedOrderId}
              initialViewMode={productionMode}
              viewTrigger={productionViewTrigger}
              onShipmentCreated={handleOpenShipment}
              onGoToShipments={() => handleSelectTab('shipments')}
            />
          )}
          {activeTab === 'shipments' && (
            <ShipmentsView
              initialSelectedShipmentId={selectedShipmentId}
              initialSelectedRequestId={selectedRequestId}
              requestTrigger={requestTrigger}
              onGoToPool={handleOpenPoolInsideOrders}
            />
          )}
          {activeTab === 'reports' && (
            <ReportsView
              subTab={reportsSubTab}
              onChangeSubTab={setReportsSubTab}
            />
          )}
          {activeTab === 'audit' && <AuditLogView />}
          {activeTab === 'settings' && <SettingsView />}
        </>
      )}
    </Layout>
  );
}

export default function App() {
  return (
    <PlanningProvider>
      <AuthenticatedWorkspace />
    </PlanningProvider>
  );
}
