import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bus,
  CheckCircle2,
  Clock,
  Info,
  MapPin,
  Moon,
  Plus,
  Sun,
  Users,
  Wallet,
} from 'lucide-react';
import { DashboardSnapshot, defaultExcursionService } from '../services/excursionService';
import { formatBRL } from '../domain/money';
import { formatDateBR } from '../domain/dates';
import { ExcursionLifecycleBadge } from '../components/ui/Feedback';
import { ExcursionCalendar } from '../components/calendar/ExcursionCalendar';

interface DashboardPageProps {
  refreshToken: number;
  onOpenExcursion: (excursionId: string) => void;
  onNewExcursion: (prefilledDate?: string) => void;
  onGoToExcursions: () => void;
}

const MONTH_ABBR = [
  'JAN',
  'FEV',
  'MAR',
  'ABR',
  'MAI',
  'JUN',
  'JUL',
  'AGO',
  'SET',
  'OUT',
  'NOV',
  'DEZ',
];

function parseDayMonth(isoDate: string): { day: string; month: string } {
  const [, m, d] = (isoDate || '').split('-').map(Number);
  if (!d || !m) return { day: '--', month: '---' };
  return {
    day: String(d).padStart(2, '0'),
    month: MONTH_ABBR[m - 1] || '---',
  };
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  refreshToken,
  onOpenExcursion,
  onNewExcursion,
  onGoToExcursions,
}) => {
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    defaultExcursionService
      .getDashboardSnapshot()
      .then((data) => {
        if (active) {
          setSnapshot(data);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (active) {
          setLoadError(
            err instanceof Error
              ? err.message
              : 'Erro ao carregar dados do dashboard.'
          );
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [refreshToken]);

  const greetingInfo = useMemo(() => {
    const now = new Date();
    const hour = now.getHours();
    const greeting =
      hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite';
    const isNight = hour >= 18 || hour < 6;
    const dateLabel = new Intl.DateTimeFormat('pt-BR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }).format(now);
    return { greeting, isNight, dateLabel };
  }, []);

  const upcomingMetrics = useMemo(() => {
    if (!snapshot) return { totalCap: 0, totalAllocated: 0, occupancyRate: 0 };
    let totalCap = 0;
    let totalAllocated = 0;
    for (const item of snapshot.upcomingExcursions) {
      const cap = item.occupancy.operationalCapacity;
      totalCap += cap;
      totalAllocated += Math.min(
        cap,
        item.occupancy.confirmedSeatsCount +
          item.occupancy.pendingSeatsCount +
          item.closing.activeDirectPassengersCount
      );
    }
    const occupancyRate =
      totalCap > 0 ? Math.min(100, Math.round((totalAllocated / totalCap) * 100)) : 0;
    return { totalCap, totalAllocated, occupancyRate };
  }, [snapshot]);

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-20 rounded-xl bg-white/[0.04] border border-white/10" />
        <div className="metrics">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="metric h-16 bg-white/[0.02]" />
          ))}
        </div>
        <div className="content-band h-96" />
        <div className="lower-grid">
          <div className="content-band h-72" />
          <div className="content-band h-72" />
        </div>
      </div>
    );
  }

  if (loadError || !snapshot) {
    return (
      <div className="content-band p-6 border-red-400/30 bg-red-500/10 text-red-100 space-y-2">
        <h2 className="text-sm font-semibold">Não foi possível carregar o Dashboard</h2>
        <p className="text-xs text-red-200">{loadError || 'Dados indisponíveis.'}</p>
      </div>
    );
  }

  const receivedProgressPercent =
    snapshot.contractedSalesTotalCents > 0
      ? Math.min(
          100,
          Math.round(
            (snapshot.receivedTotalCents / snapshot.contractedSalesTotalCents) * 100
          )
        )
      : 0;
  const pendingProgressPercent = Math.max(0, 100 - receivedProgressPercent);

  const upcomingAgendaSlot = (
    <aside className="upcoming-agenda" aria-label="Próximas saídas">
      <div className="upcoming-header">
        <h3>Próximas saídas</h3>
        <span className="count-pill">{snapshot.upcomingExcursions.length}</span>
      </div>
      <p className="upcoming-subtitle">Cronograma de embarques ativos</p>

      <div className="next-event-label">
        <span />
        PRÓXIMO EMBARQUE
      </div>

      {snapshot.upcomingExcursions.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-400">
          Nenhuma saída próxima cadastrada.
        </div>
      ) : (
        snapshot.upcomingExcursions.slice(0, 4).map((item) => {
          const ex = item.excursion;
          const { day, month } = parseDayMonth(ex.departureDate);
          const cap = item.occupancy.operationalCapacity;
          const allocated = Math.min(
            cap,
            item.occupancy.confirmedSeatsCount +
              item.occupancy.pendingSeatsCount +
              item.closing.activeDirectPassengersCount
          );
          const destinationLabel =
            ex.primaryDestination?.displayName || 'Destino a definir';

          return (
            <div key={ex.id} className="upcoming-item">
              <div className="date-square">
                <strong>{day}</strong>
                <small>{month}</small>
              </div>

              <div className="upcoming-info">
                <button
                  type="button"
                  onClick={() => onOpenExcursion(ex.id)}
                  className="upcoming-name"
                >
                  {ex.name}
                </button>
                <p className="upcoming-destination truncate">{destinationLabel}</p>
                <div className="upcoming-meta">
                  <span>
                    <Clock />
                    {ex.departureTime}
                  </span>
                  <span>
                    <Users />
                    {allocated}/{cap} vagas
                  </span>
                </div>
                <ExcursionLifecycleBadge status={item.lifecycleStatus} />
              </div>
            </div>
          );
        })
      )}

      <button
        type="button"
        onClick={onGoToExcursions}
        className="agenda-all odyssey-btn-outline"
      >
        Ver agenda completa
      </button>
    </aside>
  );

  return (
    <div>
      {/* Welcome Hero */}
      <section className="welcome-row">
        <div>
          <div className="eyebrow">
            {greetingInfo.isNight ? (
              <Moon className="w-3.5 h-3.5" />
            ) : (
              <Sun className="w-3.5 h-3.5" />
            )}
            <span>{greetingInfo.dateLabel}</span>
          </div>
          <h1>
            {greetingInfo.greeting}, <span>Odyssey Tur.</span>
          </h1>
          <p>
            Acompanhe excursões programadas, ocupação de veículos e recebimentos em tempo
            real.
          </p>
        </div>

        <div className="welcome-actions dashboard-desktop-actions">
          <button
            type="button"
            onClick={onGoToExcursions}
            className="odyssey-btn-outline h-10 px-4 text-xs"
          >
            <Bus className="w-4 h-4 text-sky-400" />
            Gerenciar excursões
          </button>
          <button
            type="button"
            onClick={() => onNewExcursion()}
            className="odyssey-btn-primary h-10 px-4 text-xs"
          >
            <Plus className="w-4 h-4" />
            Nova excursão
          </button>
        </div>
      </section>

      {/* Mobile Quick Actions */}
      <div className="mobile-quick-actions">
        <button
          type="button"
          onClick={() => onNewExcursion()}
          className="odyssey-btn-primary h-11 px-3 text-xs"
        >
          <Plus className="w-4 h-4" />
          Nova excursão
        </button>
        <button
          type="button"
          onClick={onGoToExcursions}
          className="odyssey-btn-outline h-11 px-3 text-xs"
        >
          <Bus className="w-4 h-4 text-sky-400" />
          Excursões
        </button>
      </div>

      {/* Unified 6-Column Glass Metrics Strip */}
      <section className="metrics" aria-label="Indicadores principais">
        <div className="metric">
          <div className="metric-label">
            <span>Excursões</span>
            <Bus />
          </div>
          <div className="metric-value">{snapshot.totalExcursions}</div>
          <div className="metric-caption">
            {snapshot.upcomingCount} próximas · {snapshot.inProgressOrCompletedCount} em andamento/realizadas
          </div>
        </div>

        <div className="metric">
          <div className="metric-label">
            <span>Passageiros</span>
            <Users />
          </div>
          <div className="metric-value">{snapshot.confirmedPassengersTotal}</div>
          <div className="metric-caption">
            {upcomingMetrics.occupancyRate}% ocupação ·{' '}
            {snapshot.availableSeatsUpcomingTotal} livres
          </div>
        </div>

        <div className="metric">
          <div className="metric-label">
            <span>Vendas previstas</span>
            <Wallet />
          </div>
          <div className="metric-value money-value">
            {formatBRL(snapshot.contractedSalesTotalCents)}
          </div>
          <div className="metric-caption">Total contratado</div>
        </div>

        <div className="metric">
          <div className="metric-label">
            <span>Recebido</span>
            <CheckCircle2 />
          </div>
          <div className="metric-value money-value positive">
            {formatBRL(snapshot.receivedTotalCents)}
          </div>
          <div className="metric-caption">{receivedProgressPercent}% recebido</div>
        </div>

        <div className="metric">
          <div className="metric-label">
            <span>A receber</span>
            <Clock />
          </div>
          <div
            className={`metric-value money-value ${
              snapshot.pendingReceivablesTotalCents > 0 ? 'warning-text' : ''
            }`}
          >
            {formatBRL(snapshot.pendingReceivablesTotalCents)}
          </div>
          <div className="metric-caption">Saldo em aberto</div>
        </div>

        <div className="metric">
          <div className="metric-label">
            <span>Alertas</span>
            <AlertTriangle />
          </div>
          <div
            className={`metric-value ${
              snapshot.alerts.length > 0 ? 'warning-text' : 'positive'
            }`}
          >
            {snapshot.alerts.length}
          </div>
          <div className="metric-caption">
            {snapshot.alerts.length === 0
              ? 'Operação em dia'
              : 'Pendências operacionais'}
          </div>
        </div>
      </section>

      {/* Main Calendar + Upcoming Agenda Split */}
      <ExcursionCalendar
        items={snapshot.calendarExcursions}
        compact
        title="Calendário operacional"
        subtitle="Clique em uma excursão para abrir os detalhes ou em uma data para agendar"
        headerAction={
          <button
            type="button"
            onClick={onGoToExcursions}
            className="section-link"
          >
            Gerenciar todas
            <ArrowRight />
          </button>
        }
        rightAgendaSlot={upcomingAgendaSlot}
        onSelectExcursion={onOpenExcursion}
        onCreateForDate={(isoDate) => onNewExcursion(isoDate)}
      />

      {/* Lower Grid: Occupancy Table + Financial & Alerts */}
      <div className="lower-grid">
        {/* Left: Occupancy & Sales Table */}
        <section className="content-band">
          <div className="section-heading">
            <div>
              <h2>
                <Bus />
                Desempenho das próximas saídas
              </h2>
              <p>Ocupação de assentos e faturamento contratado por viagem</p>
            </div>
            <button
              type="button"
              onClick={onGoToExcursions}
              className="section-link"
            >
              Ver todas
              <ArrowRight />
            </button>
          </div>

          {snapshot.upcomingExcursions.length === 0 ? (
            <div className="empty-state">
              <Bus className="w-9 h-9" />
              <h3>Nenhuma próxima excursão agendada</h3>
              <p>
                Cadastre uma excursão para acompanhar ocupação do veículo, lista de
                passageiros e recebimentos.
              </p>
              <button
                type="button"
                onClick={() => onNewExcursion()}
                className="odyssey-btn-primary h-9 px-4 text-xs"
              >
                <Plus className="w-4 h-4" />
                Nova excursão
              </button>
            </div>
          ) : (
            <>
              <table className="occupancy-table">
                <thead>
                  <tr>
                    <th>Excursão / Destino</th>
                    <th>Saída</th>
                    <th>Ocupação</th>
                    <th>Contratado / Rec.</th>
                    <th>Situação</th>
                  </tr>
                </thead>
                <tbody>
                  {snapshot.upcomingExcursions.slice(0, 6).map((item) => {
                    const ex = item.excursion;
                    const cap = item.occupancy.operationalCapacity;
                    const allocated = Math.min(
                      cap,
                      item.occupancy.confirmedSeatsCount +
                        item.occupancy.pendingSeatsCount +
                        item.closing.activeDirectPassengersCount
                    );
                    const available = Math.max(0, cap - allocated);
                    const occPct =
                      cap > 0 ? Math.min(100, Math.round((allocated / cap) * 100)) : 0;
                    const destinationLabel =
                      ex.primaryDestination?.displayName || 'Destino a definir';
                    const totalContracted =
                      item.financial.contractedRevenueCents +
                      item.closing.consolidatedRevenueCents;
                    const totalReceived =
                      item.financial.receivedCents + item.closing.cashReceivedCents;

                    return (
                      <tr
                        key={ex.id}
                        onClick={() => onOpenExcursion(ex.id)}
                        className="cursor-pointer"
                      >
                        <td>
                          {ex.name}
                          <small className="inline-flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-sky-400 inline mr-1" />
                            {destinationLabel}
                          </small>
                        </td>
                        <td className="whitespace-nowrap">
                          {formatDateBR(ex.departureDate)} · {ex.departureTime}
                        </td>
                        <td>
                          <div className="occupancy-cell">
                            <progress
                              max={100}
                              value={occPct}
                              className={
                                occPct >= 80
                                  ? 'progress-confirmed'
                                  : occPct < 35
                                    ? 'progress-attention'
                                    : ''
                              }
                            />
                            <strong>{occPct}%</strong>
                          </div>
                          <span className="text-[10.5px] text-slate-400">
                            {allocated}/{cap} · {available} livres
                          </span>
                        </td>
                        <td>
                          <span className="block font-medium text-white">
                            {formatBRL(totalContracted)}
                          </span>
                          <span className="text-[10.5px] text-emerald-400">
                            Rec. {formatBRL(totalReceived)}
                          </span>
                        </td>
                        <td>
                          <ExcursionLifecycleBadge status={item.lifecycleStatus} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div className="occupancy-mobile-list">
                {snapshot.upcomingExcursions.slice(0, 6).map((item) => {
                  const ex = item.excursion;
                  const cap = item.occupancy.operationalCapacity;
                  const allocated = Math.min(
                    cap,
                    item.occupancy.confirmedSeatsCount +
                      item.occupancy.pendingSeatsCount +
                      item.closing.activeDirectPassengersCount
                  );
                  const occPct =
                    cap > 0 ? Math.min(100, Math.round((allocated / cap) * 100)) : 0;
                  const totalContracted =
                    item.financial.contractedRevenueCents +
                    item.closing.consolidatedRevenueCents;
                  const totalReceived =
                    item.financial.receivedCents + item.closing.cashReceivedCents;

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
                          <span className="text-xs text-slate-400">
                            Saída {formatDateBR(ex.departureDate)} · {ex.departureTime}
                          </span>
                        </div>
                        <ExcursionLifecycleBadge status={item.lifecycleStatus} />
                      </div>
                      <div className="occupancy-cell">
                        <progress max={100} value={occPct} />
                        <strong>{occPct}%</strong>
                      </div>
                      <div className="flex items-center justify-between text-xs text-slate-300">
                        <span>
                          {allocated}/{cap} assentos
                        </span>
                        <span className="font-mono text-emerald-400">
                          {formatBRL(totalReceived)} / {formatBRL(totalContracted)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </section>

        {/* Right: Financial Summary + Operational Alerts */}
        <div className="space-y-6">
          <section className="content-band">
            <div className="section-heading">
              <div>
                <h2>
                  <Wallet />
                  Resumo financeiro
                </h2>
                <p>Consolidado das excursões cadastradas</p>
              </div>
            </div>

            <div className="mt-4">
              <div className="h-2.5 w-full bg-white/10 rounded-full overflow-hidden flex">
                {snapshot.contractedSalesTotalCents > 0 && (
                  <>
                    <div
                      className="h-full bg-emerald-400 transition-all duration-300"
                      style={{ width: `${receivedProgressPercent}%` }}
                      title={`Recebido: ${receivedProgressPercent}%`}
                    />
                    <div
                      className="h-full bg-amber-400 transition-all duration-300"
                      style={{ width: `${pendingProgressPercent}%` }}
                      title={`Pendente: ${pendingProgressPercent}%`}
                    />
                  </>
                )}
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  Recebido ({receivedProgressPercent}%)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-amber-400" />
                  Pendente (
                  {snapshot.contractedSalesTotalCents > 0 ? pendingProgressPercent : 0}%)
                </span>
              </div>
            </div>

            <div className="mt-4 pt-3.5 border-t border-white/10 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Valor contratado</span>
                <span className="font-mono font-semibold tabular-nums text-white">
                  {formatBRL(snapshot.contractedSalesTotalCents)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Recebido líquido</span>
                <span className="font-mono font-semibold tabular-nums text-emerald-400">
                  {formatBRL(snapshot.receivedTotalCents)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Saldo a receber</span>
                <span className="font-mono font-semibold tabular-nums text-amber-400">
                  {formatBRL(snapshot.pendingReceivablesTotalCents)}
                </span>
              </div>
              {snapshot.pendingRefundsTotalCents > 0 && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Devoluções pendentes</span>
                  <span className="font-mono font-semibold tabular-nums text-red-400">
                    {formatBRL(snapshot.pendingRefundsTotalCents)}
                  </span>
                </div>
              )}
            </div>

            <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between text-[11px] text-slate-400">
              <span>Canceladas preservadas: {snapshot.cancelledCount}</span>
              <button
                type="button"
                onClick={onGoToExcursions}
                className="section-link p-0"
              >
                Abrir excursões
              </button>
            </div>
          </section>

          <section className="content-band">
            <div className="section-heading">
              <div>
                <h2>
                  <AlertTriangle />
                  Alertas operacionais
                </h2>
                <p>Pendências detectadas nas viagens ativas</p>
              </div>
              <span className="count-pill">{snapshot.alerts.length}</span>
            </div>

            {snapshot.alerts.length === 0 ? (
              <div className="py-7 text-center">
                <CheckCircle2 className="w-7 h-7 text-emerald-400/80 mx-auto" />
                <p className="mt-2.5 text-sm font-medium text-white">
                  Operação em dia
                </p>
                <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                  Quando houver saídas próximas, poucas vagas ou saldos pendentes, os
                  alertas aparecerão aqui.
                </p>
              </div>
            ) : (
              <div className="mt-3 divide-y divide-white/10 max-h-[380px] overflow-y-auto">
                {snapshot.alerts.map((alert) => (
                  <button
                    key={alert.id}
                    type="button"
                    onClick={() => onOpenExcursion(alert.excursionId)}
                    className="w-full text-left py-3 px-2 rounded-lg hover:bg-white/[0.04] transition-colors flex items-start gap-3 group"
                  >
                    <div
                      className={`p-1.5 rounded-lg shrink-0 mt-0.5 border ${
                        alert.severity === 'danger'
                          ? 'bg-red-500/15 text-red-400 border-red-400/25'
                          : alert.severity === 'warning'
                            ? 'bg-amber-500/15 text-amber-400 border-amber-400/25'
                            : 'bg-sky-500/15 text-sky-400 border-sky-400/25'
                      }`}
                    >
                      {alert.severity === 'danger' ? (
                        <AlertTriangle className="w-3.5 h-3.5" />
                      ) : alert.severity === 'warning' ? (
                        <Clock className="w-3.5 h-3.5" />
                      ) : (
                        <Info className="w-3.5 h-3.5" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-white group-hover:text-sky-300 truncate">
                        {alert.excursionName}
                      </p>
                      <p className="text-xs font-medium text-slate-300 mt-0.5">
                        {alert.title}
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                        {alert.description}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Quick Actions & Footer */}
      <div className="quick-actions">
        <span>Ações rápidas:</span>
        <button
          type="button"
          onClick={() => onNewExcursion()}
          className="odyssey-btn-primary h-8 px-3 text-xs"
        >
          <Plus className="w-3.5 h-3.5" />
          Nova excursão
        </button>
        <button
          type="button"
          onClick={onGoToExcursions}
          className="odyssey-btn-outline h-8 px-3 text-xs"
        >
          <Bus className="w-3.5 h-3.5 text-sky-400" />
          Lista de excursões
        </button>
      </div>

      <footer className="page-footer">
        <span>Odyssey Tur — Sistema de Gestão de Excursões</span>
        <span>Armazenamento local neste navegador (use Backup .json)</span>
      </footer>
    </div>
  );
};
