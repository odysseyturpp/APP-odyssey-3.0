import {
  Excursion,
  ExcursionComputedStatus,
  ExcursionLifecycleStatus,
  ExcursionModality,
  ExcursionRecordStatus,
} from '../types/domain';

export function todayISO(): string {
  const now = new Date();
  return toLocalISODate(now);
}

export function toLocalISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isValidISODate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return (
    dt.getFullYear() === y &&
    dt.getMonth() === m - 1 &&
    dt.getDate() === d
  );
}

export function isValidTime(value: string): boolean {
  if (!/^\d{2}:\d{2}$/.test(value)) return false;
  const [h, m] = value.split(':').map(Number);
  return h >= 0 && h <= 23 && m >= 0 && m <= 59;
}

export function combineDateTime(dateStr: string, timeStr: string): Date | null {
  if (!isValidISODate(dateStr) || !isValidTime(timeStr)) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  return new Date(y, m - 1, d, hh, mm, 0, 0);
}

export interface DateValidationResult {
  valid: boolean;
  errors: {
    departureDate?: string;
    departureTime?: string;
    returnDate?: string;
    returnTime?: string;
    general?: string;
  };
  nightsCount: number;
  durationHours: number;
}

/**
 * Valida datas e horarios da excurssao e calcula noites e duracao em horas.
 */
export function validateExcursionDates(
  departureDate: string,
  departureTime: string,
  returnDate: string,
  returnTime: string,
  modality: ExcursionModality
): DateValidationResult {
  const errors: DateValidationResult['errors'] = {};

  if (!isValidISODate(departureDate)) {
    errors.departureDate = 'Informe uma data de saída válida.';
  }
  if (!isValidTime(departureTime)) {
    errors.departureTime = 'Informe um horário de saída válido (HH:mm).';
  }
  if (!isValidISODate(returnDate)) {
    errors.returnDate = 'Informe uma data de retorno válida.';
  }
  if (!isValidTime(returnTime)) {
    errors.returnTime = 'Informe um horário de retorno válido (HH:mm).';
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors, nightsCount: 0, durationHours: 0 };
  }

  const start = combineDateTime(departureDate, departureTime)!;
  const end = combineDateTime(returnDate, returnTime)!;

  if (returnDate < departureDate) {
    errors.returnDate = 'A data de retorno não pode ser anterior à data de saída.';
  } else if (end.getTime() <= start.getTime()) {
    errors.returnTime = 'O horário de retorno deve ser posterior à saída.';
  }

  const nightsCount = calculateNights(departureDate, returnDate, modality);
  const durationHours = Math.max(0, (end.getTime() - start.getTime()) / (1000 * 60 * 60));

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    nightsCount,
    durationHours,
  };
}

/**
 * Calcula a quantidade de noites entre data de saida e retorno.
 * Para bate e volta no mesmo dia, retorna 0.
 */
export function calculateNights(
  departureDate: string,
  returnDate: string,
  modality: ExcursionModality
): number {
  if (!isValidISODate(departureDate) || !isValidISODate(returnDate)) return 0;
  if (returnDate < departureDate) return 0;
  const [y1, m1, d1] = departureDate.split('-').map(Number);
  const [y2, m2, d2] = returnDate.split('-').map(Number);
  const utc1 = Date.UTC(y1, m1 - 1, d1);
  const utc2 = Date.UTC(y2, m2 - 1, d2);
  const diffDays = Math.round((utc2 - utc1) / (1000 * 60 * 60 * 24));
  if (modality === 'bate_e_volta' && diffDays === 0) return 0;
  return Math.max(0, diffDays);
}

/**
 * Calcula a quantidade de diarias operacionais entre saida e retorno (minimo 1 dia para datas validas).
 */
export function calculateExcursionDays(
  departureDate: string,
  returnDate: string
): number {
  if (!isValidISODate(departureDate) || !isValidISODate(returnDate)) return 1;
  if (returnDate < departureDate) return 1;
  const [y1, m1, d1] = departureDate.split('-').map(Number);
  const [y2, m2, d2] = returnDate.split('-').map(Number);
  const utc1 = Date.UTC(y1, m1 - 1, d1);
  const utc2 = Date.UTC(y2, m2 - 1, d2);
  const diffDays = Math.round((utc2 - utc1) / (1000 * 60 * 60 * 24));
  return Math.max(1, diffDays + 1);
}

