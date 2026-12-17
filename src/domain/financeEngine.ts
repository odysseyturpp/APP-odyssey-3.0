import {
  AgencyClientPayment,
  AgencyOperation,
  AgencySupplierPayment,
  CaravanasTransfer,
  DirectPassenger,
  DirectPassengerPayment,
  Excursion,
  ManualFinanceEntry,
  ManualFinanceEntryStatus,
  ManualFinanceEntryType,
  ManualFinancePayment,
  Participant,
  PaymentTransaction,
  Reservation,
  SupplierExpense,
  SupplierPayment,
} from '../types/domain';
import {
  AGENCY_PRODUCT_MAP,
  computeAgencyOperationFinancialSummary,
} from './agencyEngine';
import {
  computeDirectPassengerSummary,
  computeExcursionClosing,
  computeSupplierExpenseSummary,
} from './closingEngine';
import { computeParticipantFinancialSummary } from './rules';
import { getExcursionLifecycleStatus, isValidISODate, todayISO } from './dates';

export type FinanceOriginFilter = 'todos' | 'agencia' | 'excursoes' | 'manual';

export const MANUAL_EXPENSE_CATEGORIES: string[] = [
  'Despesas administrativas',
  'Despesas operacionais',
  'Marketing e divulgação',
  'Impostos e taxas',
  'Sistemas e ferramentas',
  'Pró-labore e equipe',
  'Outras despesas',
];

export const MANUAL_REVENUE_CATEGORIES: string[] = [
  'Serviços de consultoria',
  'Comissões avulsas',
  'Outras receitas',
];

export const MANUAL_PAYMENT_METHOD_LABELS: Record<string, string> = {
  pix: 'PIX',
  cartao_credito: 'Cartão de crédito',
  cartao_debito: 'Cartão de débito',
  dinheiro: 'Dinheiro',
  transferencia: 'Transferência',
  boleto: 'Boleto',
  outro: 'Outro',
};

export interface ManualFinanceEntrySummary {
  entry: ManualFinanceEntry;
  totalAmountCents: number;
  totalMovedCents: number;
  totalReversedCents: number;
  netSettledCents: number;
  remainingBalanceCents: number;
  nextDueDate: string;
  status: ManualFinanceEntryStatus;
  isOverdue: boolean;
  isDueSoon: boolean;
  payments: ManualFinancePayment[];
}

export interface ConsolidatedRevenueItem {
  id: string;
  origin: 'agencia' | 'excursoes' | 'manual';
  originLabel: string;
  subOriginLabel: string;
  date: string;
  category: string;
  description: string;
  counterpartyName: string;
  method: string;
  isRefund: boolean;
  /** Valor líquido no caixa (positivo para entrada, negativo para estorno) */
  netCashCents: number;
  notes: string;
  sourceRef: {
    module: 'agencia' | 'excursoes' | 'manual';
    recordId: string;
    secondaryId?: string;
    title: string;
  };
}

export interface ConsolidatedExpenseItem {
  id: string;
  origin: 'agencia' | 'excursoes' | 'manual';
  originLabel: string;
  subOriginLabel: string;
  date: string;
  category: string;
  description: string;
  counterpartyName: string;
  method: string;
  isRefund: boolean;
  /** Valor líquido de saída de caixa (positivo para pagamento, negativo para devolução) */
  netCashCents: number;
  notes: string;
  sourceRef: {
    module: 'agencia' | 'excursoes' | 'manual';
    recordId: string;
    secondaryId?: string;
    title: string;
  };
}

export interface ConsolidatedReceivableItem {
  id: string;
  origin: 'agencia' | 'excursoes' | 'manual';
  originLabel: string;
  category: string;
  title: string;
  counterpartyName: string;
  dueDate: string;
  totalCents: number;
  receivedCents: number;
  pendingCents: number;
  statusLabel: string;
  isOverdue: boolean;
  sourceRef: {
    module: 'agencia' | 'excursoes' | 'manual';
    recordId: string;
    secondaryId?: string;
  };
}

export interface ConsolidatedPayableItem {
  id: string;
  payableKind?: 'fornecedor' | 'despesa_manual' | 'devolucao_cliente';
  origin: 'agencia' | 'excursoes' | 'manual';
  originLabel: string;
  category: string;
  title: string;
  counterpartyName: string;
  dueDate: string;
  totalCents: number;
  paidCents: number;
  pendingCents: number;
  statusLabel: string;
  isOverdue: boolean;
  isDueSoon: boolean;
  sourceRef: {
    module: 'agencia' | 'excursoes' | 'manual';
    recordId: string;
    secondaryId?: string;
  };
}

export interface ConsolidatedFinanceMonthPoint {
  monthKey: string;
  label: string;
  receivedCents: number;
  paidCents: number;
  netCashCents: number;
  cumulativeCashCents: number;
}

