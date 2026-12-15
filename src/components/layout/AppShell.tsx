import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Briefcase,
  Bus,
  CalendarDays,
  ChevronRight,
  Compass,
  Download,
  LayoutDashboard,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Upload,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { AppRoute } from '../../types/domain';
import {
  defaultExcursionService,
  ExcursionOverviewItem,
} from '../../services/excursionService';
import { defaultDatabase } from '../../repositories/localStorageDb';
import { formatDateBR } from '../../domain/dates';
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
  onDataChanged?: () => void;
  onNavigate: (route: AppRoute) => void;
  children: React.ReactNode;
}

interface NavItem {
  id: AppRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  group: 'operacao' | 'expansao';
  future?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'operacao' },
  { id: 'excursoes', label: 'Excursões', icon: Bus, group: 'operacao' },
  { id: 'clientes', label: 'Clientes', icon: Users, group: 'operacao' },
  { id: 'pacotes', label: 'Pacotes', icon: Briefcase, group: 'expansao', future: true },
  { id: 'financeiro', label: 'Financeiro', icon: Wallet, group: 'expansao', future: true },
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
    <path
      d="M18 7.5L21.5 17.5L18 15.5L14.5 17.5L18 7.5Z"
      fill="#FFFFFF"
    />
  </svg>
);

export const AppShell: React.FC<AppShellProps> = ({
  currentRoute,
  pageTitle,
  breadcrumbs,
  primaryAction,
  refreshToken = 0,
  onSearchSelectExcursion,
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
  const [searchLoading, setSearchLoading] = useState(false);

  const isNavActive = (itemId: AppRoute) => {
    if (itemId === 'excursoes' && currentRoute === 'excursao-detalhe') return true;
    return currentRoute === itemId;
  };

  const mainItems = NAV_ITEMS.filter((i) => i.group === 'operacao');
  const expansionItems = NAV_ITEMS.filter((i) => i.group === 'expansao');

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
    defaultExcursionService
      .listOverviews()
      .then((list) => {
        if (active) setSearchItems(list);
      })
      .catch(() => {
        if (active) setSearchItems([]);
      })
      .finally(() => {
        if (active) setSearchLoading(false);
      });
    return () => {
      active = false;
    };
  }, [searchOpen, refreshToken]);

  const handleExportBackup = () => {
    try {
      const json = defaultDatabase.exportBackupJson();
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
      const restored = defaultDatabase.importBackupJson(text);
      onDataChanged?.();
      showToast(
        'success',
        'Backup restaurado',
        `${restored.excursions.length} excursão(ões) e ${restored.clients.length} cliente(s) importados.`
      );
    } catch (err) {
      showToast(
        'error',
        'Backup inválido',
        err instanceof Error ? err.message : 'Não foi possível importar o arquivo.'
      );
    }
  };

  const filteredSearch = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return searchItems.slice(0, 8);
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
      .slice(0, 12);
  }, [searchItems, searchQuery]);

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
        {item.future && <span className="nav-badge">Em breve</span>}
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
          href="#dashboard"
          onClick={(e) => {
            e.preventDefault();
            handleNavClick('dashboard');
          }}
          className="brand"
          aria-label="Odyssey Tur — Ir para o Dashboard"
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
          <div className="nav-label">Principal</div>
          {mainItems.map(renderNavLink)}

          <div className="nav-label">Expansão</div>
          {expansionItems.map(renderNavLink)}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-help">
            <Compass className="w-4 h-4" />
            <div>
              <span className="font-medium text-slate-200 block">Odyssey Tur</span>
              <small>Dados locais neste navegador</small>
            </div>
          </div>

          {!collapsed && (
            <div className="mt-2.5 flex items-center gap-1.5">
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
              aria-label="Busca rápida de excursões"
            >
              <Search className="w-3.5 h-3.5 shrink-0" />
              <span>Buscar excursões...</span>
              <kbd>Ctrl K</kbd>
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
                <span className="sm:hidden">Nova</span>
              </button>
            )}
          </div>
        </header>

        <main className="page-content">{children}</main>
      </div>

      {/* Mobile Bottom Navigation */}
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
          aria-label="Busca rápida de excursões"
        >
          <div
            className="glass-modal rounded-2xl w-full max-w-xl max-h-[85dvh] flex flex-col p-4 sm:p-5 space-y-4 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 shrink-0">
              <div>
                <h2 className="font-display text-sm font-semibold text-white">
                  Busca rápida de excursões
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Pesquise por nome da viagem, destino ou cidade de origem.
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
                placeholder="Digite o nome ou destino..."
                className="search-input pl-10"
              />
            </div>

            {searchLoading ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Carregando excursões...
              </div>
            ) : filteredSearch.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Nenhuma excursão encontrada para "{searchQuery}".
              </div>
            ) : (
              <div className="search-results">
                {filteredSearch.map((item) => {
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
                          {item.occupancy.confirmedSeatsCount +
                            item.occupancy.pendingSeatsCount}
                          /{item.occupancy.operationalCapacity} vagas
                        </small>
                      </span>
                      <ExcursionStatusLabel status={item.computedStatus} />
                      <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
