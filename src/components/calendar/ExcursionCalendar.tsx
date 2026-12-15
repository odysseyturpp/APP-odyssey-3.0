import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Clock,
  Filter,
  List,
  Plus,
} from 'lucide-react';
import { ExcursionOverviewItem } from '../../services/excursionService';
import {
  excursionSpansDate,
  formatDateBR,
  getMonthGridDays,
  toLocalISODate,
  todayISO,
} from '../../domain/dates';
import { ExcursionComputedStatus } from '../../types/domain';
import { ExcursionStatusLabel } from '../ui/Feedback';

interface ExcursionCalendarProps {
  items: ExcursionOverviewItem[];
  compact?: boolean;
  title?: string;
  subtitle?: string;
  headerAction?: React.ReactNode;
  rightAgendaSlot?: React.ReactNode;
  onSelectExcursion: (excursionId: string) => void;
  onCreateForDate?: (isoDate: string) => void;
}

type CalendarView = 'month' | 'week' | 'list';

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

export function statusClassForCalendar(status: ExcursionComputedStatus): string {
  switch (status) {
    case 'proxima':
      return 'status-scheduled';
    case 'em_andamento':
      return 'status-confirmed';
    case 'rascunho':
      return 'status-attention';
    case 'cancelada':
      return 'status-cancelled';
    case 'realizada':
    default:
      return 'status-neutral';
  }
}

