import React, { useEffect, useState } from 'react';
import { Calendar, Plus, Save, Wallet, X } from 'lucide-react';
import {
  ManualFinanceEntry,
  ManualFinanceEntryType,
  ManualFinanceInstallment,
  ManualFinancePaymentMethod,
} from '../../types/domain';
import {
  MANUAL_EXPENSE_CATEGORIES,
  MANUAL_PAYMENT_METHOD_LABELS,
  MANUAL_REVENUE_CATEGORIES,
} from '../../domain/financeEngine';
import { addDaysToISO } from '../../domain/closingEngine';
import { todayISO } from '../../domain/dates';
import { generateId } from '../../domain/id';
import { defaultFinanceService } from '../../services/financeService';
import { MoneyInput } from '../ui/MoneyInput';
import { useToast } from '../ui/Feedback';
import { SupplierSelectorField } from '../agency/SupplierSelectorField';

interface ManualFinanceModalProps {
  open: boolean;
  defaultType: ManualFinanceEntryType;
  editingEntry: ManualFinanceEntry | null;
  onClose: () => void;
  onSaved: () => void;
}

export const ManualFinanceModal: React.FC<ManualFinanceModalProps> = ({
  open,
  defaultType,
  editingEntry,
  onClose,
  onSaved,
}) => {
  const { showToast } = useToast();

  const [type, setType] = useState<ManualFinanceEntryType>(defaultType);
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [counterpartyName, setCounterpartyName] = useState('');
  const [supplierId, setSupplierId] = useState<string | undefined>(undefined);
  const [amountCents, setAmountCents] = useState(0);
  const [issueDate, setIssueDate] = useState(todayISO());
  const [dueDate, setDueDate] = useState(todayISO());
  const [installments, setInstallments] = useState<ManualFinanceInstallment[]>([]);
  const [installmentCountInput, setInstallmentCountInput] = useState(2);
  const [notes, setNotes] = useState('');

  const [registerInitialSettlement, setRegisterInitialSettlement] = useState(false);
  const [initialSettledCents, setInitialSettledCents] = useState(0);
  const [initialSettledDate, setInitialSettledDate] = useState(todayISO());
  const [initialSettledMethod, setInitialSettledMethod] =
    useState<ManualFinancePaymentMethod>('pix');

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    if (editingEntry) {
      setType(editingEntry.type);
      setCategory(editingEntry.category);
      setDescription(editingEntry.description);
      setCounterpartyName(editingEntry.counterpartyName);
      setSupplierId(editingEntry.supplierId);
      setAmountCents(editingEntry.amountCents);
      setIssueDate(editingEntry.issueDate);
      setDueDate(editingEntry.dueDate);
      setInstallments(editingEntry.installments ?? []);
      setNotes(editingEntry.notes);
      setRegisterInitialSettlement(false);
      setInitialSettledCents(0);
    } else {
      setType(defaultType);
      setCategory(
        defaultType === 'despesa'
          ? MANUAL_EXPENSE_CATEGORIES[0]
          : MANUAL_REVENUE_CATEGORIES[0]
      );
      setDescription('');
      setCounterpartyName('');
      setSupplierId(undefined);
      setAmountCents(0);
      setIssueDate(todayISO());
      setDueDate(todayISO());
      setInstallments([]);
      setInstallmentCountInput(2);
      setNotes('');
      setRegisterInitialSettlement(defaultType === 'receita');
      setInitialSettledCents(0);
      setInitialSettledDate(todayISO());
      setInitialSettledMethod('pix');
    }
  }, [open, defaultType, editingEntry]);

  if (!open) return null;

  const availableCategories =
    type === 'despesa' ? MANUAL_EXPENSE_CATEGORIES : MANUAL_REVENUE_CATEGORIES;

  const handleGenerateInstallments = () => {
    if (amountCents <= 0) {
      setErrors({ amountCents: 'Informe o valor total antes de gerar parcelas.' });
      return;
    }
    const count = Math.max(2, Math.min(24, Math.round(installmentCountInput || 2)));
    const baseCents = Math.floor(amountCents / count);
    const remainder = amountCents - baseCents * count;
    const baseDate = dueDate || todayISO();

    const list: ManualFinanceInstallment[] = [];
    for (let i = 0; i < count; i++) {
      list.push({
        id: generateId('inst'),
        label: `Parcela ${i + 1}/${count}`,
        dueDate: i === 0 ? baseDate : addDaysToISO(baseDate, i * 30),
        amountCents: i === 0 ? baseCents + remainder : baseCents,
      });
    }
    setInstallments(list);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrors({});
    try {
      const res = await defaultFinanceService.saveManualEntry({
        id: editingEntry?.id,
        type,
        category,
        description,
        counterpartyName,
        supplierId,
        amountCents,
        issueDate,
        dueDate,
        installments: installments.length > 0 ? installments : undefined,
        notes,
        initialSettledCents:
          !editingEntry && registerInitialSettlement
            ? initialSettledCents > 0
              ? initialSettledCents
              : amountCents
            : undefined,
        initialSettledDate,
        initialSettledMethod,
      });

      if (res.errors || !res.entry) {
        setErrors(res.errors ?? { general: 'Verifique os campos preenchidos.' });
        return;
      }

      showToast(
        'success',
        editingEntry ? 'Lançamento atualizado' : 'Lançamento financeiro salvo',
        `${res.entry.code} · ${res.entry.description}`
      );
      onSaved();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-2.5 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Lançamento financeiro manual"
    >
      <div
        className="glass-modal rounded-2xl w-full max-w-2xl max-h-[92dvh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/10 shrink-0">
          <div>
            <h2 className="font-display text-base font-semibold text-white flex items-center gap-2">
              <Wallet className="w-4 h-4 text-sky-400" />
              {editingEntry
                ? `Editar lançamento · ${editingEntry.code}`
                : type === 'despesa'
                  ? 'Nova despesa administrativa / operacional'
                  : 'Nova receita manual / avulsa'}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Controle despesas da empresa ou receitas fora de Agência e Excursões com vencimento e parcelamento.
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

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {errors.general && (
            <div className="rounded-xl border border-red-400/30 bg-red-500/15 px-3.5 py-2.5 text-red-200">
              {errors.general}
            </div>
          )}

          {!editingEntry && (
            <div className="view-tabs view-tabs-equal" role="group" aria-label="Tipo de lançamento">
              <button
                type="button"
                aria-pressed={type === 'despesa'}
                onClick={() => {
                  setType('despesa');
                  setCategory(MANUAL_EXPENSE_CATEGORIES[0]);
                }}
              >
                Despesa / Conta a pagar
              </button>
              <button
                type="button"
                aria-pressed={type === 'receita'}
                onClick={() => {
                  setType('receita');
                  setCategory(MANUAL_REVENUE_CATEGORIES[0]);
                }}
              >
                Receita / Conta a receber
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="odyssey-label">Descrição *</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={
                  type === 'despesa'
                    ? 'Ex.: Energia elétrica escritório, Anúncios Meta Ads, Contador...'
                    : 'Ex.: Comissão externa, Consultoria personalizada...'
                }
                className="odyssey-input"
                required
              />
              {errors.description && (
                <p className="text-[11px] text-red-300 mt-1">{errors.description}</p>
              )}
            </div>

            <div>
              <label className="odyssey-label">Categoria *</label>
              <select
                value={availableCategories.includes(category) ? category : '__custom'}
                onChange={(e) => {
                  if (e.target.value !== '__custom') setCategory(e.target.value);
                }}
                className="odyssey-select"
              >
                {availableCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
                {!availableCategories.includes(category) && (
                  <option value="__custom">{category || 'Personalizada'}</option>
                )}
              </select>
            </div>

            <div>
              <label className="odyssey-label">Valor total *</label>
              <MoneyInput valueCents={amountCents} onChangeCents={setAmountCents} />
              {errors.amountCents && (
                <p className="text-[11px] text-red-300 mt-1">{errors.amountCents}</p>
              )}
            </div>

            {type === 'despesa' ? (
              <div className="sm:col-span-2">
                <SupplierSelectorField
                  label="Fornecedor / Favorecido (opcional)"
                  supplierId={supplierId}
                  supplierName={counterpartyName}
                  onChange={({ supplierId: supId, supplierName: supName }) => {
                    setSupplierId(supId);
                    setCounterpartyName(supName);
                  }}
                />
              </div>
            ) : (
              <div className="sm:col-span-2">
                <label className="odyssey-label">Pagador / Origem</label>
                <input
                  type="text"
                  value={counterpartyName}
                  onChange={(e) => setCounterpartyName(e.target.value)}
                  placeholder="Nome do cliente ou empresa pagadora"
                  className="odyssey-input"
                />
              </div>
            )}

            <div>
              <label className="odyssey-label">Data de emissão / competência</label>
              <input
                type="date"
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
                className="odyssey-input font-mono"
              />
            </div>

            <div>
              <label className="odyssey-label">Vencimento principal</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="odyssey-input font-mono"
              />
            </div>
          </div>

          {/* Parcelamento opcional */}
          <div className="rounded-xl border border-white/10 bg-white/[0.025] p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-sky-400" />
                Parcelamento programado (opcional)
              </span>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={2}
                  max={24}
                  value={installmentCountInput}
                  onChange={(e) =>
                    setInstallmentCountInput(Math.max(2, Number(e.target.value) || 2))
                  }
                  className="odyssey-input w-16 font-mono h-8 text-center"
                />
                <button
                  type="button"
                  onClick={handleGenerateInstallments}
                  className="odyssey-btn-outline h-8 px-2.5 text-[11px]"
                >
                  <Plus className="w-3 h-3" />
                  Gerar parcelas
                </button>
                {installments.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setInstallments([])}
                    className="text-[11px] text-slate-400 hover:text-red-300"
                  >
                    Limpar
                  </button>
                )}
              </div>
            </div>

            {installments.length > 0 && (
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                {installments.map((inst, idx) => (
                  <div
                    key={inst.id}
                    className="grid grid-cols-[1fr_130px_120px] gap-2 items-center"
                  >
                    <input
                      type="text"
                      value={inst.label}
                      onChange={(e) =>
                        setInstallments((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, label: e.target.value } : item
                          )
                        )
                      }
                      className="odyssey-input h-8 text-xs"
                    />
                    <input
                      type="date"
                      value={inst.dueDate}
                      onChange={(e) =>
                        setInstallments((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, dueDate: e.target.value } : item
                          )
                        )
                      }
                      className="odyssey-input h-8 font-mono text-xs"
                    />
                    <MoneyInput
                      valueCents={inst.amountCents}
                      onChangeCents={(cents) =>
                        setInstallments((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, amountCents: cents } : item
                          )
                        )
                      }
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          {!editingEntry && (
            <div className="rounded-xl border border-emerald-400/20 bg-emerald-500/[0.04] p-3.5 space-y-2.5">
              <label className="flex items-center gap-2 text-emerald-200 font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={registerInitialSettlement}
                  onChange={(e) => {
                    setRegisterInitialSettlement(e.target.checked);
                    if (e.target.checked && initialSettledCents === 0) {
                      setInitialSettledCents(amountCents);
                    }
                  }}
                  className="rounded border-white/20 bg-slate-900 text-emerald-500"
                />
                {type === 'despesa'
                  ? 'Já foi paga (registrar saída no caixa agora)'
                  : 'Já foi recebida (registrar entrada no caixa agora)'}
              </label>

              {registerInitialSettlement && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                  <div>
                    <label className="odyssey-label">Valor quitado</label>
                    <MoneyInput
                      valueCents={initialSettledCents}
                      onChangeCents={setInitialSettledCents}
                    />
                    {errors.initialSettledCents && (
                      <p className="text-[11px] text-red-300 mt-1">
                        {errors.initialSettledCents}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="odyssey-label">Data</label>
                    <input
                      type="date"
                      value={initialSettledDate}
                      onChange={(e) => setInitialSettledDate(e.target.value)}
                      className="odyssey-input font-mono"
                    />
                  </div>
                  <div>
                    <label className="odyssey-label">Forma</label>
                    <select
                      value={initialSettledMethod}
                      onChange={(e) =>
                        setInitialSettledMethod(
                          e.target.value as ManualFinancePaymentMethod
                        )
                      }
                      className="odyssey-select"
                    >
                      {Object.entries(MANUAL_PAYMENT_METHOD_LABELS).map(([k, lbl]) => (
                        <option key={k} value={k}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </div>
          )}

          <div>
            <label className="odyssey-label">Observações</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Informações adicionais, centro de custo ou documento..."
              className="odyssey-textarea"
            />
          </div>
        </form>

        <div className="px-5 py-3.5 border-t border-white/10 flex items-center justify-end gap-2.5 shrink-0 bg-slate-950/40">
          <button
            type="button"
            onClick={onClose}
            className="odyssey-btn-outline h-10 px-4 text-xs"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={saving}
            className="odyssey-btn-primary h-10 px-4 text-xs"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Salvando...' : 'Salvar lançamento'}
          </button>
        </div>
      </div>
    </div>
  );
};
