import React, { useEffect, useState } from 'react';
import { CheckCircle2, X } from 'lucide-react';
import { ManualFinancePaymentMethod } from '../../types/domain';
import {
  ConsolidatedPayableItem,
  ConsolidatedReceivableItem,
  MANUAL_PAYMENT_METHOD_LABELS,
} from '../../domain/financeEngine';
import { todayISO } from '../../domain/dates';
import { formatBRL } from '../../domain/money';
import { defaultFinanceService } from '../../services/financeService';
import { MoneyInput } from '../ui/MoneyInput';
import { useToast } from '../ui/Feedback';

export type SettlementTarget =
  | { kind: 'receivable'; item: ConsolidatedReceivableItem }
  | { kind: 'payable'; item: ConsolidatedPayableItem };

interface FinanceSettlementModalProps {
  target: SettlementTarget | null;
  onClose: () => void;
  onSettled: () => void;
}

export const FinanceSettlementModal: React.FC<FinanceSettlementModalProps> = ({
  target,
  onClose,
  onSettled,
}) => {
  const { showToast } = useToast();
  const [amountCents, setAmountCents] = useState(0);
  const [date, setDate] = useState(todayISO());
  const [method, setMethod] = useState<ManualFinancePaymentMethod>('pix');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!target) return;
    setAmountCents(target.item.pendingCents);
    setDate(todayISO());
    setMethod('pix');
    setNotes('');
    setError('');
  }, [target]);

  if (!target) return null;

  const isReceivable = target.kind === 'receivable';
  const item = target.item;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const res = isReceivable
        ? await defaultFinanceService.settleReceivable({
            item: target.item,
            amountCents,
            date,
            method,
            notes,
          })
        : await defaultFinanceService.settlePayable({
            item: target.item,
            amountCents,
            date,
            method,
            notes,
          });

      if (!res.ok) {
        setError(res.error || 'Não foi possível registrar a baixa.');
        return;
      }

      showToast(
        'success',
        isReceivable ? 'Recebimento registrado' : 'Pagamento registrado',
        `${formatBRL(amountCents)} sincronizado com ${item.originLabel}.`
      );
      onSettled();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-3 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={isReceivable ? 'Registrar recebimento' : 'Registrar pagamento'}
    >
      <div
        className="glass-modal rounded-2xl w-full max-w-md overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/10">
          <div>
            <h2 className="font-display text-sm font-semibold text-white">
              {isReceivable ? 'Registrar recebimento' : 'Registrar pagamento'}
            </h2>
            <p className="text-[11px] text-slate-400 mt-0.5 truncate">
              {item.originLabel} · {item.counterpartyName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5 text-xs">
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 space-y-1">
            <span className="font-semibold text-white block">{item.title}</span>
            <span className="text-slate-400 block">
              Saldo pendente:{' '}
              <strong className="font-mono text-amber-300">
                {formatBRL(item.pendingCents)}
              </strong>
            </span>
          </div>

          {error && (
            <div className="rounded-lg border border-red-400/30 bg-red-500/15 px-3 py-2 text-red-200">
              {error}
            </div>
          )}

          <div>
            <label className="odyssey-label">Valor da movimentação (total ou parcial)</label>
            <MoneyInput valueCents={amountCents} onChangeCents={setAmountCents} />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="odyssey-label">Data</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="odyssey-input font-mono"
                required
              />
            </div>
            <div>
              <label className="odyssey-label">Forma</label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as ManualFinancePaymentMethod)}
                className="odyssey-select"
              >
                {Object.entries(MANUAL_PAYMENT_METHOD_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="odyssey-label">Observação</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Comprovante, referência ou parcela..."
              className="odyssey-input"
            />
          </div>

          <p className="text-[11px] text-slate-400">
            Esta baixa atualiza diretamente o registro original em {item.originLabel}, sem criar lançamentos duplicados.
          </p>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="odyssey-btn-outline h-9 px-3.5 text-xs"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="odyssey-btn-primary h-9 px-4 text-xs"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {submitting ? 'Gravando...' : 'Confirmar baixa'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
