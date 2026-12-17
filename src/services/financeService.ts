import {
  AgencyPaymentMethod,
  DirectPaymentMethod,
  ManualFinanceEntry,
  ManualFinanceEntryType,
  ManualFinanceInstallment,
  ManualFinancePayment,
  ManualFinancePaymentMethod,
  SupplierPaymentMethod,
} from '../types/domain';
import { RepositoryContainer } from '../repositories/interfaces';
import { defaultRepositories } from '../repositories/localRepositories';
import { generateId } from '../repositories/localStorageDb';
import { isValidISODate, todayISO } from '../domain/dates';
import { formatBRL } from '../domain/money';
import {
  computeDirectPassengerSummary,
} from '../domain/closingEngine';
import {
  computeConsolidatedFinanceReport,
  computeManualFinanceEntrySummary,
  ConsolidatedFinanceReport,
  ConsolidatedPayableItem,
  ConsolidatedReceivableItem,
  ConsolidatedRevenueItem,
  FinanceOriginFilter,
} from '../domain/financeEngine';
import { computeParticipantFinancialSummary } from '../domain/rules';
import { AgencyService } from './agencyService';
import { ExcursionManagementService } from './excursionManagementService';
import { ReservationService } from './reservationService';

export interface SaveManualFinanceEntryInput {
  id?: string;
  type: ManualFinanceEntryType;
  category: string;
  description: string;
  counterpartyName?: string;
  supplierId?: string;
  amountCents: number;
  issueDate: string;
  dueDate: string;
  installments?: ManualFinanceInstallment[];
  notes?: string;
  /** Opcional na criação: já registra quitação/recebimento imediato */
  initialSettledCents?: number;
  initialSettledDate?: string;
  initialSettledMethod?: ManualFinancePaymentMethod;
}

export interface AddManualFinancePaymentInput {
  entryId: string;
  type?: 'movimento' | 'estorno';
  amountCents: number;
  date: string;
  method: ManualFinancePaymentMethod;
  notes?: string;
}

function mapMethodToAgency(method: ManualFinancePaymentMethod): AgencyPaymentMethod {
  return method;
}

function mapMethodToDirectPassenger(method: ManualFinancePaymentMethod): DirectPaymentMethod {
  if (method === 'cartao_credito' || method === 'cartao_debito') return 'cartao';
  if (method === 'boleto') return 'outro';
  return method;
}

function mapMethodToExcursionSupplier(
  method: ManualFinancePaymentMethod
): SupplierPaymentMethod {
  if (method === 'cartao_credito' || method === 'cartao_debito') return 'cartao';
  return method;
}

function generateManualEntryCode(
  type: ManualFinanceEntryType,
  existingCount: number
): string {
  const prefix = type === 'receita' ? 'REC' : 'DES';
  const year = new Date().getFullYear().toString().slice(-2);
  const seq = String(existingCount + 1).padStart(4, '0');
  return `${prefix}-${year}${seq}`;
}

export class FinanceService {
  private repos: RepositoryContainer;
  private agencyService: AgencyService;
  private excursionMgmtService: ExcursionManagementService;
  private reservationService: ReservationService;

  constructor(repos: RepositoryContainer = defaultRepositories) {
    this.repos = repos;
    this.agencyService = new AgencyService(repos);
    this.excursionMgmtService = new ExcursionManagementService(repos);
    this.reservationService = new ReservationService(repos);
  }

  async getConsolidatedReport(filters?: {
    origin?: FinanceOriginFilter;
    periodStart?: string;
    periodEnd?: string;
    search?: string;
  }): Promise<ConsolidatedFinanceReport> {
    const [
      excursions,
      directPassengers,
      directPassengerPayments,
      caravanasTransfers,
      supplierExpenses,
      supplierPayments,
      reservations,
      participants,
      payments,
      agencyOperations,
      agencyClientPayments,
      agencySupplierPayments,
      manualEntries,
      manualPayments,
    ] = await Promise.all([
      this.repos.excursions.getAll(),
      this.repos.directPassengers.getAllPassengers(),
      this.repos.directPassengers.getAllPayments(),
      this.repos.caravanasTransfers.getAll(),
      this.repos.supplierExpenses.getAllExpenses(),
      this.repos.supplierExpenses.getAllPayments(),
      this.repos.reservations.getAllReservations(),
      this.repos.reservations.getAllParticipants(),
      this.repos.payments.getAll(),
      this.repos.agency.getAllOperations(),
      this.repos.agency.getAllClientPayments(),
      this.repos.agency.getAllSupplierPayments(),
      this.repos.finance.getAllEntries(),
      this.repos.finance.getAllPayments(),
    ]);

    return computeConsolidatedFinanceReport({
      excursions,
      directPassengers,
      directPassengerPayments,
      caravanasTransfers,
      supplierExpenses,
      supplierPayments,
      reservations,
      participants,
      payments,
      agencyOperations,
      agencyClientPayments,
      agencySupplierPayments,
      manualEntries,
      manualPayments,
      filters,
    });
  }

