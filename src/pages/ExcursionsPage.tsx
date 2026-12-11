import React, { useEffect, useMemo, useState } from 'react';
import { Bus, Calendar as CalendarIcon, List, Plus, Search } from 'lucide-react';
import {
  defaultExcursionService,
  ExcursionOverviewItem,
} from '../services/excursionService';
import { ExcursionModality } from '../types/domain';
import { formatDateBR } from '../domain/dates';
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
  const [viewMode, setViewMode] = useState<'lista' | 'calendario'>('lista');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ativas');
  const [modalityFilter, setModalityFilter] = useState<'todas' | ExcursionModality>('todas');
  const [destinationFilter, setDestinationFilter] = useState('');
  const [periodStart, setPeriodStart] = useState('');
  const [periodEnd, setPeriodEnd] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    defaultExcursionService.listOverviews().then((data) => {
      if (active) {
        setItems(data);
        setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, [refreshToken]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const destQ = destinationFilter.trim().toLowerCase();

    return items.filter((item) => {
      const st = item.computedStatus;

      // Regra: nunca misturar excursoes canceladas com excursoes ativas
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
        const hay = `${item.excursion.name} ${destName} ${item.excursion.transport.supplier}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [items, search, statusFilter, modalityFilter, destinationFilter, periodStart, periodEnd]);

  return (
    <div className="space-y-5">
      {/* Barra de controles, pesquisa e alternancia Lista / Calendario */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-1 flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Pesquisar por nome, destino ou transporte..."
                className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B3B60]/25 focus:border-[#0B3B60]"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
              <button
                type="button"
                onClick={() => setViewMode('lista')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
                  viewMode === 'lista'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                Lista
              </button>
              <button
                type="button"
                onClick={() => setViewMode('calendario')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
                  viewMode === 'calendario'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <CalendarIcon className="w-3.5 h-3.5" />
                Calendário
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNewExcursion()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#0B3B60] hover:bg-[#082F4F] text-white text-xs md:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Nova excursão
          </button>
        </div>

        {/* Filtros completos */}
        <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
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
                onClick={() => setStatusFilter(key)}
                className={`px-2.5 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
                  statusFilter === key
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <select
            value={modalityFilter}
            onChange={(e) =>
              setModalityFilter(e.target.value as 'todas' | ExcursionModality)
            }
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-700"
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
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs w-36"
          />

          <div className="flex items-center gap-1.5 text-xs text-slate-600">
            <span>Período:</span>
            <input
              type="date"
              value={periodStart}
              onChange={(e) => setPeriodStart(e.target.value)}
              className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-mono"
              aria-label="Início do período"
            />
            <span>até</span>
            <input
              type="date"
              value={periodEnd}
              onChange={(e) => setPeriodEnd(e.target.value)}
              className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-mono"
              aria-label="Fim do período"
            />
          </div>
        </div>
      </div>

      {/* Conteudo Lista ou Calendario */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
          Carregando excursões...
        </div>
      ) : viewMode === 'calendario' ? (
        <ExcursionCalendar
          items={filteredItems}
          onSelectExcursion={onOpenExcursion}
          onCreateForDate={(isoDate) => onNewExcursion(isoDate)}
        />
      ) : filteredItems.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <Bus className="w-9 h-9 text-slate-300 mx-auto" />
          <p className="mt-3 text-sm font-medium text-slate-900">
            Nenhuma excursão encontrada
          </p>
          <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
            {items.length === 0
              ? 'Você ainda não cadastrou excursões. Clique em "Nova excursão" para iniciar.'
              : 'Ajuste os filtros ou termos de pesquisa para visualizar outros registros.'}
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
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Excursão / Destino</th>
                  <th className="py-3 px-4">Saída</th>
                  <th className="py-3 px-4">Retorno</th>
                  <th className="py-3 px-4">Modalidade</th>
                  <th className="py-3 px-4">Transporte</th>
                  <th className="py-3 px-4 text-right">Capacidade</th>
                  <th className="py-3 px-4 text-right">Confirmados</th>
                  <th className="py-3 px-4 text-right">Vagas</th>
                  <th className="py-3 px-4">Situação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredItems.map((item) => {
                  const ex = item.excursion;
                  return (
                    <tr
                      key={ex.id}
                      onClick={() => onOpenExcursion(ex.id)}
                      className="hover:bg-[#F2F7FB] cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900">{ex.name}</p>
                        <p className="text-xs text-slate-500 truncate max-w-[260px]">
                          {ex.primaryDestination?.displayName || 'Destino não definido'}
                        </p>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                        {formatDateBR(ex.departureDate)} · {ex.departureTime}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                        {formatDateBR(ex.returnDate)} · {ex.returnTime}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                        {ex.modality === 'pernoite'
                          ? `Pernoite (${ex.nightsCount} ${
                              ex.nightsCount === 1 ? 'noite' : 'noites'
                            })`
                          : 'Bate e volta'}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700">
                        <span>{TRANSPORT_LABELS[ex.transport.type] || 'Transporte'}</span>
                        {ex.transport.supplier && (
                          <span className="text-slate-400"> · {ex.transport.supplier}</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                        {item.occupancy.operationalCapacity}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums font-medium text-[#0B3B60]">
                        {item.occupancy.confirmedPassengersCount}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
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
        </div>
      )}
    </div>
  );
};
