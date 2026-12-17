import {
  Client,
  Excursion,
  ExcursionFinancialRollup,
  ExcursionOccupancySummary,
  Participant,
  ParticipantFinancialSummary,
  PaymentObligationStatus,
  PaymentTransaction,
  RefundablePaymentOption,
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

export function maskCPF(cpf: string): string {
  const digits = normalizeCPF(cpf);
  if (!digits) return '';
  if (digits.length === 11) {
    return `***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**`;
  }
  const visible = digits.slice(3, Math.max(3, digits.length - 2));
  return `***${visible || '***'}**`;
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

export function normalizeCNPJ(cnpj: string): string {
  return (cnpj || '').replace(/\D/g, '');
}

export function formatCNPJ(cnpj: string): string {
  const digits = normalizeCNPJ(cnpj);
  if (digits.length !== 14) return cnpj;
  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
}

export function isValidCNPJ(cnpj: string): boolean {
  const digits = normalizeCNPJ(cnpj);
  if (digits.length !== 14) return false;
  if (/^(\d)\1{13}$/.test(digits)) return false;

  const weights1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += Number(digits[i]) * weights1[i];
  }
  let rem = sum % 11;
  const check1 = rem < 2 ? 0 : 11 - rem;
  if (check1 !== Number(digits[12])) return false;

  const weights2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  sum = 0;
  for (let i = 0; i < 13; i++) {
    sum += Number(digits[i]) * weights2[i];
  }
  rem = sum % 11;
  const check2 = rem < 2 ? 0 : 11 - rem;
  return check2 === Number(digits[13]);
}

export function normalizeTaxId(taxId: string): string {
  return (taxId || '').replace(/\D/g, '');
}

export function formatTaxId(taxId: string): string {
  const digits = normalizeTaxId(taxId);
  if (digits.length === 11) return formatCPF(digits);
  if (digits.length === 14) return formatCNPJ(digits);
  return taxId;
}

export function isValidTaxId(taxId: string): boolean {
  const digits = normalizeTaxId(taxId);
  if (!digits) return true;
  if (digits.length === 11) return isValidCPF(digits);
  if (digits.length === 14) return isValidCNPJ(digits);
  return false;
}

/**
 * Normaliza numero de assento para string com 2 digitos quando numerico (ex: "1" -> "01").
 */
export function normalizeSeatNumber(seat: string | null | undefined): string | null {
  if (!seat) return null;
  const trimmed = seat.trim();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) {
    const num = Number(trimmed);
    if (!Number.isInteger(num) || num < 1) return null;
    return String(num).padStart(2, '0');
  }
  return trimmed;
}

/**
 * Retorna conjunto deduplicado e valido de assentos bloqueados dentro da capacidade total do veiculo.
 */
