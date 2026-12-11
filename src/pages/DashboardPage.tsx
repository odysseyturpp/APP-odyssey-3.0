import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bus,
  Calendar,
  CheckCircle2,
  Clock,
  Info,
  Plus,
} from 'lucide-react';
import { DashboardSnapshot, defaultExcursionService } from '../services/excursionService';
import { formatBRL } from '../domain/money';
import { formatDateBR } from '../domain/dates';
import { ExcursionStatusLabel } from '../components/ui/Feedback';
import { ExcursionCalendar } from '../components/calendar/ExcursionCalendar';

interface DashboardPageProps {
  refreshToken: number;
  onOpenExcursion: (excursionId: string) => void;
  onNewExcursion: (prefilledDate?: string) => void;
  onGoToExcursions: () => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  refreshToken,
  onOpenExcursion,
  onNewExcursion,
  onGoToExcursions,
}) => {
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    defaultExcursionService.getDashboardSnapshot().then((data) => {
      if (active) {
        setSnapshot(data);
        setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, [refreshToken]);

  if (loading || !snapshot) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 h-80 bg-white border border-slate-200 rounded-xl" />
          <div className="h-80 bg-white border border-slate-200 rounded-xl" />
        </div>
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

  return (
    <div className="space-y-6">
      {/* A. Resumo de Indicadores Operacionais */}
      <section aria-label="Resumo operacional">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs font-medium text-slate-500">Excursões cadastradas</p>
            <p className="mt-1.5 font-display text-2xl font-bold text-[#0B1F33] tabular-nums">
              {snapshot.totalExcursions}
            </p>
            <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
              {snapshot.upcomingCount} próximas · {snapshot.inProgressOrCompletedCount} em andamento/realizadas
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs font-medium text-slate-500">Passageiros confirmados</p>
            <p className="mt-1.5 font-display text-2xl font-bold text-[#0B1F33] tabular-nums">
              {snapshot.confirmedPassengersTotal}
            </p>
            <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
              {snapshot.availableSeatsUpcomingTotal} vagas disponíveis nas próximas
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs font-medium text-slate-500">Total previsto de vendas</p>
            <p className="mt-1.5 font-display text-2xl font-bold text-[#0B3B60] tabular-nums">
              {formatBRL(snapshot.contractedSalesTotalCents)}
            </p>
            <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
              Total recebido: {formatBRL(snapshot.receivedTotalCents)}
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs font-medium text-slate-500">Pendente de recebimento</p>
            <p className="mt-1.5 font-display text-2xl font-bold text-amber-700 tabular-nums">
              {formatBRL(snapshot.pendingReceivablesTotalCents)}
            </p>
            <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
              {receivedProgressPercent}% do valor contratado recebido
            </p>
          </div>
        </div>
      </section>

      {/* B. Proximas Excursoes + D. Resumo Financeiro + E. Alertas Operacionais */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Coluna Esquerda: Proximas Excursoes e Calendario Resumido */}
        <div className="lg:col-span-2 space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Próximas excursões
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Viagens ativas agendadas por ordem de saída
                </p>
              </div>
              <button
                type="button"
                onClick={onGoToExcursions}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#0B3B60] hover:underline whitespace-nowrap"
              >
                Ver todas
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {snapshot.upcomingExcursions.length === 0 ? (
              <div className="p-8 text-center">
                <Bus className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="mt-3 text-sm font-medium text-slate-800">
                  Nenhuma próxima excursão agendada
                </p>
                <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
                  Cadastre uma excursão ativa para acompanhar passageiros, vagas e indicadores financeiros aqui.
                </p>
                <button
                  type="button"
                  onClick={() => onNewExcursion()}
                  className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B3B60] hover:bg-[#082F4F] text-white text-xs font-medium rounded-lg transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  Nova excursão
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th className="py-2.5 px-4">Excursão / Destino</th>
                      <th className="py-2.5 px-4">Saída</th>
                      <th className="py-2.5 px-4 text-right">Confirmados</th>
                      <th className="py-2.5 px-4 text-right">Vagas</th>
                      <th className="py-2.5 px-4">Situação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {snapshot.upcomingExcursions.slice(0, 6).map((item) => {
                      const destinationLabel =
                        item.excursion.primaryDestination?.displayName || 'Destino não informado';
                      return (
                        <tr
                          key={item.excursion.id}
                          onClick={() => onOpenExcursion(item.excursion.id)}
                          className="hover:bg-[#F2F7FB] cursor-pointer transition-colors"
                        >
                          <td className="py-3 px-4">
                            <p className="font-medium text-slate-900">
                              {item.excursion.name}
                            </p>
                            <p className="text-xs text-slate-500 truncate max-w-[260px]">
                              {destinationLabel}
                            </p>
                          </td>
                          <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                            {formatDateBR(item.excursion.departureDate)} · {item.excursion.departureTime}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800">
                            {item.occupancy.confirmedPassengersCount}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800">
                            {item.occupancy.availableSeatsCount}
                          </td>
                          <td className="py-3 px-4">
                            <ExcursionStatusLabel status={item.computedStatus} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* C. Calendario Resumido */}
          <section aria-label="Calendário resumido">
            <div className="mb-2.5 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#0B3B60]" />
                Calendário resumido
              </h2>
              <span className="text-xs text-slate-500">
                Clique em uma viagem para abrir
              </span>
            </div>
            <ExcursionCalendar
              items={snapshot.calendarExcursions}
              compact
              onSelectExcursion={onOpenExcursion}
              onCreateForDate={(isoDate) => onNewExcursion(isoDate)}
            />
          </section>
        </div>

        {/* Coluna Direita: Resumo Financeiro e Alertas Operacionais */}
        <div className="space-y-6">
          {/* D. Resumo Financeiro das Excursoes */}
          <section className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Resumo financeiro das excursões
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Consolidado de reservas ativas cadastradas
            </p>

            <div className="mt-4 space-y-3 text-sm">
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-600">Valor contratado</span>
                <span className="font-mono font-semibold tabular-nums text-slate-900">
                  {formatBRL(snapshot.contractedSalesTotalCents)}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-600">Valor recebido</span>
                <span className="font-mono font-semibold tabular-nums text-emerald-700">
                  {formatBRL(snapshot.receivedTotalCents)}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5">
                <span className="text-slate-600">Valor pendente</span>
                <span className="font-mono font-semibold tabular-nums text-amber-700">
                  {formatBRL(snapshot.pendingReceivablesTotalCents)}
                </span>
              </div>
            </div>

            <div className="mt-4">
              <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5">
                <span>Progresso de recebimento</span>
                <span className="font-mono tabular-nums font-medium text-slate-700">
                  {receivedProgressPercent}%
                </span>
              </div>
              <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#0B3B60] transition-all duration-300"
                  style={{ width: `${receivedProgressPercent}%` }}
                />
              </div>
            </div>
          </section>

          {/* E. Alertas Operacionais */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Alertas operacionais
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Ações recomendadas com base nos registros
                </p>
              </div>
              <span className="font-mono text-xs tabular-nums text-slate-500">
                {snapshot.alerts.length}
              </span>
            </div>

            {snapshot.alerts.length === 0 ? (
              <div className="p-6 text-center">
                <CheckCircle2 className="w-7 h-7 text-emerald-600/70 mx-auto" />
                <p className="mt-2 text-sm font-medium text-slate-800">
                  Nenhum alerta pendente
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Quando houver saídas próximas, poucas vagas ou saldos pendentes, eles aparecerão aqui.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
                {snapshot.alerts.map((alert) => (
                  <button
                    key={alert.id}
                    type="button"
                    onClick={() => onOpenExcursion(alert.excursionId)}
                    className="w-full text-left px-4 py-3 hover:bg-[#F2F7FB] transition-colors flex items-start gap-3"
                  >
                    {alert.severity === 'danger' ? (
                      <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    ) : alert.severity === 'warning' ? (
                      <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    ) : (
                      <Info className="w-4 h-4 text-[#0F4C81] shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {alert.excursionName}
                      </p>
                      <p className="text-xs font-medium text-slate-700 mt-0.5">
                        {alert.title}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">{alert.description}</p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
