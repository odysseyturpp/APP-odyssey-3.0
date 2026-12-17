import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Calendar,
  CheckCircle2,
  Clock,
  Edit2,
  History,
  Plus,
  Receipt,
  Save,
  Search,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  Excursion,
  ExcursionClosingSummary,
  SupplierExpenseInstallment,
  SupplierExpenseStatus,
  SupplierExpenseSummary,
  SupplierPaymentMethod,
  SupplierRecoveryStatus,
} from '../../types/domain';
import { defaultExcursionManagementService } from '../../services/excursionManagementService';
import { formatBRL } from '../../domain/money';
import { formatDateBR, todayISO } from '../../domain/dates';
import { generateId } from '../../domain/id';
import {
  ConfirmDialog,
  SupplierExpenseStatusLabel,
  useToast,
} from '../ui/Feedback';
import { MoneyInput } from '../ui/MoneyInput';
import { SupplierSelectorField } from '../agency/SupplierSelectorField';

interface SupplierExpensesPanelProps {
  excursion: Excursion;
  summaries: SupplierExpenseSummary[];
  closing: ExcursionClosingSummary;
  onRefresh: () => Promise<void>;
}

const SUPPLIER_PAYMENT_METHODS: Record<SupplierPaymentMethod, string> = {
  pix: 'Pix',
  transferencia: 'Transferência',
  boleto: 'Boleto',
  dinheiro: 'Dinheiro',
  cartao: 'Cartão',
  outro: 'Outro',
};

interface ExpenseFormState {
  id?: string;
  supplierId?: string;
  supplierName: string;
  description: string;
  category: string;
  contractedAmountCents: number;
  contractedDate: string;
  dueDate: string;
  installments: SupplierExpenseInstallment[];
  notes: string;
}

