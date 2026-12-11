import React, { useState } from 'react';
import {
  Briefcase,
  Bus,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  Plus,
  Users,
  Wallet,
} from 'lucide-react';
import { AppRoute } from '../../types/domain';

interface AppShellProps {
  currentRoute: AppRoute;
  pageTitle: string;
  breadcrumbs?: string[];
  primaryAction?: {
    label: string;
    onClick: () => void;
  };
  onNavigate: (route: AppRoute) => void;
  children: React.ReactNode;
}

interface NavItem {
  id: AppRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  future?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'excursoes', label: 'Excursões', icon: Bus },
  { id: 'pacotes', label: 'Pacotes', icon: Briefcase, future: true },
  { id: 'clientes', label: 'Clientes', icon: Users },
  { id: 'financeiro', label: 'Financeiro', icon: Wallet, future: true },
];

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
  onNavigate,
  children,
}) => {
  const [collapsed, setCollapsed] = useState(false);

  const isNavActive = (itemId: AppRoute) => {
    if (itemId === 'excursoes' && currentRoute === 'excursao-detalhe') return true;
    return currentRoute === itemId;
  };

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-[#F5F8FB] text-[#0B1F33]">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden md:flex flex-col shrink-0 bg-[#072A45] text-white border-r border-[#0B3B60] transition-[width] duration-200 ${
          collapsed ? 'w-[72px]' : 'w-60'
        }`}
      >
        <div className="h-16 flex items-center justify-between px-4 border-b border-white/10">
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="flex items-center gap-2.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 rounded-lg"
          >
            <OdysseyLogoMark className="w-8 h-8 shrink-0" />
            {!collapsed && (
              <span className="font-display font-bold text-base tracking-tight text-white whitespace-nowrap">
                Odyssey Tur
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
            title={collapsed ? 'Expandir menu' : 'Recolher menu'}
            aria-label={collapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'}
          >
            {collapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 px-2.5 py-4 space-y-1" aria-label="Menu principal">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isNavActive(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                title={collapsed ? item.label : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#0F4C81] text-white'
                    : 'text-slate-200/85 hover:text-white hover:bg-white/10'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!collapsed && (
                  <span className="flex-1 text-left truncate">{item.label}</span>
                )}
                {!collapsed && item.future && (
                  <span className="text-[11px] font-normal text-sky-200/70">Em breve</span>
                )}
              </button>
            );
          })}
        </nav>

        {!collapsed && (
          <div className="px-4 py-3 border-t border-white/10 text-xs text-sky-100/65">
            Gestão de Excursões
          </div>
        )}
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 pb-16 md:pb-0">
        {/* Top Header */}
        <header className="h-14 md:h-16 bg-white border-b border-slate-200 px-4 md:px-6 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className="md:hidden flex items-center gap-2 shrink-0"
              aria-label="Ir para o Dashboard"
            >
              <OdysseyLogoMark className="w-7 h-7" />
            </button>
            <div className="min-w-0">
              {breadcrumbs && breadcrumbs.length > 0 && (
                <div className="hidden sm:flex items-center gap-1.5 text-xs text-slate-500 truncate">
                  {breadcrumbs.map((crumb, idx) => (
                    <React.Fragment key={idx}>
                      {idx > 0 && <span aria-hidden="true">/</span>}
                      <span className="truncate">{crumb}</span>
                    </React.Fragment>
                  ))}
                </div>
              )}
              <h1 className="font-display text-base md:text-lg font-semibold text-[#0B1F33] truncate">
                {pageTitle}
              </h1>
            </div>
          </div>

          {primaryAction && (
            <button
              type="button"
              onClick={primaryAction.onClick}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 md:px-4 md:py-2 bg-[#0B3B60] hover:bg-[#082F4F] text-white text-xs md:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>{primaryAction.label}</span>
            </button>
          )}
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 md:p-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Compact Bottom Navigation (<= 15% viewport height) */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-40 h-14 bg-white border-t border-slate-200 grid grid-cols-5"
        aria-label="Navegação mobile"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = isNavActive(item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors min-h-[44px] ${
                active ? 'text-[#0B3B60]' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon className={`w-4 h-4 ${active ? 'text-[#0B3B60]' : 'text-slate-400'}`} />
              <span className="truncate max-w-full px-1">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
