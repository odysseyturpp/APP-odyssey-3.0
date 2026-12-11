import {
  Client,
  Excursion,
  ExcursionFinancialRollup,
  ExcursionOccupancySummary,
  Participant,
  ParticipantFinancialSummary,
  PaymentObligationStatus,
  PaymentTransaction,
  Reservation,
} from '../types/domain';
import { nonNegativeCents } from './money';

/**
 * Remove caracteres nao numericos do CPF para comparacao e deduplicacao.
 */
export function normalizeCPF(cpf: string): string {
  return (cpf || '').replace(/\D/g, '');
}

export function formatCPF(cpf: string): string {
  const digits = normalizeCPF(cpf);
  if (digits.length !== 11) return cpf;
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
}

/**
 * Validacao basica de CPF (11 digitos validos e digitos verificadores).
 */
export function isValidCPF(cpf: string): boolean {
  const digits = normalizeCPF(cpf);
  if (digits.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(digits)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += Number(digits[i]) * (10 - i);
  }
  let check1 = (sum * 10) % 11;
  if (check1 === 10) check1 = 0;
  if (check1 !== Number(digits[9])) return false;

  sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += Number(digits[i]) * (11 - i);
  }
  let check2 = (sum * 10) % 11;
  if (check2 === 10) check2 = 0;
  return check2 === Number(digits[10]);
}

export function findDuplicateClientByCPF(
  clients: Client[],
  cpf: string,
  ignoreClientId?: string
): Client | undefined {
  const target = normalizeCPF(cpf);
  if (!target) return undefined;
  return clients.find(
    (c) => c.id !== ignoreClientId && normalizeCPF(c.cpf) === target
  );
}

/**
 * Gera lista padronizada de numeros de assentos conforme capacidade do veiculo (ex: "01", "02"...).
 */
export function generateSeatNumbers(totalCapacity: number): string[] {
  const safeCap = Math.max(0, Math.min(200, Math.round(totalCapacity)));
  const seats: string[] = [];
  for (let i = 1; i <= safeCap; i++) {
    seats.push(String(i).padStart(2, '0'));
  }
  return seats;
}

/**
 * Calcula ocupacao real, assentos ocupados e vagas disponiveis da excurssao.
 */
export function computeExcursionOccupancy(
  excursion: Excursion,
  reservations: Reservation[],
  participants: Participant[]
): ExcursionOccupancySummary {
  const totalCapacity = Math.max(0, excursion.transport?.totalCapacity ?? 0);
  const blockedSeats = new Set(excursion.transport?.blockedSeats ?? []);
  const blockedSeatsCount = blockedSeats.size;
  const operationalCapacity = Math.max(0, totalCapacity - blockedSeatsCount);

  const resMap = new Map(reservations.map((r) => [r.id, r]));

  let confirmedSeatsCount = 0;
  let pendingSeatsCount = 0;
  let waitlistCount = 0;
  let confirmedPassengersCount = 0;
  let payingPassengersCount = 0;
  let complimentaryPassengersCount = 0;
  const occupiedSeatNumbers: string[] = [];

  for (const p of participants) {
    const res = resMap.get(p.reservationId);
    if (!res) continue;

    if (res.status === 'cancelada') continue;

    if (res.status === 'lista_espera') {
      waitlistCount++;
      continue;
    }

    if (res.status === 'confirmada') {
      confirmedPassengersCount++;
      if (p.occupiesSeat) confirmedSeatsCount++;
    } else if (res.status === 'pendente') {
      if (p.occupiesSeat) pendingSeatsCount++;
    }

    if (p.isPaying && p.category !== 'cortesia' && p.category !== 'gratuito') {
      payingPassengersCount++;
    } else {
      complimentaryPassengersCount++;
    }

    if (p.seatNumber && p.occupiesSeat) {
      occupiedSeatNumbers.push(p.seatNumber);
    }
  }

  const allocatedSeats = confirmedSeatsCount + pendingSeatsCount;
  const availableSeatsCount = Math.max(0, operationalCapacity - allocatedSeats);

  return {
    totalCapacity,
    blockedSeatsCount,
    operationalCapacity,
    confirmedSeatsCount,
    pendingSeatsCount,
    waitlistCount,
    confirmedPassengersCount,
    payingPassengersCount,
    complimentaryPassengersCount,
    availableSeatsCount,
    occupiedSeatNumbers,
  };
}

export interface SeatAllocationValidationResult {
  valid: boolean;
  error?: string;
}