export interface ConsolidatedFinanceReport {
  kpis: {
    totalReceivedCents: number;
    totalPaidCents: number;
    cashBalanceCents: number;
    totalReceivableCents: number;
    totalPayableCents: number;
    pendingRefundsCents: number;
    estimatedResultCents: number;
    agencyGrossProfitCents: number;
    agencySoldCents: number;
    excursionsEstimatedResultCents: number;
    excursionsContractedRevenueCents: number;
    manualNetResultCents: number;
    overduePayablesCount: number;
    overdueReceivablesCount: number;
    packageSalesCount: number;
    packageSalesSoldCents: number;
  };
  revenues: ConsolidatedRevenueItem[];
  expenses: ConsolidatedExpenseItem[];
  receivables: ConsolidatedReceivableItem[];
  payables: ConsolidatedPayableItem[];
  manualSummaries: ManualFinanceEntrySummary[];
  charts: {
    monthlySeries: ConsolidatedFinanceMonthPoint[];
    moduleResults: Array<{
      origin: 'agencia' | 'excursoes' | 'manual';
      label: string;
      receivedCents: number;
      paidCents: number;
      estimatedResultCents: number;
    }>;
    revenuesByCategory: Array<{ category: string; amountCents: number }>;
    expensesByCategory: Array<{ category: string; amountCents: number }>;
  };
}

function nonNegativeInt(value: number | undefined): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.round(value as number));
}

function addDaysISO(iso: string, days: number): string {
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3) return iso;
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  dt.setDate(dt.getDate() + days);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatMonthShortBR(monthKey: string): string {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return 'Sem data';
  const [y, m] = monthKey.split('-').map(Number);
  const months = [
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
  return `${months[(m - 1) % 12]}/${String(y).slice(-2)}`;
}

export function computeManualFinanceEntrySummary(
  entry: ManualFinanceEntry,
  payments: ManualFinancePayment[],
  referenceDateISO: string = todayISO()
): ManualFinanceEntrySummary {
  const entryPayments = payments
    .filter((p) => p.entryId === entry.id)
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));

  let totalMovedCents = 0;
  let totalReversedCents = 0;

  for (const p of entryPayments) {
    const amt = nonNegativeInt(p.amountCents);
    if (p.type === 'estorno') totalReversedCents += amt;
    else totalMovedCents += amt;
  }

  const netSettledCents = Math.max(0, totalMovedCents - totalReversedCents);
  const totalAmountCents = nonNegativeInt(entry.amountCents);
  const remainingBalanceCents = entry.cancelledAt
    ? 0
    : Math.max(0, totalAmountCents - netSettledCents);

  // Determina próximo vencimento (considerando parcelas se houver)
  let nextDueDate = entry.dueDate || entry.issueDate;
  if (entry.installments && entry.installments.length > 0 && remainingBalanceCents > 0) {
    const sortedInst = [...entry.installments].sort((a, b) =>
      a.dueDate.localeCompare(b.dueDate)
    );
    let covered = netSettledCents;
    for (const inst of sortedInst) {
      if (covered >= inst.amountCents) {
        covered -= inst.amountCents;
      } else {
        nextDueDate = inst.dueDate;
        break;
      }
    }
  }

  const isOverdue =
    !entry.cancelledAt &&
    remainingBalanceCents > 0 &&
    Boolean(nextDueDate) &&
    nextDueDate < referenceDateISO;
  const soonLimit = addDaysISO(referenceDateISO, 7);
  const isDueSoon =
    !entry.cancelledAt &&
    remainingBalanceCents > 0 &&
    Boolean(nextDueDate) &&
    nextDueDate >= referenceDateISO &&
    nextDueDate <= soonLimit;

  let status: ManualFinanceEntryStatus = 'pendente';
  if (entry.cancelledAt) status = 'cancelado';
  else if (remainingBalanceCents === 0 && totalAmountCents > 0) status = 'pago';
  else if (isOverdue) status = 'vencido';
  else if (netSettledCents > 0) status = 'parcialmente_pago';

  return {
    entry,
    totalAmountCents,
    totalMovedCents,
    totalReversedCents,
    netSettledCents,
    remainingBalanceCents,
    nextDueDate,
    status,
    isOverdue,
    isDueSoon,
    payments: entryPayments,
  };
}

