import {
  AgencyClientPayment,
  AgencyClientPaymentStatus,
  AgencyDashboardSummary,
  AgencyDocumentKind,
  AgencyFollowUp,
  AgencyFunnelStage,
  AgencyInquiry,
  AgencyLeadOrigin,
  AgencyOperation,
  AgencyOperationFinancialSummary,
  AgencyOperationStatus,
  AgencyPaymentMethod,
  AgencyProductType,
  AgencyQuote,
  AgencyQuoteStatus,
  AgencyRefundableClientPayment,
  AgencyRefundableSupplierPayment,
  AgencySupplierAllocationSummary,
  AgencySupplierPayment,
  AgencySupplierPaymentStatus,
  Client,
} from '../types/domain';
import { isValidISODate, todayISO } from './dates';
import { nonNegativeCents, toIntCents } from './money';

export interface AgencyProductMeta {
  id: AgencyProductType;
  label: string;
  shortLabel: string;
  usesDestination: boolean;
  usesReturnDate: boolean;
  usesTicketNumber: boolean;
  dateLabel: string;
  endDateLabel?: string;
}

export const AGENCY_PRODUCTS: AgencyProductMeta[] = [
  {
    id: 'aereo',
    label: 'Passagens aéreas',
    shortLabel: 'Aéreo',
    usesDestination: true,
    usesReturnDate: true,
    usesTicketNumber: true,
    dateLabel: 'Data de ida',
    endDateLabel: 'Data de volta',
  },
  {
    id: 'hospedagem',
    label: 'Hospedagens e resorts',
    shortLabel: 'Hospedagem',
    usesDestination: true,
    usesReturnDate: true,
    usesTicketNumber: false,
    dateLabel: 'Check-in',
    endDateLabel: 'Check-out',
  },
  {
    id: 'pacote',
    label: 'Pacotes de viagens',
    shortLabel: 'Pacote',
    usesDestination: true,
    usesReturnDate: true,
    usesTicketNumber: true,
    dateLabel: 'Data de embarque',
    endDateLabel: 'Data de retorno',
  },
  {
    id: 'ingresso',
    label: 'Ingressos de parques e atrações',
    shortLabel: 'Ingresso',
    usesDestination: true,
    usesReturnDate: false,
    usesTicketNumber: true,
    dateLabel: 'Data de utilização',
  },
  {
    id: 'transfer',
    label: 'Transfers',
    shortLabel: 'Transfer',
    usesDestination: true,
    usesReturnDate: false,
    usesTicketNumber: false,
    dateLabel: 'Data do serviço',
  },
  {
    id: 'seguro',
    label: 'Seguro viagem',
    shortLabel: 'Seguro',
    usesDestination: true,
    usesReturnDate: true,
    usesTicketNumber: true,
    dateLabel: 'Início da vigência',
    endDateLabel: 'Fim da vigência',
  },
  {
    id: 'chip',
    label: 'Chips internacionais',
    shortLabel: 'Chip',
    usesDestination: true,
    usesReturnDate: true,
    usesTicketNumber: false,
    dateLabel: 'Ativação',
    endDateLabel: 'Término',
  },
  {
    id: 'cruzeiro',
    label: 'Cruzeiros',
    shortLabel: 'Cruzeiro',
    usesDestination: true,
    usesReturnDate: true,
    usesTicketNumber: true,
    dateLabel: 'Embarque',
    endDateLabel: 'Desembarque',
  },
  {
    id: 'outro',
    label: 'Outros serviços turísticos',
    shortLabel: 'Outro',
    usesDestination: true,
    usesReturnDate: false,
    usesTicketNumber: false,
    dateLabel: 'Data de utilização',
  },
];

export const AGENCY_PRODUCT_MAP: Record<AgencyProductType, AgencyProductMeta> =
  Object.fromEntries(AGENCY_PRODUCTS.map((p) => [p.id, p])) as Record<
    AgencyProductType,
    AgencyProductMeta
  >;

export const AGENCY_LEAD_ORIGIN_LABELS: Record<AgencyLeadOrigin, string> = {
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  facebook: 'Facebook',
  site: 'Site',
  indicacao: 'Indicação',
  presencial: 'Presencial',
  outros: 'Outros',
};

export interface AgencyFunnelStageMeta {
  id: AgencyFunnelStage;
  label: string;
  order: number;
  tone: 'scheduled' | 'attention' | 'confirmed' | 'cancelled' | 'neutral';
  isOpen: boolean;
}

export const AGENCY_FUNNEL_STAGES: AgencyFunnelStageMeta[] = [
  { id: 'novo_contato', label: 'Novo contato', order: 1, tone: 'scheduled', isOpen: true },
  { id: 'em_atendimento', label: 'Em atendimento', order: 2, tone: 'scheduled', isOpen: true },
  { id: 'levantamento', label: 'Levantamento de necessidades', order: 3, tone: 'scheduled', isOpen: true },
  { id: 'em_cotacao', label: 'Em cotação', order: 4, tone: 'attention', isOpen: true },
  { id: 'cotacao_enviada', label: 'Cotação enviada', order: 5, tone: 'attention', isOpen: true },
  { id: 'aguardando_cliente', label: 'Aguardando cliente', order: 6, tone: 'attention', isOpen: true },
  { id: 'negociacao', label: 'Negociação', order: 7, tone: 'attention', isOpen: true },
  { id: 'venda_aprovada', label: 'Venda aprovada', order: 8, tone: 'confirmed', isOpen: false },
  { id: 'perdida', label: 'Perdida', order: 9, tone: 'cancelled', isOpen: false },
];

export const AGENCY_FUNNEL_STAGE_MAP: Record<AgencyFunnelStage, AgencyFunnelStageMeta> =
  Object.fromEntries(AGENCY_FUNNEL_STAGES.map((s) => [s.id, s])) as Record<
    AgencyFunnelStage,
    AgencyFunnelStageMeta
  >;