export function getValidBlockedSeatsSet(
  totalCapacity: number,
  blockedSeats: string[] = []
): Set<string> {
  const safeCap = Math.max(0, Math.round(totalCapacity));
  const set = new Set<string>();
  for (const raw of blockedSeats) {
    const normalized = normalizeSeatNumber(raw);
    if (!normalized) continue;
    const num = Number(normalized);
    if (Number.isInteger(num) && num >= 1 && num <= safeCap) {
      set.add(normalized);
    }
  }
  return set;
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
 * Regra unificada com a calculadora:
 * - Capacidade operacional = capacidade total - assentos bloqueados validos.
 * - Reservas canceladas ou em lista de espera nao ocupam capacidade.
 * - Bebes com occupiesSeat=true consomem assento; occupiesSeat=false nao consomem.
 */
export function computeExcursionOccupancy(
  excursion: Excursion,
  reservations: Reservation[],
  participants: Participant[]
): ExcursionOccupancySummary {
  const totalCapacity = Math.max(0, Math.round(excursion.transport?.totalCapacity ?? 0));
  const blockedSeats = getValidBlockedSeatsSet(
    totalCapacity,
    excursion.transport?.blockedSeats ?? []
  );
  const blockedSeatsCount = blockedSeats.size;
  const operationalCapacity = Math.max(0, totalCapacity - blockedSeatsCount);

  const resMap = new Map(reservations.map((r) => [r.id, r]));

  let confirmedSeatsCount = 0;
  let pendingSeatsCount = 0;
  let waitlistCount = 0;
  let confirmedPassengersCount = 0;
  let payingPassengersCount = 0;
  let complimentaryPassengersCount = 0;
  const occupiedSeatNumbersSet = new Set<string>();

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

    const normalizedSeat = normalizeSeatNumber(p.seatNumber);
    if (normalizedSeat && p.occupiesSeat) {
      occupiedSeatNumbersSet.add(normalizedSeat);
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
    occupiedSeatNumbers: Array.from(occupiedSeatNumbersSet).sort(),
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

  const normalizedTargetSeat = normalizeSeatNumber(targetSeatNumber);

  if (targetReservationStatus === 'cancelada' || targetReservationStatus === 'lista_espera') {
    if (normalizedTargetSeat) {
      return {
        valid: false,
        error: 'Reservas canceladas ou em lista de espera não devem manter assento ocupado.',
      };
    }
    return { valid: true };
  }

  const totalCapacity = Math.max(0, Math.round(excursion.transport?.totalCapacity ?? 0));
  const blockedSeats = getValidBlockedSeatsSet(
    totalCapacity,
    excursion.transport?.blockedSeats ?? []
  );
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

  if (!normalizedTargetSeat) {
    return { valid: true };
  }

  if (!occupiesSeat) {
    return {
      valid: false,
      error: 'Participante marcado como não ocupante de assento não pode receber poltrona.',
    };
  }

  const seatNumNumeric = Number(normalizedTargetSeat);
  if (
    !Number.isInteger(seatNumNumeric) ||
    seatNumNumeric < 1 ||
    seatNumNumeric > totalCapacity
  ) {
    return {
      valid: false,
      error: `Assento ${normalizedTargetSeat} está fora da capacidade do veículo (1 a ${totalCapacity}).`,
    };
  }

  if (blockedSeats.has(normalizedTargetSeat)) {
    return {
      valid: false,
      error: `O assento ${normalizedTargetSeat} está bloqueado no veículo.`,
    };
  }

  const resMap = new Map(reservations.map((r) => [r.id, r]));
  const conflicting = participants.find((p) => {
    if (p.id === targetParticipantId) return false;
    if (normalizeSeatNumber(p.seatNumber) !== normalizedTargetSeat) return false;
    const res = resMap.get(p.reservationId);
    if (!res) return false;
    return res.status === 'confirmada' || res.status === 'pendente';
  });

  if (conflicting) {
    return {
      valid: false,
      error: `O assento ${normalizedTargetSeat} já está ocupado por ${conflicting.fullName}.`,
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
 * Controla o saldo disponivel para estorno por transacao original de pagamento.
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
  const refundedByPaymentId = new Map<string, number>();

  for (const tx of partTx) {
    if (tx.type === 'pagamento') {
      totalPaidCents += nonNegativeCents(tx.amountCents);
    } else if (tx.type === 'estorno') {
      const amt = nonNegativeCents(tx.amountCents);
      totalRefundedCents += amt;
      if (tx.reversedTransactionId) {
        refundedByPaymentId.set(
          tx.reversedTransactionId,
          (refundedByPaymentId.get(tx.reversedTransactionId) ?? 0) + amt
        );
      }
    }
  }

  const refundablePayments: RefundablePaymentOption[] = partTx
    .filter((t) => t.type === 'pagamento')
    .map((p) => {
      const refundedAmountCents = refundedByPaymentId.get(p.id) ?? 0;
      const availableToRefundCents = Math.max(
        0,
        nonNegativeCents(p.amountCents) - refundedAmountCents
      );
      return {
        transactionId: p.id,
        date: p.date,
        method: p.method,
        description: p.description,
        originalAmountCents: nonNegativeCents(p.amountCents),
        refundedAmountCents,
        availableToRefundCents,
      };
    });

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
    refundablePayments,
  };
}

/**
 * Valida lancamento de pagamento ou estorno garantindo:
 * - Preservacao do historico imutavel
 * - Vinculo obrigatorio do estorno a uma transacao de pagamento original valida
 * - Impedimento de estorno duplicado ou superior ao saldo disponivel daquela transacao
 */
export function validatePaymentTransaction(params: {
  summary: ParticipantFinancialSummary;
  type: 'pagamento' | 'estorno';
  amountCents: number;
  reversedTransactionId?: string;
  description?: string;
  notes?: string;
}): { valid: boolean; error?: string } {
  const { summary, type, amountCents, reversedTransactionId, description, notes } = params;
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
    if (summary.reservation.status === 'lista_espera') {
      return {
        valid: false,
        error:
          'Reserva em lista de espera não pode receber pagamento. Altere a situação para pendente ou confirmada antes de registrar recebimento.',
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
    if (!(description || '').trim() && !(notes || '').trim()) {
      return {
        valid: false,
        error: 'Informe o motivo ou descrição do estorno para registro de auditoria.',
      };
    }
    if (!reversedTransactionId) {
      return {
        valid: false,
        error: 'Todo estorno deve estar vinculado a uma transação de pagamento original.',
      };
    }

    const originalPayment = summary.refundablePayments.find(
      (p) => p.transactionId === reversedTransactionId
    );
    if (!originalPayment) {
      return {
        valid: false,
        error: 'A transação de pagamento original informada para estorno é inválida ou não pertence a este participante.',
      };
    }

    if (originalPayment.availableToRefundCents <= 0) {
      return {
        valid: false,
        error: 'Esta transação de pagamento já foi integralmente estornada. Estorno duplicado não permitido.',
      };
    }

    if (amountCents > originalPayment.availableToRefundCents) {
      return {
        valid: false,
        error: 'O valor do estorno excede o saldo ainda disponível para devolução nesta transação.',
      };
    }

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
