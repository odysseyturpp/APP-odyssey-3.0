import React, { useMemo, useState } from 'react';
import { Wallet } from 'lucide-react';
import {
  ExcursionFinancialRollup,
  ParticipantFinancialSummary,
  PaymentMethod,
} from '../../types/domain';
import { formatBRL } from '../../domain/money';
import { formatDateBR, todayISO } from '../../domain/dates';
import { defaultReservationService } from '../../services/reservationService';
import { MoneyInput } from '../ui/MoneyInput';
import { PaymentStatusLabel, useToast } from '../ui/Feedback';

interface ExcursionPaymentsPanelProps {
  financial: ExcursionFinancialRollup;
  summaries: ParticipantFinancialSummary[];
  onRefresh: () => Promise<void>;
}

const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  pix: 'PIX',
  cartao_credito: 'Cartão de crédito',
  cartao_debito: 'Cartão de débito',
  dinheiro: 'Dinheiro',
  transferencia: 'Transferência',
  boleto: 'Boleto',
  outro: 'Outro',
};

export const ExcursionPaymentsPanel: React.FC<ExcursionPaymentsPanelProps> = ({
  financial,
  summaries,
  onRefresh,
}) => {
  const { showToast } = useToast();
  const [activeParticipantId, setActiveParticipantId] = useState<string | null>(null);
  const [txType, setTxType] = useState<'pagamento' | 'estorno'>('pagamento');
  const [amountCents, setAmountCents] = useState(0);
  const [date, setDate] = useState(todayISO());
  const [method, setMethod] = useState<PaymentMethod>('pix');
  const [description, setDescription] = useState('');
  const [reversedTxId, setReversedTxId] = useState('');
  const [error, setError] = useState('');

  const allTransactions = useMemo(() => {
    const items = summaries.flatMap((s) =>
      s.transactions.map((tx) => ({
        tx,
        participantName: s.participant.fullName,
      }))
    );
    return items.sort((a, b) =>
      `${b.tx.date}_${b.tx.createdAt}`.localeCompare(`${a.tx.date}_${a.tx.createdAt}`)
    );
  }, [summaries]);

  const activeSummary = useMemo(
    () => summaries.find((s) => s.participant.id === activeParticipantId) ?? null,
    [summaries, activeParticipantId]
  );

  const activeRefundOptions = useMemo(
    () =>
      activeSummary
        ? activeSummary.refundablePayments.filter((p) => p.availableToRefundCents > 0)
        : [],
    [activeSummary]
  );

  const openQuickTx = (
    summary: ParticipantFinancialSummary,
    type: 'pagamento' | 'estorno'
  ) => {
    setActiveParticipantId(summary.participant.id);
    setTxType(type);
    if (type === 'pagamento') {
      setAmountCents(summary.remainingBalanceCents);
      setReversedTxId('');
    } else {
      const firstRefundable = summary.refundablePayments.find(
        (p) => p.availableToRefundCents > 0
      );
      setReversedTxId(firstRefundable?.transactionId || '');
      setAmountCents(firstRefundable?.availableToRefundCents || 0);
    }
    setDescription('');
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeParticipantId) return;
    setError('');

    if (txType === 'estorno' && !description.trim()) {
      setError('Informe o motivo do estorno para registrar a devolução.');
      return;
    }

    const res = await defaultReservationService.addPaymentOrRefund({
      participantId: activeParticipantId,
      type: txType,
      amountCents,
      date,
      method,
      description,
      reversedTransactionId: txType === 'estorno' ? reversedTxId : undefined,
    });

    if (res.error) {
      setError(res.error);
      return;
    }

    showToast(
      'success',
      txType === 'pagamento' ? 'Recebimento registrado' : 'Estorno registrado'
    );
    setActiveParticipantId(null);
    setReversedTxId('');
    await onRefresh();
  };

  const receivedPct =
    financial.contractedRevenueCents > 0
      ? Math.min(
          100,
          Math.round((financial.receivedCents / financial.contractedRevenueCents) * 100)
        )
      : 0;

  return (
    <div className="space-y-6">
      {/* Resumo Financeiro da Excursao */}
      <section className="metrics metrics-4 mb-0!">
        <div className="metric">
          <div className="metric-label">Receita contratada</div>
          <div className="metric-value money-value tabular-nums">
            {formatBRL(financial.contractedRevenueCents)}
          </div>
          <div className="metric-caption tabular-nums">
            {summaries.filter((s) => s.reservation.status !== 'cancelada' && s.reservation.status !== 'lista_espera').length} participantes ativos
          </div>
        </div>

        <div className="metric">
          <div className="metric-label">Total recebido (líquido)</div>
          <div className="metric-value money-value positive tabular-nums">
            {formatBRL(financial.receivedCents)}
          </div>
          <div className="mt-2">
            <progress
              className="progress-confirmed"
              value={receivedPct}
              max={100}
            />
          </div>
          <div className="metric-caption tabular-nums">
            {receivedPct}% do valor contratado
          </div>
        </div>

        <div className="metric">
          <div className="metric-label">Saldo a receber</div>
          <div className="metric-value money-value warning-text tabular-nums">
            {formatBRL(financial.pendingCents)}
          </div>
          <div className="metric-caption">Parcelas em aberto</div>
        </div>

        <div className="metric">
          <div className="metric-label">Devoluções pendentes</div>
          <div className="metric-value money-value danger-text tabular-nums">
            {formatBRL(financial.pendingRefundsCents)}
          </div>
          <div className="metric-caption">Reservas canceladas c/ saldo</div>
        </div>
      </section>

      {/* Formulario Rapido Inline */}
      {activeParticipantId && (
        <form
          onSubmit={handleSubmit}
          className="content-band border-sky-400/35! space-y-4"
        >
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <h3 className="font-display text-sm font-semibold text-white">
              {txType === 'pagamento' ? 'Registrar recebimento' : 'Registrar estorno'} —{' '}
              {
                summaries.find((s) => s.participant.id === activeParticipantId)
                  ?.participant.fullName
              }
            </h3>
            <button
              type="button"
              onClick={() => setActiveParticipantId(null)}
              className="text-xs text-slate-400 hover:text-white transition-colors"
            >
              Cancelar
            </button>
          </div>
          {error && (
            <p className="text-xs text-red-200 bg-red-500/15 border border-red-400/30 rounded-lg p-2.5">
              {error}
            </p>
          )}
          {txType === 'estorno' && (
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Pagamento de origem a estornar *
              </label>
              {activeRefundOptions.length === 0 ? (
                <p className="text-xs text-slate-400 bg-white/[0.04] border border-white/10 rounded-lg p-2.5">
                  Nenhum pagamento com saldo disponível para estorno.
                </p>
              ) : (
                <select
                  value={reversedTxId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setReversedTxId(nextId);
                    const opt = activeRefundOptions.find(
                      (o) => o.transactionId === nextId
                    );
                    if (opt) setAmountCents(opt.availableToRefundCents);
                  }}
                  className="odyssey-select"
                >
                  {activeRefundOptions.map((opt) => (
                    <option key={opt.transactionId} value={opt.transactionId}>
                      {formatDateBR(opt.date)} · {opt.description || 'Pagamento'} · Disponível:{' '}
                      {formatBRL(opt.availableToRefundCents)}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Valor
              </label>
              <MoneyInput valueCents={amountCents} onChangeCents={setAmountCents} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Data
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="odyssey-input font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Forma de pagamento
              </label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                className="odyssey-select"
              >
                {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => (
                  <option key={m} value={m}>
                    {PAYMENT_METHOD_LABELS[m]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {txType === 'estorno' ? (
                  <>
                    Motivo do estorno <span className="text-red-400">*</span>
                  </>
                ) : (
                  'Descrição'
                )}
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                required={txType === 'estorno'}
                placeholder={
                  txType === 'estorno'
                    ? 'Motivo obrigatório do estorno...'
                    : 'Parcela / Sinal'
                }
                className="odyssey-input"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setActiveParticipantId(null)}
              className="odyssey-btn-outline px-4 py-2 text-xs"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={txType === 'estorno' && activeRefundOptions.length === 0}
              className={`px-4 py-2 text-xs ${
                txType === 'estorno' ? 'odyssey-btn-danger' : 'odyssey-btn-primary'
              }`}
            >
              Confirmar lançamento
            </button>
          </div>
        </form>
      )}

      {/* Obrigacoes por Passageiro */}
      <section className="content-band">
        <div className="section-heading">
          <div>
            <h2>Situação financeira por participante</h2>
            <p>Controle individual de valores contratados, recebimentos e saldos</p>
          </div>
        </div>

        {summaries.length === 0 ? (
          <div className="empty-state">
            <Wallet className="w-7 h-7" />
            <h3>Sem obrigações financeiras nesta excursão</h3>
            <p>
              Cadastre passageiros na aba Passageiros para gerenciar parcelas e recebimentos.
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="occupancy-table">
                <thead>
                  <tr>
                    <th>Participante</th>
                    <th className="text-right!">Contratado</th>
                    <th className="text-right!">Recebido</th>
                    <th className="text-right!">Saldo</th>
                    <th className="pl-4!">Situação</th>
                    <th className="text-right! pr-0!">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {summaries.map((s) => (
                    <tr key={s.participant.id}>
                      <td>{s.participant.fullName}</td>
                      <td className="text-right font-mono text-xs tabular-nums text-slate-300">
                        {formatBRL(s.contractedCents)}
                      </td>
                      <td className="text-right font-mono text-xs tabular-nums text-emerald-400">
                        {formatBRL(s.netReceivedCents)}
                      </td>
                      <td className="text-right font-mono text-xs tabular-nums font-semibold text-amber-300">
                        {formatBRL(
                          s.pendingRefundCents > 0
                            ? s.pendingRefundCents
                            : s.remainingBalanceCents
                        )}
                      </td>
                      <td className="pl-4!">
                        <PaymentStatusLabel status={s.paymentStatus} />
                      </td>
                      <td className="text-right whitespace-nowrap space-x-2 pr-0!">
                        {s.remainingBalanceCents > 0 &&
                          s.reservation.status !== 'cancelada' &&
                          s.reservation.status !== 'lista_espera' && (
                            <button
                              type="button"
                              onClick={() => openQuickTx(s, 'pagamento')}
                              className="text-xs font-medium text-sky-300 hover:text-sky-200 hover:underline"
                            >
                              Receber
                            </button>
                          )}
                        {s.netReceivedCents > 0 && (
                          <button
                            type="button"
                            onClick={() => openQuickTx(s, 'estorno')}
                            className="text-xs font-medium text-red-400 hover:text-red-300 hover:underline"
                          >
                            Estornar
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="occupancy-mobile-list">
              {summaries.map((s) => {
                const pendingVal =
                  s.pendingRefundCents > 0
                    ? s.pendingRefundCents
                    : s.remainingBalanceCents;
                const canReceive =
                  s.remainingBalanceCents > 0 &&
                  s.reservation.status !== 'cancelada' &&
                  s.reservation.status !== 'lista_espera';
                const canRefund = s.netReceivedCents > 0;
                return (
                  <div key={s.participant.id} className="occupancy-mobile-card space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-semibold text-sm text-white block truncate">
                          {s.participant.fullName}
                        </span>
                        <span className="text-[11px] text-slate-400 block">
                          Contratado {formatBRL(s.contractedCents)} · Recebido{' '}
                          <span className="text-emerald-400 font-mono">
                            {formatBRL(s.netReceivedCents)}
                          </span>
                        </span>
                      </div>
                      <PaymentStatusLabel status={s.paymentStatus} />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1.5 border-t border-white/10">
                      <span className="text-slate-400">
                        {s.pendingRefundCents > 0 ? 'A devolver' : 'Saldo'}
                      </span>
                      <strong className="font-mono text-amber-300 tabular-nums">
                        {formatBRL(pendingVal)}
                      </strong>
                    </div>

                    {(canReceive || canRefund) && (
                      <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-white/10">
                        {canReceive && (
                          <button
                            type="button"
                            onClick={() => openQuickTx(s, 'pagamento')}
                            className="odyssey-btn-primary min-h-9 px-3 text-xs flex-1"
                          >
                            Receber
                          </button>
                        )}
                        {canRefund && (
                          <button
                            type="button"
                            onClick={() => openQuickTx(s, 'estorno')}
                            className="odyssey-btn-outline min-h-9 px-3 text-xs text-red-300 border-red-400/25 flex-1"
                          >
                            Estornar
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>

      {/* Historico Cronologico Geral */}
      <section className="content-band">
        <div className="section-heading">
          <div>
            <h2>Histórico de movimentações financeiras</h2>
            <p>Registro imutável de entradas e estornos realizados na excursão</p>
          </div>
        </div>

        {allTransactions.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400">
            Nenhuma movimentação financeira registrada ainda.
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="occupancy-table">
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>Participante</th>
                    <th>Descrição</th>
                    <th>Forma</th>
                    <th>Tipo</th>
                    <th className="text-right! pr-0!">Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {allTransactions.map(({ tx, participantName }) => (
                    <tr key={tx.id}>
                      <td className="font-mono text-xs tabular-nums text-slate-300 font-normal!">
                        {formatDateBR(tx.date)}
                      </td>
                      <td className="font-medium text-white">
                        {participantName}
                      </td>
                      <td className="text-xs text-slate-300">
                        {tx.description}
                      </td>
                      <td className="text-xs text-slate-400">
                        {PAYMENT_METHOD_LABELS[tx.method]}
                      </td>
                      <td className="text-xs font-medium">
                        {tx.type === 'estorno' ? (
                          <span className="text-red-400">Estorno</span>
                        ) : (
                          <span className="text-emerald-400">Pagamento</span>
                        )}
                      </td>
                      <td
                        className={`text-right font-mono text-xs font-semibold tabular-nums pr-0! ${
                          tx.type === 'estorno' ? 'text-red-400' : 'text-emerald-400'
                        }`}
                      >
                        {tx.type === 'estorno' ? '-' : '+'}
                        {formatBRL(tx.amountCents)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="occupancy-mobile-list">
              {allTransactions.map(({ tx, participantName }) => (
                <div key={tx.id} className="occupancy-mobile-card space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-xs font-semibold text-white block truncate">
                        {participantName}
                      </span>
                      <span className="text-[11px] text-slate-300 block truncate">
                        {tx.description}
                      </span>
                    </div>
                    <strong
                      className={`font-mono text-xs tabular-nums shrink-0 ${
                        tx.type === 'estorno' ? 'text-red-400' : 'text-emerald-400'
                      }`}
                    >
                      {tx.type === 'estorno' ? '-' : '+'}
                      {formatBRL(tx.amountCents)}
                    </strong>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                    <span>
                      {tx.type === 'estorno' ? 'Estorno' : 'Pagamento'} ·{' '}
                      {PAYMENT_METHOD_LABELS[tx.method]}
                    </span>
                    <span className="font-mono">{formatDateBR(tx.date)}</span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
};
