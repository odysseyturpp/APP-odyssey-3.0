import {
  SupplierRecoveryStatus,
  CaravanasTransfer,
  DirectPassenger,
  DirectPassengerBlockStatus,
  DirectPassengerPayment,
  DirectPassengerSummary,
  DirectPaymentMethod,
  SupplierExpense,
  SupplierExpenseInstallment,
  SupplierExpenseSummary,
  SupplierPayment,
  SupplierPaymentMethod,
} from '../types/domain';
import {
  computeDirectPassengerSummary,
  computeSupplierExpenseSummary,
  DEFAULT_EXPENSE_CATEGORIES,
  findActiveCpfConflictInExcursion,
  validateDirectPassengerInput,
  validateDirectPassengerPayment,
  validateSupplierExpensePaymentOrRefund,
} from '../domain/closingEngine';
import { isValidISODate, todayISO } from '../domain/dates';
import { formatBRL, nonNegativeCents } from '../domain/money';
import { normalizeCPF } from '../domain/rules';
import { RepositoryContainer } from '../repositories/interfaces';
import { defaultRepositories } from '../repositories/localRepositories';
import { generateId } from '../repositories/localStorageDb';

export interface SaveDirectPassengerInitialPayment {
  amountCents: number;
  date: string;
  method: DirectPaymentMethod;
  notes: string;
}

export interface SaveDirectPassengerInput {
  id?: string;
  excursionId: string;
  fullName: string;
  cpf: string;
  whatsapp: string;
  seatNumber: string;
  chargedValueCents: number;
  hasLapChild: boolean;
  lapChildName: string;
  lapChildNotes: string;
  blockStatus: DirectPassengerBlockStatus;
  notes: string;
  initialPayment?: SaveDirectPassengerInitialPayment;
}

export interface AddDirectPassengerPaymentInput {
  excursionId: string;
  passengerId: string;
  type: 'pagamento' | 'estorno';
  amountCents: number;
  date: string;
  method: DirectPaymentMethod;
  notes: string;
  reversedPaymentId?: string;
}

export interface DeleteDirectPassengerResult {
  deleted: boolean;
  mode?: 'permanente' | 'logica';
  requiresPaymentConfirmation?: boolean;
  paymentsCount?: number;
  netReceivedCents?: number;
  preservedPaymentsCount?: number;
  deletedPaymentsCount?: number;
  error?: string;
}

export interface SaveCaravanasTransferInput {
  id?: string;
  excursionId: string;
  description: string;
  netAmountCents: number;
  receivedDate: string;
  notes: string;
  receiptReference?: string;
}

export interface SaveSupplierExpenseInput {
  id?: string;
  excursionId: string;
  supplierId?: string;
  supplierName: string;
  description: string;
  category: string;
  contractedAmountCents: number;
  contractedDate: string;
  dueDate: string;
  installments?: SupplierExpenseInstallment[];
  notes: string;
}

export interface AddSupplierPaymentInput {
  excursionId: string;
  expenseId: string;
  type?: 'pagamento' | 'estorno';
  amountCents: number;
  paidDate: string;
  method: SupplierPaymentMethod;
  notes: string;
  reason?: string;
  reversedPaymentId?: string;
}

export class ExcursionManagementService {
  private repos: RepositoryContainer;

  constructor(repos: RepositoryContainer = defaultRepositories) {
    this.repos = repos;
  }

  /* ========================================================================
     Passageiros Diretos (bloqueios manuais na Caravanas)
     ======================================================================== */