export interface AgencyQuoteStatusMeta {
  id: AgencyQuoteStatus;
  label: string;
  tone: 'scheduled' | 'attention' | 'confirmed' | 'cancelled' | 'neutral';
  isActive: boolean;
}

export const AGENCY_QUOTE_STATUSES: AgencyQuoteStatusMeta[] = [
  { id: 'em_elaboracao', label: 'Em elaboração', tone: 'scheduled', isActive: true },
  { id: 'enviada', label: 'Enviada ao cliente', tone: 'scheduled', isActive: true },
  { id: 'aguardando_resposta', label: 'Aguardando resposta', tone: 'attention', isActive: true },
  { id: 'em_negociacao', label: 'Em negociação', tone: 'attention', isActive: true },
  { id: 'aprovada', label: 'Aprovada', tone: 'confirmed', isActive: false },
  { id: 'recusada', label: 'Recusada', tone: 'cancelled', isActive: false },
  { id: 'expirada', label: 'Expirada', tone: 'neutral', isActive: false },
];

export const AGENCY_QUOTE_STATUS_MAP: Record<AgencyQuoteStatus, AgencyQuoteStatusMeta> =
  Object.fromEntries(AGENCY_QUOTE_STATUSES.map((s) => [s.id, s])) as Record<
    AgencyQuoteStatus,
    AgencyQuoteStatusMeta
  >;

export interface AgencyStatusMeta {
  id: AgencyOperationStatus;
  label: string;
  stage: 'cotacao' | 'venda' | 'encerrada';
  tone: 'scheduled' | 'attention' | 'confirmed' | 'neutral' | 'cancelled';
}

export const AGENCY_STATUSES: AgencyStatusMeta[] = [
  { id: 'nova_solicitacao', label: 'Nova solicitação', stage: 'cotacao', tone: 'scheduled' },
  { id: 'em_cotacao', label: 'Em cotação', stage: 'cotacao', tone: 'scheduled' },
  { id: 'cotacao_enviada', label: 'Cotação enviada', stage: 'cotacao', tone: 'attention' },
  { id: 'aguardando_cliente', label: 'Aguardando cliente', stage: 'cotacao', tone: 'attention' },
  { id: 'venda_aprovada', label: 'Venda aprovada', stage: 'venda', tone: 'confirmed' },
  { id: 'aprovada', label: 'Aprovada', stage: 'venda', tone: 'confirmed' },
  { id: 'reserva_solicitada', label: 'Reserva solicitada', stage: 'venda', tone: 'scheduled' },
  { id: 'aguardando_confirmacao', label: 'Aguardando confirmação', stage: 'venda', tone: 'attention' },
  { id: 'confirmada', label: 'Confirmada', stage: 'venda', tone: 'confirmed' },
  { id: 'emitida', label: 'Emitida', stage: 'venda', tone: 'confirmed' },
  { id: 'confirmada_emitida', label: 'Confirmada / Emitida', stage: 'venda', tone: 'confirmed' },
  { id: 'finalizada', label: 'Finalizada', stage: 'venda', tone: 'neutral' },
  { id: 'perdida', label: 'Perdida', stage: 'encerrada', tone: 'cancelled' },
  { id: 'cancelada', label: 'Cancelada', stage: 'encerrada', tone: 'cancelled' },
];

export const AGENCY_SALE_STATUS_IDS: AgencyOperationStatus[] = [
  'venda_aprovada',
  'reserva_solicitada',
  'aguardando_confirmacao',
  'confirmada',
  'emitida',
  'finalizada',
  'cancelada',
];

export const AGENCY_STATUS_MAP: Record<AgencyOperationStatus, AgencyStatusMeta> =
  Object.fromEntries(AGENCY_STATUSES.map((s) => [s.id, s])) as Record<
    AgencyOperationStatus,
    AgencyStatusMeta
  >;

export function getAdaptiveSaleStatusLabel(
  status: AgencyOperationStatus,
  productType: AgencyProductType
): string {
  if (status === 'emitida') {
    if (productType === 'aereo') return 'Bilhete emitido';
    if (productType === 'seguro') return 'Apólice emitida';
    if (productType === 'ingresso' || productType === 'chip') return 'Voucher / Código emitido';
    return 'Emitida';
  }
  if (status === 'confirmada') {
    if (productType === 'hospedagem') return 'Reserva confirmada no hotel';
    if (productType === 'cruzeiro') return 'Cabine confirmada';
    if (productType === 'transfer') return 'Transfer confirmado';
    return 'Confirmada';
  }
  return AGENCY_STATUS_MAP[status]?.label ?? status;
}

export const AGENCY_PAYMENT_METHOD_LABELS: Record<AgencyPaymentMethod, string> = {
  pix: 'Pix',
  cartao: 'Cartão',
  cartao_credito: 'Cartão de crédito',
  cartao_debito: 'Cartão de débito',
  dinheiro: 'Dinheiro',
  transferencia: 'Transferência',
  boleto: 'Boleto',
  outro: 'Outro',
};

export const AGENCY_DOCUMENT_KIND_LABELS: Record<AgencyDocumentKind, string> = {
  voucher: 'Voucher',
  bilhete: 'Bilhete / E-ticket',
  comprovante: 'Comprovante',
  cotacao: 'Cotação / Proposta',
  apolice: 'Apólice',
  outro: 'Outro documento',
};

export function isAgencySaleStatus(status: AgencyOperationStatus): boolean {
  return (
    status === 'aprovada' ||
    status === 'venda_aprovada' ||
    status === 'reserva_solicitada' ||
    status === 'aguardando_confirmacao' ||
    status === 'confirmada' ||
    status === 'emitida' ||
    status === 'confirmada_emitida' ||
    status === 'finalizada'
  );
}

export function isAgencyActiveQuoteStatus(status: AgencyOperationStatus): boolean {
  return (
    status === 'nova_solicitacao' ||
    status === 'em_cotacao' ||
    status === 'cotacao_enviada' ||
    status === 'aguardando_cliente'
  );
}