/**
 * Valida se um assento pode ser alocado a um participante sem duplicidade nem excesso de capacidade.
 */
export function validateSeatAllocation(params: {
  excursion: Excursion;
  reservations: Reservation[];
  participants: Participant[];
  targetReservationStatus: Reservation['status'];
  targetParticipantId?: string;
  targetSeatNumber: string | null;
  occupiesSeat: boolean;
}): SeatAllocationValidationResult {
  const {
    excursion,
    reservations,
    participants,
    targetReservationStatus,
    targetParticipantId,
    targetSeatNumber,
    occupiesSeat,
  } = params;

  if (targetReservationStatus === 'cancelada' || targetReservationStatus === 'lista_espera') {
    if (targetSeatNumber) {
      return {
        valid: false,
        error: 'Reservas canceladas ou em lista de espera não devem manter assento ocupado.',
      };
    }
    return { valid: true };
  }

  const totalCapacity = Math.max(0, excursion.transport?.totalCapacity ?? 0);
  const blockedSeats = new Set(excursion.transport?.blockedSeats ?? []);
  const operationalCapacity = Math.max(0, totalCapacity - blockedSeats.size);

  if (occupiesSeat) {
    const resMap = new Map(reservations.map((r) => [r.id, r]));
    const activeSeatConsumers = participants.filter((p) => {
      if (p.id === targetParticipantId) return false;
      const res = resMap.get(p.reservationId);
      if (!res) return false;
      return (
        (res.status === 'confirmada' || res.status === 'pendente') &&
        p.occupiesSeat
      );
    });

    if (activeSeatConsumers.length + 1 > operationalCapacity) {
      return {
        valid: false,
        error: `Capacidade operacional do veículo (${operationalCapacity} assentos) atingida.`,
      };
    }
  }

  if (!targetSeatNumber) {
    return { valid: true };
  }

  if (!occupiesSeat) {
    return {
      valid: false,
      error: 'Participante marcado como não ocupante de assento não pode receber poltrona.',
    };
  }

  const seatNumNumeric = Number(targetSeatNumber);
  if (
    !Number.isInteger(seatNumNumeric) ||
    seatNumNumeric < 1 ||
    seatNumNumeric > totalCapacity
  ) {
    return {
      valid: false,
      error: `Assento ${targetSeatNumber} está fora da capacidade do veículo (1 a ${totalCapacity}).`,
    };
  }

  if (blockedSeats.has(targetSeatNumber)) {
    return {
      valid: false,
      error: `O assento ${targetSeatNumber} está bloqueado no veículo.`,
    };
  }

  const resMap = new Map(reservations.map((r) => [r.id, r]));
  const conflicting = participants.find((p) => {
    if (p.id === targetParticipantId) return false;
    if (p.seatNumber !== targetSeatNumber) return false;
    const res = resMap.get(p.reservationId);
    if (!res) return false;
    return res.status === 'confirmada' || res.status === 'pendente';
  });

  if (conflicting) {
    return {
      valid: false,
      error: `O assento ${targetSeatNumber} já está ocupado por ${conflicting.fullName}.`,
    };
  }

  return { valid: true };
}

/**
 * Calcula o valor contratado liquido de um participante em centavos inteiros.
 */
export function computeContractedValueCents(
  isPaying: boolean,
  individualTariffCents: number,
  discountCents: number
): number {
  if (!isPaying) return 0;
  return Math.max(
    0,
    nonNegativeCents(individualTariffCents) - nonNegativeCents(discountCents)
  );
}

/**
 * Calcula o resumo financeiro imutavel de um participante a partir das movimentacoes (pagamentos e estornos).
 */