  async saveDirectPassenger(input: SaveDirectPassengerInput): Promise<{
    passenger?: DirectPassenger;
    errors?: Record<string, string>;
  }> {
    const excursion = await this.repos.excursions.getById(input.excursionId);
    if (!excursion) {
      return { errors: { general: 'Excursão não encontrada.' } };
    }

    const [existingList, excReservations, excParticipants] = await Promise.all([
      this.repos.directPassengers.getByExcursionId(input.excursionId),
      this.repos.reservations.getReservationsByExcursion(input.excursionId),
      this.repos.reservations.getParticipantsByExcursion(input.excursionId),
    ]);
    const existing = input.id
      ? existingList.find((p) => p.id === input.id)
      : undefined;

    if (existing?.deletedAt) {
      return {
        errors: {
          general: 'Este passageiro já foi excluído e teve seu histórico arquivado.',
        },
      };
    }

    const validation = validateDirectPassengerInput({
      excursionId: input.excursionId,
      passengerId: existing?.id,
      fullName: input.fullName,
      cpf: input.cpf,
      whatsapp: input.whatsapp,
      seatNumber: input.seatNumber,
      chargedValueCents: input.chargedValueCents,
      hasLapChild: input.hasLapChild,
      lapChildName: input.lapChildName,
      blockStatus: input.blockStatus,
      totalVehicleCapacity: excursion.transport.totalCapacity,
      existingPassengers: existingList,
    });

    const errors: Record<string, string> = { ...validation.errors };

    if (!errors.cpf && input.blockStatus !== 'cancelado') {
      const cpfConflict = findActiveCpfConflictInExcursion({
        cpf: input.cpf,
        directPassengers: existingList,
        reservations: excReservations,
        participants: excParticipants,
        ignoreDirectPassengerId: existing?.id,
      });
      if (cpfConflict) {
        errors.cpf = `Este CPF já está cadastrado nesta excursão para ${cpfConflict.conflictName}.`;
      }
    }

    if (existing) {
      const existingPayments =
        await this.repos.directPassengers.getPaymentsByPassengerId(existing.id);
      const currentSummary = computeDirectPassengerSummary(existing, existingPayments);
      if (input.chargedValueCents < currentSummary.netReceivedCents) {
        errors.chargedValueCents = `O valor total cobrado não pode ser menor que o total líquido já pago (${formatBRL(currentSummary.netReceivedCents)}). Registre um estorno antes de reduzir o valor.`;
      }
    } else if (input.initialPayment && input.initialPayment.amountCents > 0) {
      const initPay = input.initialPayment;
      if (input.blockStatus !== 'ativo') {
        errors.initialPaymentAmountCents =
          'Sinal/pagamento inicial só pode ser registrado com bloqueio ativo.';
      } else if (!Number.isInteger(initPay.amountCents) || initPay.amountCents < 0) {
        errors.initialPaymentAmountCents =
          'Informe um valor válido para o pagamento inicial.';
      } else if (initPay.amountCents > input.chargedValueCents) {
        errors.initialPaymentAmountCents =
          'O pagamento inicial não pode ser maior que o valor total cobrado do passageiro.';
      }
      const payDate = initPay.date || todayISO();
      if (!isValidISODate(payDate)) {
        errors.initialPaymentDate = 'Informe uma data válida para o pagamento inicial.';
      }
    }

    if (Object.keys(errors).length > 0) {
      return { errors };
    }

    const now = new Date().toISOString();
    const record: DirectPassenger = {
      id: existing?.id ?? input.id ?? generateId('dpax'),
      excursionId: input.excursionId,
      fullName: input.fullName.trim(),
      cpf: normalizeCPF(input.cpf),
      whatsapp: input.whatsapp.trim(),
      seatNumber: validation.normalizedSeat,
      chargedValueCents: Math.max(0, Math.round(input.chargedValueCents)),
      hasLapChild: Boolean(input.hasLapChild),
      lapChildName: input.hasLapChild ? input.lapChildName.trim() : '',
      lapChildNotes: input.hasLapChild ? input.lapChildNotes.trim() : '',
      blockStatus: input.blockStatus,
      notes: input.notes.trim(),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    const saved = await this.repos.directPassengers.savePassenger(record);

    if (!existing && input.initialPayment && input.initialPayment.amountCents > 0) {
      const paymentRecord: DirectPassengerPayment = {
        id: generateId('dpay'),
        excursionId: saved.excursionId,
        passengerId: saved.id,
        type: 'pagamento',
        amountCents: Math.round(input.initialPayment.amountCents),
        date: input.initialPayment.date || todayISO(),
        method: input.initialPayment.method,
        notes: input.initialPayment.notes.trim() || 'Sinal / pagamento inicial',
        createdAt: new Date().toISOString(),
      };
      await this.repos.directPassengers.appendPayment(paymentRecord);
    }

    return { passenger: saved };
  }

  async updateDirectPassengerBlockStatus(
    passengerId: string,
    blockStatus: DirectPassengerBlockStatus
  ): Promise<{ passenger?: DirectPassenger; error?: string }> {
    const existing = await this.repos.directPassengers.getById(passengerId);
    if (!existing || existing.deletedAt) {
      return { error: 'Passageiro direto não encontrado.' };
    }

    if (blockStatus !== 'cancelado' && existing.blockStatus === 'cancelado' && normalizeCPF(existing.cpf)) {
      const [existingList, excReservations, excParticipants] = await Promise.all([
        this.repos.directPassengers.getByExcursionId(existing.excursionId),
        this.repos.reservations.getReservationsByExcursion(existing.excursionId),
        this.repos.reservations.getParticipantsByExcursion(existing.excursionId),
      ]);
      const cpfConflict = findActiveCpfConflictInExcursion({
        cpf: existing.cpf,
        directPassengers: existingList,
        reservations: excReservations,
        participants: excParticipants,
        ignoreDirectPassengerId: existing.id,
      });
      if (cpfConflict) {
        return {
          error: `Não é possível reativar: este CPF já está ativo nesta excursão para ${cpfConflict.conflictName}.`,
        };
      }
    }

    if (blockStatus === 'ativo' && existing.blockStatus !== 'ativo') {
      const excursion = await this.repos.excursions.getById(existing.excursionId);
      const existingList = await this.repos.directPassengers.getByExcursionId(
        existing.excursionId
      );
      const check = validateDirectPassengerInput({
        excursionId: existing.excursionId,
        passengerId: existing.id,
        fullName: existing.fullName,
        cpf: existing.cpf,
        whatsapp: existing.whatsapp,
        seatNumber: existing.seatNumber,
        chargedValueCents: existing.chargedValueCents,
        hasLapChild: existing.hasLapChild,
        lapChildName: existing.lapChildName,
        blockStatus: 'ativo',
        totalVehicleCapacity: excursion?.transport.totalCapacity ?? 0,
        existingPassengers: existingList,
      });
      if (!check.valid) {
        return {
          error:
            check.errors.seatNumber ||
            Object.values(check.errors)[0] ||
            'Não foi possível reativar este bloqueio.',
        };
      }
    }

    const updated: DirectPassenger = {
      ...existing,
      blockStatus,
      updatedAt: new Date().toISOString(),
    };
    await this.repos.directPassengers.savePassenger(updated);
    return { passenger: updated };
  }

  async addDirectPassengerPaymentOrRefund(
    input: AddDirectPassengerPaymentInput
  ): Promise<{
    payment?: DirectPassengerPayment;
    summary?: DirectPassengerSummary;
    error?: string;
  }> {
    const passenger = await this.repos.directPassengers.getById(input.passengerId);
    if (!passenger || passenger.excursionId !== input.excursionId || passenger.deletedAt) {
      return { error: 'Passageiro não encontrado nesta excursão.' };
    }

    const existingPayments =
      await this.repos.directPassengers.getPaymentsByPassengerId(passenger.id);
    const currentSummary = computeDirectPassengerSummary(passenger, existingPayments);

    const validation = validateDirectPassengerPayment({
      summary: currentSummary,
      type: input.type,
      amountCents: input.amountCents,
      date: input.date || todayISO(),
      reversedPaymentId: input.reversedPaymentId,
      notes: input.notes,
    });

    if (!validation.valid) {
      return { error: validation.error };
    }

    const record: DirectPassengerPayment = {
      id: generateId('dpay'),
      excursionId: passenger.excursionId,
      passengerId: passenger.id,
      type: input.type,
      amountCents: Math.round(input.amountCents),
      date: input.date || todayISO(),
      method: input.method,
      notes: input.notes.trim(),
      reversedPaymentId: input.reversedPaymentId,
      createdAt: new Date().toISOString(),
    };

    await this.repos.directPassengers.appendPayment(record);
    const updatedPayments = [...existingPayments, record];
    const updatedSummary = computeDirectPassengerSummary(passenger, updatedPayments);
    return { payment: record, summary: updatedSummary };
  }

  async deleteDirectPassenger(
    passengerId: string,
    options?: {
      confirmWithPayments?: boolean;
      removePayments?: boolean;
      reason?: string;
    }
  ): Promise<DeleteDirectPassengerResult> {
    const passenger = await this.repos.directPassengers.getById(passengerId);
    if (!passenger || passenger.deletedAt) {
      return { deleted: false, error: 'Passageiro não encontrado ou já excluído.' };
    }

    const payments = await this.repos.directPassengers.getPaymentsByPassengerId(
      passengerId
    );
    if (payments.length > 0) {
      const summary = computeDirectPassengerSummary(passenger, payments);
      if (!options?.confirmWithPayments && !options?.removePayments) {
        return {
          deleted: false,
          requiresPaymentConfirmation: true,
          paymentsCount: payments.length,
          netReceivedCents: summary.netReceivedCents,
          error: `Este passageiro possui ${payments.length} registro(s) financeiro(s) vinculado(s) (${formatBRL(summary.netReceivedCents)} líquido). Confirme especificamente para excluir.`,
        };
      }

      if (options?.removePayments) {
        await this.repos.directPassengers.deletePaymentsByPassengerId(passengerId);
        await this.repos.directPassengers.deletePassenger(passengerId);
        return {
          deleted: true,
          mode: 'permanente',
          deletedPaymentsCount: payments.length,
          netReceivedCents: summary.netReceivedCents,
        };
      }

      const now = new Date().toISOString();
      const archived: DirectPassenger = {
        ...passenger,
        blockStatus: passenger.blockStatus === 'ativo' ? 'cancelado' : passenger.blockStatus,
        deletedAt: now,
        deletionReason:
          options.reason?.trim() ||
          'Exclusão confirmada pelo operador com preservação do histórico financeiro',
        updatedAt: now,
      };
      await this.repos.directPassengers.savePassenger(archived);
      return {
        deleted: true,
        mode: 'logica',
        preservedPaymentsCount: payments.length,
        netReceivedCents: summary.netReceivedCents,
      };
    }

    await this.repos.directPassengers.deletePassenger(passengerId);
    return { deleted: true, mode: 'permanente', deletedPaymentsCount: 0 };
  }

  async deleteDirectPassengerPayment(
    paymentId: string
  ): Promise<{ deleted: boolean; error?: string }> {
    const all = await this.repos.directPassengers.getAllPayments();
    const target = all.find((p) => p.id === paymentId);
    if (!target) {
      return { deleted: false, error: 'Pagamento do passageiro não encontrado.' };
    }
    await this.repos.directPassengers.deletePayment(paymentId);
    return { deleted: true };
  }

  /* ========================================================================
     Repasses da Plataforma Caravanas
     ======================================================================== */

  async saveCaravanasTransfer(input: SaveCaravanasTransferInput): Promise<{
    transfer?: CaravanasTransfer;
    errors?: Record<string, string>;
  }> {
    const errors: Record<string, string> = {};
    const excursion = await this.repos.excursions.getById(input.excursionId);
    if (!excursion) {
      return { errors: { general: 'Excursão não encontrada.' } };
    }
    if (excursion.caravanasRegistered !== true) {
      return {
        errors: {
          general:
            'Esta excursão não está marcada como cadastrada na Caravanas. Ative o vínculo antes de registrar repasses.',
        },
      };
    }

    if (!input.description.trim()) {
      errors.description = 'Informe a descrição ou identificação do repasse.';
    }
    if (!Number.isInteger(input.netAmountCents) || input.netAmountCents <= 0) {
      errors.netAmountCents = 'O valor líquido do repasse deve ser maior que zero.';
    }
    if (!isValidISODate(input.receivedDate)) {
      errors.receivedDate = 'Informe uma data de recebimento válida.';
    }

    if (Object.keys(errors).length > 0) {
      return { errors };
    }

    const existing = input.id
      ? await this.repos.caravanasTransfers.getById(input.id)
      : null;
    const now = new Date().toISOString();

    const record: CaravanasTransfer = {
      id: existing?.id ?? input.id ?? generateId('car'),
      excursionId: input.excursionId,
      description: input.description.trim(),
      netAmountCents: Math.round(input.netAmountCents),
      receivedDate: input.receivedDate,
      notes: input.notes.trim(),
      receiptReference: input.receiptReference?.trim() || undefined,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    const saved = await this.repos.caravanasTransfers.save(record);
    return { transfer: saved };
  }

  async deleteCaravanasTransfer(
    transferId: string
  ): Promise<{ deleted: boolean; error?: string }> {
    const existing = await this.repos.caravanasTransfers.getById(transferId);
    if (!existing) {
      return { deleted: false, error: 'Repasse não encontrado.' };
    }
    await this.repos.caravanasTransfers.delete(transferId);
    return { deleted: true };
  }

  /* ========================================================================
     Custos e Fornecedores
     ======================================================================== */

  async listExpenseCategories(): Promise<string[]> {
    const custom = await this.repos.supplierExpenses.getCustomCategories();
    const combined = [...DEFAULT_EXPENSE_CATEGORIES];
    for (const c of custom) {
      if (!combined.some((d) => d.toLowerCase() === c.toLowerCase())) {
        combined.push(c);
      }
    }
    return combined;
  }

  async addCustomExpenseCategory(category: string): Promise<string[]> {
    const clean = category.trim();
    if (!clean) return this.listExpenseCategories();
    await this.repos.supplierExpenses.addCustomCategory(clean);
    return this.listExpenseCategories();
  }

  async saveSupplierExpense(input: SaveSupplierExpenseInput): Promise<{
    expense?: SupplierExpense;
    errors?: Record<string, string>;
  }> {
    const errors: Record<string, string> = {};
    const excursion = await this.repos.excursions.getById(input.excursionId);
    if (!excursion) {
      return { errors: { general: 'Excursão não encontrada.' } };
    }

    const linkedSupplier = input.supplierId?.trim()
      ? await this.repos.suppliers.getById(input.supplierId.trim())
      : null;
    const resolvedSupplierName = (
      input.supplierName.trim() ||
      linkedSupplier?.tradeName ||
      ''
    ).trim();

    if (!resolvedSupplierName) {
      errors.supplierName = 'Informe ou selecione o fornecedor.';
    }
    if (!input.description.trim()) {
      errors.description = 'Informe a descrição da despesa.';
    }
    if (!input.category.trim()) {
      errors.category = 'Selecione ou cadastre a categoria da despesa.';
    }
    if (
      !Number.isInteger(input.contractedAmountCents) ||
      input.contractedAmountCents < 0
    ) {
      errors.contractedAmountCents = 'O valor contratado não pode ser negativo.';
    }
    if (!isValidISODate(input.contractedDate)) {
      errors.contractedDate = 'Informe uma data de contratação válida.';
    }
    if (!isValidISODate(input.dueDate)) {
      errors.dueDate = 'Informe uma data de vencimento válida.';
    }

    const cleanInstallments = (input.installments || [])
      .filter((i) => i.dueDate || i.amountCents > 0)
      .map((i) => ({
        ...i,
        id: i.id || generateId('inst'),
        amountCents: Math.round(i.amountCents),
      }))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

    for (const inst of cleanInstallments) {
      if (!isValidISODate(inst.dueDate) || inst.amountCents <= 0) {
        errors.installments =
          'Cada parcela informada deve possuir data de vencimento válida e valor maior que zero.';
        break;
      }
    }

    if (!errors.installments && cleanInstallments.length > 0) {
      const installmentsSum = cleanInstallments.reduce((s, i) => s + i.amountCents, 0);
      if (installmentsSum !== Math.round(input.contractedAmountCents)) {
        errors.installments = `A soma das parcelas (${formatBRL(installmentsSum)}) deve ser igual ao valor total contratado (${formatBRL(Math.round(input.contractedAmountCents))}).`;
      }
    }

    const existing = input.id
      ? await this.repos.supplierExpenses.getExpenseById(input.id)
      : null;

    if (existing) {
      const existingPays = await this.repos.supplierExpenses.getPaymentsByExpenseId(existing.id);
      const currentSum = computeSupplierExpenseSummary(existing, existingPays);
      if (
        !existing.cancelledAt &&
        Math.round(input.contractedAmountCents) < currentSum.totalPaidCents
      ) {
        errors.contractedAmountCents = `O valor contratado não pode ser inferior ao líquido já pago (${formatBRL(currentSum.totalPaidCents)}). Registre um estorno antes de reduzir.`;
      }
    }

    if (Object.keys(errors).length > 0) {
      return { errors };
    }

    // Se categoria customizada nova, registra automaticamente para reuso
    const categoryClean = input.category.trim();
    if (
      !DEFAULT_EXPENSE_CATEGORIES.some(
        (d) => d.toLowerCase() === categoryClean.toLowerCase()
      )
    ) {
      await this.repos.supplierExpenses.addCustomCategory(categoryClean);
    }

    const now = new Date().toISOString();

    const resolvedSupplierId =
      input.supplierId !== undefined
        ? input.supplierId.trim() || undefined
        : existing &&
            existing.supplierName.trim().toLowerCase() ===
              resolvedSupplierName.toLowerCase()
          ? existing.supplierId
          : undefined;

    const record: SupplierExpense = {
      id: existing?.id ?? input.id ?? generateId('exp'),
      excursionId: input.excursionId,
      supplierId: resolvedSupplierId,
      supplierName: resolvedSupplierName,
      description: input.description.trim(),
      category: categoryClean,
      contractedAmountCents: Math.round(input.contractedAmountCents),
      contractedDate: input.contractedDate,
      dueDate: cleanInstallments.length > 0 ? cleanInstallments[0].dueDate : input.dueDate,
      installments: cleanInstallments.length > 0 ? cleanInstallments : undefined,
      notes: input.notes.trim(),
      cancelledAt: existing?.cancelledAt,
      cancellationReason: existing?.cancellationReason,
      supplierRefundStatus: existing?.supplierRefundStatus,
      supplierCreditCents: existing?.supplierCreditCents,
      supplierRefundNotes: existing?.supplierRefundNotes,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    const saved = await this.repos.supplierExpenses.saveExpense(record);
    return { expense: saved };
  }

  async cancelSupplierExpense(
    expenseId: string,
    reason: string,
    options?: {
      supplierRefundStatus?: SupplierRecoveryStatus;
      supplierCreditCents?: number;
      supplierRefundNotes?: string;
    }
  ): Promise<{ expense?: SupplierExpense; error?: string }> {
    const existing = await this.repos.supplierExpenses.getExpenseById(expenseId);
    if (!existing) {
      return { error: 'Despesa de fornecedor não encontrada.' };
    }
    const cleanReason = (reason || '').trim();
    if (!cleanReason) {
      return { error: 'Informe o motivo do cancelamento da despesa.' };
    }
    const now = new Date().toISOString();
    const updated: SupplierExpense = {
      ...existing,
      cancelledAt: existing.cancelledAt ?? now,
      cancellationReason: cleanReason,
      supplierRefundStatus: options?.supplierRefundStatus ?? existing.supplierRefundStatus,
      supplierCreditCents:
        options?.supplierCreditCents !== undefined
          ? nonNegativeCents(options.supplierCreditCents)
          : existing.supplierCreditCents,
      supplierRefundNotes:
        options?.supplierRefundNotes !== undefined
          ? options.supplierRefundNotes.trim()
          : existing.supplierRefundNotes,
      updatedAt: now,
    };
    const saved = await this.repos.supplierExpenses.saveExpense(updated);
    return { expense: saved };
  }

  async updateSupplierExpenseRecovery(
    expenseId: string,
    params: {
      supplierRefundStatus: SupplierRecoveryStatus;
      supplierCreditCents: number;
      supplierRefundNotes?: string;
    }
  ): Promise<{ expense?: SupplierExpense; error?: string }> {
    const existing = await this.repos.supplierExpenses.getExpenseById(expenseId);
    if (!existing) {
      return { error: 'Despesa não encontrada.' };
    }
    const updated: SupplierExpense = {
      ...existing,
      supplierRefundStatus: params.supplierRefundStatus,
      supplierCreditCents: nonNegativeCents(params.supplierCreditCents),
      supplierRefundNotes: (params.supplierRefundNotes || '').trim(),
      updatedAt: new Date().toISOString(),
    };
    const saved = await this.repos.supplierExpenses.saveExpense(updated);
    return { expense: saved };
  }

  async addSupplierPaymentOrRefund(input: AddSupplierPaymentInput): Promise<{
    payment?: SupplierPayment;
    summary?: SupplierExpenseSummary;
    error?: string;
  }> {
    const expense = await this.repos.supplierExpenses.getExpenseById(input.expenseId);
    if (!expense || expense.excursionId !== input.excursionId) {
      return { error: 'Despesa de fornecedor não encontrada nesta excursão.' };
    }

    const existingPayments = await this.repos.supplierExpenses.getPaymentsByExpenseId(
      expense.id
    );
    const currentSummary = computeSupplierExpenseSummary(expense, existingPayments);
    const txType = input.type ?? 'pagamento';

    const validation = validateSupplierExpensePaymentOrRefund({
      summary: currentSummary,
      type: txType,
      amountCents: input.amountCents,
      paidDate: input.paidDate,
      reversedPaymentId: input.reversedPaymentId,
      reason: input.reason,
      notes: input.notes,
    });
    if (!validation.valid) {
      return { error: validation.error };
    }

    const payment: SupplierPayment = {
      id: generateId('spay'),
      excursionId: expense.excursionId,
      expenseId: expense.id,
      type: txType,
      reversedPaymentId: txType === 'estorno' ? input.reversedPaymentId : undefined,
      reason: txType === 'estorno' ? (input.reason || input.notes).trim() : undefined,
      amountCents: Math.round(input.amountCents),
      paidDate: input.paidDate,
      method: input.method,
      notes: input.notes.trim(),
      createdAt: new Date().toISOString(),
    };

    await this.repos.supplierExpenses.appendPayment(payment);
    const updatedSummary = computeSupplierExpenseSummary(expense, [
      ...existingPayments,
      payment,
    ]);
    return { payment, summary: updatedSummary };
  }

  async addSupplierPayment(input: AddSupplierPaymentInput): Promise<{
    payment?: SupplierPayment;
    summary?: SupplierExpenseSummary;
    error?: string;
  }> {
    return this.addSupplierPaymentOrRefund(input);
  }

  async deleteSupplierExpense(
    expenseId: string
  ): Promise<{ deleted: boolean; error?: string }> {
    const expense = await this.repos.supplierExpenses.getExpenseById(expenseId);
    if (!expense) return { deleted: false, error: 'Despesa não encontrada.' };

    const payments = await this.repos.supplierExpenses.getPaymentsByExpenseId(
      expenseId
    );
    if (payments.length > 0) {
      return {
        deleted: false,
        error:
          'Despesas que já possuem pagamentos registrados não podem ser removidas diretamente para preservar o histórico financeiro. Utilize o cancelamento.',
      };
    }

    await this.repos.supplierExpenses.deleteExpense(expenseId);
    return { deleted: true };
  }
}

export const defaultExcursionManagementService = new ExcursionManagementService();