export type FollowUpTimingBucket =
  | 'atrasado'
  | 'hoje'
  | 'proximo'
  | 'concluido'
  | 'sem_followup';

export function classifyFollowUp(
  followUp: AgencyFollowUp | null | undefined,
  referenceDateISO: string = todayISO()
): FollowUpTimingBucket {
  if (!followUp) return 'sem_followup';
  if (followUp.status === 'concluido') return 'concluido';
  if (!isValidISODate(followUp.date)) return 'proximo';
  if (followUp.date < referenceDateISO) return 'atrasado';
  if (followUp.date === referenceDateISO) return 'hoje';
  return 'proximo';
}

/**
 * Calcula todos os saldos financeiros, lucro e status da operacao da Agencia.
 * Regras obrigatorias:
 * - Cotacao nunca entra em saldo cobrado/vendido/a receber/a pagar confirmado.
 * - Saldo do cliente = valor total cobrado - pagamentos recebidos (liquidos de estorno).
 * - Saldo do fornecedor = valor contratado - pagamentos realizados.
 * - Lucro bruto estimado = valor de venda - custo total da operacao.
 */
export function computeAgencyOperationFinancialSummary(
  operation: AgencyOperation,
  allClientPayments: AgencyClientPayment[],
  allSupplierPayments: AgencySupplierPayment[],
  referenceDateISO: string = todayISO()
): AgencyOperationFinancialSummary {
  const clientPayments = allClientPayments
    .filter((p) => p.operationId === operation.id)
    .sort((a, b) => `${a.date}_${a.createdAt}`.localeCompare(`${b.date}_${b.createdAt}`));

  const supplierPayments = allSupplierPayments
    .filter((p) => p.operationId === operation.id)
    .sort((a, b) =>
      `${a.paidDate}_${a.createdAt}`.localeCompare(`${b.paidDate}_${b.createdAt}`)
    );

  let clientTotalPaidCents = 0;
  let clientTotalRefundedCents = 0;
  const refundedByPaymentId = new Map<string, number>();

  for (const tx of clientPayments) {
    if (tx.type === 'pagamento') {
      clientTotalPaidCents += nonNegativeCents(tx.amountCents);
    } else if (tx.type === 'estorno') {
      const amt = nonNegativeCents(tx.amountCents);
      clientTotalRefundedCents += amt;
      if (tx.reversedPaymentId) {
        refundedByPaymentId.set(
          tx.reversedPaymentId,
          (refundedByPaymentId.get(tx.reversedPaymentId) ?? 0) + amt
        );
      }
    }
  }

  const refundableClientPayments: AgencyRefundableClientPayment[] = clientPayments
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

  const clientNetReceivedCents = Math.max(
    0,
    clientTotalPaidCents - clientTotalRefundedCents
  );

  let supplierGrossPaidCents = 0;
  let supplierTotalRefundedCents = 0;
  const supRefundedByPaymentId = new Map<string, number>();

  for (const sp of supplierPayments) {
    const amt = nonNegativeCents(sp.amountCents);
    if (sp.type === 'estorno') {
      supplierTotalRefundedCents += amt;
      if (sp.reversedPaymentId) {
        supRefundedByPaymentId.set(
          sp.reversedPaymentId,
          (supRefundedByPaymentId.get(sp.reversedPaymentId) ?? 0) + amt
        );
      }
    } else {
      supplierGrossPaidCents += amt;
    }
  }

  const supplierPaidCents = Math.max(
    0,
    supplierGrossPaidCents - supplierTotalRefundedCents
  );

  const refundableSupplierPayments: AgencyRefundableSupplierPayment[] = supplierPayments
    .filter((p) => p.type !== 'estorno')
    .map((p) => {
      const refundedAmountCents = supRefundedByPaymentId.get(p.id) ?? 0;
      const availableToRefundCents = Math.max(
        0,
        nonNegativeCents(p.amountCents) - refundedAmountCents
      );
      return {
        paymentId: p.id,
        paidDate: p.paidDate,
        method: p.method,
        notes: p.notes,
        allocationId: p.allocationId,
        originalAmountCents: nonNegativeCents(p.amountCents),
        refundedAmountCents,
        availableToRefundCents,
      };
    });

  const isActiveSale =
    operation.isSale &&
    operation.status !== 'cancelada' &&
    operation.status !== 'perdida';
  const isActiveQuote = !operation.isSale && isAgencyActiveQuoteStatus(operation.status);

  const effectiveSaleValueCents = operation.isSale
    ? nonNegativeCents(operation.salePriceCents)
    : nonNegativeCents(operation.quotedSalePriceCents);
  const effectiveCostValueCents = operation.isSale
    ? nonNegativeCents(operation.supplierCostCents)
    : nonNegativeCents(operation.quotedSupplierCostCents);

  const estimatedProfitCents = toIntCents(
    effectiveSaleValueCents - effectiveCostValueCents
  );
  const marginPercent =
    effectiveSaleValueCents > 0
      ? Number(((estimatedProfitCents / effectiveSaleValueCents) * 100).toFixed(1))
      : 0;

  let clientChargedCents = 0;
  let clientPendingBalanceCents = 0;
  let clientPendingRefundCents = 0;
  let clientPaymentStatus: AgencyClientPaymentStatus = 'cotacao';

  let supplierContractedCents = 0;
  let supplierPendingBalanceCents = 0;
  let supplierPaymentStatus: AgencySupplierPaymentStatus = 'cotacao';
  let isSupplierOverdue = false;

  if (operation.status === 'cancelada') {
    if (clientNetReceivedCents > 0) {
      clientPaymentStatus = 'devolucao_pendente';
      clientPendingRefundCents = clientNetReceivedCents;
    } else {
      clientPaymentStatus = 'cancelado';
    }

    if (operation.isSale && supplierPaidCents > 0) {
      supplierContractedCents = nonNegativeCents(operation.supplierCostCents);
      supplierPendingBalanceCents = 0;
      supplierPaymentStatus = 'pago';
    } else {
      supplierPaymentStatus = 'sem_custo';
    }
  } else if (!isActiveSale) {
    clientPaymentStatus = 'cotacao';
    supplierPaymentStatus = 'cotacao';
  } else {
    clientChargedCents = nonNegativeCents(operation.salePriceCents);
    clientPendingBalanceCents = Math.max(0, clientChargedCents - clientNetReceivedCents);

    if (clientChargedCents === 0 && clientNetReceivedCents === 0) {
      clientPaymentStatus = 'nao_pagou';
    } else if (clientNetReceivedCents === 0) {
      clientPaymentStatus = 'nao_pagou';
    } else if (clientNetReceivedCents < clientChargedCents) {
      clientPaymentStatus = 'parcialmente_pago';
    } else {
      clientPaymentStatus = 'pago_integralmente';
    }

    supplierContractedCents = nonNegativeCents(operation.supplierCostCents);
    supplierPendingBalanceCents = Math.max(
      0,
      supplierContractedCents - supplierPaidCents
    );

    isSupplierOverdue =
      supplierPendingBalanceCents > 0 &&
      Boolean(operation.supplierDueDate) &&
      isValidISODate(operation.supplierDueDate) &&
      operation.supplierDueDate < referenceDateISO;

    if (supplierContractedCents === 0) {
      supplierPaymentStatus = 'sem_custo';
    } else if (supplierPendingBalanceCents === 0) {
      supplierPaymentStatus = 'pago';
    } else if (isSupplierOverdue) {
      supplierPaymentStatus = 'vencido';
    } else if (supplierPaidCents > 0) {
      supplierPaymentStatus = 'parcialmente_pago';
    } else {
      supplierPaymentStatus = 'pendente';
    }
  }

  let supplierAllocationSummaries: AgencySupplierAllocationSummary[] | undefined;
  if (operation.supplierAllocations && operation.supplierAllocations.length > 0) {
    const validIds = new Set(operation.supplierAllocations.map((a) => a.id));
    const paysByAlloc = new Map<string, AgencySupplierPayment[]>();
    let unassignedNetCents = 0;

    for (const sp of supplierPayments) {
      if (sp.allocationId && validIds.has(sp.allocationId)) {
        const list = paysByAlloc.get(sp.allocationId) ?? [];
        list.push(sp);
        paysByAlloc.set(sp.allocationId, list);
      } else {
        unassignedNetCents +=
          sp.type === 'estorno'
            ? -nonNegativeCents(sp.amountCents)
            : nonNegativeCents(sp.amountCents);
      }
    }

    let remainingUnassigned = Math.max(0, unassignedNetCents);
    supplierAllocationSummaries = operation.supplierAllocations.map((alloc) => {
      const allocPays = paysByAlloc.get(alloc.id) ?? [];
      let g = 0;
      let r = 0;
      for (const p of allocPays) {
        if (p.type === 'estorno') r += nonNegativeCents(p.amountCents);
        else g += nonNegativeCents(p.amountCents);
      }
      const directNet = Math.max(0, g - r);
      const contracted = nonNegativeCents(alloc.contractedCostCents);
      const extraCredit =
        remainingUnassigned > 0
          ? Math.min(remainingUnassigned, Math.max(0, contracted - directNet))
          : 0;
      remainingUnassigned -= extraCredit;

      const netPaidCents = directNet + extraCredit;
      const pendingBalanceCents =
        isActiveSale ? Math.max(0, contracted - netPaidCents) : 0;
      const isOverdue =
        isActiveSale &&
        pendingBalanceCents > 0 &&
        Boolean(alloc.dueDate) &&
        isValidISODate(alloc.dueDate) &&
        alloc.dueDate < referenceDateISO;

      let status: AgencySupplierPaymentStatus;
      if (!isActiveSale && operation.status !== 'cancelada') {
        status = 'cotacao';
      } else if (contracted === 0) {
        status = 'sem_custo';
      } else if (pendingBalanceCents === 0) {
        status = 'pago';
      } else if (isOverdue) {
        status = 'vencido';
      } else if (netPaidCents > 0) {
        status = 'parcialmente_pago';
      } else {
        status = 'pendente';
      }

      return {
        allocation: alloc,
        grossPaidCents: g + extraCredit,
        refundedCents: r,
        netPaidCents,
        pendingBalanceCents,
        status,
        isOverdue,
        payments: allocPays,
      };
    });

    if (isActiveSale && supplierAllocationSummaries.some((s) => s.isOverdue)) {
      isSupplierOverdue = true;
      if (supplierPendingBalanceCents > 0) {
        supplierPaymentStatus = 'vencido';
      }
    }
  }

  const cancelledImpactCents =
    operation.status === 'cancelada' && operation.isSale
      ? -Math.max(0, supplierPaidCents - nonNegativeCents(operation.supplierCreditCents ?? 0))
      : 0;

  return {
    operation,
    isActiveSale,
    isActiveQuote,
    effectiveSaleValueCents,
    effectiveCostValueCents,
    estimatedProfitCents,
    marginPercent,
    clientChargedCents,
    clientTotalPaidCents,
    clientTotalRefundedCents,
    clientNetReceivedCents,
    clientPendingBalanceCents,
    clientPendingRefundCents,
    clientPaymentStatus,
    clientPayments,
    refundableClientPayments,
    supplierContractedCents,
    supplierPaidCents,
    supplierGrossPaidCents,
    supplierTotalRefundedCents,
    supplierPendingBalanceCents,
    supplierPaymentStatus,
    isSupplierOverdue,
    supplierPayments,
    refundableSupplierPayments,
    supplierAllocationSummaries,
    cancelledImpactCents,
  };
}

