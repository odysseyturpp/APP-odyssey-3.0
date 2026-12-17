import React, { useEffect, useState } from 'react';
import { ArrowRightCircle, Briefcase, UserCheck, X } from 'lucide-react';
import {
  AgencyOperation,
  AgencyOperationStatus,
  AgencyPaymentMethod,
  AgencySupplierAllocation,
  Client,
} from '../../types/domain';
import { generateId } from '../../domain/id';
import { TravelPackageOverview, defaultPackageService } from '../../services/packageService';
import { defaultClientService } from '../../services/clientService';
import { AGENCY_PAYMENT_METHOD_LABELS, AGENCY_STATUSES } from '../../domain/agencyEngine';
import { todayISO } from '../../domain/dates';
import { formatBRL } from '../../domain/money';
import { MoneyInput } from '../ui/MoneyInput';
import { useToast } from '../ui/Feedback';
import { SupplierSelectorField } from '../agency/SupplierSelectorField';

interface PackageSellModalProps {
  overview: TravelPackageOverview | null;
  onClose: () => void;
  onSold: (operation: AgencyOperation, openInAgency: boolean) => void;
  onDataChanged: () => void;
}

export const PackageSellModal: React.FC<PackageSellModalProps> = ({
  overview,
  onClose,
  onSold,
  onDataChanged,
}) => {
  const { showToast } = useToast();
  const [clients, setClients] = useState<Client[]>([]);
  const [clientId, setClientId] = useState<string>('');
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientCpf, setClientCpf] = useState('');

  const [travelStartDate, setTravelStartDate] = useState('');
  const [travelEndDate, setTravelEndDate] = useState('');
  const [travelersCount, setTravelersCount] = useState(2);

  const [salePriceCents, setSalePriceCents] = useState(0);
  const [supplierCostCents, setSupplierCostCents] = useState(0);
  const [supplierId, setSupplierId] = useState<string | undefined>(undefined);
  const [supplierName, setSupplierName] = useState('');
  const [supplierDueDate, setSupplierDueDate] = useState('');
  const [clientDueDate, setClientDueDate] = useState('');
  const [allocations, setAllocations] = useState<AgencySupplierAllocation[]>([]);
  const [assignedTo, setAssignedTo] = useState('');
  const [status, setStatus] = useState<AgencyOperationStatus>('venda_aprovada');
  const [notes, setNotes] = useState('');

  const [initialPaymentCents, setInitialPaymentCents] = useState(0);
  const [initialPaymentDate, setInitialPaymentDate] = useState(todayISO());
  const [initialPaymentMethod, setInitialPaymentMethod] =
    useState<AgencyPaymentMethod>('pix');

  const [openAfterSave, setOpenAfterSave] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!overview) return;
    setErrors({});
    const { pkg, pricing } = overview;
    setClientId('');
    setClientName('');
    setClientPhone('');
    setClientCpf('');
    setTravelStartDate(pkg.startDate || '');
    setTravelEndDate(pkg.endDate || '');
    setTravelersCount(pkg.travelersBaseCount || 1);
    setSalePriceCents(pricing.effectiveSalePriceCents);
    setSupplierCostCents(pricing.totalCostCents);

    const primarySupplierComp = pkg.components.find((c) => c.supplierId || c.supplierName);
    setSupplierId(primarySupplierComp?.supplierId);
    setSupplierName(primarySupplierComp?.supplierName || '');
    setSupplierDueDate('');
    setClientDueDate('');

    const distinctSuppliers = new Set(
      pkg.components
        .filter((c) => c.supplierId || c.supplierName.trim())
        .map((c) => c.supplierId || c.supplierName.trim().toLowerCase())
    );
    if (pkg.components.length > 1 || distinctSuppliers.size > 1) {
      const initialAllocs: AgencySupplierAllocation[] = pkg.components
        .filter((c) => c.totalCostCents > 0 || c.supplierId || c.supplierName.trim())
        .map((c) => ({
          id: generateId('agsupalloc'),
          componentId: c.id,
          title: c.title,
          supplierId: c.supplierId,
          supplierName: c.supplierName || primarySupplierComp?.supplierName || 'Fornecedor a definir',
          contractedCostCents: Math.max(0, Math.round(c.totalCostCents)),
          dueDate: '',
        }));
      const extraTotal = Math.max(
        0,
        Math.round((pkg.additionalCostsCents || 0) + (pkg.taxesFeesCents || 0))
      );
      if (extraTotal > 0) {
        initialAllocs.push({
          id: generateId('agsupalloc'),
          title: 'Taxas e custos operacionais do pacote',
          supplierId: primarySupplierComp?.supplierId,
          supplierName: primarySupplierComp?.supplierName || 'Custos operacionais / taxas',
          contractedCostCents: extraTotal,
          dueDate: '',
        });
      }
      setAllocations(initialAllocs);
    } else {
      setAllocations([]);
    }

    setAssignedTo('');
    setStatus('venda_aprovada');
    setNotes('');
    setInitialPaymentCents(0);
    setInitialPaymentDate(todayISO());
    setInitialPaymentMethod('pix');

    defaultClientService.listAll().then(setClients).catch(() => setClients([]));
  }, [overview]);

  if (!overview) return null;

  const { pkg } = overview;
  const saleStatusOptions = AGENCY_STATUSES.filter(
    (s) => s.stage === 'venda' && s.id !== 'cancelada'
  );

  const handlePickExistingClient = (selectedId: string) => {
    setClientId(selectedId);
    const found = clients.find((c) => c.id === selectedId);
    if (found) {
      setClientName(found.fullName);
      setClientPhone(found.whatsapp || found.phone || '');
      setClientCpf(found.cpf || '');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrors({});
    try {
      const res = await defaultPackageService.sellPackageToAgency({
        packageId: pkg.id,
        clientId: clientId || undefined,
        clientName,
        clientPhone,
        clientCpf,
        travelStartDate,
        travelEndDate,
        travelersCount,
        salePriceCents,
        supplierCostCents,
        supplierId,
        supplierName,
        supplierDueDate,
        clientDueDate: clientDueDate || undefined,
        supplierAllocations:
          allocations.length > 0
            ? allocations.map((a) => ({
                ...a,
                dueDate: a.dueDate || supplierDueDate || '',
              }))
            : undefined,
        assignedTo,
        status,
        notes,
        initialPaymentAmountCents: initialPaymentCents > 0 ? initialPaymentCents : undefined,
        initialPaymentDate,
        initialPaymentMethod,
      });

      if (res.errors || !res.operation) {
        setErrors(res.errors ?? { general: 'Não foi possível gerar a venda.' });
        return;
      }

      showToast(
        'success',
        'Venda gerada na Agência',
        `${res.operation.code} criada a partir do pacote ${pkg.code}.`
      );
      onDataChanged();
      onSold(res.operation, openAfterSave);
    } finally {
      setSubmitting(false);
    }
  };

  const estimatedProfit = salePriceCents - supplierCostCents;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-2.5 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Vender pacote na Agência"
    >
      <div
        className="glass-modal rounded-2xl w-full max-w-2xl max-h-[92dvh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/10 shrink-0">
          <div>
            <h2 className="font-display text-base font-semibold text-white flex items-center gap-2">
              <Briefcase className="w-4 h-4 text-emerald-400" />
              Gerar venda na Agência · {pkg.code}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 truncate">{pkg.title}</p>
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

          {/* Cliente */}
          <div className="rounded-xl border border-white/10 bg-white/[0.025] p-4 space-y-3">
            <h3 className="font-semibold text-sky-300 flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5" />
              1. Cliente comprador
            </h3>

            {clients.length > 0 && (
              <div>
                <label className="odyssey-label">Selecionar cliente já cadastrado (opcional)</label>
                <select
                  value={clientId}
                  onChange={(e) => handlePickExistingClient(e.target.value)}
                  className="odyssey-select"
                >
                  <option value="">Cadastrar novo ou digitar dados abaixo...</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.fullName} {c.whatsapp ? `· ${c.whatsapp}` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="odyssey-label">Nome completo do cliente *</label>
                <input
                  type="text"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="Nome completo"
                  className="odyssey-input"
                  required
                />
                {errors.clientName && (
                  <p className="text-[11px] text-red-300 mt-1">{errors.clientName}</p>
                )}
              </div>

              <div>
                <label className="odyssey-label">WhatsApp / Telefone</label>
                <input
                  type="text"
                  value={clientPhone}
                  onChange={(e) => setClientPhone(e.target.value)}
                  placeholder="(18) 99999-9999"
                  className="odyssey-input"
                />
              </div>

              <div>
                <label className="odyssey-label">CPF (opcional)</label>
                <input
                  type="text"
                  value={clientCpf}
                  onChange={(e) => setClientCpf(e.target.value)}
                  placeholder="000.000.000-00"
                  className="odyssey-input font-mono"
                />
                {errors.clientCpf && (
                  <p className="text-[11px] text-red-300 mt-1">{errors.clientCpf}</p>
                )}
              </div>
            </div>
          </div>

          {/* Valores negociados nesta venda */}
          <div className="rounded-xl border border-white/10 bg-white/[0.025] p-4 space-y-3">
            <h3 className="font-semibold text-sky-300">
              2. Condições e valores desta venda (snapshot preservado)
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="odyssey-label">Data de embarque</label>
                <input
                  type="date"
                  value={travelStartDate}
                  onChange={(e) => setTravelStartDate(e.target.value)}
                  className="odyssey-input font-mono"
                />
              </div>
              <div>
                <label className="odyssey-label">Data de retorno</label>
                <input
                  type="date"
                  value={travelEndDate}
                  onChange={(e) => setTravelEndDate(e.target.value)}
                  className="odyssey-input font-mono"
                />
              </div>
              <div>
                <label className="odyssey-label">Viajantes</label>
                <input
                  type="number"
                  min={1}
                  value={travelersCount}
                  onChange={(e) =>
                    setTravelersCount(Math.max(1, Number(e.target.value) || 1))
                  }
                  className="odyssey-input font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="odyssey-label">Valor negociado da venda *</label>
                <MoneyInput
                  valueCents={salePriceCents}
                  onChangeCents={setSalePriceCents}
                />
                {errors.salePriceCents && (
                  <p className="text-[11px] text-red-300 mt-1">{errors.salePriceCents}</p>
                )}
              </div>

              <div>
                <label className="odyssey-label">Custo total com fornecedor</label>
                <MoneyInput
                  valueCents={supplierCostCents}
                  onChangeCents={setSupplierCostCents}
                />
              </div>

              <div>
                <label className="odyssey-label">Situação inicial na Agência</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as AgencyOperationStatus)}
                  className="odyssey-select"
                >
                  {saleStatusOptions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="odyssey-label">Vencimento do cliente (opcional)</label>
                <input
                  type="date"
                  value={clientDueDate}
                  onChange={(e) => setClientDueDate(e.target.value)}
                  className="odyssey-input font-mono"
                />
                {errors.clientDueDate && (
                  <p className="text-[11px] text-red-300 mt-1">{errors.clientDueDate}</p>
                )}
              </div>

              <div>
                <label className="odyssey-label">Vencimento ao fornecedor</label>
                <input
                  type="date"
                  value={supplierDueDate}
                  onChange={(e) => setSupplierDueDate(e.target.value)}
                  className="odyssey-input font-mono"
                />
              </div>
            </div>

            <SupplierSelectorField
              label="Fornecedor principal da venda"
              supplierId={supplierId}
              supplierName={supplierName}
              onChange={({ supplierId: supId, supplierName: supName }) => {
                setSupplierId(supId);
                setSupplierName(supName);
              }}
            />

            {allocations.length > 0 && (
              <div className="rounded-xl border border-white/10 bg-slate-950/40 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-sky-300">
                    Rateio multi-fornecedor por componente ({allocations.length})
                  </span>
                  <span className="text-[10.5px] text-slate-400">
                    Personalize vencimentos individuais abaixo se necessário
                  </span>
                </div>
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {allocations.map((alloc) => (
                    <div
                      key={alloc.id}
                      className="grid grid-cols-1 sm:grid-cols-[1fr_auto_auto] gap-2 items-center rounded-lg border border-white/5 bg-white/[0.02] px-2.5 py-1.5"
                    >
                      <div className="min-w-0">
                        <div className="text-[11px] font-medium text-white truncate">
                          {alloc.title}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {alloc.supplierName} ·{' '}
                          <span className="font-mono text-slate-200">
                            {formatBRL(alloc.contractedCostCents)}
                          </span>
                        </div>
                      </div>
                      <input
                        type="date"
                        value={alloc.dueDate || ''}
                        onChange={(e) =>
                          setAllocations((prev) =>
                            prev.map((a) =>
                              a.id === alloc.id ? { ...a, dueDate: e.target.value } : a
                            )
                          )
                        }
                        aria-label={`Vencimento de ${alloc.title}`}
                        className="odyssey-input text-[11px] font-mono h-8 py-0 px-2 w-full sm:w-36"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="rounded-lg bg-slate-950/50 border border-white/10 px-3 py-2 flex items-center justify-between">
              <span className="text-slate-400">Lucro estimado desta venda:</span>
              <strong
                className={`font-mono tabular-nums ${
                  estimatedProfit >= 0 ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                {formatBRL(estimatedProfit)}
              </strong>
            </div>
          </div>

          {/* Entrada / Sinal opcional */}
          <div className="rounded-xl border border-emerald-400/20 bg-emerald-500/[0.04] p-4 space-y-3">
            <h3 className="font-semibold text-emerald-300">
              3. Entrada / pagamento inicial do cliente (opcional)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="odyssey-label">Valor recebido agora</label>
                <MoneyInput
                  valueCents={initialPaymentCents}
                  onChangeCents={setInitialPaymentCents}
                />
                {errors.initialPaymentAmountCents && (
                  <p className="text-[11px] text-red-300 mt-1">
                    {errors.initialPaymentAmountCents}
                  </p>
                )}
              </div>
              <div>
                <label className="odyssey-label">Data</label>
                <input
                  type="date"
                  value={initialPaymentDate}
                  onChange={(e) => setInitialPaymentDate(e.target.value)}
                  className="odyssey-input font-mono"
                />
              </div>
              <div>
                <label className="odyssey-label">Forma</label>
                <select
                  value={initialPaymentMethod}
                  onChange={(e) =>
                    setInitialPaymentMethod(e.target.value as AgencyPaymentMethod)
                  }
                  className="odyssey-select"
                >
                  {Object.entries(AGENCY_PAYMENT_METHOD_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="odyssey-label">Vendedor / Responsável</label>
              <input
                type="text"
                value={assignedTo}
                onChange={(e) => setAssignedTo(e.target.value)}
                placeholder="Nome do consultor"
                className="odyssey-input"
              />
            </div>
            <div>
              <label className="odyssey-label">Observações da venda</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Detalhes específicos combinados com o cliente"
                className="odyssey-input"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={openAfterSave}
              onChange={(e) => setOpenAfterSave(e.target.checked)}
              className="rounded border-white/20 bg-slate-900 text-sky-500"
            />
            Abrir a venda diretamente no módulo Agência após concluir
          </label>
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
            disabled={submitting}
            className="odyssey-btn-primary h-10 px-4 text-xs"
          >
            <ArrowRightCircle className="w-4 h-4" />
            {submitting ? 'Gerando venda...' : 'Confirmar venda na Agência'}
          </button>
        </div>
      </div>
    </div>
  );
};
