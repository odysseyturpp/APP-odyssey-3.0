import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Briefcase,
  Building2,
  Bus,
  CalendarDays,
  ChevronRight,
  Compass,
  Database,
  Download,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plane,
  Plus,
  Search,
  Settings,
  Tag,
  Upload,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  AgencyOperationFinancialSummary,
  AppRoute,
  Client,
} from '../../types/domain';
import {
  defaultExcursionService,
  ExcursionOverviewItem,
} from '../../services/excursionService';
import { defaultPackageService, TravelPackageOverview } from '../../services/packageService';
import { defaultAgencyService } from '../../services/agencyService';
import { defaultClientService } from '../../services/clientService';
import {
  defaultSupplierService,
  SupplierSummaryRow,
} from '../../services/supplierService';
import { defaultExcursionManagementService } from '../../services/excursionManagementService';
import { defaultStorageService } from '../../services/storageService';
import { formatDateBR } from '../../domain/dates';
import { formatBRL } from '../../domain/money';
import { ExcursionStatusLabel, useToast } from '../ui/Feedback';

export interface BreadcrumbItem {
  label: string;
  onClick?: () => void;
}

interface AppShellProps {
  currentRoute: AppRoute;
  pageTitle: string;
  breadcrumbs?: BreadcrumbItem[];
  primaryAction?: {
    label: string;
    onClick: () => void;
  };
  refreshToken?: number;
  onSearchSelectExcursion?: (excursionId: string) => void;
  onSearchSelectPackage?: (packageId: string) => void;
  onSearchSelectAgencyOperation?: (operationId: string) => void;
  onSearchSelectAgencyClient?: (clientQuery: string) => void;
  onSearchSelectAgencySupplier?: (supplierId: string) => void;
  onDataChanged?: () => void;
  onNavigate: (route: AppRoute) => void;
  children: React.ReactNode;
}

interface NavItem {
  id: AppRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'excursoes', label: 'Excursões', icon: Bus },
  { id: 'agencia', label: 'Agência', icon: Plane },
  { id: 'pacotes', label: 'Pacotes', icon: Briefcase },
  { id: 'financeiro', label: 'Financeiro', icon: Wallet },
];

const OFFICIAL_LOGO_URL = '/assets/aistudio/nome_e_logo_sem_fundo_61d70353.png';
const EMBLEM_LOGO_URL = '/assets/aistudio/perfil_3b9e45de.jpeg';

export const OdysseyLogoMark: React.FC<{ className?: string }> = ({
  className = 'w-8 h-8',
}) => (
  <svg
    viewBox="0 0 36 36"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <rect width="36" height="36" rx="8" fill="#0F4C81" />
    <path
      d="M7 22.5C10.5 19.5 14 19.5 18 22.5C22 25.5 25.5 25.5 29 22.5"
      stroke="#FFFFFF"
      strokeWidth="2.2"
      strokeLinecap="round"
    />
    <path
      d="M9.5 26.5C12.5 24.5 15.5 24.5 18 26.5C20.5 28.5 23.5 28.5 26.5 26.5"
      stroke="#93C5FD"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
    <path d="M18 7.5L21.5 17.5L18 15.5L14.5 17.5L18 7.5Z" fill="#FFFFFF" />
  </svg>
);