export function validateAgencyClientPayment(params: {
  summary: AgencyOperationFinancialSummary;
  type: 'pagamento' | 'estorno';
  amountCents: number;
  date: string;
  reversedPaymentId?: string;
  notes?: string;
}): { valid: boolean; error?: string } {
  const { summary, type, amountCents, date, reversedPaymentId, notes } = params;
  if (!Number.isInteger(amountCents) || amountCents <= 0) {
    return { valid: false, error: 'O valor do lançamento deve ser maior que zero.' };
  }
  if (!isValidISODate(date)) {
    return { valid: false, error: 'Informe uma data válida.' };
  }

  if (type === 'pagamento') {
    if (!summary.operation.isSale) {
      return {
        valid: false,
        error:
          'Esta operação ainda é uma cotação. Converta em venda antes de registrar recebimentos do cliente.',
      };
    }
    if (
      summary.operation.status === 'cancelada' ||
      summary.operation.status === 'perdida'
    ) {
      return {
        valid: false,
        error: 'Não é possível registrar novo recebimento em operação cancelada ou perdida.',
      };
    }
    if (summary.clientChargedCents <= 0) {
      return {
        valid: false,
        error: 'Defina o valor total de venda antes de registrar recebimentos.',
      };
    }
    if (summary.clientPendingBalanceCents <= 0) {
      return { valid: false, error: 'O saldo do cliente já está quitado.' };
    }
    if (amountCents > summary.clientPendingBalanceCents) {
      return {
        valid: false,
        error:
          'O valor informado ultrapassa o saldo pendente do cliente. Ajuste o valor de venda se houver acréscimo.',
      };
    }
  } else {
    if (!(notes || '').trim()) {
      return {
        valid: false,
        error: 'Informe o motivo do estorno ao cliente para registro de auditoria.',
      };
    }
    if (!reversedPaymentId) {
      return {
        valid: false,
        error: 'Selecione o pagamento original do cliente a ser estornado.',
      };
    }
    const target = summary.refundableClientPayments.find(
      (p) => p.paymentId === reversedPaymentId
    );
    if (!target) {
      return { valid: false, error: 'Pagamento original não encontrado.' };
    }
    if (target.availableToRefundCents <= 0) {
      return { valid: false, error: 'Este pagamento já foi integralmente estornado.' };
    }
    if (amountCents > target.availableToRefundCents) {
      return {
        valid: false,
        error: 'O valor do estorno excede o saldo disponível daquele recebimento.',
      };
    }
    if (amountCents > summary.clientNetReceivedCents) {
      return {
        valid: false,
        error: 'O estorno excede o valor líquido recebido nesta operação.',
      };
    }
  }

  return { valid: true };
}

