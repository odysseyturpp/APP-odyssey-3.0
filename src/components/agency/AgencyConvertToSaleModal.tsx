import React, { useEffect, useState } from 'react';
import { ArrowRightCircle, Calculator, X } from 'lucide-react';
import {
  AgencyOperation,
  AgencyOperationStatus,
  AgencyQuote,
  SupplierAppliedTermsSnapshot,
} from '../../types/domain';
import {
  AGENCY_SALE_STATUS_IDS,
  getAdaptiveSaleStatusLabel,
} from '../../domain/agencyEngine';
import { formatBRL } from '../../domain/money';
import { todayISO } from '../../domain/dates';
import { defaultAgencyService } from '../../services/agencyService';
import { MoneyInput } from '../ui/MoneyInput';
import { useToast } from '../ui/Feedback';
import { SupplierSelectorField } from './SupplierSelectorField';

interface AgencyConvertToSaleModalProps {
  open: boolean;
  quote?: AgencyQuote | null;
  operation?: AgencyOperation | null;
  onClose: () => void;
  onConverted: (operation: AgencyOperation) => void;
}

export const AgencyConvertToSaleModal: React.FC<AgencyConvertToSaleModalProps> = ({
  open,
  quote,
  operation,
  onClose,
  onConverted,
}) => {
  const { showToast } = useToast();

  const [targetStatus, setTargetStatus] =
    useState<AgencyOperationStatus>('venda_aprovada');
  const [salePriceCents, setSalePriceCents] = useState(0);
  const [supplierCostCents, setSupplierCostCents] = useState(0);
  const [supplierId, setSupplierId] = useState<string | undefined>(undefined);
  const [supplierName, setSupplierName] = useState('');
  const [appliedCommercialTerms, setAppliedCommercialTerms] = useState<
    SupplierAppliedTermsSnapshot | undefined
  >(undefined);
  const [supplierDueDate, setSupplierDueDate] = useState('');
  const [assignedTo, setAssignedTo] = useState('');
  const [travelersCount, setTravelersCount] = useState(1);
  const [locator, setLocator] = useState('');
  const [confirmationCode, setConfirmationCode] = useState('');
  const [notes, setNotes] = useState('');
  const [draftConfirmed, setDraftConfirmed] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    setSaving(false);
    setDraftConfirmed(false);

    if (quote) {
      setTargetStatus('venda_aprovada');
      setSalePriceCents(quote.proposedPriceCents);
      setSupplierCostCents(quote.estimatedCostCents);
      setSupplierId(quote.supplierId);
      setSupplierName(quote.supplierName || '');
      setAppliedCommercialTerms(quote.appliedCommercialTerms);
      setSupplierDueDate('');
      setAssignedTo(quote.assignedTo || '');
      setTravelersCount(quote.travelersCount || 1);
      setLocator('');
      setConfirmationCode('');
      setNotes(quote.notes || '');
    } else if (operation) {
      setTargetStatus('venda_aprovada');
      setSalePriceCents(operation.salePriceCents || operation.quotedSalePriceCents);
      setSupplierCostCents(
        operation.supplierCostCents || operation.quotedSupplierCostCents
      );
      setSupplierId(operation.supplierId || operation.booking.supplierId);
      setSupplierName(operation.supplierName || operation.booking.supplierName);
      setAppliedCommercialTerms(operation.appliedCommercialTerms);
      setSupplierDueDate(operation.supplierDueDate || '');
      setAssignedTo(operation.assignedTo || '');
      setTravelersCount(operation.travelersCount || 1);
      setLocator(operation.booking.locator || '');
      setConfirmationCode(operation.booking.confirmationCode || '');
      setNotes(operation.notes || '');
    }
  }, [open, quote, operation]);

  const activeItem = quote || operation;
  if (!open || !activeItem) return null;

  const isBlockedQuote = Boolean(
    quote &&
      (quote.status === 'recusada' ||
        quote.status === 'expirada' ||
        (quote.validUntil && quote.validUntil < todayISO()))
  );
  const isDraftQuote = Boolean(quote && quote.status === 'em_elaboracao');

  const profitCents = salePriceCents - supplierCostCents;
  const marginPercent =
    salePriceCents > 0 ? Number(((profitCents / salePriceCents) * 100).toFixed(1)) : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBlockedQuote) {
      setError('Esta cotação está recusada ou expirada. Renove a validade ou duplique a proposta antes de converter em venda.');
      return;
    }
    if (isDraftQuote && !draftConfirmed) {
      setError('Confirme que deseja converter uma cotação ainda em elaboração antes de continuar.');
      return;
    }
    setSaving(true);
    setError('');

    const res = quote
      ? await defaultAgencyService.convertQuoteRecordToSale({
          quoteId: quote.id,
          targetStatus,
          salePriceCents,
          supplierCostCents,
          supplierId,
          supplierName,
          appliedCommercialTerms,
          supplierDueDate,
          assignedTo,
          travelersCount,
          locator,
          confirmationCode,
          notes,
          requireReviewedStatus: true,
          draftConversionConfirmed: draftConfirmed,
        })
      : await defaultAgencyService.convertQuoteToSale({
          operationId: operation!.id,
          targetStatus,
          salePriceCents,
          supplierCostCents,
          supplierId,
          supplierName,
          appliedCommercialTerms,
          supplierDueDate,
          locator,
          confirmationCode,
          notes,
        });

    setSaving(false);

    if (res.error) {
      setError(res.error);
      return;
    }

    if (res.operation) {
      showToast(
        'success',
        'Cotação convertida em venda',
        `${res.operation.code} · ${res.operation.clientName} (${formatBRL(res.operation.salePriceCents)})`
      );
      onConverted(res.operation);
    }
  };

  const saleStatusOptions = AGENCY_SALE_STATUS_IDS.filter((st) => st !== 'cancelada');

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Converter cotação em venda"
    >
      <form
        onSubmit={handleSubmit}
        className="glass-modal rounded-t-2xl sm:rounded-2xl max-w-xl w-full max-h-[92dvh] flex flex-col overflow-hidden"
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center text-emerald-400 shrink-0">
              <ArrowRightCircle className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-semibold text-white truncate">
                Converter cotação em venda · {activeItem.code}
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                {activeItem.clientName} — {activeItem.description || activeItem.destination}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-white/10 transition-colors"
            aria-label="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {error && (
            <div className="rounded-lg bg-red-500/15 border border-red-400/30 text-red-200 text-xs px-3 py-2">
              {error}
            </div>
          )}

          {isBlockedQuote && (
            <div className="rounded-lg bg-red-500/15 border border-red-400/35 text-red-200 text-xs px-3 py-2.5">
              Conversão bloqueada: cotações recusadas ou com validade expirada não podem virar venda diretamente. Revise a validade ou duplique a cotação.
            </div>
          )}

          {!isBlockedQuote && isDraftQuote && (
            <div className="rounded-lg bg-amber-500/15 border border-amber-400/30 text-amber-200 text-xs px-3 py-2.5 space-y-2">
              <p>
                Esta cotação ainda está com status <strong>Em elaboração</strong>. Confira os valores finais e confirme abaixo para converter em venda.
              </p>
              <label className="inline-flex items-center gap-2 text-amber-100 cursor-pointer font-medium">
                <input
                  type="checkbox"
                  checked={draftConfirmed}
                  onChange={(e) => setDraftConfirmed(e.target.checked)}
                />
                Confirmo a conversão desta cotação ainda em elaboração
              </label>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-medium text-slate-300 mb-1">
              Estágio inicial da venda
            </label>
            <select
              value={targetStatus}
              onChange={(e) => setTargetStatus(e.target.value as AgencyOperationStatus)}
              className="odyssey-select text-xs"
            >
              {saleStatusOptions.map((st) => (
                <option key={st} value={st}>
                  {getAdaptiveSaleStatusLabel(st, activeItem.productType)}
                </option>
              ))}
            </select>
          </div>

          <SupplierSelectorField
            label="Fornecedor confirmado"
            serviceFilter={activeItem.productType}
            supplierId={supplierId}
            supplierName={supplierName}
            appliedTerms={appliedCommercialTerms}
            placeholder="Nome do fornecedor / consolidadora"
            onChange={(next) => {
              setSupplierId(next.supplierId);
              setSupplierName(next.supplierName);
              setAppliedCommercialTerms(next.appliedTerms);
            }}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                Valor final cobrado do cliente
              </label>
              <MoneyInput valueCents={salePriceCents} onChangeCents={setSalePriceCents} />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                Custo contratado do fornecedor
              </label>
              <MoneyInput
                valueCents={supplierCostCents}
                onChangeCents={setSupplierCostCents}
              />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg bg-white/[0.04] border border-white/10 px-3 py-2 text-xs">
            <span className="flex items-center gap-1.5 text-slate-300">
              <Calculator className="w-3.5 h-3.5 text-sky-400" />
              Lucro bruto confirmado
            </span>
            <span
              className={`font-mono font-semibold tabular-nums ${
                profitCents >= 0 ? 'text-emerald-400' : 'text-red-400'
              }`}
            >
              {formatBRL(profitCents)} ({marginPercent}%)
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                Responsável pela venda
              </label>
              <input
                type="text"
                value={assignedTo}
                onChange={(e) => setAssignedTo(e.target.value)}
                placeholder="Consultor"
                className="odyssey-input text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                Viajantes
              </label>
              <input
                type="number"
                min={1}
                value={travelersCount}
                onChange={(e) =>
                  setTravelersCount(Math.max(1, Number(e.target.value) || 1))
                }
                className="odyssey-input text-xs font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                Vencimento fornecedor
              </label>
              <input
                type="date"
                value={supplierDueDate}
                onChange={(e) => setSupplierDueDate(e.target.value)}
                className="odyssey-input text-xs font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                Localizador (opcional)
              </label>
              <input
                type="text"
                value={locator}
                onChange={(e) => setLocator(e.target.value)}
                placeholder="Ex: XYZ123"
                className="odyssey-input text-xs font-mono uppercase"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                Cód. confirmação
              </label>
              <input
                type="text"
                value={confirmationCode}
                onChange={(e) => setConfirmationCode(e.target.value)}
                placeholder="Ex: 984512"
                className="odyssey-input text-xs font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-300 mb-1">
              Observações da venda
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="odyssey-textarea text-xs"
            />
          </div>
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 px-5 py-3.5 border-t border-white/10 bg-slate-950/60 shrink-0 pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))] sm:pb-3.5">
          <button
            type="button"
            onClick={onClose}
            className="odyssey-btn-outline w-full sm:w-auto h-10 sm:h-9 px-4 text-xs"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving || isBlockedQuote || (isDraftQuote && !draftConfirmed)}
            className="odyssey-btn-primary w-full sm:w-auto h-10 sm:h-9 px-5 text-xs disabled:opacity-50"
          >
            {saving ? 'Convertendo...' : 'Confirmar conversão em venda'}
          </button>
        </div>
      </form>
    </div>
  );
};