  async saveManualEntry(input: SaveManualFinanceEntryInput): Promise<{
    entry?: ManualFinanceEntry;
    errors?: Record<string, string>;
  }> {
    const errors: Record<string, string> = {};
    const cleanDescription = (input.description || '').trim();
    const cleanCategory = (input.category || '').trim();

    if (cleanDescription.length < 2) {
      errors.description = 'Informe a descrição do lançamento.';
    }
    if (!cleanCategory) {
      errors.category = 'Selecione ou informe uma categoria.';
    }
    if (!Number.isFinite(input.amountCents) || input.amountCents <= 0) {
      errors.amountCents = 'Informe um valor maior que zero.';
    }
    if (input.issueDate && !isValidISODate(input.issueDate)) {
      errors.issueDate = 'Data de competência/emissão inválida.';
    }
    if (input.dueDate && !isValidISODate(input.dueDate)) {
      errors.dueDate = 'Data de vencimento inválida.';
    }

    const existing = input.id ? await this.repos.finance.getEntryById(input.id) : null;
    if (existing) {
      const pays = await this.repos.finance.getPaymentsByEntryId(existing.id);
      const summary = computeManualFinanceEntrySummary(existing, pays);
      if (input.amountCents < summary.netSettledCents) {
        errors.amountCents = `O valor total não pode ser menor que o valor já quitado (${formatBRL(summary.netSettledCents)}).`;
      }
    } else if (
      input.initialSettledCents &&
      input.initialSettledCents > input.amountCents
    ) {
      errors.initialSettledCents =
        'O valor já quitado não pode superar o valor total do lançamento.';
    }

    if (Object.keys(errors).length > 0) {
      return { errors };
    }

    const linkedSupplier = input.supplierId
      ? await this.repos.suppliers.getById(input.supplierId)
      : null;
    const counterpartyName = (
      input.counterpartyName ||
      linkedSupplier?.tradeName ||
      ''
    ).trim();

    const allEntries = existing ? [] : await this.repos.finance.getAllEntries();
    const now = new Date().toISOString();

    const entry: ManualFinanceEntry = {
      id: existing?.id ?? input.id ?? generateId('fin'),
      code: existing?.code ?? generateManualEntryCode(input.type, allEntries.length),
      type: existing?.type ?? input.type,
      category: cleanCategory,
      description: cleanDescription,
      counterpartyName,
      supplierId: input.supplierId?.trim() || undefined,
      amountCents: Math.round(input.amountCents),
      issueDate: input.issueDate || todayISO(),
      dueDate: input.dueDate || input.issueDate || todayISO(),
      installments: input.installments,
      notes: (input.notes || '').trim(),
      cancelledAt: existing?.cancelledAt,
      cancellationReason: existing?.cancellationReason,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    const run = async () => {
      await this.repos.finance.saveEntry(entry);
      if (!existing && input.initialSettledCents && input.initialSettledCents > 0) {
        const pay: ManualFinancePayment = {
          id: generateId('finpay'),
          entryId: entry.id,
          type: 'movimento',
          amountCents: Math.round(input.initialSettledCents),
          date: input.initialSettledDate || entry.issueDate,
          method: input.initialSettledMethod || 'pix',
          notes:
            entry.type === 'receita'
              ? 'Recebimento inicial no lançamento'
              : 'Pagamento inicial no lançamento',
          createdAt: now,
        };
        await this.repos.finance.appendPayment(pay);
      }
      return { entry };
    };

    if (this.repos.runAtomic) {
      return this.repos.runAtomic(() => run());
    }
    return run();
  }

  async addManualPayment(input: AddManualFinancePaymentInput): Promise<{
    payment?: ManualFinancePayment;
    error?: string;
  }> {
    const entry = await this.repos.finance.getEntryById(input.entryId);
    if (!entry) {
      return { error: 'Lançamento não encontrado.' };
    }
    if (entry.cancelledAt) {
      return { error: 'Lançamentos cancelados não aceitam novas movimentações.' };
    }
    if (!Number.isFinite(input.amountCents) || input.amountCents <= 0) {
      return { error: 'Informe um valor válido maior que zero.' };
    }
    if (!isValidISODate(input.date)) {
      return { error: 'Data da movimentação inválida.' };
    }

    const existingPays = await this.repos.finance.getPaymentsByEntryId(entry.id);
    const summary = computeManualFinanceEntrySummary(entry, existingPays);
    const txType = input.type ?? 'movimento';

    if (txType === 'movimento' && input.amountCents > summary.remainingBalanceCents) {
      return {
        error: `O valor excede o saldo em aberto (${formatBRL(summary.remainingBalanceCents)}).`,
      };
    }
    if (txType === 'estorno' && input.amountCents > summary.netSettledCents) {
      return {
        error: `O estorno excede o valor líquido já movimentado (${formatBRL(summary.netSettledCents)}).`,
      };
    }

    const payment: ManualFinancePayment = {
      id: generateId('finpay'),
      entryId: entry.id,
      type: txType,
      amountCents: Math.round(input.amountCents),
      date: input.date,
      method: input.method,
      notes: (input.notes || '').trim(),
      createdAt: new Date().toISOString(),
    };

    await this.repos.finance.appendPayment(payment);
    return { payment };
  }

  async cancelManualEntry(
    entryId: string,
    reason?: string
  ): Promise<{ entry?: ManualFinanceEntry; error?: string }> {
    const entry = await this.repos.finance.getEntryById(entryId);
    if (!entry) return { error: 'Lançamento não encontrado.' };
    if (entry.cancelledAt) return { entry };
    const updated: ManualFinanceEntry = {
      ...entry,
      cancelledAt: new Date().toISOString(),
      cancellationReason: reason?.trim() || 'Cancelado pelo operador',
      updatedAt: new Date().toISOString(),
    };
    await this.repos.finance.saveEntry(updated);
    return { entry: updated };
  }

  async deleteManualEntry(
    entryId: string
  ): Promise<{ deleted: boolean; error?: string }> {
    const entry = await this.repos.finance.getEntryById(entryId);
    if (!entry) return { deleted: false, error: 'Lançamento não encontrado.' };
    const pays = await this.repos.finance.getPaymentsByEntryId(entryId);
    if (pays.length > 0) {
      return {
        deleted: false,
        error:
          'Este lançamento possui movimentações financeiras registradas. Use o cancelamento para preservar a auditoria de caixa.',
      };
    }
    await this.repos.finance.deleteEntry(entryId);
    return { deleted: true };
  }

  /**
   * Dá baixa em uma Conta a Receber diretamente pelo módulo Financeiro,
   * gravando no registro canônico de origem (Agência, Excursões ou Manual) sem duplicidade.
   */
  async settleReceivable(params: {
    item: ConsolidatedReceivableItem;
    amountCents: number;
    date: string;
    method: ManualFinancePaymentMethod;
    notes: string;
  }): Promise<{ ok: boolean; error?: string }> {
    const { item, amountCents, date, method, notes } = params;
    if (item.sourceRef.module === 'agencia') {
      const res = await this.agencyService.addClientPaymentOrRefund({
        operationId: item.sourceRef.recordId,
        type: 'pagamento',
        amountCents,
        date,
        method: mapMethodToAgency(method),
        notes: notes.trim() || 'Recebimento registrado pelo Financeiro',
      });
      return res.error ? { ok: false, error: res.error } : { ok: true };
    }

    if (item.sourceRef.module === 'excursoes') {
      if (!item.sourceRef.secondaryId) {
        return { ok: false, error: 'Passageiro de origem não identificado.' };
      }
      const res = await this.excursionMgmtService.addDirectPassengerPaymentOrRefund({
        excursionId: item.sourceRef.recordId,
        passengerId: item.sourceRef.secondaryId,
        type: 'pagamento',
        amountCents,
        date,
        method: mapMethodToDirectPassenger(method),
        notes: notes.trim() || 'Recebimento registrado pelo Financeiro',
      });
      return res.error ? { ok: false, error: res.error } : { ok: true };
    }

    const res = await this.addManualPayment({
      entryId: item.sourceRef.recordId,
      type: 'movimento',
      amountCents,
      date,
      method,
      notes: notes.trim() || 'Recebimento registrado pelo Financeiro',
    });
    return res.error ? { ok: false, error: res.error } : { ok: true };
  }

  /**
   * Dá baixa em uma Conta a Pagar diretamente pelo módulo Financeiro,
   * gravando no registro canônico de origem (Agência, Excursões ou Manual) sem duplicidade.
   */
  async settlePayable(params: {
    item: ConsolidatedPayableItem;
    amountCents: number;
    date: string;
    method: ManualFinancePaymentMethod;
    notes: string;
  }): Promise<{ ok: boolean; error?: string }> {
    const { item, amountCents, date, method, notes } = params;

    const isClientRefund =
      item.payableKind === 'devolucao_cliente' ||
      item.id.startsWith('ag_ref_') ||
      item.id.startsWith('exc_dref_') ||
      item.id.startsWith('exc_pref_');

    if (isClientRefund) {
      const cleanNotes = notes.trim();
      if (!cleanNotes) {
        return { ok: false, error: 'Informe o motivo da devolução/estorno ao cliente.' };
      }
      if (!Number.isInteger(amountCents) || amountCents <= 0) {
        return { ok: false, error: 'Informe um valor válido maior que zero para devolução.' };
      }

      if (item.sourceRef.module === 'agencia') {
        const opSummary = await this.agencyService.getOperationSummary(item.sourceRef.recordId);
        if (!opSummary) {
          return { ok: false, error: 'Operação de origem não encontrada.' };
        }
        if (amountCents > opSummary.clientPendingRefundCents) {
          return {
            ok: false,
            error: `O valor excede a devolução pendente (${formatBRL(opSummary.clientPendingRefundCents)}).`,
          };
        }
        let remaining = amountCents;
        const eligible = opSummary.refundableClientPayments.filter(
          (p) => p.availableToRefundCents > 0
        );
        for (const src of eligible) {
          if (remaining <= 0) break;
          const chunk = Math.min(remaining, src.availableToRefundCents);
          const res = await this.agencyService.addClientPaymentOrRefund({
            operationId: item.sourceRef.recordId,
            type: 'estorno',
            amountCents: chunk,
            date,
            method: mapMethodToAgency(method),
            notes: cleanNotes,
            reversedPaymentId: src.paymentId,
          });
          if (res.error) return { ok: false, error: res.error };
          remaining -= chunk;
        }
        return remaining === 0
          ? { ok: true }
          : { ok: false, error: 'Saldo insuficiente nos recebimentos originais para estorno.' };
      }

      if (item.sourceRef.module === 'excursoes') {
        const targetId = item.sourceRef.secondaryId;
        if (!targetId) {
          return { ok: false, error: 'Passageiro de origem não identificado.' };
        }
        if (item.id.startsWith('exc_pref_')) {
          const part = await this.repos.reservations.getParticipantById(targetId);
          const res = part ? await this.repos.reservations.getReservationById(part.reservationId) : null;
          if (!part || !res) {
            return { ok: false, error: 'Participante ou reserva não encontrada.' };
          }
          const partPays = await this.repos.payments.getByParticipantId(part.id);
          const partSum = computeParticipantFinancialSummary(part, res, partPays);
          if (amountCents > partSum.pendingRefundCents) {
            return {
              ok: false,
              error: `O valor excede a devolução pendente (${formatBRL(partSum.pendingRefundCents)}).`,
            };
          }
          let remaining = amountCents;
          const eligible = partSum.refundablePayments.filter((p) => p.availableToRefundCents > 0);
          for (const src of eligible) {
            if (remaining <= 0) break;
            const chunk = Math.min(remaining, src.availableToRefundCents);
            const resRefund = await this.reservationService.addPaymentOrRefund({
              participantId: part.id,
              type: 'estorno',
              amountCents: chunk,
              date,
              method,
              description: cleanNotes,
              notes: cleanNotes,
              reversedTransactionId: src.transactionId,
            });
            if (resRefund.error) return { ok: false, error: resRefund.error };
            remaining -= chunk;
          }
          return remaining === 0
            ? { ok: true }
            : { ok: false, error: 'Saldo insuficiente nos recebimentos originais para estorno.' };
        }

        const pax = await this.repos.directPassengers.getById(targetId);
        if (!pax) {
          return { ok: false, error: 'Passageiro direto não encontrado.' };
        }
        const paxPays = await this.repos.directPassengers.getPaymentsByPassengerId(pax.id);
        const paxSum = computeDirectPassengerSummary(pax, paxPays);
        if (amountCents > paxSum.pendingRefundCents) {
          return {
            ok: false,
            error: `O valor excede a devolução pendente (${formatBRL(paxSum.pendingRefundCents)}).`,
          };
        }
        let remaining = amountCents;
        const eligible = paxSum.refundablePayments.filter((p) => p.availableToRefundCents > 0);
        for (const src of eligible) {
          if (remaining <= 0) break;
          const chunk = Math.min(remaining, src.availableToRefundCents);
          const resRefund = await this.excursionMgmtService.addDirectPassengerPaymentOrRefund({
            excursionId: item.sourceRef.recordId,
            passengerId: pax.id,
            type: 'estorno',
            amountCents: chunk,
            date,
            method: mapMethodToDirectPassenger(method),
            notes: cleanNotes,
            reversedPaymentId: src.paymentId,
          });
          if (resRefund.error) return { ok: false, error: resRefund.error };
          remaining -= chunk;
        }
        return remaining === 0
          ? { ok: true }
          : { ok: false, error: 'Saldo insuficiente nos recebimentos originais para estorno.' };
      }
    }

    if (item.sourceRef.module === 'agencia') {
      const res = await this.agencyService.addSupplierPayment({
        operationId: item.sourceRef.recordId,
        allocationId: item.sourceRef.secondaryId,
        amountCents,
        paidDate: date,
        method: mapMethodToAgency(method),
        notes: notes.trim() || 'Pagamento ao fornecedor registrado pelo Financeiro',
      });
      return res.error ? { ok: false, error: res.error } : { ok: true };
    }

    if (item.sourceRef.module === 'excursoes') {
      if (!item.sourceRef.secondaryId) {
        return { ok: false, error: 'Despesa da excursão não identificada.' };
      }
      const res = await this.excursionMgmtService.addSupplierPayment({
        excursionId: item.sourceRef.recordId,
        expenseId: item.sourceRef.secondaryId,
        amountCents,
        paidDate: date,
        method: mapMethodToExcursionSupplier(method),
        notes: notes.trim() || 'Pagamento ao fornecedor registrado pelo Financeiro',
      });
      return res.error ? { ok: false, error: res.error } : { ok: true };
    }

    const res = await this.addManualPayment({
      entryId: item.sourceRef.recordId,
      type: 'movimento',
      amountCents,
      date,
      method,
      notes: notes.trim() || 'Pagamento registrado pelo Financeiro',
    });
    return res.error ? { ok: false, error: res.error } : { ok: true };
  }

  /**
   * Exclui uma receita listada no Financeiro Central diretamente no seu registro canônico de origem
   * (pagamento de cliente na Agência, pagamento de passageiro direto, repasse Caravanas ou receita manual).
   */
  async deleteRevenueItem(
    rev: ConsolidatedRevenueItem
  ): Promise<{ deleted: boolean; error?: string }> {
    if (rev.id.startsWith('ag_cp_')) {
      const paymentId = rev.id.slice('ag_cp_'.length);
      return this.agencyService.deleteClientPayment(paymentId);
    }

    if (rev.id.startsWith('exc_dpp_')) {
      const paymentId = rev.id.slice('exc_dpp_'.length);
      return this.excursionMgmtService.deleteDirectPassengerPayment(paymentId);
    }

    if (rev.id.startsWith('exc_car_')) {
      const transferId = rev.id.slice('exc_car_'.length);
      return this.excursionMgmtService.deleteCaravanasTransfer(transferId);
    }

    if (rev.id.startsWith('man_rev_')) {
      const paymentId = rev.id.slice('man_rev_'.length);
      const entryId = rev.sourceRef.recordId;
      const run = async (repos: RepositoryContainer) => {
        const entryPayments = await repos.finance.getPaymentsByEntryId(entryId);
        const exists = entryPayments.some((p) => p.id === paymentId);
        if (!exists) {
          return { deleted: false, error: 'Recebimento manual não encontrado.' };
        }
        await repos.finance.deletePayment(paymentId);
        const remaining = entryPayments.filter((p) => p.id !== paymentId);
        if (remaining.length === 0) {
          await repos.finance.deleteEntry(entryId);
        }
        return { deleted: true };
      };
      if (this.repos.runAtomic) {
        return this.repos.runAtomic(run);
      }
      return run(this.repos);
    }

    return { deleted: false, error: 'Tipo de receita não identificado para exclusão.' };
  }
}

export const defaultFinanceService = new FinanceService();