export function validateAgencySupplierPayment(params: {
  summary: AgencyOperationFinancialSummary;
  type?: 'pagamento' | 'estorno';
  amountCents: number;
  paidDate: string;
  reversedPaymentId?: string;
  allocationId?: string;
  reason?: string;
  notes?: string;
}): { valid: boolean; error?: string } {
  const {
    summary,
    type = 'pagamento',
    amountCents,
    paidDate,
    reversedPaymentId,
    allocationId,
    reason,
    notes,
  } = params;
  if (!Number.isInteger(amountCents) || amountCents <= 0) {
    return {
      valid: false,
      error:
        type === 'estorno'
          ? 'O valor do estorno/devolução do fornecedor deve ser maior que zero.'
          : 'O valor pago ao fornecedor deve ser maior que zero.',
    };
  }
  if (!isValidISODate(paidDate)) {
    return { valid: false, error: 'Informe uma data de pagamento válida.' };
  }
  if (!summary.operation.isSale) {
    return {
      valid: false,
      error:
        'Converta a cotação em venda antes de registrar pagamentos ao fornecedor.',
    };
  }

  if (type === 'pagamento') {
    if (
      summary.operation.status === 'cancelada' ||
      summary.operation.status === 'perdida'
    ) {
      return {
        valid: false,
        error: 'Operação cancelada ou perdida não aceita novos pagamentos ao fornecedor.',
      };
    }
    if (summary.supplierContractedCents <= 0) {
      return {
        valid: false,
        error: 'Informe o custo contratado do fornecedor antes de registrar pagamentos.',
      };
    }
    if (summary.supplierPendingBalanceCents <= 0) {
      return { valid: false, error: 'O saldo deste fornecedor já está integralmente pago.' };
    }
    if (amountCents > summary.supplierPendingBalanceCents) {
      return {
        valid: false,
        error:
          'O valor informado ultrapassa o saldo pendente do fornecedor. Ajuste o custo contratado caso tenha mudado.',
      };
    }
    if (allocationId && summary.supplierAllocationSummaries) {
      const allocSum = summary.supplierAllocationSummaries.find(
        (a) => a.allocation.id === allocationId
      );
      if (!allocSum) {
        return { valid: false, error: 'Componente de fornecedor não encontrado nesta venda.' };
      }
      if (amountCents > allocSum.pendingBalanceCents) {
        return {
          valid: false,
          error: `O valor ultrapassa o saldo pendente deste fornecedor (${allocSum.allocation.supplierName || allocSum.allocation.title}).`,
        };
      }
    }
    return { valid: true };
  }

  if (!(reason || notes || '').trim()) {
    return {
      valid: false,
      error: 'Informe o motivo do estorno/devolução do fornecedor.',
    };
  }
  if (!reversedPaymentId) {
    return {
      valid: false,
      error: 'Selecione o pagamento original ao fornecedor a ser estornado.',
    };
  }
  const target = (summary.refundableSupplierPayments ?? []).find(
    (p) => p.paymentId === reversedPaymentId
  );
  if (!target) {
    return { valid: false, error: 'Pagamento original ao fornecedor não encontrado.' };
  }
  if (target.availableToRefundCents <= 0) {
    return { valid: false, error: 'Este pagamento já foi integralmente estornado.' };
  }
  if (amountCents > target.availableToRefundCents) {
    return {
      valid: false,
      error: 'O valor do estorno excede o saldo disponível daquele pagamento.',
    };
  }
  if (amountCents > summary.supplierPaidCents) {
    return {
      valid: false,
      error: 'O estorno excede o valor líquido já pago ao fornecedor.',
    };
  }
  return { valid: true };
}

