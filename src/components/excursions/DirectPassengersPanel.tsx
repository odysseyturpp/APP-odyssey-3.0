import React, { useMemo, useState } from 'react';
import {
  Archive,
  Baby,
  Download,
  Edit2,
  History,
  MessageCircle,
  Phone,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  Unlock,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  DirectPassengerBlockStatus,
  DirectPassengerSummary,
  DirectPaymentMethod,
  Excursion,
  ExcursionClosingSummary,
} from '../../types/domain';
import { defaultExcursionManagementService } from '../../services/excursionManagementService';
import { formatBRL } from '../../domain/money';
import { formatDateBR, todayISO } from '../../domain/dates';
import { formatCPF, normalizeCPF } from '../../domain/rules';
import {
  buildDirectPassengersCsv,
  buildWhatsAppUrl,
  downloadCsvFile,
  slugifyFilename,
} from '../../domain/csvExport';
import {
  ConfirmDialog,
  DirectBlockStatusLabel,
  DirectPaymentStatusLabel,
  useToast,
} from '../ui/Feedback';
import { MoneyInput } from '../ui/MoneyInput';

interface DirectPassengersPanelProps {
  excursion: Excursion;
  summaries: DirectPassengerSummary[];
  archivedSummaries?: DirectPassengerSummary[];
  closing: ExcursionClosingSummary;
  onRefresh: () => Promise<void>;
}

type PassengerFilter =
  | 'todos'
  | 'pagamento_completo'
  | 'pagamento_parcial'
  | 'nao_pagou'
  | 'bloqueio_ativo'
  | 'bloqueio_liberado'
  | 'cancelado';

const PAYMENT_METHOD_LABELS: Record<DirectPaymentMethod, string> = {
  pix: 'Pix',
  dinheiro: 'Dinheiro',
  transferencia: 'Transferência',
  cartao: 'Cartão',
  outro: 'Outro',
};

interface PassengerFormState {
  id?: string;
  fullName: string;
  cpf: string;
  whatsapp: string;
  seatNumber: string;
  chargedValueCents: number;
  existingNetReceivedCents: number;
  initialPaymentAmountCents: number;
  initialPaymentDate: string;
  initialPaymentMethod: DirectPaymentMethod;
  initialPaymentNotes: string;
  hasLapChild: boolean;
  lapChildName: string;
  lapChildNotes: string;
  blockStatus: DirectPassengerBlockStatus;
  notes: string;
}

