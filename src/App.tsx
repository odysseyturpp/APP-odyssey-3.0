import React, {useCallback, useEffect, useState} from 'react';
import {APIProvider} from '@vis.gl/react-google-maps';
import {AppRoute} from './types/domain';
import {ToastProvider} from './components/ui/Feedback';
import {AppShell} from './components/layout/AppShell';
import {DashboardPage} from './pages/DashboardPage';
import {ExcursionsPage} from './pages/ExcursionsPage';
import {ExcursionDetailPage} from './pages/ExcursionDetailPage';
import {
  ClientsDirectoryPage,
  FinanceFuturePage,
  PackagesFuturePage,
} from './pages/FutureModulesPages';
import {ExcursionWizardModal} from './components/excursions/ExcursionWizardModal';
import {GoogleMapsAvailabilityContext} from './lib/googleMapsContext';
import {GMP_QUOTA_EVENT} from './lib/googleMapsQuota';

const GOOGLE_MAPS_API_KEY =
  (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';
const GOOGLE_MAPS_LIBRARIES: string[] = ['places', 'marker', 'routes'];

export default function App() {
  const [route, setRoute] = useState<AppRoute>('dashboard');
  const [selectedExcursionId, setSelectedExcursionId] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardEditingId, setWizardEditingId] = useState<string | null>(null);
  const [wizardPrefilledDate, setWizardPrefilledDate] = useState<string | undefined>(
    undefined
  );

  useEffect(() => {
    const handleQuota = () => {
      setQuotaExceeded(true);
    };
    window.addEventListener(GMP_QUOTA_EVENT, handleQuota);
    return () => {
      window.removeEventListener(GMP_QUOTA_EVENT, handleQuota);
    };
  }, []);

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

  const getHeaderMeta = (): {
    title: string;
    breadcrumbs: Array<{label: string; onClick?: () => void}>;
  } => {
    switch (route) {
      case 'dashboard':
        return {
          title: 'Dashboard Operacional',
          breadcrumbs: [{label: 'Odyssey Tur'}, {label: 'Dashboard'}],
        };
      case 'excursoes':
        return {
          title: 'Excursões',
          breadcrumbs: [
            {label: 'Odyssey Tur', onClick: () => setRoute('dashboard')},
            {label: 'Excursões'},
          ],
        };
      case 'excursao-detalhe':
        return {
          title: 'Gerenciamento da Excursão',
          breadcrumbs: [
            {label: 'Odyssey Tur', onClick: () => setRoute('dashboard')},
            {label: 'Excursões', onClick: () => setRoute('excursoes')},
            {label: 'Detalhes'},
          ],
        };
      case 'pacotes':
        return {
          title: 'Pacotes',
          breadcrumbs: [
            {label: 'Odyssey Tur', onClick: () => setRoute('dashboard')},
            {label: 'Pacotes'},
          ],
        };
      case 'clientes':
        return {
          title: 'Clientes',
          breadcrumbs: [
            {label: 'Odyssey Tur', onClick: () => setRoute('dashboard')},
            {label: 'Clientes'},
          ],
        };
      case 'financeiro':
        return {
          title: 'Financeiro',
          breadcrumbs: [
            {label: 'Odyssey Tur', onClick: () => setRoute('dashboard')},
            {label: 'Financeiro'},
          ],
        };
    }
  };

  const headerMeta = getHeaderMeta();

  const appTree = (
    <ToastProvider>
      {quotaExceeded && (
        <div className="bg-amber-950/90 backdrop-blur-md border-b border-amber-400/30 text-amber-100 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-200 hover:text-white"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      <AppShell
        currentRoute={route}
        pageTitle={headerMeta.title}
        breadcrumbs={headerMeta.breadcrumbs}
        refreshToken={refreshToken}
        onSearchSelectExcursion={openExcursionDetail}
        primaryAction={
          route === 'dashboard' || route === 'excursoes'
            ? {label: 'Nova excursão', onClick: () => openNewExcursion()}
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

  const hasApiKey = Boolean(GOOGLE_MAPS_API_KEY);

  return (
    <GoogleMapsAvailabilityContext.Provider value={{hasApiKey}}>
      {hasApiKey ? (
        <APIProvider
          apiKey={GOOGLE_MAPS_API_KEY}
          language="pt-BR"
          region="BR"
          libraries={GOOGLE_MAPS_LIBRARIES}
        >
          {appTree}
        </APIProvider>
      ) : (
        appTree
      )}
    </GoogleMapsAvailabilityContext.Provider>
  );
}