const MONTH_ABBR_PT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

function formatMonthLabel(monthKey: string): string {
  const [year, month] = monthKey.split('-');
  const idx = Number(month) - 1;
  if (!year || !Number.isInteger(idx) || idx < 0 || idx > 11) return monthKey;
  return `${MONTH_ABBR_PT[idx]}/${year}`;
}

export function getOperationFilterDateISO(operation: AgencyOperation): string {
  return (
    operation.convertedToSaleAt?.slice(0, 10) ||
    operation.travelStartDate ||
    operation.createdAt.slice(0, 10)
  );
}

/**
 * Consolida indicadores e relatorios da Agencia (100% isolados do modulo Excursoes).
 */
export function computeAgencyDashboardSummary(
  summaries: AgencyOperationFinancialSummary[],
  filters?: {
    periodStart?: string;
    periodEnd?: string;
    productType?: AgencyProductType | 'todos';
  }
): AgencyDashboardSummary {
  const scoped = summaries.filter((s) => {
    if (
      filters?.productType &&
      filters.productType !== 'todos' &&
      s.operation.productType !== filters.productType
    ) {
      return false;
    }
    const refDate = getOperationFilterDateISO(s.operation);
    if (filters?.periodStart && refDate < filters.periodStart) return false;
    if (filters?.periodEnd && refDate > filters.periodEnd) return false;
    return true;
  });

  let activeQuotesCount = 0;
  let quotesInNegotiationValueCents = 0;
  let approvedQuotesCount = 0;
  let lostQuotesCount = 0;
  let confirmedSalesCount = 0;
  let confirmedOrIssuedCount = 0;
  let finalizedSalesCount = 0;
  let cancelledOperationsCount = 0;

  let totalSoldCents = 0;
  let totalReceivedCents = 0;
  let totalClientPendingCents = 0;
  let totalClientPendingRefundCents = 0;
  let totalSupplierContractedCents = 0;
  let totalSupplierPaidCents = 0;
  let totalSupplierPendingCents = 0;

  const byProductMap = new Map<
    AgencyProductType,
    {
      productType: AgencyProductType;
      operationsCount: number;
      quotesCount: number;
      salesCount: number;
      soldCents: number;
      costCents: number;
      receivedCents: number;
      profitCents: number;
    }
  >();

  for (const prod of AGENCY_PRODUCTS) {
    byProductMap.set(prod.id, {
      productType: prod.id,
      operationsCount: 0,
      quotesCount: 0,
      salesCount: 0,
      soldCents: 0,
      costCents: 0,
      receivedCents: 0,
      profitCents: 0,
    });
  }

  const byMonthMap = new Map<
    string,
    {
      monthKey: string;
      label: string;
      salesCount: number;
      soldCents: number;
      costCents: number;
      receivedCents: number;
      profitCents: number;
    }
  >();

  let cancelledLossCents = 0;
  for (const s of scoped) {
    const op = s.operation;
    const prodBucket = byProductMap.get(op.productType)!;
    prodBucket.operationsCount++;

    if (op.status === 'perdida') {
      lostQuotesCount++;
    } else if (op.status === 'cancelada') {
      cancelledOperationsCount++;
    }

    if (s.isActiveQuote) {
      activeQuotesCount++;
      quotesInNegotiationValueCents += nonNegativeCents(op.quotedSalePriceCents);
      prodBucket.quotesCount++;
    }

    if (op.convertedToSaleAt && op.status !== 'cancelada') {
      approvedQuotesCount++;
    }

    if (s.isActiveSale) {
      confirmedSalesCount++;
      if (
        op.status === 'confirmada' ||
        op.status === 'emitida' ||
        op.status === 'confirmada_emitida' ||
        op.status === 'finalizada'
      ) {
        confirmedOrIssuedCount++;
      }
      if (op.status === 'finalizada') {
        finalizedSalesCount++;
      }

      totalSoldCents += s.clientChargedCents;
      totalReceivedCents += s.clientNetReceivedCents;
      totalClientPendingCents += s.clientPendingBalanceCents;

      totalSupplierContractedCents += s.supplierContractedCents;
      totalSupplierPaidCents += s.supplierPaidCents;
      totalSupplierPendingCents += s.supplierPendingBalanceCents;

      prodBucket.salesCount++;
      prodBucket.soldCents += s.clientChargedCents;
      prodBucket.costCents += s.supplierContractedCents;
      prodBucket.receivedCents += s.clientNetReceivedCents;
      prodBucket.profitCents += s.estimatedProfitCents;

      const monthKey = getOperationFilterDateISO(op).slice(0, 7) || 'sem-data';
      const existingMonth = byMonthMap.get(monthKey) ?? {
        monthKey,
        label: formatMonthLabel(monthKey),
        salesCount: 0,
        soldCents: 0,
        costCents: 0,
        receivedCents: 0,
        profitCents: 0,
      };
      existingMonth.salesCount++;
      existingMonth.soldCents += s.clientChargedCents;
      existingMonth.costCents += s.supplierContractedCents;
      existingMonth.receivedCents += s.clientNetReceivedCents;
      existingMonth.profitCents += s.estimatedProfitCents;
      byMonthMap.set(monthKey, existingMonth);
    } else if (op.status === 'cancelada') {
      totalReceivedCents += s.clientNetReceivedCents;
      totalClientPendingRefundCents += s.clientPendingRefundCents;
      totalSupplierPaidCents += s.supplierPaidCents;
      cancelledLossCents += s.cancelledImpactCents ?? 0;
    }
  }

  const estimatedProfitCents = toIntCents(
    totalSoldCents - totalSupplierContractedCents + cancelledLossCents
  );
  const averageMarginPercent =
    totalSoldCents > 0
      ? Number(((estimatedProfitCents / totalSoldCents) * 100).toFixed(1))
      : 0;

  const conversionBase = confirmedSalesCount + lostQuotesCount + activeQuotesCount;
  const conversionRatePercent =
    conversionBase > 0
      ? Number(((confirmedSalesCount / conversionBase) * 100).toFixed(1))
      : 0;

  const byProductType = Array.from(byProductMap.values()).filter(
    (b) => b.operationsCount > 0
  );
  const byPeriodMonth = Array.from(byMonthMap.values()).sort((a, b) =>
    b.monthKey.localeCompare(a.monthKey)
  );

  return {
    totalOperationsCount: scoped.length,
    activeQuotesCount,
    quotesInNegotiationValueCents,
    approvedQuotesCount,
    lostQuotesCount,
    conversionRatePercent,
    confirmedSalesCount,
    confirmedOrIssuedCount,
    finalizedSalesCount,
    cancelledOperationsCount,
    totalSoldCents,
    totalReceivedCents,
    totalClientPendingCents,
    totalClientPendingRefundCents,
    totalSupplierContractedCents,
    totalSupplierPaidCents,
    totalSupplierPendingCents,
    estimatedProfitCents,
    averageMarginPercent,
    byProductType,
    byPeriodMonth,
  };
}