export const SupplierExpensesPanel: React.FC<SupplierExpensesPanelProps> = ({
  excursion,
  summaries,
  closing,
  onRefresh,
}) => {
  const { showToast } = useToast();
  const [categories, setCategories] = useState<string[]>([]);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [addingCategory, setAddingCategory] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'todos' | SupplierExpenseStatus>(
    'todos'
  );
  const [categoryFilter, setCategoryFilter] = useState('todas');

  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<ExpenseFormState | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [savingForm, setSavingForm] = useState(false);

  const [paymentModalExpenseId, setPaymentModalExpenseId] = useState<string | null>(
    null
  );
  const [payTxType, setPayTxType] = useState<'pagamento' | 'estorno'>('pagamento');
  const [payAmountCents, setPayAmountCents] = useState(0);
  const [payDate, setPayDate] = useState(todayISO());
  const [payMethod, setPayMethod] = useState<SupplierPaymentMethod>('pix');
  const [payNotes, setPayNotes] = useState('');
  const [payReason, setPayReason] = useState('');
  const [payReversedId, setPayReversedId] = useState('');
  const [savingPay, setSavingPay] = useState(false);

  const [recoveryStatus, setRecoveryStatus] = useState<SupplierRecoveryStatus>('nenhum');
  const [recoveryCreditCents, setRecoveryCreditCents] = useState(0);
  const [recoveryNotes, setRecoveryNotes] = useState('');
  const [savingRecovery, setSavingRecovery] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<SupplierExpenseSummary | null>(
    null
  );
  const [cancelTarget, setCancelTarget] = useState<SupplierExpenseSummary | null>(
    null
  );

  useEffect(() => {
    defaultExcursionManagementService.listExpenseCategories().then(setCategories);
  }, []);

  const paymentTarget = useMemo(
    () =>
      summaries.find((s) => s.expense.id === paymentModalExpenseId) || null,
    [summaries, paymentModalExpenseId]
  );

  const attentionExpenses = useMemo(
    () => summaries.filter((s) => s.isOverdue || s.isDueSoon),
    [summaries]
  );

  const filteredSummaries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return summaries.filter((s) => {
      if (statusFilter !== 'todos' && s.status !== statusFilter) return false;
      if (categoryFilter !== 'todas' && s.expense.category !== categoryFilter) {
        return false;
      }
      if (q) {
        const hay = `${s.expense.supplierName} ${s.expense.description} ${s.expense.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [summaries, search, statusFilter, categoryFilter]);

  const openNewExpenseModal = () => {
    setErrors({});
    setAddingCategory(false);
    setNewCategoryName('');
    setForm({
      supplierId: undefined,
      supplierName: '',
      description: '',
      category: categories[0] || 'Aluguel de ônibus',
      contractedAmountCents: 0,
      contractedDate: todayISO(),
      dueDate: excursion.departureDate || todayISO(),
      installments: [],
      notes: '',
    });
    setFormOpen(true);
  };

  const openEditExpenseModal = (summary: SupplierExpenseSummary) => {
    const e = summary.expense;
    setErrors({});
    setAddingCategory(false);
    setNewCategoryName('');
    setForm({
      id: e.id,
      supplierId: e.supplierId,
      supplierName: e.supplierName,
      description: e.description,
      category: e.category,
      contractedAmountCents: e.contractedAmountCents,
      contractedDate: e.contractedDate,
      dueDate: e.dueDate,
      installments: e.installments ? [...e.installments] : [],
      notes: e.notes,
    });
    setFormOpen(true);
  };

  const handleCreateCustomCategory = async () => {
    const clean = newCategoryName.trim();
    if (!clean || !form) return;
    const updated =
      await defaultExcursionManagementService.addCustomExpenseCategory(clean);
    setCategories(updated);
    setForm({ ...form, category: clean });
    setNewCategoryName('');
    setAddingCategory(false);
    showToast('success', 'Categoria adicionada', clean);
  };

  const addInstallmentRow = () => {
    if (!form) return;
    setForm({
      ...form,
      installments: [
        ...form.installments,
        {
          id: generateId('inst'),
          label: `Parcela ${form.installments.length + 1}`,
          dueDate: form.dueDate || todayISO(),
          amountCents: 0,
        },
      ],
    });
  };

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSavingForm(true);
    setErrors({});

    const res = await defaultExcursionManagementService.saveSupplierExpense({
      ...form,
      excursionId: excursion.id,
    });
    setSavingForm(false);

    if (res.errors) {
      setErrors(res.errors);
      showToast('error', 'Verifique os dados da despesa');
      return;
    }

    const updatedCats =
      await defaultExcursionManagementService.listExpenseCategories();
    setCategories(updatedCats);
    showToast(
      'success',
      form.id ? 'Despesa atualizada' : 'Custo de fornecedor cadastrado'
    );
    setFormOpen(false);
    setForm(null);
    await onRefresh();
  };

  const openPaymentModal = (summary: SupplierExpenseSummary) => {
    const canPay = !summary.expense.cancelledAt && summary.remainingBalanceCents > 0;
    const firstRefundable = (summary.refundablePayments ?? []).find(
      (r) => r.availableToRefundCents > 0
    );
    setPaymentModalExpenseId(summary.expense.id);
    setPayTxType(canPay ? 'pagamento' : firstRefundable ? 'estorno' : 'pagamento');
    setPayAmountCents(
      canPay
        ? summary.remainingBalanceCents
        : firstRefundable?.availableToRefundCents || 0
    );
    setPayDate(todayISO());
    setPayMethod('pix');
    setPayNotes('');
    setPayReason('');
    setPayReversedId(firstRefundable?.paymentId || '');
    setRecoveryStatus(summary.expense.supplierRefundStatus || 'nenhum');
    setRecoveryCreditCents(summary.expense.supplierCreditCents || 0);
    setRecoveryNotes(summary.expense.supplierRefundNotes || '');
  };

  const handleAddSupplierPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentTarget) return;
    if (payTxType === 'estorno' && !payReason.trim()) {
      showToast('error', 'Motivo obrigatório', 'Informe o motivo do estorno do fornecedor.');
      return;
    }
    setSavingPay(true);

    const res = await defaultExcursionManagementService.addSupplierPaymentOrRefund({
      excursionId: excursion.id,
      expenseId: paymentTarget.expense.id,
      type: payTxType,
      amountCents: payAmountCents,
      paidDate: payDate,
      method: payMethod,
      notes: payNotes,
      reason: payTxType === 'estorno' ? payReason : undefined,
      reversedPaymentId: payTxType === 'estorno' ? payReversedId : undefined,
    });
    setSavingPay(false);

    if (res.error) {
      showToast(
        'error',
        payTxType === 'estorno' ? 'Estorno não registrado' : 'Pagamento não registrado',
        res.error
      );
      return;
    }

    showToast(
      'success',
      payTxType === 'estorno'
        ? 'Estorno do fornecedor registrado'
        : 'Pagamento ao fornecedor registrado'
    );
    setPayAmountCents(0);
    setPayNotes('');
    setPayReason('');
    await onRefresh();
  };

  const handleSaveExpenseRecovery = async () => {
    if (!paymentTarget) return;
    setSavingRecovery(true);
    const res = await defaultExcursionManagementService.updateSupplierExpenseRecovery(
      paymentTarget.expense.id,
      {
        supplierRefundStatus: recoveryStatus,
        supplierCreditCents: recoveryCreditCents,
        supplierRefundNotes: recoveryNotes,
      }
    );
    setSavingRecovery(false);
    if (res.error) {
      showToast('error', 'Erro ao atualizar recuperação', res.error);
      return;
    }
    showToast('success', 'Recuperação de valor do fornecedor atualizada');
    await onRefresh();
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const id = deleteTarget.expense.id;
    setDeleteTarget(null);
    const res = await defaultExcursionManagementService.deleteSupplierExpense(id);
    if (!res.deleted) {
      showToast('error', 'Exclusão bloqueada', res.error);
      return;
    }
    showToast('success', 'Despesa excluída');
    await onRefresh();
  };

  const handleConfirmCancelExpense = async (reason?: string) => {
    if (!cancelTarget) return;
    const id = cancelTarget.expense.id;
    setCancelTarget(null);
    const res = await defaultExcursionManagementService.cancelSupplierExpense(
      id,
      reason || ''
    );
    if (res.error) {
      showToast('error', 'Não foi possível cancelar a despesa', res.error);
      return;
    }
    showToast('warning', 'Despesa cancelada', 'Histórico financeiro preservado.');
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      {/* KPIs */}
      <div className="metrics mb-0">
        <div className="metric">
          <div className="metric-label">
            <span>Total contratado</span>
            <Receipt />
          </div>
          <div className="metric-value money-value tabular-nums">
            {formatBRL(closing.expensesContractedCents)}
          </div>
          <div className="metric-caption">{closing.expensesCount} custo(s)</div>
        </div>

        <div className="metric">
          <div className="metric-label">
            <span>Total pago</span>
            <CheckCircle2 />
          </div>
          <div className="metric-value money-value positive tabular-nums">
            {formatBRL(closing.expensesPaidCents)}
          </div>
          <div className="metric-caption">Saídas confirmadas</div>
        </div>

        <div className="metric">
          <div className="metric-label">
            <span>Saldo pendente</span>
            <Wallet />
          </div>
          <div
            className={`metric-value money-value tabular-nums ${
              closing.expensesPendingCents > 0 ? 'warning-text' : 'positive'
            }`}
          >
            {formatBRL(closing.expensesPendingCents)}
          </div>
          <div className="metric-caption">A pagar aos fornecedores</div>
        </div>

        <div className="metric">
          <div className="metric-label">
            <span>Vencidas</span>
            <AlertTriangle />
          </div>
          <div
            className={`metric-value tabular-nums ${
              closing.overdueExpensesCount > 0 ? 'danger-text' : 'positive'
            }`}
          >
            {closing.overdueExpensesCount}
          </div>
          <div className="metric-caption">Em atraso</div>
        </div>

        <div className="metric">
          <div className="metric-label">
            <span>Próximos 7 dias</span>
            <Clock />
          </div>
          <div
            className={`metric-value tabular-nums ${
              closing.dueSoonExpensesCount > 0 ? 'warning-text' : ''
            }`}
          >
            {closing.dueSoonExpensesCount}
          </div>
          <div className="metric-caption">Vencimento próximo</div>
        </div>
      </div>

      {/* Alertas de Vencimento */}
      {attentionExpenses.length > 0 && (
        <section className="content-band border-amber-400/30! bg-amber-500/[0.06]! space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              Atenção aos vencimentos de fornecedores ({attentionExpenses.length})
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {attentionExpenses.map((s) => (
              <div
                key={s.expense.id}
                className="p-3 rounded-xl bg-black/25 border border-white/10 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-white truncate">
                    {s.expense.supplierName} · {s.expense.description}
                  </p>
                  <p
                    className={`font-mono mt-0.5 ${
                      s.isOverdue ? 'text-red-300' : 'text-amber-300'
                    }`}
                  >
                    {s.isOverdue ? 'Vencida em ' : 'Vence em '}
                    {formatDateBR(s.nextDueDate)} · Pendente:{' '}
                    {formatBRL(s.remainingBalanceCents)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openPaymentModal(s)}
                  className="odyssey-btn-outline h-8 px-2.5 text-xs shrink-0"
                >
                  Pagar
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Lista e Filtros */}
      <section className="content-band space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-white">
              Custos e Fornecedores da Excursão
            </h3>
            <p className="text-xs text-slate-400">
              Registre contratos, vencimentos e pagamentos parciais ou integrais aos fornecedores.
            </p>
          </div>
          <button
            type="button"
            onClick={openNewExpenseModal}
            className="odyssey-btn-primary h-9 px-4 text-xs shrink-0"
          >
            <Plus className="w-4 h-4" />
            Adicionar custo ou fornecedor
          </button>
        </div>

        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pt-3 border-t border-white/10">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-full sm:w-auto min-w-0 sm:min-w-[220px] flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar fornecedor ou descrição..."
                className="odyssey-input pl-10"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="odyssey-select w-full sm:w-auto sm:min-w-[180px]"
            >
              <option value="todas">Todas as categorias</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="view-tabs" role="tablist">
            {(
              [
                ['todos', 'Todos'],
                ['vencido', 'Vencidos'],
                ['pendente', 'Pendentes'],
                ['parcialmente_pago', 'Parciais'],
                ['pago', 'Pagos'],
                ['cancelado', 'Cancelados'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={statusFilter === key}
                onClick={() => setStatusFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filteredSummaries.length === 0 ? (
          <div className="empty-state">
            <Receipt className="w-9 h-9" />
            <h3>Nenhum custo ou fornecedor encontrado</h3>
            <p>
              {summaries.length === 0
                ? 'Cadastre ônibus, combustível, motorista, hospedagem, ingressos e demais custos da viagem.'
                : 'Altere os filtros para visualizar outras despesas.'}
            </p>
            {summaries.length === 0 && (
              <button
                type="button"
                onClick={openNewExpenseModal}
                className="odyssey-btn-primary h-9 px-4 text-xs mt-2"
              >
                <Plus className="w-4 h-4" />
                Adicionar custo ou fornecedor
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="occupancy-table">
                <thead>
                  <tr>
                    <th>Fornecedor / Descrição</th>
                    <th>Categoria</th>
                    <th>Vencimento</th>
                    <th className="text-right">Contratado</th>
                    <th className="text-right">Pago</th>
                    <th className="text-right">Pendente</th>
                    <th>Situação</th>
                    <th className="text-right">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSummaries.map((s) => (
                    <tr key={s.expense.id}>
                      <td>
                        {s.expense.supplierName}
                        <small>{s.expense.description}</small>
                      </td>
                      <td className="text-xs text-slate-300">{s.expense.category}</td>
                      <td className="font-mono whitespace-nowrap tabular-nums">
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-sky-400" />
                          {formatDateBR(s.nextDueDate)}
                        </span>
                      </td>
                      <td className="text-right font-mono tabular-nums text-white">
                        {formatBRL(s.contractedAmountCents)}
                      </td>
                      <td className="text-right font-mono tabular-nums text-emerald-400">
                        {formatBRL(s.totalPaidCents)}
                      </td>
                      <td
                        className={`text-right font-mono tabular-nums font-semibold ${
                          s.remainingBalanceCents > 0
                            ? s.isOverdue
                              ? 'text-red-400'
                              : 'text-amber-300'
                            : 'text-slate-300'
                        }`}
                      >
                        {formatBRL(s.remainingBalanceCents)}
                      </td>
                      <td>
                        <SupplierExpenseStatusLabel status={s.status} />
                      </td>
                      <td className="text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openPaymentModal(s)}
                            className="odyssey-btn-outline h-8 px-2.5 text-xs whitespace-nowrap"
                          >
                            <Wallet className="w-3.5 h-3.5 text-emerald-400" />
                            Pagamentos
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditExpenseModal(s)}
                            className="p-1.5 rounded-lg bg-white/[0.04] border border-white/10 text-slate-300 hover:text-white"
                            title="Editar custo"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          {!s.expense.cancelledAt && (
                            <button
                              type="button"
                              onClick={() => setCancelTarget(s)}
                              className="p-1.5 rounded-lg bg-amber-500/10 border border-amber-400/25 text-amber-300 hover:bg-amber-500/20"
                              title="Cancelar despesa"
                            >
                              <Ban className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {s.payments.length === 0 && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(s)}
                              className="p-1.5 rounded-lg bg-red-500/10 border border-red-400/25 text-red-300 hover:bg-red-500/20"
                              title="Excluir custo"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="occupancy-mobile-list">
              {filteredSummaries.map((s) => (
                <div key={s.expense.id} className="occupancy-mobile-card">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-semibold text-sm text-white block truncate">
                        {s.expense.supplierName}
                      </span>
                      <span className="text-xs text-slate-400 block">
                        {s.expense.description} · {s.expense.category}
                      </span>
                    </div>
                    <SupplierExpenseStatusLabel status={s.status} />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-1 text-xs font-mono tabular-nums">
                    <span className="text-slate-400">
                      Venc. {formatDateBR(s.nextDueDate)}
                    </span>
                    <span className="text-white">
                      Pago {formatBRL(s.totalPaidCents)} /{' '}
                      {formatBRL(s.contractedAmountCents)} ·{' '}
                      <span className={s.remainingBalanceCents > 0 ? 'text-amber-300' : 'text-emerald-400'}>
                        Pend. {formatBRL(s.remainingBalanceCents)}
                      </span>
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => openPaymentModal(s)}
                      className="odyssey-btn-outline min-h-10 px-3 text-xs flex-1"
                    >
                      <Wallet className="w-3.5 h-3.5 text-emerald-400" />
                      Pagamentos
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditExpenseModal(s)}
                      className="odyssey-btn-outline min-h-10 px-3 text-xs"
                    >
                      <Edit2 className="w-3.5 h-3.5 text-sky-400" />
                      Editar
                    </button>
                    {!s.expense.cancelledAt && (
                      <button
                        type="button"
                        onClick={() => setCancelTarget(s)}
                        className="odyssey-btn-outline min-h-10 px-3 text-xs text-amber-300 border-amber-400/25"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        Cancelar
                      </button>
                    )}
                    {s.payments.length === 0 && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(s)}
                        className="inline-flex items-center justify-center gap-1 min-h-10 px-3 rounded-lg bg-red-500/15 border border-red-400/25 text-xs font-medium text-red-300 hover:bg-red-500/25 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Excluir
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      {/* Modal Adicionar / Editar Despesa */}
      {formOpen && form && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveExpense}
            className="glass-modal rounded-t-2xl sm:rounded-2xl max-w-2xl w-full max-h-[94dvh] sm:max-h-[90dvh] flex flex-col overflow-hidden"
          >
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-white/10 flex items-center justify-between shrink-0">
              <h3 className="font-display text-base font-bold text-white">
                {form.id ? 'Editar custo / fornecedor' : 'Adicionar custo ou fornecedor'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="min-w-11 min-h-11 sm:min-w-9 sm:min-h-9 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div className="space-y-4">
                <div>
                  <SupplierSelectorField
                    label="Fornecedor *"
                    serviceFilter="todos"
                    supplierId={form.supplierId}
                    supplierName={form.supplierName}
                    placeholder="Ex: Viação Oceano / Hotel Estrela"
                    onChange={(next) =>
                      setForm({
                        ...form,
                        supplierId: next.supplierId,
                        supplierName: next.supplierName,
                      })
                    }
                  />
                  {errors.supplierName && (
                    <p className="mt-1 text-xs text-red-400">{errors.supplierName}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Descrição da despesa <span className="text-red-400">*</span>
                  </label>
                  <input
                    type="text"
                    value={form.description}
                    onChange={(e) =>
                      setForm({ ...form, description: e.target.value })
                    }
                    placeholder="Ex: Fretamento ônibus 44 lugares"
                    className={`odyssey-input ${
                      errors.description ? 'border-red-400/70' : ''
                    }`}
                  />
                  {errors.description && (
                    <p className="mt-1 text-xs text-red-400">{errors.description}</p>
                  )}
                </div>
              </div>

              {/* Categoria + Nova Categoria Customizada */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-slate-300">
                    Categoria <span className="text-red-400">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setAddingCategory(!addingCategory)}
                    className="text-xs font-medium text-sky-300 hover:text-sky-200"
                  >
                    {addingCategory ? 'Cancelar nova categoria' : '+ Nova categoria'}
                  </button>
                </div>

                {addingCategory ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={newCategoryName}
                      onChange={(e) => setNewCategoryName(e.target.value)}
                      placeholder="Nome da nova categoria..."
                      className="odyssey-input flex-1 min-w-0"
                    />
                    <button
                      type="button"
                      onClick={handleCreateCustomCategory}
                      className="odyssey-btn-primary h-9 px-3.5 text-xs shrink-0"
                    >
                      Adicionar
                    </button>
                  </div>
                ) : (
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="odyssey-select"
                  >
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Valor contratado (R$) <span className="text-red-400">*</span>
                  </label>
                  <MoneyInput
                    valueCents={form.contractedAmountCents}
                    onChangeCents={(cents) =>
                      setForm({ ...form, contractedAmountCents: cents })
                    }
                  />
                  {errors.contractedAmountCents && (
                    <p className="mt-1 text-xs text-red-400">
                      {errors.contractedAmountCents}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Data da contratação
                  </label>
                  <input
                    type="date"
                    value={form.contractedDate}
                    onChange={(e) =>
                      setForm({ ...form, contractedDate: e.target.value })
                    }
                    className="odyssey-input font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Vencimento principal <span className="text-red-400">*</span>
                  </label>
                  <input
                    type="date"
                    value={form.dueDate}
                    onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                    className={`odyssey-input font-mono ${
                      errors.dueDate ? 'border-red-400/70' : ''
                    }`}
                  />
                  {errors.dueDate && (
                    <p className="mt-1 text-xs text-red-400">{errors.dueDate}</p>
                  )}
                </div>
              </div>

              {/* Parcelas / Múltiplos Vencimentos (Opcional) */}
              <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-200">
                    Parcelas / múltiplos vencimentos (opcional)
                  </span>
                  <button
                    type="button"
                    onClick={addInstallmentRow}
                    className="text-xs text-sky-300 hover:text-sky-200 inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Adicionar parcela
                  </button>
                </div>

                {form.installments.length > 0 && (
                  <div className="space-y-2">
                    {form.installments.map((inst, idx) => (
                      <div
                        key={inst.id}
                        className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                      >
                        <input
                          type="date"
                          value={inst.dueDate}
                          onChange={(e) => {
                            const next = [...form.installments];
                            next[idx] = { ...inst, dueDate: e.target.value };
                            setForm({ ...form, installments: next });
                          }}
                          className="odyssey-input font-mono text-xs sm:col-span-4"
                        />
                        <div className="sm:col-span-4">
                          <MoneyInput
                            valueCents={inst.amountCents}
                            onChangeCents={(cents) => {
                              const next = [...form.installments];
                              next[idx] = { ...inst, amountCents: cents };
                              setForm({ ...form, installments: next });
                            }}
                          />
                        </div>
                        <input
                          type="text"
                          value={inst.label}
                          onChange={(e) => {
                            const next = [...form.installments];
                            next[idx] = { ...inst, label: e.target.value };
                            setForm({ ...form, installments: next });
                          }}
                          placeholder="Descrição da parcela"
                          className="odyssey-input text-xs sm:col-span-3"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setForm({
                              ...form,
                              installments: form.installments.filter(
                                (item) => item.id !== inst.id
                              ),
                            })
                          }
                          className="p-1.5 text-slate-400 hover:text-red-400 sm:col-span-1 justify-self-end"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                    {(() => {
                      const sumCents = form.installments.reduce(
                        (sum, item) => sum + Math.round(item.amountCents || 0),
                        0
                      );
                      const matches = sumCents === Math.round(form.contractedAmountCents);
                      return (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-white/10 text-[11px] font-mono tabular-nums">
                          <span className="text-slate-400">
                            Soma das parcelas:{' '}
                            <strong className={matches ? 'text-emerald-400' : 'text-amber-300'}>
                              {formatBRL(sumCents)}
                            </strong>
                          </span>
                          <span className={matches ? 'text-emerald-400' : 'text-amber-300'}>
                            {matches
                              ? 'Confere com o total contratado'
                              : `Diferença: ${formatBRL(
                                  Math.abs(form.contractedAmountCents - sumCents)
                                )} (total ${formatBRL(form.contractedAmountCents)})`}
                          </span>
                        </div>
                      );
                    })()}
                  </div>
                )}
                {errors.installments && (
                  <p className="text-xs text-red-400">{errors.installments}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Observações
                </label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Condições de pagamento, dados bancários ou contrato..."
                  className="odyssey-textarea"
                />
              </div>
            </div>

            <div className="px-4 sm:px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] border-t border-white/10 flex flex-col-reverse sm:flex-row items-stretch sm:items-center sm:justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="odyssey-btn-outline min-h-10 sm:min-h-9 px-4 text-xs"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingForm}
                className="odyssey-btn-primary min-h-10 sm:min-h-9 px-4 text-xs"
              >
                {form.id ? 'Salvar alterações' : 'Cadastrar despesa'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Pagamento ao Fornecedor */}
      {paymentTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="glass-modal rounded-t-2xl sm:rounded-2xl max-w-2xl w-full max-h-[94dvh] sm:max-h-[90dvh] flex flex-col overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-white/10 flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display text-base font-bold text-white">
                    {paymentTarget.expense.supplierName}
                  </h3>
                  <SupplierExpenseStatusLabel status={paymentTarget.status} />
                </div>
                <p className="text-xs text-slate-400 mt-1 font-mono tabular-nums">
                  {paymentTarget.expense.description} · Contratado:{' '}
                  {formatBRL(paymentTarget.contractedAmountCents)} · Pago:{' '}
                  {formatBRL(paymentTarget.totalPaidCents)} · Pendente:{' '}
                  {formatBRL(paymentTarget.remainingBalanceCents)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPaymentModalExpenseId(null)}
                className="min-w-11 min-h-11 sm:min-w-9 sm:min-h-9 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/10 shrink-0"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5">
              {paymentTarget.expense.cancelledAt && (
                <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-400/30 space-y-3 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-amber-200 space-y-0.5">
                      <strong className="block text-sm text-white">
                        Despesa cancelada
                      </strong>
                      <p>
                        Motivo: {paymentTarget.expense.cancellationReason || 'Cancelada operacionalmente'}
                      </p>
                    </div>
                    <span className="font-mono text-right shrink-0 text-amber-200">
                      Perda líquida:{' '}
                      {formatBRL(
                        Math.max(0, paymentTarget.totalPaidCents - recoveryCreditCents)
                      )}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-white/10">
                    <div>
                      <label className="block font-medium text-slate-300 mb-1">
                        Recuperação junto ao fornecedor
                      </label>
                      <select
                        value={recoveryStatus}
                        onChange={(e) =>
                          setRecoveryStatus(e.target.value as SupplierRecoveryStatus)
                        }
                        className="odyssey-select"
                      >
                        <option value="nenhum">Sem recuperação</option>
                        <option value="solicitado">Solicitado</option>
                        <option value="parcial">Parcial</option>
                        <option value="integral">Integral</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-300 mb-1">
                        Crédito / devolução obtida (R$)
                      </label>
                      <MoneyInput
                        valueCents={recoveryCreditCents}
                        onChangeCents={setRecoveryCreditCents}
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-300 mb-1">
                        Observações da negociação
                      </label>
                      <input
                        type="text"
                        value={recoveryNotes}
                        onChange={(e) => setRecoveryNotes(e.target.value)}
                        placeholder="Carta de crédito / acordo..."
                        className="odyssey-input"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={savingRecovery}
                      onClick={handleSaveExpenseRecovery}
                      className="odyssey-btn-outline h-8 px-3 text-xs"
                    >
                      <Save className="w-3.5 h-3.5 text-sky-400" />
                      {savingRecovery ? 'Salvando...' : 'Salvar recuperação'}
                    </button>
                  </div>
                </div>
              )}

              {((!paymentTarget.expense.cancelledAt &&
                paymentTarget.remainingBalanceCents > 0) ||
                (paymentTarget.refundablePayments ?? []).some(
                  (p) => p.availableToRefundCents > 0
                )) && (
                <form
                  onSubmit={handleAddSupplierPayment}
                  className="p-4 rounded-xl bg-white/[0.03] border border-white/10 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="view-tabs view-tabs-equal">
                      {!paymentTarget.expense.cancelledAt &&
                        paymentTarget.remainingBalanceCents > 0 && (
                          <button
                            type="button"
                            aria-pressed={payTxType === 'pagamento'}
                            onClick={() => {
                              setPayTxType('pagamento');
                              setPayAmountCents(paymentTarget.remainingBalanceCents);
                            }}
                          >
                            Registrar pagamento
                          </button>
                        )}
                      {(paymentTarget.refundablePayments ?? []).some(
                        (p) => p.availableToRefundCents > 0
                      ) && (
                        <button
                          type="button"
                          aria-pressed={payTxType === 'estorno'}
                          onClick={() => {
                            setPayTxType('estorno');
                            const first = (
                              paymentTarget.refundablePayments ?? []
                            ).find((p) => p.availableToRefundCents > 0);
                            setPayReversedId(first?.paymentId || '');
                            setPayAmountCents(first?.availableToRefundCents || 0);
                          }}
                        >
                          Estorno / devolução do fornecedor
                        </button>
                      )}
                    </div>

                    {payTxType === 'pagamento' &&
                      !paymentTarget.expense.cancelledAt &&
                      paymentTarget.remainingBalanceCents > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setPayAmountCents(paymentTarget.remainingBalanceCents)
                          }
                          className="text-xs text-sky-300 hover:text-sky-200 underline"
                        >
                          Quitar saldo ({formatBRL(paymentTarget.remainingBalanceCents)})
                        </button>
                      )}
                  </div>

                  {payTxType === 'estorno' && (
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Pagamento original a estornar *
                      </label>
                      <select
                        value={payReversedId}
                        onChange={(e) => {
                          setPayReversedId(e.target.value);
                          const found = (
                            paymentTarget.refundablePayments ?? []
                          ).find((r) => r.paymentId === e.target.value);
                          if (found) setPayAmountCents(found.availableToRefundCents);
                        }}
                        className="odyssey-select"
                      >
                        {(paymentTarget.refundablePayments ?? [])
                          .filter((r) => r.availableToRefundCents > 0)
                          .map((r) => (
                            <option key={r.paymentId} value={r.paymentId}>
                              {formatDateBR(r.paidDate)} ·{' '}
                              {SUPPLIER_PAYMENT_METHODS[r.method]} · Disponível{' '}
                              {formatBRL(r.availableToRefundCents)}
                            </option>
                          ))}
                      </select>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        {payTxType === 'estorno'
                          ? 'Valor estornado (R$)'
                          : 'Valor pago (R$)'}
                      </label>
                      <MoneyInput
                        valueCents={payAmountCents}
                        onChangeCents={setPayAmountCents}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Data
                      </label>
                      <input
                        type="date"
                        value={payDate}
                        onChange={(e) => setPayDate(e.target.value)}
                        className="odyssey-input font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Forma de pagamento
                      </label>
                      <select
                        value={payMethod}
                        onChange={(e) =>
                          setPayMethod(e.target.value as SupplierPaymentMethod)
                        }
                        className="odyssey-select"
                      >
                        {Object.entries(SUPPLIER_PAYMENT_METHODS).map(
                          ([val, label]) => (
                            <option key={val} value={val}>
                              {label}
                            </option>
                          )
                        )}
                      </select>
                    </div>
                  </div>

                  {payTxType === 'estorno' && (
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Motivo do estorno <span className="text-red-400">*</span>
                      </label>
                      <input
                        type="text"
                        value={payReason}
                        onChange={(e) => setPayReason(e.target.value)}
                        required
                        placeholder="Ex: Devolução de sinal por cancelamento / ajuste de contrato..."
                        className="odyssey-input"
                      />
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
                    <div className="flex-1">
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Observação
                      </label>
                      <input
                        type="text"
                        value={payNotes}
                        onChange={(e) => setPayNotes(e.target.value)}
                        placeholder={
                          payTxType === 'estorno'
                            ? 'Comprovante da devolução pelo fornecedor...'
                            : 'Ex: Parcela 1/2, sinal de reserva...'
                        }
                        className="odyssey-input"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={savingPay}
                      className={`${
                        payTxType === 'estorno'
                          ? 'odyssey-btn-danger'
                          : 'odyssey-btn-primary'
                      } h-9 px-4 text-xs shrink-0`}
                    >
                      {payTxType === 'estorno'
                        ? 'Registrar estorno'
                        : 'Registrar pagamento'}
                    </button>
                  </div>
                </form>
              )}

              <div className="space-y-2.5">
                <h4 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5 text-sky-400" />
                  Movimentações financeiras ({paymentTarget.payments.length})
                </h4>

                {paymentTarget.payments.length === 0 ? (
                  <p className="text-xs text-slate-400 py-3">
                    Nenhum pagamento efetuado para esta despesa até o momento.
                  </p>
                ) : (
                  <div className="divide-y divide-white/10 border border-white/10 rounded-xl bg-white/[0.02]">
                    {paymentTarget.payments.map((p) => {
                      const isEstorno = p.type === 'estorno';
                      return (
                        <div
                          key={p.id}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              {isEstorno && (
                                <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/25 text-[10px] font-medium text-sky-300">
                                  Estorno
                                </span>
                              )}
                              <span className="font-mono text-slate-300">
                                {formatDateBR(p.paidDate)}
                              </span>
                              <span className="text-white font-medium">
                                {SUPPLIER_PAYMENT_METHODS[p.method]}
                              </span>
                            </div>
                            {(p.reason || p.notes) && (
                              <p className="text-slate-400 mt-0.5 truncate">
                                {[p.reason, p.notes].filter(Boolean).join(' · ')}
                              </p>
                            )}
                          </div>
                          <span
                            className={`font-mono font-semibold tabular-nums shrink-0 ${
                              isEstorno ? 'text-sky-300' : 'text-emerald-400'
                            }`}
                          >
                            {isEstorno ? '−' : ''}
                            {formatBRL(p.amountCents)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="px-4 sm:px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] border-t border-white/10 flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setPaymentModalExpenseId(null)}
                className="odyssey-btn-outline w-full sm:w-auto min-h-10 sm:min-h-8 px-4 text-xs"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Excluir custo de fornecedor?"
        description={`A despesa "${deleteTarget?.expense.supplierName} — ${deleteTarget?.expense.description}" ainda não possui pagamentos e será removida desta excursão.`}
        confirmLabel="Excluir"
        variant="danger"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancelar despesa de fornecedor?"
        description={`A despesa "${cancelTarget?.expense.supplierName} — ${cancelTarget?.expense.description}" sairá de Contas a Pagar preservando os pagamentos e eventual estorno no histórico.`}
        confirmLabel="Cancelar despesa"
        variant="warning"
        reasonRequired
        reasonFieldLabel="Motivo do cancelamento"
        onConfirm={handleConfirmCancelExpense}
        onCancel={() => setCancelTarget(null)}
      />
    </div>
  );
};
