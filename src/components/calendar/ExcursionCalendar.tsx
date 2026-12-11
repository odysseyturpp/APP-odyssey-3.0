import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { ExcursionOverviewItem } from '../../services/excursionService';
import { excursionSpansDate, getMonthGridDays } from '../../domain/dates';

interface ExcursionCalendarProps {
  items: ExcursionOverviewItem[];
  compact?: boolean;
  onSelectExcursion: (excursionId: string) => void;
  onCreateForDate?: (isoDate: string) => void;
}

const MONTH_NAMES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export const ExcursionCalendar: React.FC<ExcursionCalendarProps> = ({
  items,
  compact = false,
  onSelectExcursion,
  onCreateForDate,
}) => {
  const initialDate = useMemo(() => {
    const firstUpcoming = items.find((i) => i.computedStatus === 'proxima');
    if (firstUpcoming?.excursion.departureDate) {
      const [y, m] = firstUpcoming.excursion.departureDate.split('-').map(Number);
      if (y && m) return { year: y, month: m - 1 };
    }
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }, [items]);

  const [year, setYear] = useState(initialDate.year);
  const [month, setMonth] = useState(initialDate.month);

  const days = useMemo(() => getMonthGridDays(year, month), [year, month]);

  const goPrevMonth = () => {
    if (month === 0) {
      setYear((y) => y - 1);
      setMonth(11);
    } else {
      setMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (month === 11) {
      setYear((y) => y + 1);
      setMonth(0);
    } else {
      setMonth((m) => m + 1);
    }
  };

  const goToday = () => {
    const now = new Date();
    setYear(now.getFullYear());
    setMonth(now.getMonth());
  };

  const statusClasses = (status: ExcursionOverviewItem['computedStatus']) => {
    switch (status) {
      case 'proxima':
        return 'bg-[#0B3B60] text-white hover:bg-[#082F4F]';
      case 'em_andamento':
        return 'bg-emerald-700 text-white hover:bg-emerald-800';
      case 'realizada':
        return 'bg-slate-200 text-slate-700 hover:bg-slate-300';
      case 'cancelada':
        return 'bg-red-100 text-red-800 line-through hover:bg-red-200';
      case 'rascunho':
      default:
        return 'bg-amber-100 text-amber-900 hover:bg-amber-200';
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
        <div className="flex items-center gap-2">
          <h3 className="font-display text-sm md:text-base font-semibold text-slate-900">
            {MONTH_NAMES[month]} {year}
          </h3>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={goToday}
            className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap"
          >
            Hoje
          </button>
          <button
            type="button"
            onClick={goPrevMonth}
            className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50"
            aria-label="Mês anterior"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={goNextMonth}
            className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50"
            aria-label="Próximo mês"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50/70">
        {WEEKDAYS.map((day) => (
          <div
            key={day}
            className="py-2 text-center text-xs font-medium text-slate-500"
          >
            {day}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
        {days.map((cell) => {
          const dayExcursions = items.filter((item) =>
            excursionSpansDate(item.excursion, cell.isoDate)
          );

          return (
            <div
              key={cell.isoDate}
              className={`${
                compact ? 'min-h-[72px] p-1.5' : 'min-h-[104px] p-2'
              } group relative flex flex-col gap-1 transition-colors ${
                cell.inCurrentMonth ? 'bg-white' : 'bg-slate-50/60 text-slate-400'
              }`}
            >
              <div className="flex items-center justify-between">
                <span
                  className={`text-xs font-mono tabular-nums inline-flex items-center justify-center w-6 h-6 rounded-md ${
                    cell.isToday
                      ? 'bg-[#0B3B60] text-white font-semibold'
                      : cell.inCurrentMonth
                        ? 'text-slate-700 font-medium'
                        : 'text-slate-400'
                  }`}
                >
                  {cell.dayOfMonth}
                </span>
                {onCreateForDate && cell.inCurrentMonth && (
                  <button
                    type="button"
                    onClick={() => onCreateForDate(cell.isoDate)}
                    title={`Cadastrar excursão em ${cell.isoDate}`}
                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded text-slate-400 hover:text-[#0B3B60] hover:bg-[#E6F0F8] transition-opacity"
                    aria-label={`Nova excursão em ${cell.isoDate}`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex flex-col gap-1 overflow-hidden">
                {dayExcursions.slice(0, compact ? 2 : 3).map((item) => {
                  const title =
                    item.excursion.name ||
                    item.excursion.primaryDestination?.name ||
                    'Excursão';
                  return (
                    <button
                      key={item.excursion.id}
                      type="button"
                      onClick={() => onSelectExcursion(item.excursion.id)}
                      title={`${title} · ${item.excursion.departureTime}`}
                      className={`w-full text-left px-1.5 py-0.5 rounded text-[11px] font-medium truncate transition-colors ${statusClasses(
                        item.computedStatus
                      )}`}
                    >
                      {title}
                    </button>
                  );
                })}
                {dayExcursions.length > (compact ? 2 : 3) && (
                  <span className="text-[10px] text-slate-500 px-1 font-medium">
                    +{dayExcursions.length - (compact ? 2 : 3)} mais
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Legenda limpa */}
      <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50/50 flex flex-wrap items-center gap-4 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-[#0B3B60]" />
          Próxima
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-emerald-700" />
          Em andamento
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-slate-300" />
          Realizada
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-amber-200" />
          Rascunho
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-red-200" />
          Cancelada
        </span>
      </div>
    </div>
  );
};