export function computeParticipantFinancialSummary(
  participant: Participant,
  reservation: Reservation,
  transactions: PaymentTransaction[],
  responsibleClient?: Client
): ParticipantFinancialSummary {
  const partTx = transactions
    .filter((t) => t.participantId === participant.id)
    .sort((a, b) => `${a.date}_${a.createdAt}`.localeCompare(`${b.date}_${b.createdAt}`));

  let totalPaidCents = 0;
  let totalRefundedCents = 0;

  for (const tx of partTx) {
    if (tx.type === 'pagamento') {
      totalPaidCents += nonNegativeCents(tx.amountCents);
    } else if (tx.type === 'estorno') {
      totalRefundedCents += nonNegativeCents(tx.amountCents);
    }
  }

  const netReceivedCents = Math.max(0, totalPaidCents - totalRefundedCents);
  const contractedCents = participant.isPaying
    ? nonNegativeCents(participant.contractedValueCents)
    : 0;

  let paymentStatus: PaymentObligationStatus;
  let remainingBalanceCents = 0;
  let pendingRefundCents = 0;

  if (reservation.status === 'cancelada') {
    if (netReceivedCents > 0) {
      paymentStatus = 'devolucao_pendente';
      pendingRefundCents = netReceivedCents;
    } else {
      paymentStatus = 'cancelado';
    }
  } else if (!participant.isPaying || contractedCents === 0) {
    if (netReceivedCents > 0) {
      paymentStatus = 'devolucao_pendente';
      pendingRefundCents = netReceivedCents;
    } else {
      paymentStatus = 'pago_integralmente';
    }
  } else {
    remainingBalanceCents = Math.max(0, contractedCents - netReceivedCents);
    if (netReceivedCents === 0) {
      paymentStatus = 'pendente';
    } else if (netReceivedCents < contractedCents) {
      paymentStatus = 'parcialmente_pago';
    } else {
      paymentStatus = 'pago_integralmente';
    }
  }

  return {
    participant,
    reservation,
    responsibleClient,
    contractedCents,
    totalPaidCents,
    totalRefundedCents,
    netReceivedCents,
    remainingBalanceCents,
    pendingRefundCents,
    paymentStatus,
    transactions: partTx,
  };
}

/**
 * Valida lancamento de pagamento ou estorno garantindo preservacao do historico e integridade de saldo.
 */
export function validatePaymentTransaction(params: {
  summary: ParticipantFinancialSummary;
  type: 'pagamento' | 'estorno';
  amountCents: number;
}): { valid: boolean; error?: string } {
  const { summary, type, amountCents } = params;
  if (!Number.isInteger(amountCents) || amountCents <= 0) {
    return { valid: false, error: 'O valor da movimentação deve ser maior que zero.' };
  }

  if (type === 'pagamento') {
    if (summary.reservation.status === 'cancelada') {
      return {
        valid: false,
        error: 'Não é permitido registrar novo recebimento em reserva cancelada.',
      };
    }
    if (!summary.participant.isPaying || summary.contractedCents === 0) {
      return {
        valid: false,
        error: 'Participante cortesia ou gratuito não possui saldo a pagar.',
      };
    }
    if (amountCents > summary.remainingBalanceCents) {
      return {
        valid: false,
        error: 'O valor informado ultrapassa o saldo restante contratado do participante.',
      };
    }
  } else {
    if (amountCents > summary.netReceivedCents) {
      return {
        valid: false,
        error: 'O estorno não pode exceder o total líquido já recebido deste participante.',
      };
    }
  }

  return { valid: true };
}

/**
 * Consolida os valores financeiros de reservas/participantes de uma excurssao.
 */
export function computeExcursionFinancialRollup(
  summaries: ParticipantFinancialSummary[]
): ExcursionFinancialRollup {
  let contractedRevenueCents = 0;
  let receivedCents = 0;
  let pendingCents = 0;
  let pendingRefundsCents = 0;

  for (const s of summaries) {
    if (s.reservation.status !== 'cancelada' && s.reservation.status !== 'lista_espera') {
      contractedRevenueCents += s.contractedCents;
      pendingCents += s.remainingBalanceCents;
    }
    receivedCents += s.netReceivedCents;
    pendingRefundsCents += s.pendingRefundCents;
  }

  return {
    contractedRevenueCents,
    receivedCents,
    pendingCents,
    pendingRefundsCents,
  };
}

/**
 * Verifica se uma excurssao pode ser excluida fisicamente ou deve ser cancelada/arquivada.
 */
export function canPhysicallyDeleteExcursion(params: {
  reservationsCount: number;
  paymentsCount: number;
  costsWithEffectiveHistoryCount: number;
}): { allowed: boolean; reason?: string } {
  const { reservationsCount, paymentsCount, costsWithEffectiveHistoryCount } = params;
  if (paymentsCount > 0) {
    return {
      allowed: false,
      reason:
        'Esta excursão possui movimentações financeiras registradas e não pode ser excluída para preservar a auditoria. Utilize o cancelamento.',
    };
  }
  if (reservationsCount > 0) {
    return {
      allowed: false,
      reason:
        'Esta excursão possui reservas vinculadas. Cancele a excursão para preservar o histórico das reservas.',
    };
  }
  if (costsWithEffectiveHistoryCount > 0) {
    return {
      allowed: false,
      reason:
        'Esta excursão possui custos já contratados, incorridos ou pagos. Utilize o cancelamento.',
    };
  }
  return { allowed: true };
}
