import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Bus,
  Calendar as CalendarIcon,
  LayoutGrid,
  List,
  MapPin,
  Plus,
  RotateCcw,
  Search,
  Users,
} from 'lucide-react';
import {
  defaultExcursionService,
  ExcursionOverviewItem,
} from '../services/excursionService';
import { ExcursionModality } from '../types/domain';
import { formatDateBR } from '../domain/dates';
import { formatBRL } from '../domain/money';
import { ExcursionStatusLabel } from '../components/ui/Feedback';
import { ExcursionCalendar } from '../components/calendar/ExcursionCalendar';

interface ExcursionsPageProps {
  refreshToken: number;
  onOpenExcursion: (excursionId: string) => void;
  onNewExcursion: (prefilledDate?: string) => void;
}

type StatusFilter =
  | 'ativas'
  | 'proximas'
  | 'em_andamento'
  | 'realizadas'
  | 'rascunhos'
  | 'canceladas';

const TRANSPORT_LABELS: Record<string, string> = {
  onibus: 'Ônibus',
  micro_onibus: 'Micro-ônibus',
  van: 'Van',
  outro: 'Outro',
};

export const ExcursionsPage: React.FC<ExcursionsPageProps> = ({
  refreshToken,
  onOpenExcursion,
  onNewExcursion,
}) => {
  const [items, setItems] = useState<ExcursionOverviewItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'cartoes' | 'tabela' | 'calendario'>(
    'cartoes'
  );

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ativas');
  const [modalityFilter, setModalityFilter] = useState<'todas' | ExcursionModality>(
    'todas'
  );
  const [destinationFilter, setDestinationFilter] = useState('');
  const [periodStart, setPeriodStart] = useState('');
  const [periodEnd, setPeriodEnd] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    defaultExcursionService
      .listOverviews()
      .then((data) => {
        if (active) {
          setItems(data);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          setItems([]);
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [refreshToken]);

  const statusCounts = useMemo(() => {
    const counts: Record<StatusFilter, number> = {
      ativas: 0,
      proximas: 0,
      em_andamento: 0,
      realizadas: 0,
      rascunhos: 0,
      canceladas: 0,
    };
    for (const item of items) {
      const st = item.computedStatus;
      if (st !== 'cancelada') counts.ativas++;
      if (st === 'proxima') counts.proximas++;
      else if (st === 'em_andamento') counts.em_andamento++;
      else if (st === 'realizada') counts.realizadas++;
      else if (st === 'rascunho') counts.rascunhos++;
      else if (st === 'cancelada') counts.canceladas++;
    }
    return counts;
  }, [items]);

  const hasSecondaryFilters = Boolean(
    search.trim() ||
      modalityFilter !== 'todas' ||
      destinationFilter.trim() ||
      periodStart ||
      periodEnd
  );

  const clearSecondaryFilters = () => {
    setSearch('');
    setModalityFilter('todas');
    setDestinationFilter('');
    setPeriodStart('');
    setPeriodEnd('');
  };

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const destQ = destinationFilter.trim().toLowerCase();

    return items.filter((item) => {
      const st = item.computedStatus;

      if (statusFilter === 'ativas') {
        if (st === 'cancelada') return false;
      } else if (statusFilter === 'proximas') {
        if (st !== 'proxima') return false;
      } else if (statusFilter === 'em_andamento') {
        if (st !== 'em_andamento') return false;
      } else if (statusFilter === 'realizadas') {
        if (st !== 'realizada') return false;
      } else if (statusFilter === 'rascunhos') {
        if (st !== 'rascunho') return false;
      } else if (statusFilter === 'canceladas') {
        if (st !== 'cancelada') return false;
      }

      if (modalityFilter !== 'todas' && item.excursion.modality !== modalityFilter) {
        return false;
      }

      if (periodStart && item.excursion.returnDate < periodStart) return false;
      if (periodEnd && item.excursion.departureDate > periodEnd) return false;

      const destName = (
        item.excursion.primaryDestination?.displayName || ''
      ).toLowerCase();

      if (destQ && !destName.includes(destQ)) return false;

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
    destinationFilter,
    periodStart,
    periodEnd,
  ]);

  return (
    <div className="space-y-5">
      {/* Barra de Busca, Visualização e Filtros */}
      <section className="content-band space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-1 flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[230px] max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Pesquisar excursão, destino ou viação..."
                className="odyssey-input pl-10"
              />
            </div>

            <div className="view-tabs" role="group" aria-label="Formato de exibição">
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
            className="odyssey-btn-primary h-9 px-4 text-xs shrink-0"
          >
            <Plus className="w-4 h-4" />
            Nova excursão
          </button>
        </div>

        {/* Status Segmented Tabs + Filtros Secundários */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pt-3 border-t border-white/10">
          <div className="view-tabs flex-wrap" role="tablist" aria-label="Situação">
            {(
              [
                ['ativas', 'Ativas'],
                ['proximas', 'Próximas'],
                ['em_andamento', 'Em andamento'],
                ['realizadas', 'Realizadas'],
                ['rascunhos', 'Rascunhos'],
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

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={modalityFilter}
              onChange={(e) =>
                setModalityFilter(e.target.value as 'todas' | ExcursionModality)
              }
              className="odyssey-select w-auto min-w-[155px]"
              aria-label="Filtrar por modalidade"
            >
              <option value="todas">Todas modalidades</option>
              <option value="bate_e_volta">Bate e volta</option>
              <option value="pernoite">Com pernoite</option>
            </select>

            <input
              type="text"
              value={destinationFilter}
              onChange={(e) => setDestinationFilter(e.target.value)}
              placeholder="Filtrar destino..."
              className="odyssey-input w-36"
            />

            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <span>De</span>
              <input
                type="date"
                value={periodStart}
                onChange={(e) => setPeriodStart(e.target.value)}
                className="odyssey-input w-auto font-mono px-2.5"
                aria-label="Início do período"
              />
              <span>até</span>
              <input
                type="date"
                value={periodEnd}
                onChange={(e) => setPeriodEnd(e.target.value)}
                className="odyssey-input w-auto font-mono px-2.5"
                aria-label="Fim do período"
              />
            </div>

            {hasSecondaryFilters && (
              <button
                type="button"
                onClick={clearSecondaryFilters}
                className="odyssey-btn-outline h-9 px-3 text-xs"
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
                : 'Ajuste os filtros de período, modalidade ou situação para visualizar outras viagens.'}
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
            const cap = item.occupancy.operationalCapacity;
            const allocated =
              item.occupancy.confirmedSeatsCount + item.occupancy.pendingSeatsCount;
            const occPct =
              cap > 0 ? Math.min(100, Math.round((allocated / cap) * 100)) : 0;

            return (
              <article
                key={ex.id}
                onClick={() => onOpenExcursion(ex.id)}
                className="glass-panel rounded-2xl p-5 cursor-pointer flex flex-col justify-between gap-4 group"
              >
                {/* Topo: Título + Situação + Destino */}
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-display text-base font-semibold text-white group-hover:text-sky-300 transition-colors line-clamp-1">
                      {ex.name}
                    </h3>
                    <ExcursionStatusLabel status={item.computedStatus} />
                  </div>

                  <p className="text-xs text-slate-400 flex items-center gap-1.5 truncate">
                    <MapPin className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    <span className="truncate">
                      {ex.primaryDestination?.displayName || 'Destino não definido'}
                    </span>
                  </p>
                </div>

                {/* Bloco de Datas e Transporte */}
                <div className="grid grid-cols-2 gap-3 py-3 border-y border-white/10 text-xs">
                  <div>
                    <span className="text-[11px] text-slate-400 block">Saída</span>
                    <span className="font-mono font-medium text-slate-100 tabular-nums">
                      {formatDateBR(ex.departureDate)} · {ex.departureTime}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-400 block">Retorno</span>
                    <span className="font-mono font-medium text-slate-100 tabular-nums">
                      {formatDateBR(ex.returnDate)} · {ex.returnTime}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-400 block">Modalidade</span>
                    <span className="font-medium text-slate-200">
                      {ex.modality === 'pernoite'
                        ? `Pernoite (${ex.nightsCount} ${
                            ex.nightsCount === 1 ? 'noite' : 'noites'
                          })`
                        : 'Bate e volta'}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] text-slate-400 block">Transporte</span>
                    <span className="font-medium text-slate-200 truncate block">
                      {TRANSPORT_LABELS[ex.transport.type] || 'Veículo'}
                      {ex.transport.supplier ? ` · ${ex.transport.supplier}` : ''}
                    </span>
                  </div>
                </div>

                {/* Ocupação e Financeiro */}
                <div className="space-y-3">
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="inline-flex items-center gap-1 text-slate-400">
                        <Users className="w-3.5 h-3.5 text-sky-400" />
                        Ocupação ({occPct}%)
                      </span>
                      <span className="font-mono font-semibold text-white tabular-nums">
                        {allocated} / {cap} assentos
                      </span>
                    </div>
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
                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                      <span>{item.occupancy.availableSeatsCount} vagas disponíveis</span>
                      {item.occupancy.waitlistCount > 0 && (
                        <span className="text-sky-300">
                          Espera: {item.occupancy.waitlistCount}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-white/10 flex items-center justify-between text-xs">
                    <div className="tabular-nums">
                      <span className="text-slate-400">Vendas: </span>
                      <span className="font-mono font-semibold text-white">
                        {formatBRL(item.financial.contractedRevenueCents)}
                      </span>
                      <span className="text-slate-500 mx-1">·</span>
                      <span className="font-mono text-emerald-400">
                        Rec. {formatBRL(item.financial.receivedCents)}
                      </span>
                    </div>

                    <span className="inline-flex items-center gap-0.5 font-medium text-sky-400 group-hover:translate-x-0.5 transition-transform whitespace-nowrap">
                      Gerenciar
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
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
              <p>{filteredItems.length} excursões neste filtro</p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="occupancy-table">
              <thead>
                <tr>
                  <th>Excursão / Destino</th>
                  <th>Saída</th>
                  <th>Retorno</th>
                  <th>Modalidade</th>
                  <th>Transporte</th>
                  <th>Ocupação</th>
                  <th className="text-right">Contratado</th>
                  <th>Situação</th>
                </tr>
              </thead>
              <tbody>
                {filteredItems.map((item) => {
                  const ex = item.excursion;
                  const cap = item.occupancy.operationalCapacity;
                  const allocated =
                    item.occupancy.confirmedSeatsCount + item.occupancy.pendingSeatsCount;
                  const occPct =
                    cap > 0 ? Math.min(100, Math.round((allocated / cap) * 100)) : 0;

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
                      <td className="font-mono whitespace-nowrap">
                        {formatDateBR(ex.departureDate)} · {ex.departureTime}
                      </td>
                      <td className="font-mono whitespace-nowrap">
                        {formatDateBR(ex.returnDate)} · {ex.returnTime}
                      </td>
                      <td className="whitespace-nowrap">
                        {ex.modality === 'pernoite'
                          ? `Pernoite (${ex.nightsCount} ${
                              ex.nightsCount === 1 ? 'noite' : 'noites'
                            })`
                          : 'Bate e volta'}
                      </td>
                      <td>
                        <span>{TRANSPORT_LABELS[ex.transport.type] || 'Transporte'}</span>
                        {ex.transport.supplier && (
                          <span className="text-slate-400">
                            {' '}
                            · {ex.transport.supplier}
                          </span>
                        )}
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
                          {allocated}/{cap} · {item.occupancy.availableSeatsCount} livres
                        </span>
                      </td>
                      <td className="text-right font-mono font-medium text-white whitespace-nowrap">
                        {formatBRL(item.financial.contractedRevenueCents)}
                      </td>
                      <td>
                        <ExcursionStatusLabel status={item.computedStatus} />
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
              const cap = item.occupancy.operationalCapacity;
              const allocated =
                item.occupancy.confirmedSeatsCount + item.occupancy.pendingSeatsCount;
              const occPct =
                cap > 0 ? Math.min(100, Math.round((allocated / cap) * 100)) : 0;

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
                        {formatDateBR(ex.departureDate)} · {ex.departureTime}
                      </span>
                    </div>
                    <ExcursionStatusLabel status={item.computedStatus} />
                  </div>
                  <div className="occupancy-cell">
                    <progress max={100} value={occPct} />
                    <strong>{occPct}%</strong>
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-300">
                    <span>
                      {allocated}/{cap} assentos
                    </span>
                    <span className="font-mono text-white">
                      {formatBRL(item.financial.contractedRevenueCents)}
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