export function formatDurationLabel(
  departureDate: string,
  departureTime: string,
  returnDate: string,
  returnTime: string,
  nightsCount: number
): string {
  const start = combineDateTime(departureDate, departureTime);
  const end = combineDateTime(returnDate, returnTime);
  if (!start || !end || end <= start) return 'Período a definir';

  const totalMinutes = Math.round((end.getTime() - start.getTime()) / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;

  const parts: string[] = [];
  if (days > 0) parts.push(`${days} ${days === 1 ? 'dia' : 'dias'}`);
  if (hours > 0) parts.push(`${hours}h`);
  if (mins > 0 && days === 0) parts.push(`${mins}min`);

  const durationText = parts.join(' ') || '0h';
  if (nightsCount > 0) {
    return `${durationText} · ${nightsCount} ${nightsCount === 1 ? 'noite' : 'noites'}`;
  }
  return durationText;
}

export function formatDateBR(dateStr: string): string {
  if (!isValidISODate(dateStr)) return '—';
  const [y, m, d] = dateStr.split('-');
  return `${d}/${m}/${y}`;
}

export function formatShortDateBR(dateStr: string): string {
  if (!isValidISODate(dateStr)) return '—';
  const [, m, d] = dateStr.split('-');
  return `${d}/${m}`;
}

export function normalizeExcursionStatus(
  status: ExcursionRecordStatus | undefined
): ExcursionLifecycleStatus {
  switch (status) {
    case 'cancelada':
      return 'cancelada';
    case 'realizada':
      return 'realizada';
    case 'em_andamento':
      return 'em_andamento';
    case 'confirmada':
      return 'confirmada';
    case 'vendas_abertas':
    case 'ativa':
      return 'vendas_abertas';
    case 'planejamento':
    case 'rascunho':
    default:
      return 'planejamento';
  }
}

/**
 * Retorna o status operacional completo de 6 estagios da excurssao.
 */
export function getExcursionLifecycleStatus(
  excursion: Pick<
    Excursion,
    'status' | 'departureDate' | 'departureTime' | 'returnDate' | 'returnTime'
  >,
  referenceNow: Date = new Date()
): ExcursionLifecycleStatus {
  const normalized = normalizeExcursionStatus(excursion.status);
  if (normalized === 'cancelada') return 'cancelada';
  if (normalized === 'realizada') return 'realizada';
  if (normalized === 'em_andamento') return 'em_andamento';
  if (normalized === 'planejamento') return 'planejamento';

  const start = combineDateTime(excursion.departureDate, excursion.departureTime);
  const end = combineDateTime(excursion.returnDate, excursion.returnTime);
  if (!start || !end) return normalized;

  const nowMs = referenceNow.getTime();
  if (nowMs >= start.getTime() && nowMs <= end.getTime()) return 'em_andamento';
  if (nowMs > end.getTime()) return 'realizada';
  return normalized;
}

/**
 * Deriva a situacao resumida da excurssao mantendo compatibilidade com Dashboard e calendario.
 */
export function computeExcursionStatus(
  excursion: Pick<
    Excursion,
    'status' | 'departureDate' | 'departureTime' | 'returnDate' | 'returnTime'
  >,
  referenceNow: Date = new Date()
): ExcursionComputedStatus {
  const lifecycle = getExcursionLifecycleStatus(excursion, referenceNow);
  if (lifecycle === 'cancelada') return 'cancelada';
  if (lifecycle === 'planejamento') return 'rascunho';
  if (lifecycle === 'em_andamento') return 'em_andamento';
  if (lifecycle === 'realizada') return 'realizada';
  return 'proxima';
}

export function excursionSpansDate(
  excursion: Pick<Excursion, 'departureDate' | 'returnDate'>,
  isoDate: string
): boolean {
  if (!isValidISODate(excursion.departureDate) || !isValidISODate(excursion.returnDate)) {
    return false;
  }
  return isoDate >= excursion.departureDate && isoDate <= excursion.returnDate;
}

export interface CalendarDayCell {
  isoDate: string;
  dayOfMonth: number;
  inCurrentMonth: boolean;
  isToday: boolean;
}

/**
 * Gera grade mensal completa (42 celulas, comecando no domingo) para o calendario.
 */
export function getMonthGridDays(year: number, monthIndex0: number): CalendarDayCell[] {
  const firstDay = new Date(year, monthIndex0, 1);
  const startWeekday = firstDay.getDay(); // 0 = domingo
  const gridStart = new Date(year, monthIndex0, 1 - startWeekday);
  const today = todayISO();

  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < 42; i++) {
    const dt = new Date(
      gridStart.getFullYear(),
      gridStart.getMonth(),
      gridStart.getDate() + i
    );
    const isoDate = toLocalISODate(dt);
    cells.push({
      isoDate,
      dayOfMonth: dt.getDate(),
      inCurrentMonth: dt.getMonth() === monthIndex0 && dt.getFullYear() === year,
      isToday: isoDate === today,
    });
  }
  return cells;
}

export function daysUntilDate(isoDate: string, referenceNow: Date = new Date()): number | null {
  if (!isValidISODate(isoDate)) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  const targetUtc = Date.UTC(y, m - 1, d);
  const todayUtc = Date.UTC(
    referenceNow.getFullYear(),
    referenceNow.getMonth(),
    referenceNow.getDate()
  );
  return Math.round((targetUtc - todayUtc) / (1000 * 60 * 60 * 24));
}

export function calculateAgeFromBirthDate(
  birthDate: string,
  referenceDate: Date = new Date()
): number | null {
  if (!isValidISODate(birthDate)) return null;
  const [y, m, d] = birthDate.split('-').map(Number);
  let age = referenceDate.getFullYear() - y;
  const monthDiff = referenceDate.getMonth() + 1 - m;
  if (monthDiff < 0 || (monthDiff === 0 && referenceDate.getDate() < d)) {
    age--;
  }
  return age >= 0 ? age : null;
}