export const DirectPassengersPanel: React.FC<DirectPassengersPanelProps> = ({
  excursion,
  summaries,
  archivedSummaries = [],
  closing,
  onRefresh,
}) => {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<PassengerFilter>('todos');

  const [formOpen, setFormOpen] = useState(false);
  const [formState, setFormState] = useState<PassengerFormState | null>(null);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [savingForm, setSavingForm] = useState(false);

  const [paymentModalPassengerId, setPaymentModalPassengerId] = useState<string | null>(
    null
  );
  const [txType, setTxType] = useState<'pagamento' | 'estorno'>('pagamento');
  const [txAmountCents, setTxAmountCents] = useState(0);
  const [txDate, setTxDate] = useState(todayISO());
  const [txMethod, setTxMethod] = useState<DirectPaymentMethod>('pix');
  const [txNotes, setTxNotes] = useState('');
  const [txReversedId, setTxReversedId] = useState('');
  const [savingTx, setSavingTx] = useState(false);

  const [confirmBlockAction, setConfirmBlockAction] = useState<{
    passengerId: string;
    passengerName: string;
    targetStatus: DirectPassengerBlockStatus;
  } | null>(null);

  const [confirmDeletePassenger, setConfirmDeletePassenger] = useState<{
    id: string;
    name: string;
    seatNumber: string;
    paymentsCount: number;
    netReceivedCents: number;
  } | null>(null);
  const [deletePassengerMode, setDeletePassengerMode] = useState<'logica' | 'apagar_pagamentos'>('logica');
  const [deletePassengerReason, setDeletePassengerReason] = useState('');
  const [csvExportOpen, setCsvExportOpen] = useState(false);
  const [includeUnmaskedCpf, setIncludeUnmaskedCpf] = useState(false);

  const paymentTargetSummary = useMemo(
    () =>
      summaries.find((s) => s.passenger.id === paymentModalPassengerId) || null,
    [summaries, paymentModalPassengerId]
  );

  const filteredSummaries = useMemo(() => {
    const q = search.trim().toLowerCase();
    const qDigits = normalizeCPF(search);

    return summaries.filter((s) => {
      const p = s.passenger;
      if (filter === 'pagamento_completo' && s.paymentStatus !== 'pagamento_completo') {
        return false;
      }
      if (filter === 'pagamento_parcial' && s.paymentStatus !== 'pagamento_parcial') {
        return false;
      }
      if (filter === 'nao_pagou' && s.paymentStatus !== 'nao_pagou') {
        return false;
      }
      if (filter === 'bloqueio_ativo' && p.blockStatus !== 'ativo') return false;
      if (filter === 'bloqueio_liberado' && p.blockStatus !== 'liberado') return false;
      if (filter === 'cancelado' && p.blockStatus !== 'cancelado') return false;

      if (q) {
        const nameMatch = p.fullName.toLowerCase().includes(q);
        const seatMatch = p.seatNumber.toLowerCase().includes(q);
        const phoneMatch = p.whatsapp.toLowerCase().includes(q);
        const cpfMatch = qDigits.length >= 3 && p.cpf.includes(qDigits);
        if (!nameMatch && !seatMatch && !phoneMatch && !cpfMatch) return false;
      }
      return true;
    });
  }, [summaries, search, filter]);

  const openNewPassengerModal = () => {
    setFormErrors({});
    setFormState({
      fullName: '',
      cpf: '',
      whatsapp: '',
      seatNumber: '',
      chargedValueCents: excursion.pricingConfig.currentSalePriceCents,
      existingNetReceivedCents: 0,
      initialPaymentAmountCents: 0,
      initialPaymentDate: todayISO(),
      initialPaymentMethod: 'pix',
      initialPaymentNotes: '',
      hasLapChild: false,
      lapChildName: '',
      lapChildNotes: '',
      blockStatus: 'ativo',
      notes: '',
    });
    setFormOpen(true);
  };

  const openEditPassengerModal = (summary: DirectPassengerSummary) => {
    const p = summary.passenger;
    setFormErrors({});
    setFormState({
      id: p.id,
      fullName: p.fullName,
      cpf: p.cpf ? formatCPF(p.cpf) : '',
      whatsapp: p.whatsapp,
      seatNumber: p.seatNumber,
      chargedValueCents: p.chargedValueCents,
      existingNetReceivedCents: summary.netReceivedCents,
      initialPaymentAmountCents: 0,
      initialPaymentDate: todayISO(),
      initialPaymentMethod: 'pix',
      initialPaymentNotes: '',
      hasLapChild: p.hasLapChild,
      lapChildName: p.lapChildName,
      lapChildNotes: p.lapChildNotes,
      blockStatus: p.blockStatus,
      notes: p.notes,
    });
    setFormOpen(true);
  };

  const handleSavePassenger = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formState) return;
    setSavingForm(true);
    setFormErrors({});

    const res = await defaultExcursionManagementService.saveDirectPassenger({
      id: formState.id,
      excursionId: excursion.id,
      fullName: formState.fullName,
      cpf: formState.cpf,
      whatsapp: formState.whatsapp,
      seatNumber: formState.seatNumber,
      chargedValueCents: formState.chargedValueCents,
      hasLapChild: formState.hasLapChild,
      lapChildName: formState.lapChildName,
      lapChildNotes: formState.lapChildNotes,
      blockStatus: formState.blockStatus,
      notes: formState.notes,
      initialPayment:
        !formState.id && formState.initialPaymentAmountCents > 0
          ? {
              amountCents: formState.initialPaymentAmountCents,
              date: formState.initialPaymentDate,
              method: formState.initialPaymentMethod,
              notes: formState.initialPaymentNotes,
            }
          : undefined,
    });

    setSavingForm(false);
    if (res.errors) {
      setFormErrors(res.errors);
      showToast('error', 'Verifique os dados do passageiro');
      return;
    }

    showToast(
      'success',
      formState.id ? 'Passageiro atualizado' : 'Passageiro direto cadastrado',
      `Poltrona ${res.passenger?.seatNumber || '—'} vinculada com sucesso.`
    );
    setFormOpen(false);
    setFormState(null);
    await onRefresh();
  };

  const openPaymentModal = (summary: DirectPassengerSummary) => {
    setPaymentModalPassengerId(summary.passenger.id);
    const canPay =
      summary.passenger.blockStatus === 'ativo' && summary.pendingBalanceCents > 0;
    const firstRefundable = summary.refundablePayments.find(
      (r) => r.availableToRefundCents > 0
    );
    setTxType(canPay ? 'pagamento' : firstRefundable ? 'estorno' : 'pagamento');
    setTxAmountCents(canPay ? summary.pendingBalanceCents : 0);
    setTxDate(todayISO());
    setTxMethod('pix');
    setTxNotes('');
    setTxReversedId(firstRefundable?.paymentId || '');
  };

  const handleAddTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentTargetSummary) return;
    if (txType === 'estorno' && !txNotes.trim()) {
      showToast('error', 'Motivo obrigatório', 'Informe o motivo do estorno no campo Observação.');
      return;
    }

    setSavingTx(true);
    const res = await defaultExcursionManagementService.addDirectPassengerPaymentOrRefund({
      excursionId: excursion.id,
      passengerId: paymentTargetSummary.passenger.id,
      type: txType,
      amountCents: txAmountCents,
      date: txDate,
      method: txMethod,
      notes: txNotes,
      reversedPaymentId: txType === 'estorno' ? txReversedId : undefined,
    });
    setSavingTx(false);

    if (res.error) {
      showToast('error', 'Lançamento não realizado', res.error);
      return;
    }

    showToast(
      'success',
      txType === 'pagamento' ? 'Pagamento registrado' : 'Estorno registrado'
    );
    setTxAmountCents(0);
    setTxNotes('');
    await onRefresh();
  };

  const handleConfirmBlockStatusChange = async () => {
    if (!confirmBlockAction) return;
    const { passengerId, targetStatus } = confirmBlockAction;
    setConfirmBlockAction(null);

    const res =
      await defaultExcursionManagementService.updateDirectPassengerBlockStatus(
        passengerId,
        targetStatus
      );
    if (res.error) {
      showToast('error', 'Não foi possível alterar bloqueio', res.error);
      return;
    }
    showToast('success', 'Situação do bloqueio atualizada');
    await onRefresh();
  };

  const openDeleteConfirmation = (summary: DirectPassengerSummary) => {
    setDeletePassengerMode('logica');
    setDeletePassengerReason('');
    setConfirmDeletePassenger({
      id: summary.passenger.id,
      name: summary.passenger.fullName,
      seatNumber: summary.passenger.seatNumber,
      paymentsCount: summary.payments.length,
      netReceivedCents: summary.netReceivedCents,
    });
  };

  const handleConfirmDeletePassenger = async () => {
    if (!confirmDeletePassenger) return;
    const target = confirmDeletePassenger;
    const modeChoice = deletePassengerMode;
    const reasonText = deletePassengerReason.trim();
    setConfirmDeletePassenger(null);
    const res = await defaultExcursionManagementService.deleteDirectPassenger(
      target.id,
      target.paymentsCount > 0
        ? modeChoice === 'apagar_pagamentos'
          ? { removePayments: true, reason: reasonText }
          : { confirmWithPayments: true, reason: reasonText }
        : undefined
    );
    if (!res.deleted) {
      if (res.requiresPaymentConfirmation) {
        setConfirmDeletePassenger({
          ...target,
          paymentsCount: res.paymentsCount ?? target.paymentsCount,
          netReceivedCents: res.netReceivedCents ?? target.netReceivedCents,
        });
        return;
      }
      showToast('error', 'Não foi possível excluir passageiro', res.error);
      return;
    }
    showToast(
      'success',
      res.mode === 'logica'
        ? 'Passageiro excluído com auditoria preservada'
        : 'Passageiro e pagamentos excluídos',
      res.mode === 'logica'
        ? `${target.name} foi removido da lista ativa e das receitas.`
        : res.deletedPaymentsCount && res.deletedPaymentsCount > 0
          ? `${target.name} e ${res.deletedPaymentsCount} pagamento(s) foram removidos definitivamente.`
          : `${target.name} foi removido desta excursão.`
    );
    if (paymentModalPassengerId === target.id) {
      setPaymentModalPassengerId(null);
    }
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      {/* Indicadores da aba */}
      <div className="metrics metrics-4 mb-0">
        <div className="metric">
          <div className="metric-label">
            <span>Bloqueios ativos</span>
            <Users />
          </div>
          <div className="metric-value tabular-nums">
            {closing.activeDirectPassengersCount}
          </div>
          <div className="metric-caption">
            {closing.activeLapChildrenCount} criança(s) de colo · {closing.releasedBlocksCount} liberado(s)
          </div>
        </div>

        <div className="metric">
          <div className="metric-label">
            <span>Total cobrado</span>
            <Wallet />
          </div>
          <div className="metric-value money-value tabular-nums">
            {formatBRL(closing.directContractedCents)}
          </div>
          <div className="metric-caption">
            {closing.paidCompleteCount} completo · {closing.paidPartialCount} parcial · {closing.unpaidCount} não pagou
          </div>
        </div>

        <div className="metric">
          <div className="metric-label">
            <span>Total pago</span>
            <Wallet />
          </div>
          <div className="metric-value money-value positive tabular-nums">
            {formatBRL(closing.directReceivedCents)}
          </div>
          <div className="metric-caption">Soma dos recebimentos (líquido)</div>
        </div>

        <div className="metric">
          <div className="metric-label">
            <span>Saldo pendente</span>
            <Wallet />
          </div>
          <div
            className={`metric-value money-value tabular-nums ${
              closing.directPendingCents > 0 ? 'warning-text' : 'positive'
            }`}
          >
            {formatBRL(closing.directPendingCents)}
          </div>
          <div className="metric-caption">
            {closing.directPendingRefundsCents > 0
              ? `Devoluções pendentes: ${formatBRL(closing.directPendingRefundsCents)}`
              : 'Total cobrado − Total pago'}
          </div>
        </div>
      </div>

      {/* Barra de Busca, Filtros e Botão Novo */}
      <section className="content-band space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-white">
              Passageiros Diretos (bloqueios na Caravanas)
            </h3>
            <p className="text-xs text-slate-400">
              Controle quem comprou diretamente com a Odyssey e teve a poltrona bloqueada manualmente na Caravanas.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {filteredSummaries.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setIncludeUnmaskedCpf(false);
                  setCsvExportOpen(true);
                }}
                className="odyssey-btn-outline h-9 px-3.5 text-xs shrink-0"
                title="Baixar lista de embarque e saldos em CSV para Excel"
              >
                <Download className="w-3.5 h-3.5 text-sky-400" />
                Exportar lista (CSV)
              </button>
            )}
            <button
              type="button"
              onClick={openNewPassengerModal}
              className="odyssey-btn-primary h-9 px-4 text-xs shrink-0"
            >
              <Plus className="w-4 h-4" />
              Adicionar passageiro direto
            </button>
          </div>
        </div>

        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pt-3 border-t border-white/10">
          <div className="relative flex-1 min-w-0 sm:max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nome, CPF ou poltrona..."
              className="odyssey-input pl-10"
            />
          </div>

          <div className="view-tabs" role="tablist" aria-label="Filtrar passageiros">
            {(
              [
                ['todos', 'Todos'],
                ['pagamento_completo', 'Pag. completo'],
                ['pagamento_parcial', 'Pag. parcial'],
                ['nao_pagou', 'Não pagou'],
                ['bloqueio_ativo', 'Bloqueio ativo'],
                ['bloqueio_liberado', 'Liberado'],
                ['cancelado', 'Cancelado'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Tabela Desktop */}
        {filteredSummaries.length === 0 ? (
          <div className="empty-state">
            <Users className="w-9 h-9" />
            <h3>Nenhum passageiro direto neste filtro</h3>
            <p>
              {summaries.length === 0
                ? 'Cadastre o primeiro passageiro atendido diretamente por WhatsApp, telefone ou presencial.'
                : 'Ajuste os filtros ou a busca para localizar outro passageiro.'}
            </p>
            {summaries.length === 0 && (
              <button
                type="button"
                onClick={openNewPassengerModal}
                className="odyssey-btn-primary h-9 px-4 text-xs mt-2"
              >
                <Plus className="w-4 h-4" />
                Adicionar passageiro direto
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="occupancy-table">
                <thead>
                  <tr>
                    <th>Passageiro</th>
                    <th>Poltrona</th>
                    <th className="text-right">Valor cobrado</th>
                    <th className="text-right">Total pago</th>
                    <th className="text-right">Saldo pendente</th>
                    <th>Pagamento</th>
                    <th>Criança de colo</th>
                    <th>Bloqueio</th>
                    <th className="text-right">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSummaries.map((s) => {
                    const p = s.passenger;
                    return (
                      <tr key={p.id}>
                        <td>
                          {p.fullName}
                          {p.whatsapp && (() => {
                            const waHref = buildWhatsAppUrl(
                              p.whatsapp,
                              `Olá ${p.fullName}, tudo bem? Sobre sua viagem (${excursion.name}):`
                            );
                            return waHref ? (
                              <a
                                href={waHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-mono text-emerald-300 hover:text-emerald-200 hover:underline mt-0.5"
                                title="Abrir conversa no WhatsApp"
                              >
                                <MessageCircle className="w-3 h-3 shrink-0" />
                                {p.whatsapp}
                              </a>
                            ) : (
                              <small className="inline-flex items-center gap-1 font-mono">
                                <Phone className="w-3 h-3 text-sky-400" />
                                {p.whatsapp}
                              </small>
                            );
                          })()}
                        </td>
                        <td className="font-mono font-semibold text-sky-300 tabular-nums">
                          #{p.seatNumber || '—'}
                        </td>
                        <td className="text-right font-mono tabular-nums text-white">
                          {formatBRL(s.chargedCents)}
                        </td>
                        <td className="text-right font-mono tabular-nums text-emerald-400">
                          {formatBRL(s.netReceivedCents)}
                        </td>
                        <td
                          className={`text-right font-mono tabular-nums font-semibold ${
                            s.pendingBalanceCents > 0
                              ? 'text-amber-400'
                              : s.pendingRefundCents > 0
                                ? 'text-red-400'
                                : 'text-slate-300'
                          }`}
                        >
                          {s.pendingRefundCents > 0
                            ? `Estornar ${formatBRL(s.pendingRefundCents)}`
                            : formatBRL(s.pendingBalanceCents)}
                        </td>
                        <td>
                          <DirectPaymentStatusLabel status={s.paymentStatus} />
                        </td>
                        <td className="text-xs">
                          {p.hasLapChild ? (
                            <span className="inline-flex items-center gap-1 text-sky-200">
                              <Baby className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                              {p.lapChildName}
                            </span>
                          ) : (
                            <span className="text-slate-500">—</span>
                          )}
                        </td>
                        <td>
                          <DirectBlockStatusLabel status={p.blockStatus} />
                        </td>
                        <td className="text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openPaymentModal(s)}
                              className="odyssey-btn-outline h-8 px-2.5 text-xs whitespace-nowrap"
                              title="Pagamentos e histórico"
                            >
                              <Wallet className="w-3.5 h-3.5 text-emerald-400" />
                              Pagamentos
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditPassengerModal(s)}
                              className="p-1.5 rounded-lg bg-white/[0.04] border border-white/10 text-slate-300 hover:text-white"
                              title="Editar passageiro"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            {p.blockStatus === 'ativo' ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmBlockAction({
                                    passengerId: p.id,
                                    passengerName: p.fullName,
                                    targetStatus: 'liberado',
                                  })
                                }
                                className="p-1.5 rounded-lg bg-amber-500/10 border border-amber-400/25 text-amber-300 hover:bg-amber-500/20"
                                title="Liberar bloqueio na Caravanas"
                              >
                                <Unlock className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmBlockAction({
                                    passengerId: p.id,
                                    passengerName: p.fullName,
                                    targetStatus: 'ativo',
                                  })
                                }
                                className="p-1.5 rounded-lg bg-sky-500/10 border border-sky-400/25 text-sky-300 hover:bg-sky-500/20"
                                title="Reativar bloqueio"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openDeleteConfirmation(s)}
                              className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-red-500/10 border border-red-400/25 text-red-300 hover:bg-red-500/20 text-xs font-medium whitespace-nowrap transition-colors"
                              title={`Excluir passageiro ${p.fullName}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Excluir passageiro
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Lista Mobile */}
            <div className="occupancy-mobile-list">
              {filteredSummaries.map((s) => {
                const p = s.passenger;
                return (
                  <div key={p.id} className="occupancy-mobile-card">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-semibold text-sm text-white block truncate">
                          {p.fullName}
                        </span>
                        <span className="text-xs text-sky-300 font-mono">
                          Poltrona #{p.seatNumber || '—'}
                          {p.hasLapChild ? ` · Colo: ${p.lapChildName}` : ''}
                        </span>
                        {p.whatsapp && (() => {
                          const waHref = buildWhatsAppUrl(
                            p.whatsapp,
                            `Olá ${p.fullName}, tudo bem? Sobre sua viagem (${excursion.name}):`
                          );
                          return waHref ? (
                            <a
                              href={waHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-300 hover:underline mt-0.5 block"
                            >
                              <MessageCircle className="w-3 h-3 inline mr-1" />
                              {p.whatsapp}
                            </a>
                          ) : null;
                        })()}
                      </div>
                      <DirectBlockStatusLabel status={p.blockStatus} />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <DirectPaymentStatusLabel status={s.paymentStatus} />
                      <span className="text-[11px] text-slate-400">
                        Cobrado − Pago
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 p-2.5 rounded-lg bg-white/[0.03] border border-white/10 text-xs">
                      <div>
                        <span className="text-[10.5px] text-slate-400 block">
                          Valor cobrado
                        </span>
                        <span className="font-mono font-medium text-white tabular-nums">
                          {formatBRL(s.chargedCents)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10.5px] text-slate-400 block">
                          Total pago
                        </span>
                        <span className="font-mono font-medium text-emerald-400 tabular-nums">
                          {formatBRL(s.netReceivedCents)}
                        </span>
                      </div>
                      <div className="col-span-2 sm:col-span-1">
                        <span className="text-[10.5px] text-slate-400 block">
                          {s.pendingRefundCents > 0 ? 'A estornar' : 'Saldo pendente'}
                        </span>
                        <span
                          className={`font-mono font-semibold tabular-nums ${
                            s.pendingRefundCents > 0
                              ? 'text-red-400'
                              : s.pendingBalanceCents > 0
                                ? 'text-amber-400'
                                : 'text-emerald-400'
                          }`}
                        >
                          {s.pendingRefundCents > 0
                            ? formatBRL(s.pendingRefundCents)
                            : formatBRL(s.pendingBalanceCents)}
                        </span>
                      </div>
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
                        onClick={() => openEditPassengerModal(s)}
                        className="odyssey-btn-outline min-h-10 px-3 text-xs"
                      >
                        <Edit2 className="w-3.5 h-3.5 text-sky-400" />
                        Editar
                      </button>
                      {p.blockStatus === 'ativo' ? (
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmBlockAction({
                              passengerId: p.id,
                              passengerName: p.fullName,
                              targetStatus: 'liberado',
                            })
                          }
                          className="odyssey-btn-outline min-h-10 px-3 text-xs text-amber-300 border-amber-400/25"
                          title="Liberar bloqueio na Caravanas"
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          Liberar
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmBlockAction({
                              passengerId: p.id,
                              passengerName: p.fullName,
                              targetStatus: 'ativo',
                            })
                          }
                          className="odyssey-btn-outline min-h-10 px-3 text-xs text-sky-300 border-sky-400/25"
                          title="Reativar bloqueio"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Reativar
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openDeleteConfirmation(s)}
                        className="odyssey-btn-danger min-h-10 px-3 text-xs"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Excluir
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {archivedSummaries.length > 0 && (
          <details className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5 text-xs">
            <summary className="cursor-pointer font-medium text-slate-300 flex items-center gap-2 select-none">
              <Archive className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>
                Registros excluídos com histórico financeiro preservado ({archivedSummaries.length})
              </span>
            </summary>
            <div className="mt-3 space-y-2 border-t border-white/10 pt-3">
              {archivedSummaries.map((s) => (
                <div
                  key={s.passenger.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-lg bg-white/[0.02] border border-white/10"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-200 block">
                      {s.passenger.fullName}{' '}
                      <span className="font-mono text-slate-400 font-normal">
                        · Poltrona #{s.passenger.seatNumber || '—'}
                      </span>
                    </span>
                    <span className="text-[11px] text-slate-400 block">
                      Excluído em {formatDateBR((s.passenger.deletedAt || '').slice(0, 10))}
                      {s.passenger.deletionReason ? ` · ${s.passenger.deletionReason}` : ''}
                    </span>
                  </div>
                  <div className="font-mono tabular-nums text-[11px] text-slate-300 shrink-0 text-left sm:text-right">
                    {s.payments.length} lançamento(s) · Líquido histórico: {formatBRL(s.netReceivedCents)}
                  </div>
                </div>
              ))}
            </div>
          </details>
        )}
      </section>

      {/* Modal: Adicionar / Editar Passageiro Direto */}
      {formOpen && formState && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSavePassenger}
            className="glass-modal rounded-t-2xl sm:rounded-2xl max-w-2xl w-full max-h-[94dvh] sm:max-h-[90dvh] flex flex-col overflow-hidden"
          >
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-white/10 flex items-center justify-between shrink-0">
              <div className="min-w-0">
                <h3 className="font-display text-base font-bold text-white">
                  {formState.id
                    ? 'Editar passageiro direto'
                    : 'Adicionar passageiro direto'}
                </h3>
                <p className="text-xs text-slate-400 hidden sm:block">
                  Vincule o passageiro à poltrona bloqueada manualmente na plataforma Caravanas.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="min-w-11 min-h-11 sm:min-w-9 sm:min-h-9 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/10 shrink-0"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {closing.activeBlockedSeats.length > 0 && (
                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 text-xs">
                  <span className="text-slate-400 block mb-1">
                    Poltronas diretas já bloqueadas nesta excursão:
                  </span>
                  <div className="flex flex-wrap gap-1.5 font-mono">
                    {closing.activeBlockedSeats.map((seat) => (
                      <span
                        key={seat}
                        className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-400/25 text-sky-200"
                      >
                        #{seat}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Nome completo <span className="text-red-400">*</span>
                  </label>
                  <input
                    type="text"
                    value={formState.fullName}
                    onChange={(e) =>
                      setFormState((prev) =>
                        prev ? { ...prev, fullName: e.target.value } : prev
                      )
                    }
                    placeholder="Nome completo do passageiro"
                    className={`odyssey-input ${
                      formErrors.fullName ? 'border-red-400/70' : ''
                    }`}
                  />
                  {formErrors.fullName && (
                    <p className="mt-1 text-xs text-red-400">{formErrors.fullName}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    CPF (opcional)
                  </label>
                  <input
                    type="text"
                    value={formState.cpf}
                    onChange={(e) =>
                      setFormState((prev) =>
                        prev ? { ...prev, cpf: e.target.value } : prev
                      )
                    }
                    placeholder="000.000.000-00"
                    className={`odyssey-input font-mono ${
                      formErrors.cpf ? 'border-red-400/70' : ''
                    }`}
                  />
                  {formErrors.cpf && (
                    <p className="mt-1 text-xs text-red-400">{formErrors.cpf}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    WhatsApp
                  </label>
                  <input
                    type="text"
                    value={formState.whatsapp}
                    onChange={(e) =>
                      setFormState((prev) =>
                        prev ? { ...prev, whatsapp: e.target.value } : prev
                      )
                    }
                    placeholder="(18) 99999-9999"
                    className="odyssey-input font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Poltrona bloqueada na Caravanas{' '}
                    {formState.blockStatus === 'ativo' && (
                      <span className="text-red-400">*</span>
                    )}
                  </label>
                  <input
                    type="text"
                    value={formState.seatNumber}
                    onChange={(e) =>
                      setFormState((prev) =>
                        prev ? { ...prev, seatNumber: e.target.value } : prev
                      )
                    }
                    placeholder="Ex: 12"
                    className={`odyssey-input font-mono ${
                      formErrors.seatNumber ? 'border-red-400/70' : ''
                    }`}
                  />
                  {formErrors.seatNumber && (
                    <p className="mt-1 text-xs text-red-400">{formErrors.seatNumber}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Valor total cobrado do passageiro (R$)
                  </label>
                  <MoneyInput
                    valueCents={formState.chargedValueCents}
                    onChangeCents={(cents) =>
                      setFormState((prev) =>
                        prev ? { ...prev, chargedValueCents: cents } : prev
                      )
                    }
                  />
                  <p className="mt-1 text-[11px] text-slate-400">
                    Valor total da passagem (dívida inicial). Não confunda com o sinal nem com custo operacional.
                  </p>
                  {formState.id && (
                    <p className="mt-1 text-[11px] font-mono text-sky-300 tabular-nums">
                      Pago até agora: {formatBRL(formState.existingNetReceivedCents)} · Saldo pendente após salvar:{' '}
                      {formatBRL(
                        Math.max(0, formState.chargedValueCents - formState.existingNetReceivedCents)
                      )}
                    </p>
                  )}
                  {formErrors.chargedValueCents && (
                    <p className="mt-1 text-xs text-red-400">
                      {formErrors.chargedValueCents}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Situação do bloqueio
                  </label>
                  <select
                    value={formState.blockStatus}
                    onChange={(e) =>
                      setFormState((prev) =>
                        prev
                          ? {
                              ...prev,
                              blockStatus: e.target.value as DirectPassengerBlockStatus,
                            }
                          : prev
                      )
                    }
                    className="odyssey-select"
                  >
                    <option value="ativo">Bloqueio ativo</option>
                    <option value="liberado">Bloqueio liberado</option>
                    <option value="cancelado">Cancelado</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Possui criança de colo?
                  </label>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        setFormState((prev) =>
                          prev ? { ...prev, hasLapChild: false } : prev
                        )
                      }
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                        !formState.hasLapChild
                          ? 'bg-blue-600 text-white border-sky-400/40'
                          : 'bg-white/[0.04] text-slate-300 border-white/15'
                      }`}
                    >
                      Não
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setFormState((prev) =>
                          prev ? { ...prev, hasLapChild: true } : prev
                        )
                      }
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                        formState.hasLapChild
                          ? 'bg-blue-600 text-white border-sky-400/40'
                          : 'bg-white/[0.04] text-slate-300 border-white/15'
                      }`}
                    >
                      Sim
                    </button>
                  </div>
                </div>
              </div>

              {formState.hasLapChild && (
                <div className="p-4 rounded-xl bg-sky-500/[0.06] border border-sky-400/25 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Nome da criança de colo <span className="text-red-400">*</span>
                    </label>
                    <input
                      type="text"
                      value={formState.lapChildName}
                      onChange={(e) =>
                        setFormState((prev) =>
                          prev ? { ...prev, lapChildName: e.target.value } : prev
                        )
                      }
                      placeholder="Nome da criança"
                      className={`odyssey-input ${
                        formErrors.lapChildName ? 'border-red-400/70' : ''
                      }`}
                    />
                    {formErrors.lapChildName && (
                      <p className="mt-1 text-xs text-red-400">
                        {formErrors.lapChildName}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Observação sobre a criança (opcional)
                    </label>
                    <input
                      type="text"
                      value={formState.lapChildNotes}
                      onChange={(e) =>
                        setFormState((prev) =>
                          prev ? { ...prev, lapChildNotes: e.target.value } : prev
                        )
                      }
                      placeholder="Idade, documento, etc."
                      className="odyssey-input"
                    />
                  </div>
                </div>
              )}

              {!formState.id && formState.blockStatus === 'ativo' && (
                <div className="p-4 rounded-xl bg-emerald-500/[0.06] border border-emerald-400/25 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-semibold text-white block">
                        Sinal / Pagamento inicial já recebido (opcional)
                      </span>
                      <span className="text-[11px] text-slate-400">
                        Informe apenas quanto o passageiro já pagou agora; o restante ficará como saldo pendente.
                      </span>
                    </div>
                    {formState.chargedValueCents > 0 && (
                      <span className="text-xs font-mono tabular-nums text-amber-300">
                        Saldo pendente:{' '}
                        {formatBRL(
                          Math.max(
                            0,
                            formState.chargedValueCents - formState.initialPaymentAmountCents
                          )
                        )}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Valor pago agora (R$)
                      </label>
                      <MoneyInput
                        valueCents={formState.initialPaymentAmountCents}
                        onChangeCents={(cents) =>
                          setFormState((prev) =>
                            prev ? { ...prev, initialPaymentAmountCents: cents } : prev
                          )
                        }
                      />
                      {formErrors.initialPaymentAmountCents && (
                        <p className="mt-1 text-xs text-red-400">
                          {formErrors.initialPaymentAmountCents}
                        </p>
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Data do pagamento
                      </label>
                      <input
                        type="date"
                        value={formState.initialPaymentDate}
                        onChange={(e) =>
                          setFormState((prev) =>
                            prev ? { ...prev, initialPaymentDate: e.target.value } : prev
                          )
                        }
                        className="odyssey-input font-mono"
                      />
                      {formErrors.initialPaymentDate && (
                        <p className="mt-1 text-xs text-red-400">
                          {formErrors.initialPaymentDate}
                        </p>
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Forma de pagamento
                      </label>
                      <select
                        value={formState.initialPaymentMethod}
                        onChange={(e) =>
                          setFormState((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  initialPaymentMethod: e.target.value as DirectPaymentMethod,
                                }
                              : prev
                          )
                        }
                        className="odyssey-select"
                      >
                        <option value="pix">Pix</option>
                        <option value="dinheiro">Dinheiro</option>
                        <option value="transferencia">Transferência</option>
                        <option value="cartao">Cartão</option>
                        <option value="outro">Outro</option>
                      </select>
                    </div>
                  </div>

                  {formState.initialPaymentAmountCents > 0 && (
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={formState.initialPaymentNotes}
                        onChange={(e) =>
                          setFormState((prev) =>
                            prev
                              ? { ...prev, initialPaymentNotes: e.target.value }
                              : prev
                          )
                        }
                        placeholder="Observação do recebimento (ex: Sinal via Pix)"
                        className="odyssey-input text-xs"
                      />
                      <p className="text-[11px] font-mono text-slate-300 tabular-nums">
                        Dívida {formatBRL(formState.chargedValueCents)} − Pago{' '}
                        {formatBRL(formState.initialPaymentAmountCents)} = Saldo pendente{' '}
                        <strong className="text-amber-300">
                          {formatBRL(
                            Math.max(
                              0,
                              formState.chargedValueCents - formState.initialPaymentAmountCents
                            )
                          )}
                        </strong>{' '}
                        · Status:{' '}
                        {formState.initialPaymentAmountCents >= formState.chargedValueCents
                          ? 'Pagamento completo'
                          : 'Pagamento parcial'}
                      </p>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Observações gerais
                </label>
                <textarea
                  rows={2}
                  value={formState.notes}
                  onChange={(e) =>
                    setFormState((prev) =>
                      prev ? { ...prev, notes: e.target.value } : prev
                    )
                  }
                  placeholder="Ponto de embarque combinado, acordos de parcelamento..."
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
                {formState.id ? 'Salvar alterações' : 'Cadastrar passageiro'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Pagamentos e Histórico Individual */}
      {paymentTargetSummary && (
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
                    {paymentTargetSummary.passenger.fullName}
                  </h3>
                  <DirectBlockStatusLabel
                    status={paymentTargetSummary.passenger.blockStatus}
                  />
                  <DirectPaymentStatusLabel
                    status={paymentTargetSummary.paymentStatus}
                  />
                </div>
                <p className="text-xs text-slate-400 mt-1 font-mono tabular-nums">
                  Poltrona #{paymentTargetSummary.passenger.seatNumber || '—'} · Saldo pendente = Valor total cobrado − Total pago
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPaymentModalPassengerId(null)}
                className="min-w-11 min-h-11 sm:min-w-9 sm:min-h-9 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/10 shrink-0"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5">
              {/* Resumo Financeiro em 3 Cartões */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10">
                  <span className="text-[11px] text-slate-400 block">
                    Valor total cobrado
                  </span>
                  <strong className="font-mono text-base font-bold text-white tabular-nums">
                    {formatBRL(paymentTargetSummary.chargedCents)}
                  </strong>
                  <span className="text-[10.5px] text-slate-400 block mt-0.5">
                    Dívida inicial da passagem
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-emerald-500/[0.06] border border-emerald-400/20">
                  <span className="text-[11px] text-slate-300 block">
                    Total pago (líquido)
                  </span>
                  <strong className="font-mono text-base font-bold text-emerald-400 tabular-nums">
                    {formatBRL(paymentTargetSummary.netReceivedCents)}
                  </strong>
                  <span className="text-[10.5px] text-slate-400 block mt-0.5">
                    Soma dos pagamentos registrados
                  </span>
                </div>

                <div
                  className={`p-3 rounded-xl border ${
                    paymentTargetSummary.pendingRefundCents > 0
                      ? 'bg-red-500/[0.07] border-red-400/25'
                      : paymentTargetSummary.pendingBalanceCents > 0
                        ? 'bg-amber-500/[0.07] border-amber-400/25'
                        : 'bg-emerald-500/[0.06] border-emerald-400/20'
                  }`}
                >
                  <span className="text-[11px] text-slate-300 block">
                    {paymentTargetSummary.pendingRefundCents > 0
                      ? 'Devolução pendente'
                      : 'Saldo pendente'}
                  </span>
                  <strong
                    className={`font-mono text-base font-bold tabular-nums ${
                      paymentTargetSummary.pendingRefundCents > 0
                        ? 'text-red-400'
                        : paymentTargetSummary.pendingBalanceCents > 0
                          ? 'text-amber-400'
                          : 'text-emerald-400'
                    }`}
                  >
                    {paymentTargetSummary.pendingRefundCents > 0
                      ? formatBRL(paymentTargetSummary.pendingRefundCents)
                      : formatBRL(paymentTargetSummary.pendingBalanceCents)}
                  </strong>
                  <span className="text-[10.5px] text-slate-400 block mt-0.5">
                    {paymentTargetSummary.pendingRefundCents > 0
                      ? 'Valor recebido a devolver'
                      : 'Cobrado − Total pago'}
                  </span>
                </div>
              </div>
              {/* Formulário de Registro de Pagamento ou Estorno */}
              <form
                onSubmit={handleAddTransaction}
                className="p-4 rounded-xl bg-white/[0.03] border border-white/10 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="view-tabs view-tabs-equal">
                    <button
                      type="button"
                      aria-pressed={txType === 'pagamento'}
                      onClick={() => {
                        setTxType('pagamento');
                        setTxAmountCents(paymentTargetSummary.pendingBalanceCents);
                      }}
                    >
                      Registrar pagamento
                    </button>
                    {paymentTargetSummary.refundablePayments.some(
                      (r) => r.availableToRefundCents > 0
                    ) && (
                      <button
                        type="button"
                        aria-pressed={txType === 'estorno'}
                        onClick={() => {
                          setTxType('estorno');
                          const first =
                            paymentTargetSummary.refundablePayments.find(
                              (r) => r.availableToRefundCents > 0
                            );
                          setTxReversedId(first?.paymentId || '');
                          setTxAmountCents(first?.availableToRefundCents || 0);
                        }}
                      >
                        Estornar / Corrigir
                      </button>
                    )}
                  </div>

                  {txType === 'pagamento' &&
                    paymentTargetSummary.pendingBalanceCents > 0 &&
                    paymentTargetSummary.passenger.blockStatus === 'ativo' && (
                      <button
                        type="button"
                        onClick={() =>
                          setTxAmountCents(paymentTargetSummary.pendingBalanceCents)
                        }
                        className="text-xs font-medium text-sky-300 hover:text-sky-200 underline"
                      >
                        Quitar saldo ({formatBRL(paymentTargetSummary.pendingBalanceCents)})
                      </button>
                    )}
                </div>

                {txType === 'estorno' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Recebimento original a estornar
                    </label>
                    <select
                      value={txReversedId}
                      onChange={(e) => {
                        setTxReversedId(e.target.value);
                        const found =
                          paymentTargetSummary.refundablePayments.find(
                            (r) => r.paymentId === e.target.value
                          );
                        if (found) setTxAmountCents(found.availableToRefundCents);
                      }}
                      className="odyssey-select"
                    >
                      {paymentTargetSummary.refundablePayments
                        .filter((r) => r.availableToRefundCents > 0)
                        .map((r) => (
                          <option key={r.paymentId} value={r.paymentId}>
                            {formatDateBR(r.date)} · {PAYMENT_METHOD_LABELS[r.method]} ·
                            Disponível {formatBRL(r.availableToRefundCents)}
                          </option>
                        ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      {txType === 'pagamento'
                        ? 'Valor pago agora (R$)'
                        : 'Valor do estorno (R$)'}
                    </label>
                    <MoneyInput
                      valueCents={txAmountCents}
                      onChangeCents={setTxAmountCents}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Data
                    </label>
                    <input
                      type="date"
                      value={txDate}
                      onChange={(e) => setTxDate(e.target.value)}
                      className="odyssey-input font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Forma de pagamento
                    </label>
                    <select
                      value={txMethod}
                      onChange={(e) =>
                        setTxMethod(e.target.value as DirectPaymentMethod)
                      }
                      className="odyssey-select"
                    >
                      <option value="pix">Pix</option>
                      <option value="dinheiro">Dinheiro</option>
                      <option value="transferencia">Transferência</option>
                      <option value="cartao">Cartão</option>
                      <option value="outro">Outro</option>
                    </select>
                  </div>
                </div>

                {txType === 'pagamento' &&
                  txAmountCents > 0 &&
                  paymentTargetSummary.passenger.blockStatus === 'ativo' && (
                    <div className="text-[11px] font-mono tabular-nums">
                      {txAmountCents > paymentTargetSummary.pendingBalanceCents ? (
                        <p className="text-red-400">
                          O valor informado ultrapassa o saldo pendente atual (
                          {formatBRL(paymentTargetSummary.pendingBalanceCents)}).
                        </p>
                      ) : (
                        <p className="text-sky-300">
                          Após confirmar: Total pago{' '}
                          {formatBRL(paymentTargetSummary.netReceivedCents + txAmountCents)}{' '}
                          · Novo saldo pendente:{' '}
                          <strong className="text-white">
                            {formatBRL(
                              Math.max(
                                0,
                                paymentTargetSummary.pendingBalanceCents - txAmountCents
                              )
                            )}
                          </strong>{' '}
                          · Status:{' '}
                          {paymentTargetSummary.netReceivedCents + txAmountCents >=
                          paymentTargetSummary.chargedCents
                            ? 'Pagamento completo'
                            : 'Pagamento parcial'}
                        </p>
                      )}
                    </div>
                  )}

                <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
                  <div className="flex-1">
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      {txType === 'estorno' ? (
                        <>
                          Motivo do estorno <span className="text-red-400">*</span>
                        </>
                      ) : (
                        'Observação'
                      )}
                    </label>
                    <input
                      type="text"
                      value={txNotes}
                      onChange={(e) => setTxNotes(e.target.value)}
                      required={txType === 'estorno'}
                      placeholder={
                        txType === 'pagamento'
                          ? 'Ex: Sinal, 2ª parcela, quitação...'
                          : 'Informe o motivo do estorno/correção...'
                      }
                      className="odyssey-input"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingTx}
                    className={
                      txType === 'estorno'
                        ? 'odyssey-btn-danger h-9 px-4 text-xs shrink-0'
                        : 'odyssey-btn-primary h-9 px-4 text-xs shrink-0'
                    }
                  >
                    {txType === 'pagamento'
                      ? 'Confirmar recebimento'
                      : 'Confirmar estorno'}
                  </button>
                </div>
              </form>

              {/* Histórico Cronológico Preservado */}
              <div className="space-y-2.5">
                <h4 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5 text-sky-400" />
                  Histórico de pagamentos ({paymentTargetSummary.payments.length})
                </h4>

                {paymentTargetSummary.payments.length === 0 ? (
                  <p className="text-xs text-slate-400 py-3">
                    Nenhum pagamento registrado até o momento.
                  </p>
                ) : (
                  <div className="divide-y divide-white/10 border border-white/10 rounded-xl bg-white/[0.02]">
                    {paymentTargetSummary.payments.map((tx) => (
                      <div
                        key={tx.id}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={`font-semibold ${
                                tx.type === 'estorno'
                                  ? 'text-red-400'
                                  : 'text-emerald-400'
                              }`}
                            >
                              {tx.type === 'estorno' ? 'Estorno' : 'Pagamento'}
                            </span>
                            <span className="text-slate-400 font-mono">
                              {formatDateBR(tx.date)}
                            </span>
                            <span className="text-slate-300">
                              {PAYMENT_METHOD_LABELS[tx.method]}
                            </span>
                          </div>
                          {tx.notes && (
                            <p className="text-slate-400 mt-0.5 truncate">{tx.notes}</p>
                          )}
                        </div>
                        <span
                          className={`font-mono font-semibold tabular-nums shrink-0 ${
                            tx.type === 'estorno' ? 'text-red-400' : 'text-emerald-400'
                          }`}
                        >
                          {tx.type === 'estorno' ? '−' : '+'}
                          {formatBRL(tx.amountCents)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="px-4 sm:px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] border-t border-white/10 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => openDeleteConfirmation(paymentTargetSummary)}
                className="odyssey-btn-danger min-h-10 sm:min-h-8 px-3 text-xs"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Excluir passageiro
              </button>

              <button
                type="button"
                onClick={() => setPaymentModalPassengerId(null)}
                className="odyssey-btn-outline min-h-10 sm:min-h-8 px-4 text-xs ml-auto"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmBlockAction)}
        title={
          confirmBlockAction?.targetStatus === 'liberado'
            ? `Liberar bloqueio de ${confirmBlockAction?.passengerName}?`
            : `Reativar bloqueio de ${confirmBlockAction?.passengerName}?`
        }
        description={
          confirmBlockAction?.targetStatus === 'liberado'
            ? 'A poltrona deixará de constar como bloqueio ativo para venda direta, preservando eventual histórico de pagamentos.'
            : 'A poltrona voltará a ocupar um bloqueio ativo na excursão caso ainda esteja disponível.'
        }
        confirmLabel={
          confirmBlockAction?.targetStatus === 'liberado'
            ? 'Liberar bloqueio'
            : 'Reativar bloqueio'
        }
        variant={confirmBlockAction?.targetStatus === 'liberado' ? 'warning' : 'primary'}
        onConfirm={handleConfirmBlockStatusChange}
        onCancel={() => setConfirmBlockAction(null)}
      />

      {confirmDeletePassenger && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar exclusão de passageiro"
        >
          <div className="glass-modal rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-lg shrink-0 border bg-red-500/15 text-red-400 border-red-400/25">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="font-display text-base font-semibold text-white">
                  {confirmDeletePassenger.paymentsCount > 0
                    ? `Excluir ${confirmDeletePassenger.name} com pagamentos?`
                    : `Excluir passageiro ${confirmDeletePassenger.name}?`}
                </h3>
                <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                  {confirmDeletePassenger.paymentsCount > 0
                    ? `${confirmDeletePassenger.name} (Poltrona #${confirmDeletePassenger.seatNumber || '—'}) possui ${confirmDeletePassenger.paymentsCount} lançamento(s) totalizando ${formatBRL(confirmDeletePassenger.netReceivedCents)} líquido pago. Escolha como deseja proceder:`
                    : `O passageiro ${confirmDeletePassenger.name} (Poltrona #${confirmDeletePassenger.seatNumber || '—'}) não possui pagamentos vinculados e será excluído desta excursão.`}
                </p>
              </div>
            </div>

            {confirmDeletePassenger.paymentsCount > 0 && (
              <div className="space-y-2.5">
                <label
                  className={`flex items-start gap-2.5 rounded-xl border p-3 cursor-pointer transition-colors ${
                    deletePassengerMode === 'apagar_pagamentos'
                      ? 'border-red-400/55 bg-red-500/10'
                      : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.04]'
                  }`}
                >
                  <input
                    type="radio"
                    name="delete-direct-pax-mode"
                    checked={deletePassengerMode === 'apagar_pagamentos'}
                    onChange={() => setDeletePassengerMode('apagar_pagamentos')}
                    className="mt-1 accent-red-400"
                  />
                  <div className="text-xs space-y-0.5">
                    <div className="font-semibold text-red-200 flex items-center gap-1.5">
                      <Trash2 className="w-3.5 h-3.5 text-red-400 shrink-0" />
                      Excluir passageiro e apagar todos os pagamentos
                    </div>
                    <p className="text-red-200/80 leading-relaxed">
                      Remove definitivamente o passageiro, seus pagamentos e qualquer receita vinculada.
                    </p>
                  </div>
                </label>

                <label
                  className={`flex items-start gap-2.5 rounded-xl border p-3 cursor-pointer transition-colors ${
                    deletePassengerMode === 'logica'
                      ? 'border-sky-400/50 bg-sky-500/10'
                      : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.04]'
                  }`}
                >
                  <input
                    type="radio"
                    name="delete-direct-pax-mode"
                    checked={deletePassengerMode === 'logica'}
                    onChange={() => setDeletePassengerMode('logica')}
                    className="mt-1 accent-sky-400"
                  />
                  <div className="text-xs space-y-0.5">
                    <div className="font-semibold text-white flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      Remover da lista e preservar log interno de auditoria
                    </div>
                    <p className="text-slate-300 leading-relaxed">
                      Retira o passageiro da excursão e das receitas ativas, mantendo o registro apenas para auditoria interna.
                    </p>
                  </div>
                </label>

                {deletePassengerMode === 'logica' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Motivo da exclusão (opcional para registro histórico)
                    </label>
                    <textarea
                      value={deletePassengerReason}
                      onChange={(e) => setDeletePassengerReason(e.target.value)}
                      rows={2}
                      className="odyssey-textarea"
                      placeholder="Descreva brevemente o motivo..."
                    />
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeletePassenger(null)}
                className="odyssey-btn-outline w-full sm:w-auto min-h-10 sm:min-h-9 px-4 text-xs"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDeletePassenger}
                className="odyssey-btn-danger w-full sm:w-auto min-h-10 sm:min-h-9 px-4 text-xs"
              >
                {confirmDeletePassenger.paymentsCount > 0 &&
                deletePassengerMode === 'apagar_pagamentos'
                  ? 'Excluir passageiro e pagamentos'
                  : 'Confirmar exclusão'}
              </button>
            </div>
          </div>
        </div>
      )}

      {csvExportOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Exportar lista de passageiros (CSV)"
        >
          <div className="glass-modal rounded-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-5 h-5 text-sky-400 shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-display text-base font-semibold text-white">
                    Exportar lista de passageiros (LGPD)
                  </h3>
                  <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                    Por padrão, os CPFs são exportados mascarados (ex: ***.456.789-**). Caso precise do CPF completo para lista oficial de embarque/seguro, habilite abaixo.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCsvExportOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <label className="flex items-start gap-2.5 rounded-xl border border-white/10 bg-white/[0.03] p-3 cursor-pointer text-xs">
              <input
                type="checkbox"
                checked={includeUnmaskedCpf}
                onChange={(e) => setIncludeUnmaskedCpf(e.target.checked)}
                className="mt-0.5 accent-sky-400"
              />
              <div>
                <span className="font-medium text-white block">
                  Incluir CPF completo sem máscara
                </span>
                <span className="text-[11px] text-slate-400">
                  Recomendado apenas para transmissão oficial a seguradora/rodoviária.
                </span>
              </div>
            </label>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setCsvExportOpen(false)}
                className="odyssey-btn-outline h-9 px-3.5 text-xs"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  const csv = buildDirectPassengersCsv(
                    excursion.name,
                    filteredSummaries,
                    { includeUnmaskedCpf }
                  );
                  downloadCsvFile(
                    `passageiros-${slugifyFilename(excursion.name)}.csv`,
                    csv
                  );
                  setCsvExportOpen(false);
                  showToast(
                    'success',
                    'Lista exportada (.csv)',
                    `${filteredSummaries.length} passageiro(s) exportado(s) (${
                      includeUnmaskedCpf ? 'CPF completo' : 'CPF mascarado LGPD'
                    }).`
                  );
                }}
                className="odyssey-btn-primary h-9 px-4 text-xs"
              >
                <Download className="w-3.5 h-3.5" />
                Baixar CSV
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