export function computeConsolidatedFinanceReport(params: {
  excursions: Excursion[];
  directPassengers: DirectPassenger[];
  directPassengerPayments: DirectPassengerPayment[];
  caravanasTransfers: CaravanasTransfer[];
  supplierExpenses: SupplierExpense[];
  supplierPayments: SupplierPayment[];
  reservations?: Reservation[];
  participants?: Participant[];
  payments?: PaymentTransaction[];
  agencyOperations: AgencyOperation[];
  agencyClientPayments: AgencyClientPayment[];
  agencySupplierPayments: AgencySupplierPayment[];
  manualEntries: ManualFinanceEntry[];
  manualPayments: ManualFinancePayment[];
  filters?: {
    origin?: FinanceOriginFilter;
    periodStart?: string;
    periodEnd?: string;
    search?: string;
  };
  referenceDateISO?: string;
}): ConsolidatedFinanceReport {
  const originFilter: FinanceOriginFilter = params.filters?.origin ?? 'todos';
  const periodStart = params.filters?.periodStart?.trim() || '';
  const periodEnd = params.filters?.periodEnd?.trim() || '';
  const search = (params.filters?.search || '').trim().toLowerCase();
  const refDateISO = params.referenceDateISO || todayISO();
  const refNow = new Date(`${refDateISO}T12:00:00`);

  const matchesDate = (dateStr: string): boolean => {
    if (!periodStart && !periodEnd) return true;
    if (!dateStr) return false;
    if (periodStart && dateStr < periodStart) return false;
    if (periodEnd && dateStr > periodEnd) return false;
    return true;
  };

  const matchesSearch = (parts: Array<string | undefined>): boolean => {
    if (!search) return true;
    const hay = parts.filter(Boolean).join(' ').toLowerCase();
    return hay.includes(search);
  };

  const revenues: ConsolidatedRevenueItem[] = [];
  const expenses: ConsolidatedExpenseItem[] = [];
  const receivables: ConsolidatedReceivableItem[] = [];
  const payables: ConsolidatedPayableItem[] = [];

  // =========================================================================
  // 1. MÓDULO AGÊNCIA (inclui vendas originadas de Pacotes sem duplicação)
  // =========================================================================
  const agencyOpById = new Map(params.agencyOperations.map((o) => [o.id, o]));
  let agencyGrossProfitCents = 0;
  let agencySoldCents = 0;
  let agencyPendingRefundsCents = 0;
  let packageSalesCount = 0;
  let packageSalesSoldCents = 0;

  if (originFilter === 'todos' || originFilter === 'agencia') {
    for (const op of params.agencyOperations) {
      const clientPays = params.agencyClientPayments.filter((p) => p.operationId === op.id);
      const supPays = params.agencySupplierPayments.filter((p) => p.operationId === op.id);
      const summary = computeAgencyOperationFinancialSummary(op, clientPays, supPays, refDateISO);

      const prodLabel = AGENCY_PRODUCT_MAP[op.productType]?.label || op.productType;
      const subOriginLabel = op.packageId
        ? `Pacote ${op.packageCode || ''} via Agência`.trim()
        : `Agência · ${prodLabel}`;

      // Cotações não entram em receitas, despesas, contas a receber, contas a pagar ou lucro
      const opRefDate = op.travelStartDate || op.convertedToSaleAt?.slice(0, 10) || op.createdAt.slice(0, 10);

      if (summary.isActiveSale) {
        if (matchesDate(opRefDate) && matchesSearch([op.code, op.description, op.clientName, op.supplierName, op.destination, op.packageCode])) {
          agencySoldCents += summary.clientChargedCents;
          agencyGrossProfitCents += summary.estimatedProfitCents;
          if (op.packageId) {
            packageSalesCount++;
            packageSalesSoldCents += summary.clientChargedCents;
          }
        }

        if (
          summary.clientPendingBalanceCents > 0 &&
          matchesSearch([op.code, op.description, op.clientName, op.destination, op.packageCode])
        ) {
          const due = op.clientDueDate || op.travelStartDate || '';
          const isOverdue = Boolean(due && isValidISODate(due) && due < refDateISO);
          receivables.push({
            id: `ag_rec_${op.id}`,
            origin: 'agencia',
            originLabel: op.packageId ? 'Agência (Pacote)' : 'Agência',
            category: prodLabel,
            title: `${op.code} · ${op.description || op.destination}`,
            counterpartyName: op.clientName,
            dueDate: due,
            totalCents: summary.clientChargedCents,
            receivedCents: summary.clientNetReceivedCents,
            pendingCents: summary.clientPendingBalanceCents,
            statusLabel:
              summary.clientNetReceivedCents > 0 ? 'Parcialmente pago' : 'Em aberto',
            isOverdue,
            sourceRef: {
              module: 'agencia',
              recordId: op.id,
            },
          });
        }

        if (summary.supplierAllocationSummaries && summary.supplierAllocationSummaries.length > 0) {
          const soonLimit = addDaysISO(refDateISO, 7);
          for (const allocSum of summary.supplierAllocationSummaries) {
            if (allocSum.pendingBalanceCents <= 0) continue;
            if (
              !matchesSearch([
                op.code,
                op.description,
                allocSum.allocation.title,
                allocSum.allocation.supplierName,
                op.supplierName,
                op.clientName,
              ])
            ) {
              continue;
            }
            const due = allocSum.allocation.dueDate || op.supplierDueDate || '';
            const isOverdue = Boolean(due && isValidISODate(due) && due < refDateISO);
            const isDueSoon = Boolean(!isOverdue && due && isValidISODate(due) && due >= refDateISO && due <= soonLimit);
            payables.push({
              id: `ag_pay_${op.id}_${allocSum.allocation.id}`,
              payableKind: 'fornecedor',
              origin: 'agencia',
              originLabel: op.packageId ? 'Agência (Pacote)' : 'Agência',
              category: `Fornecedor · ${prodLabel}`,
              title: `${op.code} · ${allocSum.allocation.title}`,
              counterpartyName:
                allocSum.allocation.supplierName || op.supplierName || 'Fornecedor a definir',
              dueDate: due,
              totalCents: allocSum.allocation.contractedCostCents,
              paidCents: allocSum.netPaidCents,
              pendingCents: allocSum.pendingBalanceCents,
              statusLabel: isOverdue
                ? 'Vencido'
                : allocSum.netPaidCents > 0
                  ? 'Parcialmente pago'
                  : 'Pendente',
              isOverdue,
              isDueSoon,
              sourceRef: {
                module: 'agencia',
                recordId: op.id,
                secondaryId: allocSum.allocation.id,
              },
            });
          }
        } else if (
          summary.supplierPendingBalanceCents > 0 &&
          matchesSearch([op.code, op.description, op.supplierName, op.clientName])
        ) {
          const due = op.supplierDueDate || '';
          const soonLimit = addDaysISO(refDateISO, 7);
          const isOverdue = Boolean(due && isValidISODate(due) && due < refDateISO);
          const isDueSoon = Boolean(due && isValidISODate(due) && due >= refDateISO && due <= soonLimit);
          payables.push({
            id: `ag_pay_${op.id}`,
            payableKind: 'fornecedor',
            origin: 'agencia',
            originLabel: op.packageId ? 'Agência (Pacote)' : 'Agência',
            category: `Fornecedor · ${prodLabel}`,
            title: `${op.code} · ${op.description || op.destination}`,
            counterpartyName: op.supplierName || 'Fornecedor a definir',
            dueDate: due,
            totalCents: summary.supplierContractedCents,
            paidCents: summary.supplierPaidCents,
            pendingCents: summary.supplierPendingBalanceCents,
            statusLabel: isOverdue
              ? 'Vencido'
              : summary.supplierPaidCents > 0
                ? 'Parcialmente pago'
                : 'Pendente',
            isOverdue,
            isDueSoon,
            sourceRef: {
              module: 'agencia',
              recordId: op.id,
            },
          });
        }
      } else {
        if (
          op.status === 'cancelada' &&
          op.isSale &&
          matchesDate(opRefDate) &&
          matchesSearch([
            op.code,
            op.description,
            op.clientName,
            op.supplierName,
            op.destination,
            op.packageCode,
          ])
        ) {
          agencyGrossProfitCents += summary.cancelledImpactCents ?? 0;
        }
        if (summary.clientPendingRefundCents > 0) {
          agencyPendingRefundsCents += summary.clientPendingRefundCents;
          if (matchesSearch([op.code, op.description, op.clientName, op.destination, op.packageCode])) {
            const refDue = op.cancelledAt?.slice(0, 10) || '';
            payables.push({
              id: `ag_ref_${op.id}`,
              payableKind: 'devolucao_cliente',
              origin: 'agencia',
              originLabel: op.packageId ? 'Agência (Pacote)' : 'Agência',
              category: 'Devolução ao cliente',
              title: `Devolução pendente · ${op.code} · ${op.description || op.destination}`,
              counterpartyName: op.clientName,
              dueDate: refDue,
              totalCents: summary.clientNetReceivedCents,
              paidCents: 0,
              pendingCents: summary.clientPendingRefundCents,
              statusLabel: 'Devolução pendente',
              isOverdue: false,
              isDueSoon: true,
              sourceRef: {
                module: 'agencia',
                recordId: op.id,
              },
            });
          }
        }
      }

      // Movimentações reais de caixa do cliente (somente operações com pagamentos reais)
      for (const p of clientPays) {
        if (!matchesDate(p.date)) continue;
        if (
          !matchesSearch([
            op.code,
            op.description,
            op.clientName,
            op.destination,
            p.notes,
            op.packageCode,
          ])
        ) {
          continue;
        }
        const isRefund = p.type === 'estorno';
        revenues.push({
          id: `ag_cp_${p.id}`,
          origin: 'agencia',
          originLabel: 'Agência',
          subOriginLabel,
          date: p.date,
          category: op.packageId ? 'Venda de Pacote' : prodLabel,
          description: `${op.code} · ${op.description || op.destination}`,
          counterpartyName: op.clientName,
          method: p.method,
          isRefund,
          netCashCents: isRefund ? -nonNegativeInt(p.amountCents) : nonNegativeInt(p.amountCents),
          notes: p.notes,
          sourceRef: {
            module: 'agencia',
            recordId: op.id,
            title: `${op.code} — ${op.clientName}`,
          },
        });
      }

      // Pagamentos reais e estornos de fornecedores da Agência
      const allocById = new Map((op.supplierAllocations ?? []).map((a) => [a.id, a]));
      for (const sp of supPays) {
        if (!matchesDate(sp.paidDate)) continue;
        const alloc = sp.allocationId ? allocById.get(sp.allocationId) : undefined;
        const supLabel = alloc?.supplierName || op.supplierName || 'Fornecedor da operação';
        if (
          !matchesSearch([
            op.code,
            op.description,
            supLabel,
            alloc?.title,
            op.clientName,
            sp.reason,
            sp.notes,
          ])
        ) {
          continue;
        }
        const isRefund = sp.type === 'estorno';
        const noteParts = [sp.reason, sp.notes].filter(Boolean).join(' — ');
        expenses.push({
          id: `ag_sp_${sp.id}`,
          origin: 'agencia',
          originLabel: 'Agência',
          subOriginLabel,
          date: sp.paidDate,
          category: `Fornecedor · ${prodLabel}`,
          description: `${op.code} · ${alloc ? `${alloc.title} (${op.description || op.destination})` : op.description || op.destination}`,
          counterpartyName: supLabel,
          method: sp.method,
          isRefund,
          netCashCents: isRefund
            ? -nonNegativeInt(sp.amountCents)
            : nonNegativeInt(sp.amountCents),
          notes: noteParts,
          sourceRef: {
            module: 'agencia',
            recordId: op.id,
            secondaryId: sp.allocationId,
            title: `${op.code} — ${supLabel}`,
          },
        });
      }
    }
  }

  // =========================================================================
  // 2. MÓDULO EXCURSÕES (Vendas diretas, Caravanas e Fornecedores)
  // =========================================================================
  const excursionById = new Map(params.excursions.map((e) => [e.id, e]));
  let excursionsEstimatedResultCents = 0;
  let excursionsContractedRevenueCents = 0;
  let excursionsPendingRefundsCents = 0;

  if (originFilter === 'todos' || originFilter === 'excursoes') {
    for (const exc of params.excursions) {
      const lifecycle = getExcursionLifecycleStatus(exc, refNow);
      const isCancelled = lifecycle === 'cancelada';

      const excPassengers = params.directPassengers.filter((p) => p.excursionId === exc.id);
      const excPays = params.directPassengerPayments.filter((p) => p.excursionId === exc.id);
      const excTransfers = params.caravanasTransfers.filter((t) => t.excursionId === exc.id);
      const excExpenses = params.supplierExpenses.filter((e) => e.excursionId === exc.id);
      const excExpPayments = params.supplierPayments.filter((p) => p.excursionId === exc.id);

      const directSummaries = excPassengers.map((p) =>
        computeDirectPassengerSummary(
          p,
          excPays.filter((pay) => pay.passengerId === p.id)
        )
      );
      const supplierSummaries = excExpenses.map((e) =>
        computeSupplierExpenseSummary(
          e,
          excExpPayments.filter((pay) => pay.expenseId === e.id),
          refDateISO
        )
      );
      const closing = computeExcursionClosing({
        directSummaries,
        caravanasTransfers: excTransfers,
        supplierSummaries,
      });

      const excReservations = (params.reservations ?? []).filter((r) => r.excursionId === exc.id);
      const excParticipants = (params.participants ?? []).filter((p) => p.excursionId === exc.id);
      const excResPayments = (params.payments ?? []).filter((p) => p.excursionId === exc.id);
      const excResById = new Map(excReservations.map((r) => [r.id, r]));

      let resPendingRefundsCents = 0;
      for (const part of excParticipants) {
        const res = excResById.get(part.reservationId);
        if (!res) continue;
        const partSum = computeParticipantFinancialSummary(
          part,
          res,
          excResPayments.filter((pay) => pay.participantId === part.id)
        );
        if (partSum.pendingRefundCents > 0) {
          resPendingRefundsCents += partSum.pendingRefundCents;
          if (matchesSearch([exc.name, part.fullName, part.seatNumber ?? undefined])) {
            payables.push({
              id: `exc_pref_${part.id}`,
              payableKind: 'devolucao_cliente',
              origin: 'excursoes',
              originLabel: 'Excursões',
              category: 'Devolução ao cliente (Reserva)',
              title: `Devolução pendente · ${exc.name}${part.seatNumber ? ` · Poltrona ${part.seatNumber}` : ''}`,
              counterpartyName: part.fullName,
              dueDate: res.updatedAt?.slice(0, 10) || '',
              totalCents: partSum.netReceivedCents,
              paidCents: 0,
              pendingCents: partSum.pendingRefundCents,
              statusLabel: 'Devolução pendente',
              isOverdue: false,
              isDueSoon: true,
              sourceRef: {
                module: 'excursoes',
                recordId: exc.id,
                secondaryId: part.id,
              },
            });
          }
        }
      }

      excursionsPendingRefundsCents += closing.directPendingRefundsCents + resPendingRefundsCents;

      // Devoluções pendentes de passageiros diretos aparecem em Contas a Pagar mesmo se a excursão estiver cancelada
      for (const ds of directSummaries) {
        if (ds.passenger.deletedAt || ds.pendingRefundCents <= 0) continue;
        if (!matchesSearch([exc.name, ds.passenger.fullName, ds.passenger.seatNumber])) {
          continue;
        }
        payables.push({
          id: `exc_dref_${ds.passenger.id}`,
          payableKind: 'devolucao_cliente',
          origin: 'excursoes',
          originLabel: 'Excursões',
          category: 'Devolução ao cliente (Passageiro direto)',
          title: `Devolução pendente · ${exc.name}${ds.passenger.seatNumber ? ` · Poltrona ${ds.passenger.seatNumber}` : ''}`,
          counterpartyName: ds.passenger.fullName,
          dueDate: ds.passenger.updatedAt?.slice(0, 10) || exc.cancelledAt?.slice(0, 10) || '',
          totalCents: ds.netReceivedCents,
          paidCents: 0,
          pendingCents: ds.pendingRefundCents,
          statusLabel: 'Devolução pendente',
          isOverdue: false,
          isDueSoon: true,
          sourceRef: {
            module: 'excursoes',
            recordId: exc.id,
            secondaryId: ds.passenger.id,
          },
        });
      }

      if (!isCancelled && matchesDate(exc.departureDate) && matchesSearch([exc.name, exc.primaryDestination?.displayName])) {
        excursionsContractedRevenueCents += closing.consolidatedRevenueCents;
        excursionsEstimatedResultCents += closing.estimatedResultCents;
      } else if (isCancelled && matchesDate(exc.departureDate) && matchesSearch([exc.name, exc.primaryDestination?.displayName])) {
        const expCreditsSum = supplierSummaries.reduce(
          (s, x) => s + nonNegativeInt(x.expense.supplierCreditCents),
          0
        );
        const unrecoveredCancelledCost = Math.max(
          0,
          closing.cashPaidCents - expCreditsSum - nonNegativeInt(exc.supplierCreditCents)
        );
        if (unrecoveredCancelledCost > 0) {
          excursionsEstimatedResultCents -= unrecoveredCancelledCost;
        }
      }

      // Contas a receber de passageiros diretos ativos
      if (!isCancelled) {
        for (const ds of directSummaries) {
          if (ds.passenger.deletedAt || ds.passenger.blockStatus !== 'ativo') continue;
          if (ds.pendingBalanceCents <= 0) continue;
          if (!matchesSearch([exc.name, ds.passenger.fullName, ds.passenger.seatNumber])) {
            continue;
          }
          const due = exc.departureDate || '';
          const isOverdue = Boolean(due && due < refDateISO);
          receivables.push({
            id: `exc_rec_${ds.passenger.id}`,
            origin: 'excursoes',
            originLabel: 'Excursões',
            category: 'Passageiro direto',
            title: `${exc.name}${ds.passenger.seatNumber ? ` · Poltrona ${ds.passenger.seatNumber}` : ''}`,
            counterpartyName: ds.passenger.fullName,
            dueDate: due,
            totalCents: ds.chargedCents,
            receivedCents: ds.netReceivedCents,
            pendingCents: ds.pendingBalanceCents,
            statusLabel: ds.netReceivedCents > 0 ? 'Pagamento parcial' : 'Não pagou',
            isOverdue,
            sourceRef: {
              module: 'excursoes',
              recordId: exc.id,
              secondaryId: ds.passenger.id,
            },
          });
        }

        // Contas a pagar de fornecedores das excursões
        for (const ss of supplierSummaries) {
          if (ss.remainingBalanceCents <= 0) continue;
          if (
            !matchesSearch([
              exc.name,
              ss.expense.supplierName,
              ss.expense.description,
              ss.expense.category,
            ])
          ) {
            continue;
          }
          payables.push({
            id: `exc_pay_${ss.expense.id}`,
            payableKind: 'fornecedor',
            origin: 'excursoes',
            originLabel: 'Excursões',
            category: ss.expense.category || 'Fornecedor da excursão',
            title: `${exc.name} · ${ss.expense.description}`,
            counterpartyName: ss.expense.supplierName,
            dueDate: ss.nextDueDate,
            totalCents: ss.contractedAmountCents,
            paidCents: ss.totalPaidCents,
            pendingCents: ss.remainingBalanceCents,
            statusLabel: ss.isOverdue
              ? 'Vencido'
              : ss.totalPaidCents > 0
                ? 'Parcialmente pago'
                : 'Pendente',
            isOverdue: ss.isOverdue,
            isDueSoon: ss.isDueSoon,
            sourceRef: {
              module: 'excursoes',
              recordId: exc.id,
              secondaryId: ss.expense.id,
            },
          });
        }
      }

      // Movimentações de caixa — Passageiros diretos (apenas passageiros ativos; excluídos não geram receita ativa)
      const paxById = new Map(excPassengers.map((p) => [p.id, p]));
      for (const dpPay of excPays) {
        if (!matchesDate(dpPay.date)) continue;
        const pax = paxById.get(dpPay.passengerId);
        if (!pax || pax.deletedAt) continue;
        const paxName = pax.fullName || 'Passageiro direto';
        if (!matchesSearch([exc.name, paxName, dpPay.notes])) continue;
        const isRefund = dpPay.type === 'estorno';
        revenues.push({
          id: `exc_dpp_${dpPay.id}`,
          origin: 'excursoes',
          originLabel: 'Excursões',
          subOriginLabel: 'Venda direta',
          date: dpPay.date,
          category: 'Passageiro direto (Excursão)',
          description: `${exc.name}${pax?.seatNumber ? ` · Poltrona ${pax.seatNumber}` : ''}`,
          counterpartyName: paxName,
          method: dpPay.method,
          isRefund,
          netCashCents: isRefund
            ? -nonNegativeInt(dpPay.amountCents)
            : nonNegativeInt(dpPay.amountCents),
          notes: dpPay.notes,
          sourceRef: {
            module: 'excursoes',
            recordId: exc.id,
            secondaryId: dpPay.passengerId,
            title: `${exc.name} — ${paxName}`,
          },
        });
      }

      // Movimentações de caixa — Repasses líquidos Caravanas
      for (const tr of excTransfers) {
        if (!matchesDate(tr.receivedDate)) continue;
        if (
          !matchesSearch([
            exc.name,
            tr.description,
            tr.receiptReference,
            tr.notes,
            'caravanas',
          ])
        ) {
          continue;
        }
        revenues.push({
          id: `exc_car_${tr.id}`,
          origin: 'excursoes',
          originLabel: 'Excursões',
          subOriginLabel: 'Repasse Caravanas',
          date: tr.receivedDate,
          category: 'Repasse Caravanas',
          description: `${exc.name} · ${tr.description}`,
          counterpartyName: 'Plataforma Caravanas',
          method: 'transferencia',
          isRefund: false,
          netCashCents: nonNegativeInt(tr.netAmountCents),
          notes: tr.notes || (tr.receiptReference ? `Ref: ${tr.receiptReference}` : ''),
          sourceRef: {
            module: 'excursoes',
            recordId: exc.id,
            secondaryId: tr.id,
            title: `${exc.name} — Caravanas`,
          },
        });
      }

      // Movimentações de caixa — Pagamentos e estornos de fornecedores da excursão
      const expById = new Map(excExpenses.map((e) => [e.id, e]));
      for (const sp of excExpPayments) {
        if (!matchesDate(sp.paidDate)) continue;
        const exp = expById.get(sp.expenseId);
        if (
          !matchesSearch([
            exc.name,
            exp?.supplierName,
            exp?.description,
            exp?.category,
            sp.reason,
            sp.notes,
          ])
        ) {
          continue;
        }
        const isRefund = sp.type === 'estorno';
        const noteParts = [sp.reason, sp.notes].filter(Boolean).join(' — ');
        expenses.push({
          id: `exc_sp_${sp.id}`,
          origin: 'excursoes',
          originLabel: 'Excursões',
          subOriginLabel: exp?.category || 'Fornecedor de excursão',
          date: sp.paidDate,
          category: exp?.category || 'Custo de excursão',
          description: `${exc.name} · ${exp?.description || 'Despesa'}`,
          counterpartyName: exp?.supplierName || 'Fornecedor',
          method: sp.method,
          isRefund,
          netCashCents: isRefund
            ? -nonNegativeInt(sp.amountCents)
            : nonNegativeInt(sp.amountCents),
          notes: noteParts,
          sourceRef: {
            module: 'excursoes',
            recordId: exc.id,
            secondaryId: sp.expenseId,
            title: `${exc.name} — ${exp?.supplierName || 'Fornecedor'}`,
          },
        });
      }
    }
  }

  // =========================================================================
  // 3. LANÇAMENTOS MANUAIS / ADMINISTRATIVOS / OPERACIONAIS
  // =========================================================================
  const manualSummariesAll = params.manualEntries.map((entry) =>
    computeManualFinanceEntrySummary(entry, params.manualPayments, refDateISO)
  );
  let manualNetResultCents = 0;

  if (originFilter === 'todos' || originFilter === 'manual') {
    for (const ms of manualSummariesAll) {
      const e = ms.entry;
      const refD = e.dueDate || e.issueDate;

      if (!e.cancelledAt && matchesDate(refD) && matchesSearch([e.code, e.description, e.category, e.counterpartyName])) {
        if (e.type === 'receita') manualNetResultCents += ms.totalAmountCents;
        else manualNetResultCents -= ms.totalAmountCents;
      }

      if (!e.cancelledAt && ms.remainingBalanceCents > 0 && matchesSearch([e.code, e.description, e.category, e.counterpartyName])) {
        if (e.type === 'receita') {
          receivables.push({
            id: `man_rec_${e.id}`,
            origin: 'manual',
            originLabel: 'Manual / Admin',
            category: e.category,
            title: `${e.code} · ${e.description}`,
            counterpartyName: e.counterpartyName || 'Cliente / Origem diversa',
            dueDate: ms.nextDueDate,
            totalCents: ms.totalAmountCents,
            receivedCents: ms.netSettledCents,
            pendingCents: ms.remainingBalanceCents,
            statusLabel: ms.isOverdue
              ? 'Vencido'
              : ms.netSettledCents > 0
                ? 'Parcialmente recebido'
                : 'A receber',
            isOverdue: ms.isOverdue,
            sourceRef: {
              module: 'manual',
              recordId: e.id,
            },
          });
        } else {
          payables.push({
            id: `man_pay_${e.id}`,
            payableKind: 'despesa_manual',
            origin: 'manual',
            originLabel: 'Manual / Admin',
            category: e.category,
            title: `${e.code} · ${e.description}`,
            counterpartyName: e.counterpartyName || 'Despesa administrativa',
            dueDate: ms.nextDueDate,
            totalCents: ms.totalAmountCents,
            paidCents: ms.netSettledCents,
            pendingCents: ms.remainingBalanceCents,
            statusLabel: ms.isOverdue
              ? 'Vencido'
              : ms.netSettledCents > 0
                ? 'Parcialmente pago'
                : 'Pendente',
            isOverdue: ms.isOverdue,
            isDueSoon: ms.isDueSoon,
            sourceRef: {
              module: 'manual',
              recordId: e.id,
            },
          });
        }
      }

      for (const mp of ms.payments) {
        if (!matchesDate(mp.date)) continue;
        if (!matchesSearch([e.code, e.description, e.category, e.counterpartyName, mp.notes])) {
          continue;
        }
        const isRefund = mp.type === 'estorno';
        const netCents = isRefund
          ? -nonNegativeInt(mp.amountCents)
          : nonNegativeInt(mp.amountCents);

        if (e.type === 'receita') {
          revenues.push({
            id: `man_rev_${mp.id}`,
            origin: 'manual',
            originLabel: 'Manual / Admin',
            subOriginLabel: e.category,
            date: mp.date,
            category: e.category,
            description: `${e.code} · ${e.description}`,
            counterpartyName: e.counterpartyName || 'Receita manual',
            method: mp.method,
            isRefund,
            netCashCents: netCents,
            notes: mp.notes,
            sourceRef: {
              module: 'manual',
              recordId: e.id,
              title: `${e.code} — ${e.description}`,
            },
          });
        } else {
          expenses.push({
            id: `man_exp_${mp.id}`,
            origin: 'manual',
            originLabel: 'Manual / Admin',
            subOriginLabel: e.category,
            date: mp.date,
            category: e.category,
            description: `${e.code} · ${e.description}`,
            counterpartyName: e.counterpartyName || 'Despesa administrativa',
            method: mp.method,
            isRefund,
            netCashCents: netCents,
            notes: mp.notes,
            sourceRef: {
              module: 'manual',
              recordId: e.id,
              title: `${e.code} — ${e.description}`,
            },
          });
        }
      }
    }
  }

  // Ordenações consistentes
  revenues.sort((a, b) => b.date.localeCompare(a.date));
  expenses.sort((a, b) => b.date.localeCompare(a.date));
  receivables.sort((a, b) => {
    if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
    return (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31');
  });
  payables.sort((a, b) => {
    if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
    return (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31');
  });

  // KPIs
  const totalReceivedCents = revenues.reduce((sum, r) => sum + r.netCashCents, 0);
  const totalPaidCents = expenses.reduce((sum, e) => sum + e.netCashCents, 0);
  const cashBalanceCents = totalReceivedCents - totalPaidCents;
  const totalReceivableCents = receivables.reduce((sum, r) => sum + r.pendingCents, 0);
  const totalPayableCents = payables.reduce((sum, p) => sum + p.pendingCents, 0);
  const pendingRefundsCents = agencyPendingRefundsCents + excursionsPendingRefundsCents;
  const estimatedResultCents =
    agencyGrossProfitCents + excursionsEstimatedResultCents + manualNetResultCents;

  // Séries para gráficos reais (nunca dados inventados)
  const monthMap = new Map<string, { receivedCents: number; paidCents: number }>();
  for (const r of revenues) {
    const key = r.date ? r.date.slice(0, 7) : 'sem-data';
    const cur = monthMap.get(key) ?? { receivedCents: 0, paidCents: 0 };
    cur.receivedCents += r.netCashCents;
    monthMap.set(key, cur);
  }
  for (const e of expenses) {
    const key = e.date ? e.date.slice(0, 7) : 'sem-data';
    const cur = monthMap.get(key) ?? { receivedCents: 0, paidCents: 0 };
    cur.paidCents += e.netCashCents;
    monthMap.set(key, cur);
  }

  let runningCash = 0;
  const monthlySeries: ConsolidatedFinanceMonthPoint[] = Array.from(monthMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([monthKey, vals]) => {
      const netCashCents = vals.receivedCents - vals.paidCents;
      runningCash += netCashCents;
      return {
        monthKey,
        label: formatMonthShortBR(monthKey),
        receivedCents: vals.receivedCents,
        paidCents: vals.paidCents,
        netCashCents,
        cumulativeCashCents: runningCash,
      };
    });

  const revByCatMap = new Map<string, number>();
  for (const r of revenues) {
    if (r.netCashCents === 0) continue;
    revByCatMap.set(r.category, (revByCatMap.get(r.category) ?? 0) + r.netCashCents);
  }
  const revenuesByCategory = Array.from(revByCatMap.entries())
    .map(([category, amountCents]) => ({ category, amountCents }))
    .filter((x) => x.amountCents > 0)
    .sort((a, b) => b.amountCents - a.amountCents);

  const expByCatMap = new Map<string, number>();
  for (const e of expenses) {
    if (e.netCashCents === 0) continue;
    expByCatMap.set(e.category, (expByCatMap.get(e.category) ?? 0) + e.netCashCents);
  }
  const expensesByCategory = Array.from(expByCatMap.entries())
    .map(([category, amountCents]) => ({ category, amountCents }))
    .filter((x) => x.amountCents > 0)
    .sort((a, b) => b.amountCents - a.amountCents);

  const moduleResults: ConsolidatedFinanceReport['charts']['moduleResults'] = [
    {
      origin: 'agencia',
      label: 'Agência (incl. Pacotes)',
      receivedCents: revenues
        .filter((r) => r.origin === 'agencia')
        .reduce((s, r) => s + r.netCashCents, 0),
      paidCents: expenses
        .filter((e) => e.origin === 'agencia')
        .reduce((s, e) => s + e.netCashCents, 0),
      estimatedResultCents: agencyGrossProfitCents,
    },
    {
      origin: 'excursoes',
      label: 'Excursões',
      receivedCents: revenues
        .filter((r) => r.origin === 'excursoes')
        .reduce((s, r) => s + r.netCashCents, 0),
      paidCents: expenses
        .filter((e) => e.origin === 'excursoes')
        .reduce((s, e) => s + e.netCashCents, 0),
      estimatedResultCents: excursionsEstimatedResultCents,
    },
    {
      origin: 'manual',
      label: 'Administrativo / Manual',
      receivedCents: revenues
        .filter((r) => r.origin === 'manual')
        .reduce((s, r) => s + r.netCashCents, 0),
      paidCents: expenses
        .filter((e) => e.origin === 'manual')
        .reduce((s, e) => s + e.netCashCents, 0),
      estimatedResultCents: manualNetResultCents,
    },
  ];

  // Evita lint de variável não usada caso necessária no futuro
  void agencyOpById;
  void excursionById;

  return {
    kpis: {
      totalReceivedCents,
      totalPaidCents,
      cashBalanceCents,
      totalReceivableCents,
      totalPayableCents,
      pendingRefundsCents,
      estimatedResultCents,
      agencyGrossProfitCents,
      agencySoldCents,
      excursionsEstimatedResultCents,
      excursionsContractedRevenueCents,
      manualNetResultCents,
      overduePayablesCount: payables.filter((p) => p.isOverdue).length,
      overdueReceivablesCount: receivables.filter((r) => r.isOverdue).length,
      packageSalesCount,
      packageSalesSoldCents,
    },
    revenues,
    expenses,
    receivables,
    payables,
    manualSummaries: manualSummariesAll,
    charts: {
      monthlySeries,
      moduleResults,
      revenuesByCategory,
      expensesByCategory,
    },
  };
}
