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

  const openQuickTx = (
    summary: ParticipantFinancialSummary,
    type: 'pagamento' | 'estorno'
  ) => {
    setActiveParticipantId(summary.participant.id);
    setTxType(type);
    setAmountCents(
      type === 'pagamento' ? summary.remainingBalanceCents : summary.netReceivedCents
    );
    setDescription('');
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeParticipantId) return;
    setError('');

    const res = await defaultReservationService.addPaymentOrRefund({
      participantId: activeParticipantId,
      type: txType,
      amountCents,
      date,
      method,
      description,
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
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      {/* Resumo Financeiro da Excursao */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Receita contratada</p>
          <p className="mt-1 font-display text-xl font-bold text-slate-900 tabular-nums">
            {formatBRL(financial.contractedRevenueCents)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Total recebido (líquido)</p>
          <p className="mt-1 font-display text-xl font-bold text-emerald-700 tabular-nums">
            {formatBRL(financial.receivedCents)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Saldo a receber</p>
          <p className="mt-1 font-display text-xl font-bold text-amber-700 tabular-nums">
            {formatBRL(financial.pendingCents)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Devoluções pendentes</p>
          <p className="mt-1 font-display text-xl font-bold text-red-700 tabular-nums">
            {formatBRL(financial.pendingRefundsCents)}
          </p>
        </div>
      </div>

      {/* Formulario Rapido Inline */}
      {activeParticipantId && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-[#0B3B60]/30 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              {txType === 'pagamento' ? 'Registrar recebimento' : 'Registrar estorno'} —{' '}
              {
                summaries.find((s) => s.participant.id === activeParticipantId)
                  ?.participant.fullName
              }
            </h3>
            <button
              type="button"
              onClick={() => setActiveParticipantId(null)}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              Cancelar
            </button>
          </div>
          {error && (
            <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded p-2.5">
              {error}
            </p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Valor
              </label>
              <MoneyInput valueCents={amountCents} onChangeCents={setAmountCents} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Data
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Forma de pagamento
              </label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => (
                  <option key={m} value={m}>
                    {PAYMENT_METHOD_LABELS[m]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Descrição
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Parcela / Sinal / Estorno"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setActiveParticipantId(null)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className={`px-4 py-2 text-xs font-medium text-white rounded-lg ${
                txType === 'estorno'
                  ? 'bg-red-600 hover:bg-red-700'
                  : 'bg-[#0B3B60] hover:bg-[#082F4F]'
              }`}
            >
              Confirmar lançamento
            </button>
          </div>
        </form>
      )}

      {/* Obrigacoes por Passageiro */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Situação financeira por participante
          </h3>
        </div>

        {summaries.length === 0 ? (
          <div className="p-8 text-center">
            <Wallet className="w-7 h-7 text-slate-300 mx-auto" />
            <p className="mt-2 text-sm font-medium text-slate-800">
              Sem obrigações financeiras nesta excursão
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Cadastre passageiros na aba Passageiros para gerenciar parcelas e recebimentos.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Participante</th>
                  <th className="py-2.5 px-4 text-right">Contratado</th>
                  <th className="py-2.5 px-4 text-right">Recebido</th>
                  <th className="py-2.5 px-4 text-right">Saldo</th>
                  <th className="py-2.5 px-4">Situação</th>
                  <th className="py-2.5 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {summaries.map((s) => (
                  <tr key={s.participant.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-medium text-slate-900">
                      {s.participant.fullName}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">
                      {formatBRL(s.contractedCents)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-emerald-700">
                      {formatBRL(s.netReceivedCents)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums font-semibold text-amber-700">
                      {formatBRL(
                        s.pendingRefundCents > 0
                          ? s.pendingRefundCents
                          : s.remainingBalanceCents
                      )}
                    </td>
                    <td className="py-2.5 px-4">
                      <PaymentStatusLabel status={s.paymentStatus} />
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-2">
                      {s.remainingBalanceCents > 0 &&
                        s.reservation.status !== 'cancelada' && (
                          <button
                            type="button"
                            onClick={() => openQuickTx(s, 'pagamento')}
                            className="text-xs font-medium text-[#0B3B60] hover:underline"
                          >
                            Receber
                          </button>
                        )}
                      {s.netReceivedCents > 0 && (
                        <button
                          type="button"
                          onClick={() => openQuickTx(s, 'estorno')}
                          className="text-xs font-medium text-red-700 hover:underline"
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
        )}
      </section>

      {/* Historico Cronologico Geral */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Histórico de movimentações financeiras
          </h3>
          <p className="text-xs text-slate-500">
            Registro imutável de entradas e estornos realizados na excursão
          </p>
        </div>

        {allTransactions.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            Nenhuma movimentação financeira registrada ainda.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Data</th>
                  <th className="py-2.5 px-4">Participante</th>
                  <th className="py-2.5 px-4">Descrição</th>
                  <th className="py-2.5 px-4">Forma</th>
                  <th className="py-2.5 px-4">Tipo</th>
                  <th className="py-2.5 px-4 text-right">Valor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {allTransactions.map(({ tx, participantName }) => (
                  <tr key={tx.id}>
                    <td className="py-2.5 px-4 font-mono text-xs tabular-nums text-slate-600">
                      {formatDateBR(tx.date)}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">
                      {participantName}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-700">
                      {tx.description}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600">
                      {PAYMENT_METHOD_LABELS[tx.method]}
                    </td>
                    <td className="py-2.5 px-4 text-xs font-medium">
                      {tx.type === 'estorno' ? (
                        <span className="text-red-700">Estorno</span>
                      ) : (
                        <span className="text-emerald-700">Pagamento</span>
                      )}
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono text-xs font-semibold tabular-nums ${
                        tx.type === 'estorno' ? 'text-red-700' : 'text-emerald-700'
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
        )}
      </section>
    </div>
  );
};
