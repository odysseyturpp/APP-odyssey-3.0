import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Bus,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Info,
  LayoutGrid,
  List,
  MapPin,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import {
  DashboardSnapshot,
  defaultExcursionService,
  ExcursionOverviewItem,
} from '../services/excursionService';
import { ExcursionModality } from '../types/domain';
import { formatDateBR } from '../domain/dates';
import { formatBRL } from '../domain/money';
import { isSafeHttpUrl } from '../domain/closingEngine';
import { ExcursionLifecycleBadge } from '../components/ui/Feedback';
import { ExcursionCalendar } from '../components/calendar/ExcursionCalendar';

interface ExcursionsPageProps {
  refreshToken: number;
  onOpenExcursion: (excursionId: string) => void;
  onNewExcursion: (prefilledDate?: string) => void;
}

type StatusFilter =
  | 'todas'
  | 'proximas'
  | 'em_andamento'
  | 'realizadas'
  | 'planejamento'
  | 'canceladas';

type CaravanasFilter = 'todas' | 'cadastrada' | 'nao_cadastrada';

export const ExcursionsPage: React.FC<ExcursionsPageProps> = ({
  refreshToken,
  onOpenExcursion,
  onNewExcursion,
}) => {
  const [items, setItems] = useState<ExcursionOverviewItem[]>([]);
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [showAlertsPanel, setShowAlertsPanel] = useState(false);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'cartoes' | 'tabela' | 'calendario'>(
    'cartoes'
  );

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('todas');
  const [modalityFilter, setModalityFilter] = useState<'todas' | ExcursionModality>(
    'todas'
  );
  const [caravanasFilter, setCaravanasFilter] = useState<CaravanasFilter>('todas');
  const [periodStart, setPeriodStart] = useState('');
  const [periodEnd, setPeriodEnd] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      defaultExcursionService.listOverviews(),
      defaultExcursionService.getDashboardSnapshot(),
    ])
      .then(([data, dash]) => {
        if (active) {
          setItems(data);
          setSnapshot(dash);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          setItems([]);
          setSnapshot(null);
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [refreshToken]);

  const kpis = useMemo(() => {
    let upcoming = 0;
    let directPassengers = 0;
    let directReceivedCents = 0;
    let directPendingCents = 0;
    let supplierPendingCents = 0;

    for (const item of items) {
      if (item.computedStatus === 'proxima') upcoming++;
      if (item.lifecycleStatus !== 'cancelada') {
        directPassengers += item.closing.activeDirectPassengersCount;
        directReceivedCents += item.closing.directReceivedCents;
        directPendingCents += item.closing.directPendingCents;
        supplierPendingCents += item.closing.expensesPendingCents;
      }
    }

    return {
      totalExcursions: items.length,
      upcoming,
      directPassengers,
      directReceivedCents,
      directPendingCents,
      supplierPendingCents,
    };
  }, [items]);

  const statusCounts = useMemo(() => {
    const counts: Record<StatusFilter, number> = {
      todas: items.length,
      proximas: 0,
      em_andamento: 0,
      realizadas: 0,
      planejamento: 0,
      canceladas: 0,
    };
    for (const item of items) {
      const st = item.computedStatus;
      if (st === 'proxima') counts.proximas++;
      else if (st === 'em_andamento') counts.em_andamento++;
      else if (st === 'realizada') counts.realizadas++;
      else if (st === 'rascunho') counts.planejamento++;
      else if (st === 'cancelada') counts.canceladas++;
    }
    return counts;
  }, [items]);

  const hasSecondaryFilters = Boolean(
    search.trim() ||
      modalityFilter !== 'todas' ||
      caravanasFilter !== 'todas' ||
      periodStart ||
      periodEnd
  );

  const clearSecondaryFilters = () => {
    setSearch('');
    setModalityFilter('todas');
    setCaravanasFilter('todas');
    setPeriodStart('');
    setPeriodEnd('');
  };

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();

    return items.filter((item) => {
      const st = item.computedStatus;

      if (statusFilter === 'proximas' && st !== 'proxima') return false;
      if (statusFilter === 'em_andamento' && st !== 'em_andamento') return false;
      if (statusFilter === 'realizadas' && st !== 'realizada') return false;
      if (statusFilter === 'planejamento' && st !== 'rascunho') return false;
      if (statusFilter === 'canceladas' && st !== 'cancelada') return false;

      if (modalityFilter !== 'todas' && item.excursion.modality !== modalityFilter) {
        return false;
      }

      if (caravanasFilter === 'cadastrada' && item.excursion.caravanasRegistered !== true) {
        return false;
      }
      if (caravanasFilter === 'nao_cadastrada' && item.excursion.caravanasRegistered === true) {
        return false;
      }

      if (periodStart && item.excursion.returnDate < periodStart) return false;
      if (periodEnd && item.excursion.departureDate > periodEnd) return false;

      const destName = (
        item.excursion.primaryDestination?.displayName || ''
      ).toLowerCase();

      if (q) {
        const hay = `${item.excursion.name} ${destName} ${item.excursion.originCity} ${item.excursion.transport.supplier}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [
    items,
    search,
    statusFilter,
    modalityFilter,
    caravanasFilter,
    periodStart,
    periodEnd,
  ]);

  return (
    <div className="space-y-5">
      {/* Cabeçalho Principal */}
      <section className="welcome-row">
        <div>
          <div className="eyebrow">
            <Bus className="w-3.5 h-3.5" />
            <span>Módulo operacional e financeiro</span>
          </div>
          <h1>
            <span>Excursões</span>
          </h1>
          <p>Gerencie suas viagens, passageiros diretos, repasses da Caravanas e fornecedores.</p>
        </div>

        <div className="welcome-actions">
          <button
            type="button"
            onClick={() => onNewExcursion()}
            className="odyssey-btn-primary h-10 px-4 text-xs shrink-0"
          >
            <Plus className="w-4 h-4" />
            Nova excursão
          </button>
        </div>
      </section>

      {/* 6 Cartões de Indicadores Reais */}
      <section className="metrics" aria-label="Indicadores do módulo de excursões">
        <div className="metric">
          <div className="metric-label">
            <span>Excursões</span>
            <Bus />
          </div>
          <div className="metric-value tabular-nums">{kpis.totalExcursions}</div>
          <div className="metric-caption">Total cadastradas</div>
        </div>

        <div className="metric">
          <div className="metric-label">
            <span>Próximas</span>
            <CalendarIcon />
          </div>
          <div className="metric-value tabular-nums">{kpis.upcoming}</div>
          <div className="metric-caption">Com embarque futuro</div>
        </div>

        <div className="metric">
          <div className="metric-label">
            <span>Passageiros diretos</span>
            <Users />
          </div>
          <div className="metric-value tabular-nums">{kpis.directPassengers}</div>
          <div className="metric-caption">Bloqueios ativos</div>
        </div>

        <div className="metric">
          <div className="metric-label">
            <span>Recebido (direto)</span>
            <Wallet />
          </div>
          <div className="metric-value money-value positive tabular-nums">
            {formatBRL(kpis.directReceivedCents)}
          </div>
          <div className="metric-caption">Vendas diretas</div>
        </div>

        <div className="metric">
          <div className="metric-label">
            <span>A receber (pax)</span>
            <Clock />
          </div>
          <div
            className={`metric-value money-value tabular-nums ${
              kpis.directPendingCents > 0 ? 'warning-text' : ''
            }`}
          >
            {formatBRL(kpis.directPendingCents)}
          </div>
          <div className="metric-caption">Saldo dos passageiros</div>
        </div>

        <div className="metric">
          <div className="metric-label">
            <span>Pendente (custos)</span>
            <Receipt />
          </div>
          <div
            className={`metric-value money-value tabular-nums ${
              kpis.supplierPendingCents > 0 ? 'warning-text' : ''
            }`}
          >
            {formatBRL(kpis.supplierPendingCents)}
          </div>
          <div className="metric-caption">A pagar a fornecedores</div>
        </div>
      </section>

      {/* Radar Operacional e Alertas (consolidado do painel principal) */}
      {snapshot && (snapshot.alerts.length > 0 || snapshot.upcomingExcursions.length > 0) && (
        <section className="content-band py-3.5 px-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 text-xs">
              {snapshot.alerts.length > 0 ? (
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              )}
              <span className="font-semibold text-white">
                {snapshot.alerts.length > 0
                  ? `${snapshot.alerts.length} alerta(s) operacional(is) nas excursões`
                  : 'Operação de excursões em dia'}
              </span>
              {snapshot.upcomingExcursions.length > 0 && (
                <span className="text-slate-400 hidden sm:inline">
                  · Próxima saída: {snapshot.upcomingExcursions[0].excursion.name} (
                  {formatDateBR(snapshot.upcomingExcursions[0].excursion.departureDate)})
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowAlertsPanel((v) => !v)}
              className="odyssey-btn-outline h-8 px-3 text-xs"
            >
              {showAlertsPanel ? (
                <>
                  Ocultar alertas
                  <ChevronUp className="w-3.5 h-3.5" />
                </>
              ) : (
                <>
                  Ver alertas e próximas ({snapshot.alerts.length})
                  <ChevronDown className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </div>

          {showAlertsPanel && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-2 border-t border-white/10">
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Pendências e vencimentos
                </p>
                {snapshot.alerts.length === 0 ? (
                  <p className="text-xs text-slate-400 py-2">
                    Nenhum alerta operacional ou vencimento crítico no momento.
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                    {snapshot.alerts.map((alert) => (
                      <button
                        key={alert.id}
                        type="button"
                        onClick={() => onOpenExcursion(alert.excursionId)}
                        className="w-full text-left rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.06] px-3 py-2 flex items-start gap-2.5 transition-colors"
                      >
                        {alert.severity === 'danger' ? (
                          <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />
                        ) : alert.severity === 'warning' ? (
                          <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                        ) : (
                          <Info className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">
                            {alert.excursionName} — {alert.title}
                          </p>
                          <p className="text-[11px] text-slate-400">{alert.description}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Próximas saídas programadas
                </p>
                {snapshot.upcomingExcursions.length === 0 ? (
                  <p className="text-xs text-slate-400 py-2">
                    Nenhuma saída futura cadastrada.
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                    {snapshot.upcomingExcursions.slice(0, 5).map((up) => (
                      <button
                        key={up.excursion.id}
                        type="button"
                        onClick={() => onOpenExcursion(up.excursion.id)}
                        className="w-full text-left rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.06] px-3 py-2 flex items-center justify-between gap-2 transition-colors"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">
                            {up.excursion.name}
                          </p>
                          <p className="text-[11px] text-slate-400 font-mono">
                            Saída {formatDateBR(up.excursion.departureDate)} ·{' '}
                            {up.excursion.departureTime} ·{' '}
                            {up.closing.activeDirectPassengersCount} pax direto(s)
                          </p>
                        </div>
                        <ExcursionLifecycleBadge status={up.lifecycleStatus} />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Barra de Busca, Visualização e Filtros */}
      <section className="content-band space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-1 flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 min-w-0">
            <div className="relative flex-1 min-w-0 sm:min-w-[230px] sm:max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Pesquisar excursão, destino, origem ou viação..."
                className="odyssey-input pl-10"
              />
            </div>

            <div className="view-tabs view-tabs-equal" role="group" aria-label="Formato de exibição">
              <button
                type="button"
                aria-pressed={viewMode === 'cartoes'}
                onClick={() => setViewMode('cartoes')}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                Cartões
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'tabela'}
                onClick={() => setViewMode('tabela')}
              >
                <List className="w-3.5 h-3.5" />
                Tabela
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'calendario'}
                onClick={() => setViewMode('calendario')}
              >
                <CalendarIcon className="w-3.5 h-3.5" />
                Calendário
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNewExcursion()}
            className="odyssey-btn-primary w-full sm:w-auto h-10 sm:h-9 px-4 text-xs shrink-0"
          >
            <Plus className="w-4 h-4" />
            Nova excursão
          </button>
        </div>

        {/* Status Segmented Tabs + Filtros Secundários */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pt-3 border-t border-white/10">
          <div className="view-tabs" role="tablist" aria-label="Situação">
            {(
              [
                ['todas', 'Todas'],
                ['proximas', 'Próximas'],
                ['em_andamento', 'Em andamento'],
                ['realizadas', 'Realizadas'],
                ['planejamento', 'Planejamento'],
                ['canceladas', 'Canceladas'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={statusFilter === key}
                onClick={() => setStatusFilter(key)}
                className="tabular-nums"
              >
                {label} ({statusCounts[key]})
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2.5">
            <select
              value={caravanasFilter}
              onChange={(e) => setCaravanasFilter(e.target.value as CaravanasFilter)}
              className="odyssey-select w-full sm:w-auto sm:min-w-[165px]"
              aria-label="Filtrar por Caravanas"
            >
              <option value="todas">Caravanas: todas</option>
              <option value="cadastrada">Cadastradas na Caravanas</option>
              <option value="nao_cadastrada">Ainda não cadastradas</option>
            </select>

            <select
              value={modalityFilter}
              onChange={(e) =>
                setModalityFilter(e.target.value as 'todas' | ExcursionModality)
              }
              className="odyssey-select w-full sm:w-auto sm:min-w-[155px]"
              aria-label="Filtrar por modalidade"
            >
              <option value="todas">Todas modalidades</option>
              <option value="bate_e_volta">Bate e volta</option>
              <option value="pernoite">Com pernoite</option>
            </select>

            <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:gap-1.5 text-xs text-slate-400">
              <label className="flex flex-col sm:flex-row sm:items-center gap-1 min-w-0">
                <span className="text-[11px] sm:text-xs">De</span>
                <input
                  type="date"
                  value={periodStart}
                  onChange={(e) => setPeriodStart(e.target.value)}
                  className="odyssey-input w-full sm:w-auto font-mono px-2.5"
                  aria-label="Início do período"
                />
              </label>
              <label className="flex flex-col sm:flex-row sm:items-center gap-1 min-w-0">
                <span className="text-[11px] sm:text-xs">Até</span>
                <input
                  type="date"
                  value={periodEnd}
                  onChange={(e) => setPeriodEnd(e.target.value)}
                  className="odyssey-input w-full sm:w-auto font-mono px-2.5"
                  aria-label="Fim do período"
                />
              </label>
            </div>

            {hasSecondaryFilters && (
              <button
                type="button"
                onClick={clearSecondaryFilters}
                className="odyssey-btn-outline w-full sm:w-auto h-10 sm:h-9 px-3 text-xs"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Limpar
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Conteúdo Principal */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 animate-pulse">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="glass-panel h-56 rounded-2xl" />
          ))}
        </div>
      ) : viewMode === 'calendario' ? (
        <ExcursionCalendar
          items={filteredItems}
          title="Calendário de excursões"
          subtitle="Visualização filtrada das excursões cadastradas"
          onSelectExcursion={onOpenExcursion}
          onCreateForDate={(isoDate) => onNewExcursion(isoDate)}
        />
      ) : filteredItems.length === 0 ? (
        <div className="content-band">
          <div className="empty-state">
            <Bus className="w-10 h-10" />
            <h3>Nenhuma excursão encontrada neste filtro</h3>
            <p>
              {items.length === 0
                ? 'Você ainda não cadastrou excursões. Clique em "Nova excursão" para planejar a primeira viagem.'
                : 'Ajuste os filtros de período, Caravanas ou situação para visualizar outras viagens.'}
            </p>
            <div className="flex items-center justify-center gap-2.5 mt-2">
              {hasSecondaryFilters && (
                <button
                  type="button"
                  onClick={clearSecondaryFilters}
                  className="odyssey-btn-outline h-9 px-3.5 text-xs"
                >
                  Limpar filtros
                </button>
              )}
              <button
                type="button"
                onClick={() => onNewExcursion()}
                className="odyssey-btn-primary h-9 px-4 text-xs"
              >
                <Plus className="w-4 h-4" />
                Nova excursão
              </button>
            </div>
          </div>
        </div>
      ) : viewMode === 'cartoes' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredItems.map((item) => {
            const ex = item.excursion;
            const safeUrl = isSafeHttpUrl(ex.caravanasUrl) ? ex.caravanasUrl : '';
            const priceCents = ex.pricingConfig.currentSalePriceCents;
            const estResult = item.closing.estimatedResultCents;

            return (
              <article
                key={ex.id}
                onClick={() => onOpenExcursion(ex.id)}
                className="glass-panel rounded-2xl p-5 cursor-pointer flex flex-col justify-between gap-4 group"
              >
                {/* Topo: Título + Situação + Destino */}
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-display text-base font-semibold text-white group-hover:text-sky-300 transition-colors line-clamp-1">
                      {ex.name}
                    </h3>
                    <ExcursionLifecycleBadge status={item.lifecycleStatus} />
                  </div>

                  <p className="text-xs text-slate-300 flex items-center gap-1.5 truncate">
                    <MapPin className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    <span className="truncate">
                      {ex.primaryDestination?.displayName || 'Destino não definido'}
                    </span>
                  </p>

                  {/* Indicador Caravanas */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    {ex.caravanasRegistered === true ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/25 text-emerald-300 font-medium">
                        <CheckCircle2 className="w-3 h-3 shrink-0" />
                        Cadastrada na Caravanas
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/25 text-amber-300 font-medium">
                        <Clock className="w-3 h-3 shrink-0" />
                        Não cadastrada na Caravanas
                      </span>
                    )}

                    {safeUrl && (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-200 font-medium whitespace-nowrap"
                        title="Abrir excursão na Caravanas"
                      >
                        Abrir Caravanas
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>

                {/* Bloco de Datas, Valor e Passageiros */}
                <div className="grid grid-cols-2 gap-3 py-3 border-y border-white/10 text-xs">
                  <div>
                    <span className="text-[11px] text-slate-400 block">Data da viagem</span>
                    <span className="font-mono font-medium text-slate-100 tabular-nums">
                      {formatDateBR(ex.departureDate)}
                      {ex.returnDate !== ex.departureDate
                        ? ` → ${formatDateBR(ex.returnDate)}`
                        : ` · ${ex.departureTime}`}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-400 block">
                      Valor cobrado / pax
                    </span>
                    <span className="font-mono font-semibold text-white tabular-nums">
                      {formatBRL(priceCents)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-400 block">
                      Passageiros diretos
                    </span>
                    <span className="font-mono font-semibold text-sky-300 tabular-nums">
                      {item.closing.activeDirectPassengersCount}
                      <span className="text-slate-400 font-normal">
                        {' '}
                        / {ex.transport.totalCapacity} lugares
                      </span>
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-400 block">
                      Resultado estimado
                    </span>
                    <span
                      className={`font-mono font-semibold tabular-nums ${
                        estResult >= 0 ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {formatBRL(estResult)}
                    </span>
                  </div>
                </div>

                {/* Rodapé Financeiro Rápido */}
                <div className="flex items-center justify-between text-xs gap-2">
                  <div className="min-w-0 flex-1 tabular-nums truncate">
                    <span className="font-mono text-emerald-400 font-medium">
                      Rec. {formatBRL(item.closing.cashReceivedCents)}
                    </span>
                    <span className="text-slate-500 mx-1">·</span>
                    <span className="font-mono text-amber-300">
                      Pend. pax {formatBRL(item.closing.directPendingCents)}
                    </span>
                  </div>

                  <span className="inline-flex items-center gap-0.5 font-medium text-sky-400 group-hover:translate-x-0.5 transition-transform whitespace-nowrap shrink-0">
                    Gerenciar
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <section className="content-band">
          <div className="section-heading">
            <div>
              <h2>
                <List />
                Lista de excursões
              </h2>
              <p>{filteredItems.length} excursão(ões) encontrada(s)</p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="occupancy-table">
              <thead>
                <tr>
                  <th>Excursão / Destino</th>
                  <th>Data</th>
                  <th className="text-right">Valor / Pax</th>
                  <th>Passag. diretos</th>
                  <th>Caravanas</th>
                  <th className="text-right">Resultado est.</th>
                  <th>Situação</th>
                </tr>
              </thead>
              <tbody>
                {filteredItems.map((item) => {
                  const ex = item.excursion;
                  const estResult = item.closing.estimatedResultCents;

                  return (
                    <tr
                      key={ex.id}
                      onClick={() => onOpenExcursion(ex.id)}
                      className="cursor-pointer"
                    >
                      <td>
                        {ex.name}
                        <small className="truncate max-w-[260px]">
                          {ex.primaryDestination?.displayName || 'Destino não definido'}
                        </small>
                      </td>
                      <td className="font-mono whitespace-nowrap tabular-nums">
                        {formatDateBR(ex.departureDate)} · {ex.departureTime}
                      </td>
                      <td className="text-right font-mono text-white whitespace-nowrap tabular-nums">
                        {formatBRL(ex.pricingConfig.currentSalePriceCents)}
                      </td>
                      <td className="font-mono whitespace-nowrap tabular-nums">
                        <span className="text-sky-300 font-semibold">
                          {item.closing.activeDirectPassengersCount}
                        </span>
                        <span className="text-slate-400">
                          {' '}
                          / {ex.transport.totalCapacity}
                        </span>
                      </td>
                      <td className="whitespace-nowrap text-xs">
                        {ex.caravanasRegistered === true ? (
                          <span className="text-emerald-300 font-medium">Cadastrada</span>
                        ) : (
                          <span className="text-amber-300 font-medium">Não cadastrada</span>
                        )}
                      </td>
                      <td
                        className={`text-right font-mono font-semibold whitespace-nowrap tabular-nums ${
                          estResult >= 0 ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {formatBRL(estResult)}
                      </td>
                      <td>
                        <ExcursionLifecycleBadge status={item.lifecycleStatus} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="occupancy-mobile-list">
            {filteredItems.map((item) => {
              const ex = item.excursion;
              const estResult = item.closing.estimatedResultCents;
              return (
                <button
                  key={ex.id}
                  type="button"
                  onClick={() => onOpenExcursion(ex.id)}
                  className="occupancy-mobile-card"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-semibold text-sm text-white block truncate">
                        {ex.name}
                      </span>
                      <span className="text-xs text-slate-400 font-mono">
                        {formatDateBR(ex.departureDate)} · {ex.departureTime}
                      </span>
                    </div>
                    <ExcursionLifecycleBadge status={item.lifecycleStatus} />
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-300 pt-1">
                    <span className="font-mono">
                      {item.closing.activeDirectPassengersCount} pax direto(s)
                    </span>
                    <span
                      className={`font-mono font-semibold inline-flex items-center gap-1 ${
                        estResult >= 0 ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      <TrendingUp className="w-3 h-3" />
                      {formatBRL(estResult)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