export interface AgencyCrmOverviewReport {
  totalClientsCount: number;
  newClientsInPeriodCount: number;
  inquiriesInProgressCount: number;
  openOpportunitiesCount: number;
  quotesInProgressCount: number;
  quotesAwaitingResponseCount: number;
  quotesTotalCount: number;
  quotesApprovedCount: number;
  quotesRefusedOrExpiredCount: number;
  quoteConversionRatePercent: number;
  confirmedSalesCount: number;
  totalSoldCents: number;
  totalReceivedCents: number;
  totalClientPendingCents: number;
  totalSupplierPaidCents: number;
  totalSupplierPendingCents: number;
  estimatedProfitCents: number;
  averageMarginPercent: number;
  followUpsOverdueCount: number;
  followUpsTodayCount: number;
  followUpsUpcomingCount: number;
  byProductType: Array<{
    productType: AgencyProductType;
    quotesCount: number;
    salesCount: number;
    soldCents: number;
    costCents: number;
    receivedCents: number;
    profitCents: number;
  }>;
  byAssignedTo: Array<{
    assignedTo: string;
    inquiriesCount: number;
    quotesCount: number;
    salesCount: number;
    soldCents: number;
    receivedCents: number;
    profitCents: number;
  }>;
  byPeriodMonth: Array<{
    monthKey: string;
    label: string;
    salesCount: number;
    soldCents: number;
    costCents: number;
    receivedCents: number;
    profitCents: number;
  }>;
}