export const ExcursionCalendar: React.FC<ExcursionCalendarProps> = ({
  items,
  compact = false,
  title = 'Calendário de excursões',
  subtitle,
  headerAction,
  rightAgendaSlot,
  onSelectExcursion,
  onCreateForDate,
}) => {
  const initialDate = useMemo(() => {
    const firstUpcoming = items.find((i) => i.computedStatus === 'proxima');
    if (firstUpcoming?.excursion.departureDate) {
      const [y, m, d] = firstUpcoming.excursion.departureDate.split('-').map(Number);
      if (y && m && d) return new Date(y, m - 1, d);
    }
    return new Date();
  }, [items]);

  const [cursor, setCursor] = useState<Date>(() => initialDate);
  const [view, setView] = useState<CalendarView>('month');
  const [statusFilter, setStatusFilter] = useState<'todos' | ExcursionComputedStatus>('todos');

  const year = cursor.getFullYear();
  const month = cursor.getMonth();

  const filteredItems = useMemo(() => {
    if (statusFilter === 'todos') return items;
    return items.filter((item) => item.computedStatus === statusFilter);
  }, [items, statusFilter]);

  const days = useMemo(() => getMonthGridDays(year, month), [year, month]);

  const weekDays = useMemo(() => {
    const startOfWeek = new Date(cursor);
    startOfWeek.setDate(cursor.getDate() - cursor.getDay());
    const today = todayISO();
    return Array.from({ length: 7 }, (_, i) => {
      const dt = new Date(
        startOfWeek.getFullYear(),
        startOfWeek.getMonth(),
        startOfWeek.getDate() + i
      );
      const isoDate = toLocalISODate(dt);
      return {
        isoDate,
        dayOfMonth: dt.getDate(),
        inCurrentMonth: dt.getMonth() === month,
        isToday: isoDate === today,
        weekdayLabel: new Intl.DateTimeFormat('pt-BR', {
          weekday: 'short',
          day: '2-digit',
          month: 'short',
        }).format(dt),
      };
    });
  }, [cursor, month]);

  const listGrouped = useMemo(() => {
    const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`;
    const inMonth = filteredItems.filter((item) => {
      const start = item.excursion.departureDate;
      const end = item.excursion.returnDate;
      return (
        start.startsWith(monthPrefix) ||
        end.startsWith(monthPrefix) ||
        (start <= `${monthPrefix}-01` && end >= `${monthPrefix}-28`)
      );
    });

    const sorted = [...inMonth].sort((a, b) =>
      a.excursion.departureDate.localeCompare(b.excursion.departureDate)
    );

    const groups: Array<{ date: string; entries: ExcursionOverviewItem[] }> = [];
    for (const item of sorted) {
      const date = item.excursion.departureDate;
      const last = groups[groups.length - 1];
      if (last && last.date === date) {
        last.entries.push(item);
      } else {
        groups.push({ date, entries: [item] });
      }
    }
    return groups;
  }, [filteredItems, year, month]);

  const goPrev = () => {
    setCursor((prev) => {
      if (view === 'week') {
        return new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() - 7);
      }
      return new Date(prev.getFullYear(), prev.getMonth() - 1, 1);
    });
  };

  const goNext = () => {
    setCursor((prev) => {
      if (view === 'week') {
        return new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() + 7);
      }
      return new Date(prev.getFullYear(), prev.getMonth() + 1, 1);
    });
  };

  const goToday = () => {
    setCursor(new Date());
  };

  return (
    <section className="calendar-section" aria-label={title}>
      <div className="section-heading calendar-section-title">
        <div>
          <h2>
            <CalendarDays />
            {title}
          </h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {headerAction}
      </div>

      <div className={rightAgendaSlot ? 'calendar-and-agenda' : undefined}>
        <div className="calendar-main">
          <div className="calendar-toolbar">
            <div className="month-navigation">
              <span className="month-title">
                {MONTH_NAMES[month]} {year}
              </span>
              <button
                type="button"
                onClick={goPrev}
                aria-label={view === 'week' ? 'Semana anterior' : 'Mês anterior'}
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={goNext}
                aria-label={view === 'week' ? 'Próxima semana' : 'Próximo mês'}
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button type="button" onClick={goToday} className="today-button">
                Hoje
              </button>
            </div>

            <div className="view-tabs view-tabs-equal" role="group" aria-label="Modo de visualização">
              <button
                type="button"
                aria-pressed={view === 'month'}
                onClick={() => setView('month')}
              >
                <CalendarDays className="w-3.5 h-3.5" />
                Mês
              </button>
              <button
                type="button"
                aria-pressed={view === 'week'}
                onClick={() => setView('week')}
              >
                <CalendarRange className="w-3.5 h-3.5" />
                Semana
              </button>
              <button
                type="button"
                aria-pressed={view === 'list'}
                onClick={() => setView('list')}
              >
                <List className="w-3.5 h-3.5" />
                Lista
              </button>
            </div>
          </div>

          <div className="calendar-filters">
            <label className="filter-select">
              <Filter />
              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as 'todos' | ExcursionComputedStatus)
                }
                aria-label="Filtrar status no calendário"
              >
                <option value="todos">Todos os status</option>
                <option value="proxima">Próximas</option>
                <option value="em_andamento">Em andamento</option>
                <option value="rascunho">Rascunhos</option>
                <option value="realizada">Realizadas</option>
                <option value="cancelada">Canceladas</option>
              </select>
            </label>

            <span className="event-count">
              {filteredItems.length}{' '}
              {filteredItems.length === 1 ? 'excursão' : 'excursões'}
            </span>
          </div>

          {view === 'month' && (
            <div className="month-calendar">
              <div className="calendar-grid">
                {WEEKDAYS.map((day) => (
                  <div key={day} className="weekday">
                    {day}
                  </div>
                ))}

                {days.map((cell) => {
                  const dayExcursions = filteredItems.filter((item) =>
                    excursionSpansDate(item.excursion, cell.isoDate)
                  );
                  const maxItems = compact ? 2 : 3;

                  return (
                    <div
                      key={cell.isoDate}
                      className={`calendar-day group ${
                        !cell.inCurrentMonth ? 'outside' : ''
                      } ${cell.isToday ? 'today' : ''}`}
                    >
                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => onCreateForDate?.(cell.isoDate)}
                          title={
                            onCreateForDate
                              ? `Agendar excursão em ${formatDateBR(cell.isoDate)}`
                              : undefined
                          }
                          className="day-number"
                        >
                          {cell.dayOfMonth}
                        </button>
                        {onCreateForDate && cell.inCurrentMonth && (
                          <button
                            type="button"
                            onClick={() => onCreateForDate(cell.isoDate)}
                            title={`Nova excursão em ${formatDateBR(cell.isoDate)}`}
                            className="hidden md:inline-flex opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 rounded text-slate-400 hover:text-sky-300 hover:bg-white/10 transition-opacity"
                            aria-label={`Nova excursão em ${cell.isoDate}`}
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        )}
                      </div>

                      <div className="calendar-day-events">
                        {dayExcursions.slice(0, maxItems).map((item) => {
                          const titleText =
                            item.excursion.name ||
                            item.excursion.primaryDestination?.name ||
                            'Excursão';
                          return (
                            <button
                              key={item.excursion.id}
                              type="button"
                              onClick={() => onSelectExcursion(item.excursion.id)}
                              title={`${titleText} · ${item.excursion.departureTime}`}
                              className={`calendar-event ${statusClassForCalendar(
                                item.computedStatus
                              )}`}
                            >
                              <span>
                                <span className="event-name">{titleText}</span>
                                <span className="event-time">
                                  <Clock className="w-2.5 h-2.5 shrink-0" />
                                  {item.excursion.departureTime}
                                </span>
                              </span>
                            </button>
                          );
                        })}
                        {dayExcursions.length > maxItems && (
                          <span className="text-[10px] text-slate-400 px-1 font-medium block">
                            +{dayExcursions.length - maxItems} mais
                          </span>
                        )}
                      </div>

                      {dayExcursions.length > 0 && (
                        <div className="day-dots">
                          {dayExcursions.slice(0, 3).map((item) => (
                            <span
                              key={item.excursion.id}
                              className={`day-dot ${statusClassForCalendar(
                                item.computedStatus
                              )}`}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {view === 'week' && (
            <div className="week-calendar">
              <div className="calendar-grid calendar-weekdays">
                {weekDays.map((day) => (
                  <div key={day.isoDate} className="weekday">
                    {day.weekdayLabel}
                  </div>
                ))}
              </div>
              <div className="calendar-grid calendar-cells">
                {weekDays.map((day) => {
                  const dayExcursions = filteredItems.filter((item) =>
                    excursionSpansDate(item.excursion, day.isoDate)
                  );
                  return (
                    <div
                      key={day.isoDate}
                      className={`calendar-day ${day.isToday ? 'today' : ''}`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <button
                          type="button"
                          onClick={() => onCreateForDate?.(day.isoDate)}
                          className="day-number"
                        >
                          <span>{day.dayOfMonth}</span>
                          <span className="mobile-week-day-label">
                            {day.weekdayLabel}
                          </span>
                        </button>
                        {onCreateForDate && (
                          <button
                            type="button"
                            onClick={() => onCreateForDate(day.isoDate)}
                            className="p-1 rounded text-slate-400 hover:text-sky-300 hover:bg-white/10"
                            aria-label={`Nova excursão em ${day.isoDate}`}
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {dayExcursions.length === 0 ? (
                        <span className="text-[11px] text-slate-500">
                          Sem saídas
                        </span>
                      ) : (
                        dayExcursions.map((item) => (
                          <button
                            key={item.excursion.id}
                            type="button"
                            onClick={() => onSelectExcursion(item.excursion.id)}
                            className={`calendar-event ${statusClassForCalendar(
                              item.computedStatus
                            )}`}
                          >
                            <span>
                              <span className="event-name">{item.excursion.name}</span>
                              <span className="event-time">
                                <Clock className="w-2.5 h-2.5 shrink-0" />
                                {item.excursion.departureTime} ·{' '}
                                {item.occupancy.confirmedSeatsCount +
                                  item.occupancy.pendingSeatsCount}
                                /{item.occupancy.operationalCapacity}
                              </span>
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {view === 'list' && (
            <div className="list-calendar">
              {listGrouped.length === 0 ? (
                <div className="empty-state">
                  <CalendarDays className="w-8 h-8" />
                  <h3>Nenhuma excursão neste mês</h3>
                  <p>
                    Navegue pelos meses acima ou clique em &ldquo;Nova excursão&rdquo; para
                    programar uma saída.
                  </p>
                </div>
              ) : (
                listGrouped.map((group) => (
                  <div key={group.date}>
                    <div className="agenda-date-label">
                      Saída em {formatDateBR(group.date)}
                    </div>
                    {group.entries.map((item) => {
                      const dest =
                        item.excursion.primaryDestination?.displayName ||
                        'Destino a definir';
                      return (
                        <button
                          key={item.excursion.id}
                          type="button"
                          onClick={() => onSelectExcursion(item.excursion.id)}
                          className={`agenda-event-row ${statusClassForCalendar(
                            item.computedStatus
                          )}`}
                        >
                          <span>{item.excursion.departureTime}</span>
                          <div className="agenda-event-name">
                            {item.excursion.name}
                            <small>
                              {dest} ·{' '}
                              {item.occupancy.confirmedSeatsCount +
                                item.occupancy.pendingSeatsCount}
                              /{item.occupancy.operationalCapacity} assentos
                            </small>
                          </div>
                          <ExcursionStatusLabel status={item.computedStatus} />
                        </button>
                      );
                    })}
                  </div>
                ))
              )}
            </div>
          )}

          <div className="calendar-legend">
            <span className="legend-item">
              <span className="legend-dot status-scheduled" />
              Próxima
            </span>
            <span className="legend-item">
              <span className="legend-dot status-confirmed" />
              Em andamento
            </span>
            <span className="legend-item">
              <span className="legend-dot status-attention" />
              Rascunho
            </span>
            <span className="legend-item">
              <span className="legend-dot status-neutral" />
              Realizada
            </span>
            <span className="legend-item">
              <span className="legend-dot status-cancelled" />
              Cancelada
            </span>
          </div>
        </div>

        {rightAgendaSlot}
      </div>
    </section>
  );
};
