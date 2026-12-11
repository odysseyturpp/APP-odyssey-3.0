import React, { useCallback, useState } from 'react';
import { AppRoute } from './types/domain';
import { ToastProvider } from './components/ui/Feedback';
import { AppShell } from './components/layout/AppShell';
import { DashboardPage } from './pages/DashboardPage';
import { ExcursionsPage } from './pages/ExcursionsPage';
import { ExcursionDetailPage } from './pages/ExcursionDetailPage';
import {
  ClientsDirectoryPage,
  FinanceFuturePage,
  PackagesFuturePage,
} from './pages/FutureModulesPages';
import { ExcursionWizardModal } from './components/excursions/ExcursionWizardModal';

export default function App() {
  const [route, setRoute] = useState<AppRoute>('dashboard');
  const [selectedExcursionId, setSelectedExcursionId] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);

  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardEditingId, setWizardEditingId] = useState<string | null>(null);
  const [wizardPrefilledDate, setWizardPrefilledDate] = useState<string | undefined>(
    undefined
  );

  const bumpRefresh = useCallback(() => {
    setRefreshToken((t) => t + 1);
  }, []);

  const openNewExcursion = (prefilledDate?: string) => {
    setWizardEditingId(null);
    setWizardPrefilledDate(prefilledDate);
    setWizardOpen(true);
  };

  const openEditExcursion = (excursionId: string) => {
    setWizardEditingId(excursionId);
    setWizardPrefilledDate(undefined);
    setWizardOpen(true);
  };

  const openExcursionDetail = (excursionId: string) => {
    setSelectedExcursionId(excursionId);
    setRoute('excursao-detalhe');
  };

  const getHeaderMeta = (): { title: string; breadcrumbs: string[] } => {
    switch (route) {
      case 'dashboard':
        return { title: 'Dashboard Operacional', breadcrumbs: ['Odyssey Tur', 'Dashboard'] };
      case 'excursoes':
        return { title: 'Excursões', breadcrumbs: ['Odyssey Tur', 'Excursões'] };
      case 'excursao-detalhe':
        return {
          title: 'Gerenciamento da Excursão',
          breadcrumbs: ['Odyssey Tur', 'Excursões', 'Detalhes'],
        };
      case 'pacotes':
        return { title: 'Pacotes', breadcrumbs: ['Odyssey Tur', 'Pacotes'] };
      case 'clientes':
        return { title: 'Clientes', breadcrumbs: ['Odyssey Tur', 'Clientes'] };
      case 'financeiro':
        return { title: 'Financeiro', breadcrumbs: ['Odyssey Tur', 'Financeiro'] };
    }
  };

  const headerMeta = getHeaderMeta();

  return (
    <ToastProvider>
      <AppShell
        currentRoute={route}
        pageTitle={headerMeta.title}
        breadcrumbs={headerMeta.breadcrumbs}
        primaryAction={
          route === 'dashboard' || route === 'excursoes'
            ? { label: 'Nova excursão', onClick: () => openNewExcursion() }
            : undefined
        }
        onNavigate={(nextRoute) => {
          setRoute(nextRoute);
          if (nextRoute !== 'excursao-detalhe') {
            setSelectedExcursionId(null);
          }
        }}
      >
        {route === 'dashboard' && (
          <DashboardPage
            refreshToken={refreshToken}
            onOpenExcursion={openExcursionDetail}
            onNewExcursion={openNewExcursion}
            onGoToExcursions={() => setRoute('excursoes')}
          />
        )}

        {route === 'excursoes' && (
          <ExcursionsPage
            refreshToken={refreshToken}
            onOpenExcursion={openExcursionDetail}
            onNewExcursion={openNewExcursion}
          />
        )}

        {route === 'excursao-detalhe' && selectedExcursionId && (
          <ExcursionDetailPage
            excursionId={selectedExcursionId}
            refreshToken={refreshToken}
            onBack={() => setRoute('excursoes')}
            onEditExcursion={openEditExcursion}
            onDataChanged={bumpRefresh}
          />
        )}

        {route === 'pacotes' && <PackagesFuturePage />}

        {route === 'clientes' && <ClientsDirectoryPage />}

        {route === 'financeiro' && (
          <FinanceFuturePage onGoToExcursions={() => setRoute('excursoes')} />
        )}

        <ExcursionWizardModal
          open={wizardOpen}
          editingExcursionId={wizardEditingId}
          prefilledDate={wizardPrefilledDate}
          onClose={() => setWizardOpen(false)}
          onCompleted={(excursionId) => {
            setWizardOpen(false);
            bumpRefresh();
            openExcursionDetail(excursionId);
          }}
          onDataChanged={bumpRefresh}
        />
      </AppShell>
    </ToastProvider>
  );
}