export function computeAgencyCrmOverviewReport(params: {
  clients: Client[];
  inquiries: AgencyInquiry[];
  quotes: AgencyQuote[];
  operationSummaries: AgencyOperationFinancialSummary[];
  filters?: {
    periodStart?: string;
    periodEnd?: string;
    productType?: AgencyProductType | 'todos';
    assignedTo?: string;
  };
  referenceDateISO?: string;
}): AgencyCrmOverviewReport {
  const {
    clients,
    inquiries,
    quotes,
    operationSummaries,
    filters,
    referenceDateISO = todayISO(),
  } = params;

  const matchesPeriod = (isoDate: string): boolean => {
    const day = (isoDate || '').slice(0, 10);
    if (filters?.periodStart && day < filters.periodStart) return false;
    if (filters?.periodEnd && day > filters.periodEnd) return false;
    return true;
  };

  const matchesResponsible = (person: string | undefined): boolean => {
    if (!filters?.assignedTo || filters.assignedTo === 'todos') return true;
    return (person || '').trim().toLowerCase() === filters.assignedTo.trim().toLowerCase();
  };

  const newClientsInPeriodCount = clients.filter((c) => {
    const ref = c.firstContactDate || c.createdAt.slice(0, 10);
    if (!matchesPeriod(ref)) return false;
    if (!matchesResponsible(c.assignedTo)) return false;
    return true;
  }).length;

  const scopedInquiries = inquiries.filter((inq) => {
    if (
      filters?.productType &&
      filters.productType !== 'todos' &&
      inq.productType !== filters.productType
    ) {
      return false;
    }
    if (!matchesPeriod(inq.contactDate || inq.createdAt.slice(0, 10))) return false;
    if (!matchesResponsible(inq.assignedTo)) return false;
    return true;
  });

  const scopedQuotes = quotes.filter((q) => {
    if (
      filters?.productType &&
      filters.productType !== 'todos' &&
      q.productType !== filters.productType
    ) {
      return false;
    }
    if (!matchesPeriod(q.createdAt.slice(0, 10))) return false;
    if (!matchesResponsible(q.assignedTo)) return false;
    return true;
  });

  const scopedOps = operationSummaries.filter((s) => {
    if (
      filters?.productType &&
      filters.productType !== 'todos' &&
      s.operation.productType !== filters.productType
    ) {
      return false;
    }
    if (!matchesPeriod(getOperationFilterDateISO(s.operation))) return false;
    if (!matchesResponsible(s.operation.assignedTo)) return false;
    return true;
  });

  let inquiriesInProgressCount = 0;
  let openOpportunitiesCount = 0;
  let followUpsOverdueCount = 0;
  let followUpsTodayCount = 0;
  let followUpsUpcomingCount = 0;

  for (const inq of scopedInquiries) {
    if (inq.archivedAt) continue;
    const isOpen = AGENCY_FUNNEL_STAGE_MAP[inq.stage]?.isOpen ?? false;
    if (isOpen) {
      openOpportunitiesCount++;
      if (inq.stage !== 'novo_contato') {
        inquiriesInProgressCount++;
      }
      const bucket = classifyFollowUp(inq.nextFollowUp, referenceDateISO);
      if (bucket === 'atrasado') followUpsOverdueCount++;
      else if (bucket === 'hoje') followUpsTodayCount++;
      else if (bucket === 'proximo') followUpsUpcomingCount++;
    }
  }

  let quotesInProgressCount = 0;
  let quotesAwaitingResponseCount = 0;
  let quotesApprovedCount = 0;
  let quotesRefusedOrExpiredCount = 0;

  for (const q of scopedQuotes) {
    if (q.status === 'em_elaboracao' || q.status === 'em_negociacao') {
      quotesInProgressCount++;
    } else if (q.status === 'enviada' || q.status === 'aguardando_resposta') {
      quotesAwaitingResponseCount++;
    } else if (q.status === 'aprovada') {
      quotesApprovedCount++;
    } else if (q.status === 'recusada' || q.status === 'expirada') {
      quotesRefusedOrExpiredCount++;
    }
  }

  // Tambem considera operacoes legadas ainda em fase de cotacao para consistencia
  for (const s of scopedOps) {
    if (s.isActiveQuote) {
      if (
        s.operation.status === 'cotacao_enviada' ||
        s.operation.status === 'aguardando_cliente'
      ) {
        quotesAwaitingResponseCount++;
      } else {
        quotesInProgressCount++;
      }
    }
  }

  const baseDash = computeAgencyDashboardSummary(scopedOps);
  const totalQuotesDenominator =
    scopedQuotes.length > 0
      ? scopedQuotes.length
      : baseDash.confirmedSalesCount + baseDash.lostQuotesCount + baseDash.activeQuotesCount;
  const effectiveApproved =
    scopedQuotes.length > 0 ? quotesApprovedCount : baseDash.confirmedSalesCount;
  const quoteConversionRatePercent =
    totalQuotesDenominator > 0
      ? Number(((effectiveApproved / totalQuotesDenominator) * 100).toFixed(1))
      : 0;

  // Breakdown por produto (unificando cotacoes e vendas)
  const productMap = new Map<
    AgencyProductType,
    {
      productType: AgencyProductType;
      quotesCount: number;
      salesCount: number;
      soldCents: number;
      costCents: number;
      receivedCents: number;
      profitCents: number;
    }
  >();
  for (const p of AGENCY_PRODUCTS) {
    productMap.set(p.id, {
      productType: p.id,
      quotesCount: 0,
      salesCount: 0,
      soldCents: 0,
      costCents: 0,
      receivedCents: 0,
      profitCents: 0,
    });
  }
  for (const q of scopedQuotes) {
    productMap.get(q.productType)!.quotesCount++;
  }
  for (const b of baseDash.byProductType) {
    const target = productMap.get(b.productType)!;
    target.quotesCount += b.quotesCount;
    target.salesCount += b.salesCount;
    target.soldCents += b.soldCents;
    target.costCents += b.costCents;
    target.receivedCents += b.receivedCents;
    target.profitCents += b.profitCents;
  }

  // Breakdown por responsavel
  const respMap = new Map<
    string,
    {
      assignedTo: string;
      inquiriesCount: number;
      quotesCount: number;
      salesCount: number;
      soldCents: number;
      receivedCents: number;
      profitCents: number;
    }
  >();
  const ensureResp = (name: string | undefined) => {
    const key = (name || '').trim() || 'Não atribuído';
    let entry = respMap.get(key);
    if (!entry) {
      entry = {
        assignedTo: key,
        inquiriesCount: 0,
        quotesCount: 0,
        salesCount: 0,
        soldCents: 0,
        receivedCents: 0,
        profitCents: 0,
      };
      respMap.set(key, entry);
    }
    return entry;
  };
  for (const inq of scopedInquiries) {
    ensureResp(inq.assignedTo).inquiriesCount++;
  }
  for (const q of scopedQuotes) {
    ensureResp(q.assignedTo).quotesCount++;
  }
  for (const s of scopedOps) {
    if (s.isActiveSale) {
      const entry = ensureResp(s.operation.assignedTo);
      entry.salesCount++;
      entry.soldCents += s.clientChargedCents;
      entry.receivedCents += s.clientNetReceivedCents;
      entry.profitCents += s.estimatedProfitCents;
    }
  }

  return {
    totalClientsCount: clients.length,
    newClientsInPeriodCount,
    inquiriesInProgressCount,
    openOpportunitiesCount,
    quotesInProgressCount,
    quotesAwaitingResponseCount,
    quotesTotalCount: scopedQuotes.length || baseDash.activeQuotesCount + effectiveApproved,
    quotesApprovedCount: effectiveApproved,
    quotesRefusedOrExpiredCount:
      scopedQuotes.length > 0 ? quotesRefusedOrExpiredCount : baseDash.lostQuotesCount,
    quoteConversionRatePercent,
    confirmedSalesCount: baseDash.confirmedSalesCount,
    totalSoldCents: baseDash.totalSoldCents,
    totalReceivedCents: baseDash.totalReceivedCents,
    totalClientPendingCents: baseDash.totalClientPendingCents,
    totalSupplierPaidCents: baseDash.totalSupplierPaidCents,
    totalSupplierPendingCents: baseDash.totalSupplierPendingCents,
    estimatedProfitCents: baseDash.estimatedProfitCents,
    averageMarginPercent: baseDash.averageMarginPercent,
    followUpsOverdueCount,
    followUpsTodayCount,
    followUpsUpcomingCount,
    byProductType: Array.from(productMap.values()).filter(
      (b) => b.quotesCount > 0 || b.salesCount > 0
    ),
    byAssignedTo: Array.from(respMap.values()).sort(
      (a, b) => b.soldCents - a.soldCents
    ),
    byPeriodMonth: baseDash.byPeriodMonth,
  };
}