export const AppShell: React.FC<AppShellProps> = ({
  currentRoute,
  pageTitle,
  breadcrumbs,
  primaryAction,
  refreshToken = 0,
  onSearchSelectExcursion,
  onSearchSelectPackage,
  onSearchSelectAgencyOperation,
  onSearchSelectAgencyClient,
  onSearchSelectAgencySupplier,
  onDataChanged,
  onNavigate,
  children,
}) => {
  const { showToast } = useToast();
  const backupFileInputRef = useRef<HTMLInputElement | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const [emblemFailed, setEmblemFailed] = useState(false);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchItems, setSearchItems] = useState<ExcursionOverviewItem[]>([]);
  const [searchPackages, setSearchPackages] = useState<TravelPackageOverview[]>([]);
  const [searchOperations, setSearchOperations] = useState<
    AgencyOperationFinancialSummary[]
  >([]);
  const [searchClients, setSearchClients] = useState<Client[]>([]);
  const [searchSuppliers, setSearchSuppliers] = useState<SupplierSummaryRow[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [customExpenseCats, setCustomExpenseCats] = useState<string[]>([]);
  const [customSupplierCats, setCustomSupplierCats] = useState<string[]>([]);
  const [newExpenseCat, setNewExpenseCat] = useState('');
  const [newSupplierCat, setNewSupplierCat] = useState('');

  const isNavActive = (itemId: AppRoute) => {
    if (itemId === 'excursoes' && currentRoute === 'excursao-detalhe') return true;
    return currentRoute === itemId;
  };

  const todayFormatted = useMemo(() => {
    try {
      return new Intl.DateTimeFormat('pt-BR', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
      }).format(new Date());
    } catch {
      return '';
    }
  }, []);

  const healthCounts = useMemo(() => {
    void refreshToken;
    return defaultStorageService.inspectHealth().counts;
  }, [refreshToken, settingsOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (e.key === 'Escape' && searchOpen) {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [searchOpen]);

  useEffect(() => {
    if (!searchOpen) return;
    let active = true;
    setSearchLoading(true);
    Promise.all([
      defaultExcursionService.listOverviews(),
      defaultPackageService.listPackages({ includeArchived: false }),
      defaultAgencyService.listOperationSummaries(),
      defaultClientService.listAll(),
      defaultSupplierService.listSupplierSummaries(),
    ])
      .then(([excs, pkgs, ops, clis, sups]) => {
        if (active) {
          setSearchItems(excs);
          setSearchPackages(pkgs);
          setSearchOperations(ops);
          setSearchClients(clis);
          setSearchSuppliers(sups);
        }
      })
      .catch(() => {
        if (active) {
          setSearchItems([]);
          setSearchPackages([]);
          setSearchOperations([]);
          setSearchClients([]);
          setSearchSuppliers([]);
        }
      })
      .finally(() => {
        if (active) setSearchLoading(false);
      });
    return () => {
      active = false;
    };
  }, [searchOpen, refreshToken]);

  useEffect(() => {
    if (!settingsOpen) return;
    let active = true;
    Promise.all([
      defaultExcursionManagementService.listExpenseCategories(),
      defaultSupplierService.listCategories(),
    ])
      .then(([expCats, supCats]) => {
        if (active) {
          setCustomExpenseCats(expCats);
          setCustomSupplierCats(supCats);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [settingsOpen, refreshToken]);

  const handleExportBackup = () => {
    try {
      const json = defaultStorageService.exportBackupJson();
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `odyssey-tur-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('success', 'Backup exportado', 'Arquivo .json gerado para este navegador.');
    } catch (err) {
      showToast(
        'error',
        'Falha ao exportar backup',
        err instanceof Error ? err.message : 'Verifique os dados armazenados.'
      );
    }
  };

  const handleImportBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const restored = defaultStorageService.importBackupJson(text);
      onDataChanged?.();
      showToast(
        'success',
        'Backup restaurado',
        `${restored.excursions.length} excursão(ões), ${(restored.travelPackages ?? []).length} pacote(s) e ${restored.clients.length} cliente(s) carregados.`
      );
    } catch (err) {
      showToast(
        'error',
        'Backup inválido',
        err instanceof Error ? err.message : 'Não foi possível importar o arquivo.'
      );
    }
  };

  const handleAddExpenseCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newExpenseCat.trim();
    if (!clean) return;
    const next = await defaultExcursionManagementService.addCustomExpenseCategory(clean);
    setCustomExpenseCats(next);
    setNewExpenseCat('');
    onDataChanged?.();
    showToast('success', 'Categoria adicionada', clean);
  };

  const handleAddSupplierCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newSupplierCat.trim();
    if (!clean) return;
    const next = await defaultSupplierService.addCustomCategory(clean);
    setCustomSupplierCats(next);
    setNewSupplierCat('');
    onDataChanged?.();
    showToast('success', 'Categoria de fornecedor adicionada', clean);
  };

  const filteredExcursions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return searchItems.slice(0, 6);
    return searchItems
      .filter((item) => {
        const exc = item.excursion;
        const dest = exc.primaryDestination
          ? `${exc.primaryDestination.city} ${exc.primaryDestination.state}`
          : '';
        return (
          exc.name.toLowerCase().includes(q) ||
          dest.toLowerCase().includes(q) ||
          (exc.originCity || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 8);
  }, [searchItems, searchQuery]);

  const filteredPackages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return searchPackages.slice(0, 3);
    return searchPackages
      .filter((item) => {
        const pkg = item.pkg;
        return (
          pkg.title.toLowerCase().includes(q) ||
          pkg.destination.toLowerCase().includes(q) ||
          pkg.code.toLowerCase().includes(q)
        );
      })
      .slice(0, 5);
  }, [searchPackages, searchQuery]);

  const filteredOperations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return searchOperations.slice(0, 3);
    return searchOperations
      .filter(({ operation }) => {
        const hay = `${operation.code} ${operation.clientName} ${operation.destination} ${operation.supplierName} ${operation.booking.locator || ''} ${operation.booking.confirmationCode || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 5);
  }, [searchOperations, searchQuery]);

  const filteredClients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return searchClients.slice(0, 3);
    const digits = q.replace(/\D/g, '');
    return searchClients
      .filter((cli) => {
        const hay = `${cli.fullName} ${cli.email} ${cli.city}`.toLowerCase();
        if (hay.includes(q)) return true;
        if (digits.length >= 3) {
          const phoneDigits = `${cli.cpf} ${cli.phone} ${cli.whatsapp}`.replace(/\D/g, '');
          if (phoneDigits.includes(digits)) return true;
        }
        return false;
      })
      .slice(0, 5);
  }, [searchClients, searchQuery]);

  const filteredSuppliers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return searchSuppliers.slice(0, 3);
    return searchSuppliers
      .filter(({ supplier }) => {
        const hay = `${supplier.tradeName} ${supplier.legalName} ${supplier.representativeName} ${supplier.categories.join(' ')}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 5);
  }, [searchSuppliers, searchQuery]);

  const handleNavClick = (route: AppRoute) => {
    onNavigate(route);
    setMobileOpen(false);
  };

  const renderNavLink = (item: NavItem) => {
    const Icon = item.icon;
    const active = isNavActive(item.id);
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => handleNavClick(item.id)}
        title={collapsed ? item.label : undefined}
        className={`nav-link ${active ? 'active' : ''}`}
      >
        <Icon className="shrink-0" />
        <span className="nav-text truncate">{item.label}</span>
      </button>
    );
  };

  return (
    <div
      className={`app-shell ${collapsed ? 'collapsed' : ''} ${
        mobileOpen ? 'mobile-open' : ''
      }`}
    >
      {/* Mobile Backdrop */}
      <div
        className="sidebar-backdrop"
        onClick={() => setMobileOpen(false)}
        aria-hidden="true"
      />

      {/* Fixed Glass Sidebar */}
      <aside className="sidebar" aria-label="Navegação lateral">
        <a
          href="#excursoes"
          onClick={(e) => {
            e.preventDefault();
            handleNavClick('excursoes');
          }}
          className="brand"
          aria-label="Odyssey Tur — Ir para Excursões"
        >
          <div className="brand-full">
            {!logoFailed ? (
              <img
                src={OFFICIAL_LOGO_URL}
                alt="Odyssey Tur"
                onError={() => setLogoFailed(true)}
                className="brand-logo-img"
              />
            ) : (
              <div className="flex items-center gap-2.5">
                <OdysseyLogoMark className="w-8 h-8 shrink-0" />
                <span className="font-display font-bold text-base tracking-tight text-white whitespace-nowrap">
                  Odyssey Tur
                </span>
              </div>
            )}
          </div>

          {!emblemFailed ? (
            <img
              src={EMBLEM_LOGO_URL}
              alt="Odyssey Tur"
              onError={() => setEmblemFailed(true)}
              className="brand-emblem"
            />
          ) : (
            <div className="brand-emblem flex items-center justify-center bg-blue-600/20">
              <OdysseyLogoMark className="w-7 h-7" />
            </div>
          )}
        </a>

        <nav className="sidebar-nav" aria-label="Menu principal">
          <div className="nav-label">Gestão Odyssey</div>
          {NAV_ITEMS.map(renderNavLink)}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-help">
            <Compass className="w-4 h-4" />
            <div>
              <span className="font-medium text-slate-200 block">Odyssey Tur</span>
              <small>Persistência local (navegador)</small>
            </div>
          </div>

          {!collapsed && (
            <div className="mt-2.5 space-y-1.5">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleExportBackup}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 h-7 px-2 rounded-md border border-white/10 bg-white/[0.04] text-[11px] font-medium text-slate-300 hover:text-white hover:bg-white/[0.08] transition-colors"
                  title="Baixar cópia de segurança em JSON"
                >
                  <Download className="w-3 h-3 text-sky-400" />
                  Backup
                </button>
                <button
                  type="button"
                  onClick={() => backupFileInputRef.current?.click()}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 h-7 px-2 rounded-md border border-white/10 bg-white/[0.04] text-[11px] font-medium text-slate-300 hover:text-white hover:bg-white/[0.08] transition-colors"
                  title="Restaurar dados a partir de arquivo JSON"
                >
                  <Upload className="w-3 h-3 text-emerald-400" />
                  Restaurar
                </button>
                <input
                  ref={backupFileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleImportBackupFile}
                  className="hidden"
                />
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="w-full inline-flex items-center justify-center gap-1.5 h-7 px-2 rounded-md border border-white/10 bg-white/[0.03] text-[11px] font-medium text-slate-300 hover:text-white hover:bg-white/[0.07] transition-colors"
              >
                <Settings className="w-3 h-3 text-slate-400" />
                Configurações e categorias
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="sidebar-collapse"
            title={collapsed ? 'Expandir barra lateral' : 'Recolher barra lateral'}
            aria-label={collapsed ? 'Expandir barra lateral' : 'Recolher barra lateral'}
          >
            {collapsed ? (
              <PanelLeftOpen className="w-4 h-4 shrink-0" />
            ) : (
              <PanelLeftClose className="w-4 h-4 shrink-0" />
            )}
            <span className="collapse-label">
              {collapsed ? 'Expandir' : 'Recolher barra'}
            </span>
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="main-shell">
        <header className="topbar">
          <div className="topbar-title">
            <button
              type="button"
              onClick={() => setMobileOpen((o) => !o)}
              className="mobile-trigger"
              aria-label="Abrir menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <Compass className="w-[18px] h-[18px] desktop-topbar-icon shrink-0" />

            {!emblemFailed ? (
              <img
                src={EMBLEM_LOGO_URL}
                alt="Odyssey Tur"
                onError={() => setEmblemFailed(true)}
                className="mobile-brand-mark"
              />
            ) : null}

            <div className="topbar-title-text">
              <span className="topbar-brand-kicker">Odyssey Tur</span>
              {breadcrumbs && breadcrumbs.length > 0 && (
                <nav
                  className="hidden sm:flex items-center gap-1.5 text-[11px] font-normal text-slate-400 truncate mb-0.5"
                  aria-label="Caminho de navegação"
                >
                  {breadcrumbs.map((crumb, idx) => (
                    <React.Fragment key={idx}>
                      {idx > 0 && <span aria-hidden="true">/</span>}
                      {crumb.onClick ? (
                        <button
                          type="button"
                          onClick={crumb.onClick}
                          className="hover:text-sky-300 hover:underline transition-colors truncate"
                        >
                          {crumb.label}
                        </button>
                      ) : (
                        <span className="truncate">{crumb.label}</span>
                      )}
                    </React.Fragment>
                  ))}
                </nav>
              )}
              <span className="topbar-page-name">{pageTitle}</span>
            </div>
          </div>

          <div className="topbar-tools">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="search-trigger"
              aria-label="Busca rápida"
            >
              <Search className="w-3.5 h-3.5 shrink-0" />
              <span>Buscar clientes, vendas, excursões...</span>
              <kbd>Ctrl K</kbd>
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="sm:hidden min-w-10 min-h-10 inline-flex items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-300 hover:text-white"
              aria-label="Configurações e backup"
              title="Configurações e backup"
            >
              <Settings className="w-4 h-4" />
            </button>

            {todayFormatted && (
              <div className="topbar-date">
                <CalendarDays className="w-3.5 h-3.5 text-sky-400" />
                <span className="capitalize">{todayFormatted}</span>
              </div>
            )}

            {primaryAction && (
              <button
                type="button"
                onClick={primaryAction.onClick}
                aria-label={primaryAction.label}
                className="odyssey-btn-primary min-h-10 sm:min-h-9 px-3 sm:px-3.5 text-xs"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">{primaryAction.label}</span>
                <span className="sm:hidden">Novo</span>
              </button>
            )}
          </div>
        </header>

        <main className="page-content">{children}</main>
      </div>

      {/* Mobile Bottom Navigation (estritamente 4 áreas principais) */}
      <nav className="mobile-bottom-nav" aria-label="Navegação mobile">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = isNavActive(item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item.id)}
              className={`mobile-tab ${active ? 'active' : ''}`}
            >
              <Icon className="w-[18px] h-[18px]" />
              <span className="truncate max-w-full px-1">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Quick Search Modal (Ctrl+K) */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-4 pt-12 sm:pt-16 md:pt-24"
          onClick={() => setSearchOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Busca rápida"
        >
          <div
            className="glass-modal rounded-2xl w-full max-w-xl max-h-[85dvh] flex flex-col p-4 sm:p-5 space-y-4 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 shrink-0">
              <div>
                <h2 className="font-display text-sm font-semibold text-white">
                  Busca rápida global
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Localize excursões, vendas da Agência, clientes, pacotes ou fornecedores em um só lugar.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className="min-w-10 min-h-10 sm:min-w-8 sm:min-h-8 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
                aria-label="Fechar busca"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Digite nome, CPF, código (VND/PCT), localizador ou destino..."
                className="search-input pl-10"
              />
            </div>

            {searchLoading ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Carregando registros...
              </div>
            ) : filteredExcursions.length === 0 &&
              filteredPackages.length === 0 &&
              filteredOperations.length === 0 &&
              filteredClients.length === 0 &&
              filteredSuppliers.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Nenhum registro encontrado para "{searchQuery}".
              </div>
            ) : (
              <div className="search-results space-y-3">
                {filteredExcursions.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 px-1">
                      Excursões
                    </p>
                    {filteredExcursions.map((item) => {
                      const dest = item.excursion.primaryDestination
                        ? `${item.excursion.primaryDestination.city}${
                            item.excursion.primaryDestination.state
                              ? `/${item.excursion.primaryDestination.state}`
                              : ''
                          }`
                        : 'Destino a definir';
                      return (
                        <button
                          key={item.excursion.id}
                          type="button"
                          onClick={() => {
                            setSearchOpen(false);
                            setSearchQuery('');
                            if (onSearchSelectExcursion) {
                              onSearchSelectExcursion(item.excursion.id);
                            } else {
                              onNavigate('excursoes');
                            }
                          }}
                        >
                          <Bus className="w-4 h-4 text-sky-400 shrink-0" />
                          <span>
                            <strong className="font-medium text-white block truncate">
                              {item.excursion.name}
                            </strong>
                            <small>
                              {dest} • Saída {formatDateBR(item.excursion.departureDate)} •{' '}
                              {item.closing.activeDirectPassengersCount} pax direto(s)
                            </small>
                          </span>
                          <ExcursionStatusLabel status={item.computedStatus} />
                          <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                )}

                {filteredPackages.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 px-1">
                      Pacotes
                    </p>
                    {filteredPackages.map((item) => (
                      <button
                        key={item.pkg.id}
                        type="button"
                        onClick={() => {
                          setSearchOpen(false);
                          setSearchQuery('');
                          if (onSearchSelectPackage) {
                            onSearchSelectPackage(item.pkg.id);
                          } else {
                            onNavigate('pacotes');
                          }
                        }}
                      >
                        <Briefcase className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>
                          <strong className="font-medium text-white block truncate">
                            {item.pkg.code} · {item.pkg.title}
                          </strong>
                          <small>
                            {item.pkg.destination} • {item.pkg.durationDays}d/{item.pkg.nightsCount}n
                          </small>
                        </span>
                        <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                      </button>
                    ))}
                  </div>
                )}

                {filteredOperations.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 px-1">
                      Vendas e Operações da Agência
                    </p>
                    {filteredOperations.map((item) => (
                      <button
                        key={item.operation.id}
                        type="button"
                        onClick={() => {
                          setSearchOpen(false);
                          setSearchQuery('');
                          if (onSearchSelectAgencyOperation) {
                            onSearchSelectAgencyOperation(item.operation.id);
                          } else {
                            onNavigate('agencia');
                          }
                        }}
                      >
                        <Plane className="w-4 h-4 text-sky-400 shrink-0" />
                        <span>
                          <strong className="font-medium text-white block truncate">
                            {item.operation.code} · {item.operation.clientName}
                          </strong>
                          <small>
                            {item.operation.destination || 'Destino não informado'} •{' '}
                            {formatBRL(item.effectiveSaleValueCents)}
                            {item.operation.booking.locator
                              ? ` • Loc. ${item.operation.booking.locator}`
                              : ''}
                          </small>
                        </span>
                        <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                      </button>
                    ))}
                  </div>
                )}

                {filteredClients.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 px-1">
                      Clientes (CRM)
                    </p>
                    {filteredClients.map((cli) => (
                      <button
                        key={cli.id}
                        type="button"
                        onClick={() => {
                          setSearchOpen(false);
                          setSearchQuery('');
                          if (onSearchSelectAgencyClient) {
                            onSearchSelectAgencyClient(cli.fullName);
                          } else {
                            onNavigate('agencia');
                          }
                        }}
                      >
                        <Users className="w-4 h-4 text-indigo-400 shrink-0" />
                        <span>
                          <strong className="font-medium text-white block truncate">
                            {cli.fullName}
                          </strong>
                          <small>
                            {cli.whatsapp || cli.phone || 'Sem telefone'}
                            {cli.city ? ` • ${cli.city}/${cli.state}` : ''}
                          </small>
                        </span>
                        <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                      </button>
                    ))}
                  </div>
                )}

                {filteredSuppliers.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 px-1">
                      Fornecedores
                    </p>
                    {filteredSuppliers.map(({ supplier }) => (
                      <button
                        key={supplier.id}
                        type="button"
                        onClick={() => {
                          setSearchOpen(false);
                          setSearchQuery('');
                          if (onSearchSelectAgencySupplier) {
                            onSearchSelectAgencySupplier(supplier.id);
                          } else {
                            onNavigate('agencia');
                          }
                        }}
                      >
                        <Building2 className="w-4 h-4 text-amber-400 shrink-0" />
                        <span>
                          <strong className="font-medium text-white block truncate">
                            {supplier.tradeName}
                          </strong>
                          <small>
                            {supplier.categories.join(', ') || 'Fornecedor'}
                            {supplier.whatsapp ? ` • ${supplier.whatsapp}` : ''}
                          </small>
                        </span>
                        <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Secundário de Configurações, Backup e Categorias */}
      {settingsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-4"
          onClick={() => setSettingsOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Configurações e backup"
        >
          <div
            className="glass-modal rounded-2xl w-full max-w-xl max-h-[88dvh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/10">
              <div>
                <h2 className="font-display text-base font-semibold text-white flex items-center gap-2">
                  <Settings className="w-4 h-4 text-sky-400" />
                  Configurações e Backup Local
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Armazenamento local neste navegador (sem sincronização automática entre computadores). Exporte backups .json regularmente.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5 text-xs">
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-3">
                <div className="flex items-center gap-2 font-semibold text-white">
                  <Database className="w-4 h-4 text-sky-400" />
                  Resumo do armazenamento local
                </div>
                {healthCounts && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                    <div className="rounded-lg bg-white/[0.03] px-3 py-2 border border-white/5">
                      <span className="text-slate-400 block">Excursões</span>
                      <strong className="text-white font-mono">{healthCounts.excursions}</strong>
                    </div>
                    <div className="rounded-lg bg-white/[0.03] px-3 py-2 border border-white/5">
                      <span className="text-slate-400 block">Clientes</span>
                      <strong className="text-white font-mono">{healthCounts.clients}</strong>
                    </div>
                    <div className="rounded-lg bg-white/[0.03] px-3 py-2 border border-white/5">
                      <span className="text-slate-400 block">Fornecedores</span>
                      <strong className="text-white font-mono">
                        {healthCounts.suppliers ?? 0}
                      </strong>
                    </div>
                    <div className="rounded-lg bg-white/[0.03] px-3 py-2 border border-white/5">
                      <span className="text-slate-400 block">Operações Agência</span>
                      <strong className="text-white font-mono">
                        {healthCounts.agencyOperations ?? 0}
                      </strong>
                    </div>
                    <div className="rounded-lg bg-white/[0.03] px-3 py-2 border border-white/5">
                      <span className="text-slate-400 block">Atend./Cotações</span>
                      <strong className="text-white font-mono">
                        {(healthCounts.agencyInquiries ?? 0) + (healthCounts.agencyQuotes ?? 0)}
                      </strong>
                    </div>
                    <div className="rounded-lg bg-white/[0.03] px-3 py-2 border border-white/5">
                      <span className="text-slate-400 block">Pacotes</span>
                      <strong className="text-white font-mono">
                        {healthCounts.travelPackages ?? 0}
                      </strong>
                    </div>
                    <div className="rounded-lg bg-white/[0.03] px-3 py-2 border border-white/5">
                      <span className="text-slate-400 block">Lanç. Financeiros</span>
                      <strong className="text-white font-mono">
                        {healthCounts.manualFinanceEntries ?? 0}
                      </strong>
                    </div>
                    <div className="rounded-lg bg-white/[0.03] px-3 py-2 border border-white/5">
                      <span className="text-slate-400 block">Despesas Excursões</span>
                      <strong className="text-white font-mono">
                        {healthCounts.supplierExpenses}
                      </strong>
                    </div>
                  </div>
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleExportBackup}
                    className="odyssey-btn-primary h-9 px-3.5 text-xs"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Exportar backup (.json)
                  </button>
                  <button
                    type="button"
                    onClick={() => backupFileInputRef.current?.click()}
                    className="odyssey-btn-outline h-9 px-3.5 text-xs"
                  >
                    <Upload className="w-3.5 h-3.5 text-emerald-400" />
                    Importar backup (.json)
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-3">
                <div className="flex items-center gap-2 font-semibold text-white">
                  <Tag className="w-4 h-4 text-sky-400" />
                  Categorias de custos das excursões
                </div>
                <form onSubmit={handleAddExpenseCategory} className="flex gap-2">
                  <input
                    type="text"
                    value={newExpenseCat}
                    onChange={(e) => setNewExpenseCat(e.target.value)}
                    placeholder="Nova categoria de despesa..."
                    className="odyssey-input flex-1"
                  />
                  <button type="submit" className="odyssey-btn-outline h-10 px-3 text-xs">
                    Adicionar
                  </button>
                </form>
                <div className="flex flex-wrap gap-1.5">
                  {customExpenseCats.map((cat) => (
                    <span
                      key={cat}
                      className="px-2.5 py-1 rounded-md bg-white/[0.05] border border-white/10 text-slate-200 text-[11px]"
                    >
                      {cat}
                    </span>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-3">
                <div className="flex items-center gap-2 font-semibold text-white">
                  <Tag className="w-4 h-4 text-emerald-400" />
                  Categorias de fornecedores
                </div>
                <form onSubmit={handleAddSupplierCategory} className="flex gap-2">
                  <input
                    type="text"
                    value={newSupplierCat}
                    onChange={(e) => setNewSupplierCat(e.target.value)}
                    placeholder="Nova categoria de fornecedor..."
                    className="odyssey-input flex-1"
                  />
                  <button type="submit" className="odyssey-btn-outline h-10 px-3 text-xs">
                    Adicionar
                  </button>
                </form>
                <div className="flex flex-wrap gap-1.5">
                  {customSupplierCats.map((cat) => (
                    <span
                      key={cat}
                      className="px-2.5 py-1 rounded-md bg-white/[0.05] border border-white/10 text-slate-200 text-[11px]"
                    >
                      {cat}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
