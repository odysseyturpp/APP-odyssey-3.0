import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { AlertTriangle, Download, RotateCcw, Trash2, Upload } from 'lucide-react';
import { AppRoute } from './types/domain';
import { ToastProvider } from './components/ui/Feedback';
import { AppShell } from './components/layout/AppShell';
import { ExcursionsPage } from './pages/ExcursionsPage';
import { ExcursionDetailPage } from './pages/ExcursionDetailPage';
import { AgencyPage } from './pages/AgencyPage';
import { PackagesPage } from './pages/PackagesPage';
import { FinancePage } from './pages/FinancePage';
import { ExcursionWizardModal } from './components/excursions/ExcursionWizardModal';
import { GoogleMapsAvailabilityContext } from './lib/googleMapsContext';
import { GMP_QUOTA_EVENT } from './lib/googleMapsQuota';
import { defaultStorageService } from './services/storageService';

const GOOGLE_MAPS_API_KEY =
  (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';
const GOOGLE_MAPS_LIBRARIES: string[] = ['places', 'marker', 'routes'];

export default function App() {
  const [route, setRoute] = useState<AppRoute>('excursoes');
  const [selectedExcursionId, setSelectedExcursionId] = useState<string | null>(null);
  const [pendingAgencyOperationId, setPendingAgencyOperationId] = useState<string | null>(
    null
  );
  const [pendingAgencyClientSearch, setPendingAgencyClientSearch] = useState<string | null>(
    null
  );
  const [pendingAgencySupplierId, setPendingAgencySupplierId] = useState<string | null>(
    null
  );
  const [pendingPackageId, setPendingPackageId] = useState<string | null>(null);

  const [refreshToken, setRefreshToken] = useState(0);
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const recoveryFileRef = useRef<HTMLInputElement | null>(null);

  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardEditingId, setWizardEditingId] = useState<string | null>(null);
  const [wizardPrefilledDate, setWizardPrefilledDate] = useState<string | undefined>(
    undefined
  );
  const [wizardInitialStep, setWizardInitialStep] = useState<1 | 2>(1);

  const [agencyCreateSignal, setAgencyCreateSignal] = useState(0);
  const [packageCreateSignal, setPackageCreateSignal] = useState(0);
  const [financeCreateSignal, setFinanceCreateSignal] = useState(0);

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

  useEffect(() => {
    const primaryKey = defaultStorageService.getPrimaryStorageKey();
    const handleStorageChange = (event: StorageEvent) => {
      if (event.key === primaryKey || event.key === null) {
        bumpRefresh();
      }
    };
    window.addEventListener('storage', handleStorageChange);
    return () => {
      window.removeEventListener('storage', handleStorageChange);
    };
  }, [bumpRefresh]);

  const storageHealth = useMemo(() => {
    void refreshToken;
    return defaultStorageService.inspectHealth();
  }, [refreshToken]);

  const handleDownloadRawCorrupted = () => {
    const raw = defaultStorageService.getRawPayload() || '';
    const blob = new Blob([raw], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `odyssey-tur-raw-recovery-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleRestoreAutoBackup = () => {
    setRecoveryError(null);
    try {
      defaultStorageService.restoreLastGoodBackup();
      setConfirmReset(false);
      bumpRefresh();
    } catch (err) {
      setRecoveryError(
        err instanceof Error ? err.message : 'Falha ao restaurar backup automático.'
      );
    }
  };

  const handleImportRecoveryJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setRecoveryError(null);
    try {
      const content = await file.text();
      defaultStorageService.importBackupJson(content);
      setConfirmReset(false);
      bumpRefresh();
    } catch (err) {
      setRecoveryError(
        err instanceof Error ? err.message : 'Arquivo de backup inválido.'
      );
    }
  };

  const handleConfirmResetCorrupted = () => {
    setRecoveryError(null);
    defaultStorageService.resetCorruptedDatabase();
    setConfirmReset(false);
    bumpRefresh();
  };

  const openNewExcursion = (prefilledDate?: string) => {
    setWizardEditingId(null);
    setWizardPrefilledDate(prefilledDate);
    setWizardInitialStep(1);
    setWizardOpen(true);
  };

  const openEditExcursion = (excursionId: string, step: 1 | 2 = 1) => {
    setWizardEditingId(excursionId);
    setWizardPrefilledDate(undefined);
    setWizardInitialStep(step);
    setWizardOpen(true);
  };

  const openExcursionDetail = useCallback((excursionId: string) => {
    setSelectedExcursionId(excursionId);
    setRoute('excursao-detalhe');
  }, []);

  const openAgencyOperation = useCallback((operationId: string) => {
    setPendingAgencyOperationId(operationId);
    setRoute('agencia');
  }, []);

  const openAgencyClient = useCallback((clientQuery: string) => {
    setPendingAgencyClientSearch(clientQuery);
    setRoute('agencia');
  }, []);

  const openAgencySupplier = useCallback((supplierId: string) => {
    setPendingAgencySupplierId(supplierId);
    setRoute('agencia');
  }, []);

  const openPackageDetail = useCallback((packageId: string) => {
    setPendingPackageId(packageId);
    setRoute('pacotes');
  }, []);

  const getHeaderMeta = (): {
    title: string;
    breadcrumbs: Array<{ label: string; onClick?: () => void }>;
  } => {
    switch (route) {
      case 'excursoes':
        return {
          title: 'Excursões',
          breadcrumbs: [{ label: 'Odyssey Tur' }, { label: 'Excursões' }],
        };
      case 'excursao-detalhe':
        return {
          title: 'Gerenciamento da Excursão',
          breadcrumbs: [
            { label: 'Odyssey Tur', onClick: () => setRoute('excursoes') },
            { label: 'Excursões', onClick: () => setRoute('excursoes') },
            { label: 'Detalhes' },
          ],
        };
      case 'agencia':
        return {
          title: 'Agência',
          breadcrumbs: [
            { label: 'Odyssey Tur', onClick: () => setRoute('excursoes') },
            { label: 'Agência' },
          ],
        };
      case 'pacotes':
        return {
          title: 'Pacotes',
          breadcrumbs: [
            { label: 'Odyssey Tur', onClick: () => setRoute('excursoes') },
            { label: 'Pacotes' },
          ],
        };
      case 'financeiro':
        return {
          title: 'Financeiro',
          breadcrumbs: [
            { label: 'Odyssey Tur', onClick: () => setRoute('excursoes') },
            { label: 'Financeiro' },
          ],
        };
    }
  };

  const headerMeta = getHeaderMeta();

  const primaryAction = !storageHealth.healthy
    ? undefined
    : route === 'excursoes'
      ? { label: 'Nova excursão', onClick: () => openNewExcursion() }
      : route === 'agencia'
        ? { label: 'Nova venda', onClick: () => setAgencyCreateSignal((s) => s + 1) }
        : route === 'pacotes'
          ? { label: 'Novo pacote', onClick: () => setPackageCreateSignal((s) => s + 1) }
          : route === 'financeiro'
            ? { label: 'Nova despesa', onClick: () => setFinanceCreateSignal((s) => s + 1) }
            : undefined;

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
        onSearchSelectPackage={openPackageDetail}
        onSearchSelectAgencyOperation={openAgencyOperation}
        onSearchSelectAgencyClient={openAgencyClient}
        onSearchSelectAgencySupplier={openAgencySupplier}
        onDataChanged={bumpRefresh}
        primaryAction={primaryAction}
        onNavigate={(nextRoute) => {
          setRoute(nextRoute);
          if (nextRoute !== 'excursao-detalhe') {
            setSelectedExcursionId(null);
          }
        }}
      >
        {!storageHealth.healthy ? (
          <section className="content-band border-red-400/35! bg-red-950/25! p-6 space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-6 h-6 text-red-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h2 className="font-display text-base font-semibold text-white">
                  Proteção de dados ativada: armazenamento local corrompido
                </h2>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Os dados originais no navegador foram preservados e não serão
                  sobrescritos automaticamente. Escolha uma ação segura abaixo:
                </p>
                {storageHealth.errorMessage && (
                  <p className="text-xs font-mono text-red-200 bg-red-500/10 border border-red-400/25 rounded-lg p-2.5 mt-2">
                    {storageHealth.errorMessage}
                  </p>
                )}
              </div>
            </div>

            {recoveryError && (
              <p className="text-xs text-red-200 bg-red-500/15 border border-red-400/30 rounded-lg p-2.5">
                {recoveryError}
              </p>
            )}

            <div className="flex flex-wrap gap-2.5 pt-1">
              {storageHealth.hasBackupData && (
                <button
                  type="button"
                  onClick={handleRestoreAutoBackup}
                  className="odyssey-btn-primary h-9 px-3.5 text-xs"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Restaurar último backup automático
                </button>
              )}

              <button
                type="button"
                onClick={handleDownloadRawCorrupted}
                className="odyssey-btn-outline h-9 px-3.5 text-xs"
              >
                <Download className="w-3.5 h-3.5 text-sky-400" />
                Baixar conteúdo bruto (.txt)
              </button>

              <button
                type="button"
                onClick={() => recoveryFileRef.current?.click()}
                className="odyssey-btn-outline h-9 px-3.5 text-xs"
              >
                <Upload className="w-3.5 h-3.5 text-emerald-400" />
                Importar backup (.json)
              </button>
              <input
                ref={recoveryFileRef}
                type="file"
                accept=".json,application/json"
                onChange={handleImportRecoveryJson}
                className="hidden"
              />

              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="odyssey-btn-danger h-9 px-3.5 text-xs"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Reiniciar base limpa
                </button>
              ) : (
                <div className="inline-flex items-center gap-2 bg-red-500/15 border border-red-400/30 rounded-lg px-3 py-1.5">
                  <span className="text-xs text-red-200">
                    Confirmar limpeza da chave primária?
                  </span>
                  <button
                    type="button"
                    onClick={handleConfirmResetCorrupted}
                    className="odyssey-btn-danger h-7 px-2.5 text-xs"
                  >
                    Sim, limpar
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="odyssey-btn-outline h-7 px-2.5 text-xs"
                  >
                    Cancelar
                  </button>
                </div>
              )}
            </div>
          </section>
        ) : (
          <>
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
                onOpenExcursion={openExcursionDetail}
                onDataChanged={bumpRefresh}
              />
            )}

            {route === 'agencia' && (
              <AgencyPage
                refreshToken={refreshToken}
                createSignal={agencyCreateSignal}
                initialOperationId={pendingAgencyOperationId}
                initialClientSearch={pendingAgencyClientSearch}
                initialSupplierId={pendingAgencySupplierId}
                onClearInitialOperation={() => setPendingAgencyOperationId(null)}
                onClearInitialNavigation={() => {
                  setPendingAgencyClientSearch(null);
                  setPendingAgencySupplierId(null);
                }}
                onDataChanged={bumpRefresh}
              />
            )}

            {route === 'pacotes' && (
              <PackagesPage
                refreshToken={refreshToken}
                createSignal={packageCreateSignal}
                initialPackageId={pendingPackageId}
                onClearInitialPackage={() => setPendingPackageId(null)}
                onOpenAgencyOperation={openAgencyOperation}
                onDataChanged={bumpRefresh}
              />
            )}

            {route === 'financeiro' && (
              <FinancePage
                refreshToken={refreshToken}
                createSignal={financeCreateSignal}
                onOpenExcursion={openExcursionDetail}
                onOpenAgencyOperation={openAgencyOperation}
                onDataChanged={bumpRefresh}
              />
            )}

            <ExcursionWizardModal
              open={wizardOpen}
              editingExcursionId={wizardEditingId}
              prefilledDate={wizardPrefilledDate}
              initialStep={wizardInitialStep}
              onClose={() => setWizardOpen(false)}
              onCompleted={(excursionId) => {
                setWizardOpen(false);
                bumpRefresh();
                openExcursionDetail(excursionId);
              }}
              onDataChanged={bumpRefresh}
            />
          </>
        )}
      </AppShell>
    </ToastProvider>
  );

  const hasApiKey = Boolean(GOOGLE_MAPS_API_KEY);

  return (
    <GoogleMapsAvailabilityContext.Provider value={{ hasApiKey }}>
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
