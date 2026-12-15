import {
  CaravanasTransfer,
  DirectPassenger,
  DirectPassengerPayment,
  DirectPassengerSummary,
  DirectPaymentStatus,
  DirectRefundablePayment,
  ExcursionClosingSummary,
  SupplierExpense,
  SupplierExpenseStatus,
  SupplierExpenseSummary,
  SupplierPayment,
} from '../types/domain';
import { isValidISODate, todayISO } from './dates';
import { nonNegativeCents } from './money';
import { isValidCPF, normalizeCPF, normalizeSeatNumber } from './rules';

export const DEFAULT_EXPENSE_CATEGORIES: readonly string[] = [
  'Aluguel de ônibus',
  'Combustível',
  'Motorista',
  'Hospedagem',
  'Alimentação',
  'Ingressos',
  'Pedágios',
  'Água e lanches',
  'Seguro',
  'Outros',
];

/**
 * Valida URL externa da Caravanas permitindo apenas http(s) seguro (bloqueia javascript:, data:, etc.).
 */
export function isSafeHttpUrl(url: string | undefined | null): boolean {
  const trimmed = (url || '').trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function addDaysToISO(isoDate: string, days: number): string {
  if (!isValidISODate(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/**
 * Calcula resumo financeiro individual de um passageiro direto (bloqueio manual na Caravanas).
 * - Saldo pendente = valor cobrado - (pagamentos - estornos) quando bloqueio ativo.
 * - Quando liberado/cancelado, preserva o historico financeiro sem manter cobranca ativa.
 */
export function computeDirectPassengerSummary(
  passenger: DirectPassenger,
  allPayments: DirectPassengerPayment[]
): DirectPassengerSummary {
  const paxPayments = allPayments
    .filter((p) => p.passengerId === passenger.id)
    .sort((a, b) => `${a.date}_${a.createdAt}`.localeCompare(`${b.date}_${b.createdAt}`));

  let totalPaidCents = 0;
  let totalRefundedCents = 0;
  const refundedByPaymentId = new Map<string, number>();

  for (const tx of paxPayments) {
    if (tx.type === 'pagamento') {
      totalPaidCents += nonNegativeCents(tx.amountCents);
    } else if (tx.type === 'estorno') {
      const amt = nonNegativeCents(tx.amountCents);
      totalRefundedCents += amt;
      if (tx.reversedPaymentId) {
        refundedByPaymentId.set(
          tx.reversedPaymentId,
          (refundedByPaymentId.get(tx.reversedPaymentId) ?? 0) + amt
        );
      }
    }
  }

  const refundablePayments: DirectRefundablePayment[] = paxPayments
    .filter((p) => p.type === 'pagamento')
    .map((p) => {
      const refundedAmountCents = refundedByPaymentId.get(p.id) ?? 0;
      const availableToRefundCents = Math.max(
        0,
        nonNegativeCents(p.amountCents) - refundedAmountCents
      );
      return {
        paymentId: p.id,
        date: p.date,
        method: p.method,
        notes: p.notes,
        originalAmountCents: nonNegativeCents(p.amountCents),
        refundedAmountCents,
        availableToRefundCents,
      };
    });

  const netReceivedCents = Math.max(0, totalPaidCents - totalRefundedCents);
  const chargedCents = nonNegativeCents(passenger.chargedValueCents);

  let paymentStatus: DirectPaymentStatus;
  let pendingBalanceCents = 0;
  let pendingRefundCents = 0;

  if (passenger.blockStatus === 'liberado') {
    if (netReceivedCents > 0) {
      paymentStatus = 'devolucao_pendente';
      pendingRefundCents = netReceivedCents;
    } else {
      paymentStatus = 'bloqueio_liberado';
    }
  } else if (passenger.blockStatus === 'cancelado') {
    if (netReceivedCents > 0) {
      paymentStatus = 'devolucao_pendente';
      pendingRefundCents = netReceivedCents;
    } else {
      paymentStatus = 'cancelado';
    }
  } else {
    pendingBalanceCents = Math.max(0, chargedCents - netReceivedCents);
    if (chargedCents === 0) {
      paymentStatus = 'pagamento_completo';
    } else if (netReceivedCents === 0) {
      paymentStatus = 'nao_pagou';
    } else if (netReceivedCents < chargedCents) {
      paymentStatus = 'pagamento_parcial';
    } else {
      paymentStatus = 'pagamento_completo';
    }
  }

  return {
    passenger,
    chargedCents,
    totalPaidCents,
    totalRefundedCents,
    netReceivedCents,
    pendingBalanceCents,
    pendingRefundCents,
    paymentStatus,
    payments: paxPayments,
    refundablePayments,
  };
}

export function validateDirectPassengerInput(params: {
  excursionId: string;
  passengerId?: string;
  fullName: string;
  cpf: string;
  whatsapp: string;
  seatNumber: string;
  chargedValueCents: number;
  hasLapChild: boolean;
  lapChildName: string;
  blockStatus: DirectPassenger['blockStatus'];
  totalVehicleCapacity: number;
  existingPassengers: DirectPassenger[];
}): { valid: boolean; errors: Record<string, string>; normalizedSeat: string } {
  const errors: Record<string, string> = {};
  const name = params.fullName.trim();
  if (!name) {
    errors.fullName = 'Informe o nome completo do passageiro.';
  }

  const cpfDigits = normalizeCPF(params.cpf);
  if (cpfDigits && !isValidCPF(cpfDigits)) {
    errors.cpf = 'CPF inválido. Informe 11 dígitos válidos ou deixe em branco.';
  }

  if (!Number.isInteger(params.chargedValueCents) || params.chargedValueCents < 0) {
    errors.chargedValueCents = 'O valor cobrado não pode ser negativo.';
  }

  const normalizedSeat = normalizeSeatNumber(params.seatNumber) || '';
  if (params.blockStatus === 'ativo') {
    if (!normalizedSeat) {
      errors.seatNumber = 'Informe o número da poltrona bloqueada na Caravanas.';
    } else {
      const seatNumeric = Number(normalizedSeat);
      if (
        params.totalVehicleCapacity > 0 &&
        Number.isInteger(seatNumeric) &&
        (seatNumeric < 1 || seatNumeric > params.totalVehicleCapacity)
      ) {
        errors.seatNumber = `Poltrona fora da capacidade do veículo (1 a ${params.totalVehicleCapacity}).`;
      }

      const conflict = params.existingPassengers.find(
        (p) =>
          !p.deletedAt &&
          p.excursionId === params.excursionId &&
          p.id !== params.passengerId &&
          p.blockStatus === 'ativo' &&
          (normalizeSeatNumber(p.seatNumber) || p.seatNumber) === normalizedSeat
      );
      if (conflict) {
        errors.seatNumber = `A poltrona ${normalizedSeat} já possui bloqueio ativo para ${conflict.fullName}.`;
      }
    }
  }

  if (params.hasLapChild && !params.lapChildName.trim()) {
    errors.lapChildName = 'Informe o nome da criança de colo.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    normalizedSeat: normalizedSeat || params.seatNumber.trim(),
  };
}

export function validateDirectPassengerPayment(params: {
  summary: DirectPassengerSummary;
  type: 'pagamento' | 'estorno';
  amountCents: number;
  date: string;
  reversedPaymentId?: string;
}): { valid: boolean; error?: string } {
  const { summary, type, amountCents, date, reversedPaymentId } = params;
  if (!Number.isInteger(amountCents) || amountCents <= 0) {
    return { valid: false, error: 'O valor deve ser maior que zero.' };
  }
  if (!isValidISODate(date)) {
    return { valid: false, error: 'Informe uma data válida.' };
  }

  if (type === 'pagamento') {
    if (summary.passenger.blockStatus !== 'ativo') {
      return {
        valid: false,
        error:
          'Não é possível registrar recebimento para bloqueio liberado ou passageiro cancelado.',
      };
    }
    if (summary.pendingBalanceCents <= 0) {
      return {
        valid: false,
        error: 'Este passageiro já está com o pagamento completo.',
      };
    }
    if (amountCents > summary.pendingBalanceCents) {
      return {
        valid: false,
        error:
          'O valor informado ultrapassa o saldo pendente do passageiro. Utilize estorno ou ajuste o valor cobrado.',
      };
    }
  } else {
    if (!reversedPaymentId) {
      return {
        valid: false,
        error: 'Selecione o recebimento original a ser estornado/corrigido.',
      };
    }
    const target = summary.refundablePayments.find(
      (p) => p.paymentId === reversedPaymentId
    );
    if (!target) {
      return {
        valid: false,
        error: 'Recebimento original não encontrado para este passageiro.',
      };
    }
    if (target.availableToRefundCents <= 0) {
      return {
        valid: false,
        error: 'Este recebimento já foi integralmente estornado.',
      };
    }
    if (amountCents > target.availableToRefundCents) {
      return {
        valid: false,
        error: 'O valor do estorno excede o saldo disponível daquele recebimento.',
      };
    }
    if (amountCents > summary.netReceivedCents) {
      return {
        valid: false,
        error: 'O estorno excede o total líquido recebido deste passageiro.',
      };
    }
  }

  return { valid: true };
}

/**
 * Calcula resumo e status automatico de uma despesa com fornecedor.
 */
export function computeSupplierExpenseSummary(
  expense: SupplierExpense,
  allPayments: SupplierPayment[],
  referenceDateISO: string = todayISO()
): SupplierExpenseSummary {
  const payments = allPayments
    .filter((p) => p.expenseId === expense.id)
    .sort((a, b) => `${a.paidDate}_${a.createdAt}`.localeCompare(`${b.paidDate}_${b.createdAt}`));

  const contractedAmountCents = nonNegativeCents(expense.contractedAmountCents);
  const totalPaidCents = payments.reduce(
    (sum, p) => sum + nonNegativeCents(p.amountCents),
    0
  );
  const remainingBalanceCents = Math.max(0, contractedAmountCents - totalPaidCents);

  // Determina proximo vencimento considerando parcelas quando cadastradas
  let nextDueDate = expense.dueDate;
  if (expense.installments && expense.installments.length > 0 && remainingBalanceCents > 0) {
    const sortedInst = [...expense.installments].sort((a, b) =>
      a.dueDate.localeCompare(b.dueDate)
    );
    let covered = totalPaidCents;
    let foundNext = sortedInst[sortedInst.length - 1].dueDate;
    for (const inst of sortedInst) {
      const instAmt = nonNegativeCents(inst.amountCents);
      if (covered < instAmt) {
        foundNext = inst.dueDate;
        break;
      }
      covered -= instAmt;
    }
    nextDueDate = foundNext;
  }

  const soonLimitISO = addDaysToISO(referenceDateISO, 7);
  const hasUnpaid = remainingBalanceCents > 0;
  const isOverdue =
    hasUnpaid && Boolean(nextDueDate) && isValidISODate(nextDueDate) && nextDueDate < referenceDateISO;
  const isDueSoon =
    hasUnpaid &&
    !isOverdue &&
    Boolean(nextDueDate) &&
    isValidISODate(nextDueDate) &&
    nextDueDate <= soonLimitISO;

  let status: SupplierExpenseStatus;
  if (remainingBalanceCents === 0) {
    status = 'pago';
  } else if (isOverdue) {
    status = 'vencido';
  } else if (totalPaidCents > 0) {
    status = 'parcialmente_pago';
  } else {
    status = 'pendente';
  }

  return {
    expense,
    contractedAmountCents,
    totalPaidCents,
    remainingBalanceCents,
    nextDueDate,
    status,
    isOverdue,
    isDueSoon,
    payments,
  };
}

/**
 * Consolida fechamento financeiro e fluxo de caixa real da excursao (Secao 9).
 * - Receita consolidada = vendas diretas contratadas (bloqueios ativos) + repasses liquidos Caravanas (1x)
 * - Resultado estimado = Receita consolidada - custos totais contratados
 * - Fluxo de caixa (separado!) = (pagamentos recebidos diretos + repasses Caravanas) - pagamentos feitos a fornecedores
 */
export function computeExcursionClosing(params: {
  directSummaries: DirectPassengerSummary[];
  caravanasTransfers: CaravanasTransfer[];
  supplierSummaries: SupplierExpenseSummary[];
}): ExcursionClosingSummary {
  const { directSummaries, caravanasTransfers, supplierSummaries } = params;

  let activeDirectPassengersCount = 0;
  const activeBlockedSeatsSet = new Set<string>();
  let activeLapChildrenCount = 0;
  let paidCompleteCount = 0;
  let paidPartialCount = 0;
  let unpaidCount = 0;
  let releasedBlocksCount = 0;
  let cancelledPassengersCount = 0;

  let directContractedCents = 0;
  let directReceivedCents = 0;
  let directPendingCents = 0;
  let directPendingRefundsCents = 0;
  let archivedDirectPassengersCount = 0;
  let archivedDirectPaymentsCents = 0;

  for (const s of directSummaries) {
    if (s.passenger.deletedAt) {
      archivedDirectPassengersCount++;
      archivedDirectPaymentsCents += s.netReceivedCents;
      continue;
    }
    directReceivedCents += s.netReceivedCents;
    directPendingRefundsCents += s.pendingRefundCents;

    if (s.passenger.blockStatus === 'ativo') {
      activeDirectPassengersCount++;
      if (s.passenger.seatNumber) {
        activeBlockedSeatsSet.add(s.passenger.seatNumber);
      }
      if (s.passenger.hasLapChild) {
        activeLapChildrenCount++;
      }
      directContractedCents += s.chargedCents;
      directPendingCents += s.pendingBalanceCents;

      if (s.paymentStatus === 'pagamento_completo') paidCompleteCount++;
      else if (s.paymentStatus === 'pagamento_parcial') paidPartialCount++;
      else unpaidCount++;
    } else if (s.passenger.blockStatus === 'liberado') {
      releasedBlocksCount++;
    } else {
      cancelledPassengersCount++;
    }
  }

  const caravanasTransferCount = caravanasTransfers.length;
  const caravanasNetTotalCents = caravanasTransfers.reduce(
    (sum, t) => sum + nonNegativeCents(t.netAmountCents),
    0
  );

  let expensesContractedCents = 0;
  let expensesPaidCents = 0;
  let expensesPendingCents = 0;
  let overdueExpensesCount = 0;
  let dueSoonExpensesCount = 0;

  for (const exp of supplierSummaries) {
    expensesContractedCents += exp.contractedAmountCents;
    expensesPaidCents += exp.totalPaidCents;
    expensesPendingCents += exp.remainingBalanceCents;
    if (exp.isOverdue) overdueExpensesCount++;
    else if (exp.isDueSoon) dueSoonExpensesCount++;
  }

  const consolidatedRevenueCents = directContractedCents + caravanasNetTotalCents;
  const estimatedResultCents = consolidatedRevenueCents - expensesContractedCents;

  const cashReceivedCents = directReceivedCents + caravanasNetTotalCents;
  const cashPaidCents = expensesPaidCents;
  const cashBalanceCents = cashReceivedCents - cashPaidCents;

  return {
    activeDirectPassengersCount,
    activeBlockedSeats: Array.from(activeBlockedSeatsSet).sort(),
    activeLapChildrenCount,
    paidCompleteCount,
    paidPartialCount,
    unpaidCount,
    releasedBlocksCount,
    cancelledPassengersCount,
    directContractedCents,
    directReceivedCents,
    directPendingCents,
    directPendingRefundsCents,
    caravanasTransferCount,
    caravanasNetTotalCents,
    expensesCount: supplierSummaries.length,
    expensesContractedCents,
    expensesPaidCents,
    expensesPendingCents,
    overdueExpensesCount,
    dueSoonExpensesCount,
    consolidatedRevenueCents,
    estimatedResultCents,
    cashReceivedCents,
    cashPaidCents,
    cashBalanceCents,
    archivedDirectPassengersCount,
    archivedDirectPaymentsCents,
  };
}
