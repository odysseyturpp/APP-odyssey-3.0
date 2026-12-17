import React, { useEffect, useMemo, useState } from 'react';
import { Building2, Check, Plus, Sparkles } from 'lucide-react';
import {
  Supplier,
  SupplierAppliedTermsSnapshot,
  SupplierServiceType,
} from '../../types/domain';
import {
  buildAppliedTermsSnapshot,
  formatCommissionSummary,
  hasAnyCommercialTerms,
  isSupplierSelectableByDefault,
  SUPPLIER_SERVICE_MAP,
  supplierOffersService,
} from '../../domain/supplierEngine';
import { defaultSupplierService } from '../../services/supplierService';
import { SupplierModal } from './SupplierModal';

interface SupplierSelectorFieldProps {
  label?: string;
  serviceFilter?: SupplierServiceType | 'todos';
  supplierId?: string;
  supplierName: string;
  appliedTerms?: SupplierAppliedTermsSnapshot;
  placeholder?: string;
  onChange: (payload: {
    supplierId?: string;
    supplierName: string;
    supplier?: Supplier | null;
    appliedTerms?: SupplierAppliedTermsSnapshot;
  }) => void;
}

export const SupplierSelectorField: React.FC<SupplierSelectorFieldProps> = ({
  label = 'Fornecedor',
  serviceFilter = 'todos',
  supplierId,
  supplierName,
  appliedTerms,
  placeholder = 'Selecione ou digite o nome do fornecedor...',
  onChange,
}) => {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [filterByService, setFilterByService] = useState(
    Boolean(serviceFilter && serviceFilter !== 'todos')
  );
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);

  const loadSuppliers = async () => {
    const all = await defaultSupplierService.listSuppliers();
    setSuppliers(all);
  };

  useEffect(() => {
    loadSuppliers();
  }, []);

  const selectedSupplier = useMemo(
    () => (supplierId ? suppliers.find((s) => s.id === supplierId) || null : null),
    [suppliers, supplierId]
  );

  const selectableSuppliers = useMemo(() => {
    const active = suppliers.filter(
      (s) => isSupplierSelectableByDefault(s) || s.id === supplierId
    );
    if (filterByService && serviceFilter && serviceFilter !== 'todos') {
      const matching = active.filter(
        (s) => supplierOffersService(s, serviceFilter) || s.id === supplierId
      );
      if (matching.length > 0) return matching;
    }
    return active;
  }, [suppliers, supplierId, filterByService, serviceFilter]);

  const handleSelectId = (nextId: string) => {
    if (!nextId) {
      onChange({
        supplierId: undefined,
        supplierName,
        supplier: null,
        appliedTerms: undefined,
      });
      return;
    }
    const sup = suppliers.find((s) => s.id === nextId) || null;
    if (!sup) return;
    onChange({
      supplierId: sup.id,
      supplierName: sup.tradeName,
      supplier: sup,
      appliedTerms: buildAppliedTermsSnapshot(sup),
    });
  };

  const handleApplyCurrentTerms = () => {
    if (!selectedSupplier) return;
    onChange({
      supplierId: selectedSupplier.id,
      supplierName: supplierName || selectedSupplier.tradeName,
      supplier: selectedSupplier,
      appliedTerms: buildAppliedTermsSnapshot(selectedSupplier),
    });
  };

  const previewTerms = appliedTerms || selectedSupplier?.commercialTerms;
  const serviceLabel =
    serviceFilter && serviceFilter !== 'todos'
      ? SUPPLIER_SERVICE_MAP[serviceFilter]?.shortLabel
      : null;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="block text-[11px] font-medium text-slate-300">
          {label}
        </label>
        <div className="flex items-center gap-2.5">
          {serviceLabel && (
            <button
              type="button"
              onClick={() => setFilterByService((v) => !v)}
              className="text-[11px] text-slate-400 hover:text-sky-300 transition-colors"
            >
              {filterByService
                ? `Mostrando ${serviceLabel} (ver todos)`
                : `Filtrar por ${serviceLabel}`}
            </button>
          )}
          <button
            type="button"
            onClick={() => setQuickCreateOpen(true)}
            className="text-[11px] font-medium text-sky-300 hover:text-sky-200 inline-flex items-center gap-1"
          >
            <Plus className="w-3 h-3" />
            Novo fornecedor
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <select
          value={supplierId || ''}
          onChange={(e) => handleSelectId(e.target.value)}
          className="odyssey-select text-xs"
          aria-label="Selecionar fornecedor centralizado"
        >
          <option value="">
            {selectableSuppliers.length > 0
              ? 'Selecionar fornecedor cadastrado...'
              : 'Nenhum fornecedor ativo cadastrado'}
          </option>
          {selectableSuppliers.map((s) => (
            <option key={s.id} value={s.id}>
              {s.tradeName}
              {!isSupplierSelectableByDefault(s) ? ` (${s.status})` : ''}
              {s.city ? ` · ${s.city}/${s.state}` : ''}
            </option>
          ))}
        </select>

        <input
          type="text"
          value={supplierName}
          onChange={(e) =>
            onChange({
              supplierId: undefined,
              supplierName: e.target.value,
              supplier: null,
              appliedTerms: undefined,
            })
          }
          placeholder={placeholder}
          className="odyssey-input text-xs"
        />
      </div>

      {selectedSupplier && (
        <div className="rounded-lg border border-sky-400/20 bg-sky-500/[0.06] px-3 py-2 text-[11px] space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-sky-200 font-medium">
              <Building2 className="w-3.5 h-3.5 text-sky-400" />
              {selectedSupplier.code} · {selectedSupplier.tradeName}
              {selectedSupplier.representativeName
                ? ` · Rep: ${selectedSupplier.representativeName}`
                : ''}
              {selectedSupplier.whatsapp ? ` · ${selectedSupplier.whatsapp}` : ''}
            </span>

            {hasAnyCommercialTerms(selectedSupplier.commercialTerms) && (
              <button
                type="button"
                onClick={handleApplyCurrentTerms}
                className="text-[11px] font-medium text-emerald-300 hover:text-emerald-200 inline-flex items-center gap-1"
              >
                {appliedTerms ? (
                  <>
                    <Check className="w-3 h-3" />
                    Condições aplicadas
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3 h-3" />
                    Aplicar condições comerciais
                  </>
                )}
              </button>
            )}
          </div>

          {previewTerms && hasAnyCommercialTerms(previewTerms) && (
            <div className="text-slate-300 flex flex-wrap gap-x-3 gap-y-0.5">
              {previewTerms.negotiationType && (
                <span>Negociação: {previewTerms.negotiationType}</span>
              )}
              <span>Comissão: {formatCommissionSummary(previewTerms)}</span>
              {previewTerms.paymentTerms && (
                <span>Pgto: {previewTerms.paymentTerms}</span>
              )}
              {previewTerms.paymentDeadline && (
                <span>Prazo: {previewTerms.paymentDeadline}</span>
              )}
            </div>
          )}
        </div>
      )}

      <SupplierModal
        open={quickCreateOpen}
        initialMode="quick"
        prefillTradeName={supplierName}
        prefillService={
          serviceFilter && serviceFilter !== 'todos' ? serviceFilter : undefined
        }
        onClose={() => setQuickCreateOpen(false)}
        onSelectExisting={(existing) => {
          setQuickCreateOpen(false);
          onChange({
            supplierId: existing.id,
            supplierName: existing.tradeName,
            supplier: existing,
            appliedTerms: buildAppliedTermsSnapshot(existing),
          });
        }}
        onSaved={async (saved) => {
          setQuickCreateOpen(false);
          await loadSuppliers();
          onChange({
            supplierId: saved.id,
            supplierName: saved.tradeName,
            supplier: saved,
            appliedTerms: buildAppliedTermsSnapshot(saved),
          });
        }}
      />
    </div>
  );
};
