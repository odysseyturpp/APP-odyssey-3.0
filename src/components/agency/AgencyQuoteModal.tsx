import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRightCircle,
  Calculator,
  Check,
  FileSpreadsheet,
  Search,
  X,
} from 'lucide-react';
import {
  AgencyInquiry,
  AgencyProductDetails,
  AgencyProductType,
  AgencyQuote,
  AgencyQuoteStatus,
  SupplierAppliedTermsSnapshot,
} from '../../types/domain';
import {
  AGENCY_PRODUCT_MAP,
  AGENCY_PRODUCTS,
  AGENCY_QUOTE_STATUSES,
} from '../../domain/agencyEngine';
import { formatDateBR, todayISO } from '../../domain/dates';
import { formatBRL } from '../../domain/money';
import { formatCPF, normalizeCPF } from '../../domain/rules';
import {
  defaultAgencyService,
  UnifiedClientDirectoryEntry,
} from '../../services/agencyService';
import { MoneyInput } from '../ui/MoneyInput';
import { useToast } from '../ui/Feedback';
import { SupplierSelectorField } from './SupplierSelectorField';

interface AgencyQuoteModalProps {
  open: boolean;
  editingQuote?: AgencyQuote | null;
  fromInquiry?: AgencyInquiry | null;
  prefillClient?: {
    clientId?: string;
    fullName: string;
    phone?: string;
    cpf?: string;
  } | null;
  onClose: () => void;
  onSaved: (quote: AgencyQuote) => void;
  onConvertToSale?: (quote: AgencyQuote) => void;
}

export const AgencyQuoteModal: React.FC<AgencyQuoteModalProps> = ({
  open,
  editingQuote,
  fromInquiry,
  prefillClient,
  onClose,
  onSaved,
  onConvertToSale,
}) => {
  const { showToast } = useToast();

  const [clients, setClients] = useState<UnifiedClientDirectoryEntry[]>([]);
  const [knownDestinations, setKnownDestinations] = useState<string[]>([]);
  const [knownAssignees, setKnownAssignees] = useState<string[]>([]);

  const [clientSearch, setClientSearch] = useState('');
  const [clientId, setClientId] = useState<string | undefined>(undefined);
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientCpf, setClientCpf] = useState('');

  const [productType, setProductType] = useState<AgencyProductType>('pacote');
  const [status, setStatus] = useState<AgencyQuoteStatus>('em_elaboracao');
  const [description, setDescription] = useState('');
  const [destination, setDestination] = useState('');
  const [travelStartDate, setTravelStartDate] = useState('');
  const [travelEndDate, setTravelEndDate] = useState('');
  const [travelersCount, setTravelersCount] = useState(1);
  const [supplierId, setSupplierId] = useState<string | undefined>(undefined);
  const [supplierName, setSupplierName] = useState('');
  const [appliedCommercialTerms, setAppliedCommercialTerms] = useState<
    SupplierAppliedTermsSnapshot | undefined
  >(undefined);
  const [assignedTo, setAssignedTo] = useState('');
  const [validUntil, setValidUntil] = useState('');

  const [estimatedCostCents, setEstimatedCostCents] = useState(0);
  const [proposedPriceCents, setProposedPriceCents] = useState(0);
  const [productDetails, setProductDetails] = useState<AgencyProductDetails>({});
  const [showProductDetails, setShowProductDetails] = useState(false);
  const [notes, setNotes] = useState('');

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    Promise.all([
      defaultAgencyService.listUnifiedClients(),
      defaultAgencyService.listKnownDestinations(),
      defaultAgencyService.listKnownAssignees(),
    ]).then(([cList, destList, aList]) => {
      setClients(cList);
      setKnownDestinations(destList);
      setKnownAssignees(aList);
    });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setSaving(false);
    setClientSearch('');

    if (editingQuote) {
      setClientId(editingQuote.clientId);
      setClientName(editingQuote.clientName);
      setClientPhone(editingQuote.clientPhone);
      setClientCpf(editingQuote.clientCpf || '');
      setProductType(editingQuote.productType);
      setStatus(editingQuote.status);
      setDescription(editingQuote.description);
      setDestination(editingQuote.destination);
      setTravelStartDate(editingQuote.travelStartDate);
      setTravelEndDate(editingQuote.travelEndDate);
      setTravelersCount(editingQuote.travelersCount || 1);
      setSupplierId(editingQuote.supplierId);
      setSupplierName(editingQuote.supplierName);
      setAppliedCommercialTerms(editingQuote.appliedCommercialTerms);
      setAssignedTo(editingQuote.assignedTo);
      setValidUntil(editingQuote.validUntil);
      setEstimatedCostCents(editingQuote.estimatedCostCents);
      setProposedPriceCents(editingQuote.proposedPriceCents);
      setProductDetails(editingQuote.productDetails || {});
      setShowProductDetails(
        Object.values(editingQuote.productDetails || {}).some(
          (v) => v !== undefined && v !== '' && v !== false
        )
      );
      setNotes(editingQuote.notes);
    } else if (fromInquiry) {
      setClientId(fromInquiry.clientId);
      setClientName(fromInquiry.clientName);
      setClientPhone(fromInquiry.clientPhone);
      setClientCpf(fromInquiry.clientCpf || '');
      setProductType(fromInquiry.productType);
      setStatus('em_elaboracao');
      setDescription(fromInquiry.description);
      setDestination(fromInquiry.destination);
      setTravelStartDate(fromInquiry.desiredTravelDate);
      setTravelEndDate('');
      setTravelersCount(fromInquiry.travelersCount || 1);
      setSupplierId(undefined);
      setSupplierName('');
      setAppliedCommercialTerms(undefined);
      setAssignedTo(fromInquiry.assignedTo);
      setValidUntil('');
      setEstimatedCostCents(0);
      setProposedPriceCents(0);
      setProductDetails({});
      setShowProductDetails(false);
      setNotes('');
    } else {
      setClientId(prefillClient?.clientId);
      setClientName(prefillClient?.fullName || '');
      setClientPhone(prefillClient?.phone || '');
      setClientCpf(prefillClient?.cpf || '');
      setProductType('aereo');
      setStatus('em_elaboracao');
      setDescription('');
      setDestination('');
      setTravelStartDate('');
      setTravelEndDate('');
      setTravelersCount(1);
      setSupplierId(undefined);
      setSupplierName('');
      setAppliedCommercialTerms(undefined);
      setAssignedTo('');
      setValidUntil('');
      setEstimatedCostCents(0);
      setProposedPriceCents(0);
      setProductDetails({});
      setShowProductDetails(false);
      setNotes('');
    }
  }, [open, editingQuote, fromInquiry, prefillClient]);

  const productMeta = AGENCY_PRODUCT_MAP[productType];

  const matchingClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    const qDigits = normalizeCPF(clientSearch);
    if (!q) return clients.slice(0, 4);
    return clients
      .filter((c) => {
        if (c.fullName.toLowerCase().includes(q)) return true;
        if (c.email.toLowerCase().includes(q)) return true;
        if (qDigits && c.cpf.includes(qDigits)) return true;
        if (qDigits && normalizeCPF(c.whatsapp).includes(qDigits)) return true;
        return false;
      })
      .slice(0, 6);
  }, [clients, clientSearch]);

  if (!open) return null;

  const profitCents = proposedPriceCents - estimatedCostCents;
  const marginPercent =
    proposedPriceCents > 0
      ? Number(((profitCents / proposedPriceCents) * 100).toFixed(1))
      : 0;

  const updateDetail = <K extends keyof AgencyProductDetails>(
    key: K,
    value: AgencyProductDetails[K]
  ) => {
    setProductDetails((prev) => ({ ...prev, [key]: value }));
  };

  const handleSelectClient = (entry: UnifiedClientDirectoryEntry) => {
    setClientId(entry.clientId);
    setClientName(entry.fullName);
    setClientPhone(entry.whatsapp || entry.phone || '');
    setClientCpf(entry.cpf || '');
    setClientSearch('');
  };

  const handleSubmit = async (e: React.FormEvent, triggerConvert = false) => {
    e.preventDefault();
    setSaving(true);
    setErrors({});

    const res = await defaultAgencyService.saveQuote({
      id: editingQuote?.id,
      inquiryId: editingQuote?.inquiryId ?? fromInquiry?.id,
      clientId,
      clientName,
      clientPhone,
      clientCpf,
      productType,
      destination,
      travelStartDate,
      travelEndDate: productMeta.usesReturnDate ? travelEndDate : '',
      travelersCount,
      supplierId,
      supplierName,
      appliedCommercialTerms,
      assignedTo,
      description,
      estimatedCostCents,
      proposedPriceCents,
      validUntil,
      productDetails,
      status,
      notes,
    });

    setSaving(false);

    if (res.errors) {
      setErrors(res.errors);
      return;
    }

    if (res.quote) {
      showToast(
        'success',
        editingQuote ? 'Cotação atualizada' : 'Cotação salva na Agência',
        `${res.quote.code} · ${res.quote.clientName}`
      );
      onSaved(res.quote);
      if (triggerConvert && onConvertToSale) {
        onConvertToSale(res.quote);
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={editingQuote ? 'Editar cotação' : 'Nova cotação / proposta'}
    >
      <form
        onSubmit={(e) => handleSubmit(e, false)}
        className="glass-modal rounded-t-2xl sm:rounded-2xl max-w-3xl w-full max-h-[94dvh] sm:max-h-[90dvh] flex flex-col overflow-hidden"
      >
        <div className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-4 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-400 shrink-0">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-semibold text-white truncate">
                {editingQuote
                  ? `Cotação ${editingQuote.code} — ${editingQuote.clientName}`
                  : fromInquiry
                    ? `Nova cotação do atendimento ${fromInquiry.code}`
                    : 'Nova cotação / proposta — Agência'}
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                Compare fornecedor, custo e preço proposto sem afetar o faturamento confirmado até a conversão em venda.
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

        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5 space-y-4">
          {errors.general && (
            <div className="rounded-lg bg-red-500/15 border border-red-400/30 text-red-200 text-xs px-3 py-2">
              {errors.general}
            </div>
          )}

          {(status === 'expirada' || (Boolean(validUntil) && validUntil < todayISO())) && (
            <div className="rounded-lg bg-amber-500/15 border border-amber-400/30 text-amber-200 text-xs px-3 py-2">
              Atenção: esta cotação está com validade vencida ou expirada. Atualize a data de validade e o status antes de converter em venda, ou duplique a proposta na lista de cotações.
            </div>
          )}

          <fieldset className="fieldset-card space-y-3">
            <legend>1. Cliente</legend>

            {!editingQuote && !fromInquiry && clients.length > 0 && (
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={clientSearch}
                    onChange={(e) => setClientSearch(e.target.value)}
                    placeholder="Buscar cliente cadastrado..."
                    className="odyssey-input pl-9 text-xs"
                  />
                </div>
                {(clientSearch.trim() || !clientName) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-28 overflow-y-auto">
                    {matchingClients.map((entry) => (
                      <button
                        key={entry.key}
                        type="button"
                        onClick={() => handleSelectClient(entry)}
                        className="text-left px-2.5 py-1.5 rounded-lg border border-white/10 bg-white/[0.03] hover:bg-white/[0.07] text-xs flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-white truncate">
                            {entry.fullName}
                          </div>
                          <div className="text-[10.5px] text-slate-400 font-mono truncate">
                            {entry.whatsapp || (entry.cpf ? formatCPF(entry.cpf) : 'Sem contato')}
                          </div>
                        </div>
                        {clientId && entry.clientId === clientId && (
                          <Check className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Nome do cliente
                </label>
                <input
                  type="text"
                  value={clientName}
                  onChange={(e) => {
                    setClientName(e.target.value);
                    if (clientId) setClientId(undefined);
                  }}
                  placeholder="Cliente"
                  className="odyssey-input text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  WhatsApp / Telefone
                </label>
                <input
                  type="text"
                  value={clientPhone}
                  onChange={(e) => setClientPhone(e.target.value)}
                  placeholder="(18) 99999-0000"
                  className="odyssey-input text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  CPF (opcional)
                </label>
                <input
                  type="text"
                  value={clientCpf}
                  onChange={(e) => setClientCpf(e.target.value)}
                  placeholder="000.000.000-00"
                  className="odyssey-input text-xs font-mono"
                />
                {errors.clientCpf && (
                  <p className="text-[11px] text-red-400 mt-1">{errors.clientCpf}</p>
                )}
              </div>
            </div>
          </fieldset>

          <fieldset className="fieldset-card space-y-3">
            <legend>2. Produto, datas e fornecedor cotado</legend>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Produto
                </label>
                <select
                  value={productType}
                  onChange={(e) => setProductType(e.target.value as AgencyProductType)}
                  className="odyssey-select text-xs"
                >
                  {AGENCY_PRODUCTS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Status da cotação
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as AgencyQuoteStatus)}
                  className="odyssey-select text-xs"
                >
                  {AGENCY_QUOTE_STATUSES.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Responsável
                </label>
                <input
                  type="text"
                  list="quote-known-assignees"
                  value={assignedTo}
                  onChange={(e) => setAssignedTo(e.target.value)}
                  placeholder="Consultor"
                  className="odyssey-input text-xs"
                />
                <datalist id="quote-known-assignees">
                  {knownAssignees.map((a) => (
                    <option key={a} value={a} />
                  ))}
                </datalist>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Descrição da proposta
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ex: Aéreo + 7 noites Resort Costão do Santinho"
                  className="odyssey-input text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Destino / Rota
                </label>
                <input
                  type="text"
                  list="quote-known-destinations"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  placeholder="Florianópolis, Orlando..."
                  className="odyssey-input text-xs"
                />
                <datalist id="quote-known-destinations">
                  {knownDestinations.map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  {productMeta.dateLabel}
                </label>
                <input
                  type="date"
                  value={travelStartDate}
                  onChange={(e) => setTravelStartDate(e.target.value)}
                  className="odyssey-input text-xs font-mono"
                />
                {errors.travelStartDate && (
                  <p className="text-[11px] text-red-400 mt-1">{errors.travelStartDate}</p>
                )}
              </div>
              {productMeta.usesReturnDate && (
                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    {productMeta.endDateLabel || 'Data final'}
                  </label>
                  <input
                    type="date"
                    value={travelEndDate}
                    onChange={(e) => setTravelEndDate(e.target.value)}
                    className="odyssey-input text-xs font-mono"
                  />
                  {errors.travelEndDate && (
                    <p className="text-[11px] text-red-400 mt-1">{errors.travelEndDate}</p>
                  )}
                </div>
              )}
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

            <SupplierSelectorField
              label="Fornecedor cotado"
              serviceFilter={productType}
              supplierId={supplierId}
              supplierName={supplierName}
              appliedTerms={appliedCommercialTerms}
              placeholder="CVC, Orinter, LATAM..."
              onChange={(next) => {
                setSupplierId(next.supplierId);
                setSupplierName(next.supplierName);
                setAppliedCommercialTerms(next.appliedTerms);
              }}
            />

            <button
              type="button"
              onClick={() => setShowProductDetails((v) => !v)}
              className="text-xs font-medium text-sky-300 hover:text-sky-200 transition-colors"
            >
              {showProductDetails
                ? `− Ocultar detalhes de ${productMeta.shortLabel}`
                : `+ Detalhar especificações de ${productMeta.shortLabel} (opcional)`}
            </button>

            {showProductDetails && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-white/10">
                {productType === 'aereo' && (
                  <>
                    <input
                      type="text"
                      value={productDetails.originCityOrAirport || ''}
                      onChange={(e) => updateDetail('originCityOrAirport', e.target.value)}
                      placeholder="Origem (GRU / PPB)"
                      className="odyssey-input text-xs"
                    />
                    <input
                      type="text"
                      value={productDetails.airline || ''}
                      onChange={(e) => updateDetail('airline', e.target.value)}
                      placeholder="Companhia aérea"
                      className="odyssey-input text-xs"
                    />
                    <input
                      type="text"
                      value={productDetails.cabinOrBaggage || ''}
                      onChange={(e) => updateDetail('cabinOrBaggage', e.target.value)}
                      placeholder="Bagagem / Tarifa"
                      className="odyssey-input text-xs"
                    />
                  </>
                )}
                {productType === 'hospedagem' && (
                  <>
                    <input
                      type="text"
                      value={productDetails.hotelName || ''}
                      onChange={(e) => updateDetail('hotelName', e.target.value)}
                      placeholder="Hotel / Resort"
                      className="odyssey-input text-xs"
                    />
                    <input
                      type="text"
                      value={productDetails.roomType || ''}
                      onChange={(e) => updateDetail('roomType', e.target.value)}
                      placeholder="Categoria do quarto"
                      className="odyssey-input text-xs"
                    />
                    <select
                      value={productDetails.boardBasis || ''}
                      onChange={(e) =>
                        updateDetail(
                          'boardBasis',
                          (e.target.value || undefined) as AgencyProductDetails['boardBasis']
                        )
                      }
                      className="odyssey-select text-xs"
                    >
                      <option value="">Regime...</option>
                      <option value="sem_cafe">Somente hospedagem</option>
                      <option value="cafe_manha">Café da manhã</option>
                      <option value="meia_pensao">Meia pensão</option>
                      <option value="pensao_completa">Pensão completa</option>
                      <option value="all_inclusive">All Inclusive</option>
                    </select>
                  </>
                )}
                {productType !== 'aereo' && productType !== 'hospedagem' && (
                  <input
                    type="text"
                    value={productDetails.serviceScope || productDetails.parkOrAttraction || productDetails.insurerOrPlan || productDetails.cruiseLineOrShip || ''}
                    onChange={(e) => updateDetail('serviceScope', e.target.value)}
                    placeholder={`Especificação do ${productMeta.shortLabel.toLowerCase()}...`}
                    className="odyssey-input text-xs sm:col-span-3"
                  />
                )}
              </div>
            )}
          </fieldset>

          <fieldset className="fieldset-card space-y-3">
            <legend>3. Valores propostos e validade</legend>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Valor proposto ao cliente
                </label>
                <MoneyInput
                  valueCents={proposedPriceCents}
                  onChangeCents={setProposedPriceCents}
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Custo estimado (fornecedor)
                </label>
                <MoneyInput
                  valueCents={estimatedCostCents}
                  onChangeCents={setEstimatedCostCents}
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Validade da cotação
                </label>
                <input
                  type="date"
                  value={validUntil}
                  onChange={(e) => setValidUntil(e.target.value)}
                  className="odyssey-input text-xs font-mono"
                />
                {errors.validUntil && (
                  <p className="text-[11px] text-red-400 mt-1">{errors.validUntil}</p>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg bg-white/[0.04] border border-white/10 px-3 py-2 text-xs">
              <span className="flex items-center gap-1.5 text-slate-300">
                <Calculator className="w-3.5 h-3.5 text-sky-400" />
                Lucro estimado da proposta
              </span>
              <span
                className={`font-mono font-semibold tabular-nums ${
                  profitCents >= 0 ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                {formatBRL(profitCents)} ({marginPercent}%)
              </span>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                Observações / condições da proposta
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Parcelamento, regras de cancelamento, franquia de bagagem..."
                className="odyssey-textarea text-xs"
              />
            </div>
          </fieldset>

          {editingQuote && editingQuote.history.length > 0 && (
            <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3 space-y-1.5 max-h-36 overflow-y-auto">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Histórico de revisões ({editingQuote.history.length})
              </div>
              {editingQuote.history.map((h) => (
                <div
                  key={h.id}
                  className="flex items-start justify-between gap-2 text-[11px] border-b border-white/[0.05] pb-1 last:border-b-0"
                >
                  <div className="min-w-0">
                    <span className="text-slate-200 font-medium">{h.title}</span>
                    {h.details && <span className="text-slate-400"> · {h.details}</span>}
                  </div>
                  <span className="font-mono text-slate-400 shrink-0">
                    {formatDateBR(h.timestamp.slice(0, 10))}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 px-4 py-3.5 sm:px-6 border-t border-white/10 bg-slate-950/60 shrink-0 pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))] sm:pb-3.5">
          {onConvertToSale &&
          (!editingQuote ||
            (!editingQuote.convertedOperationId &&
              editingQuote.status !== 'recusada' &&
              editingQuote.status !== 'expirada')) ? (
            <button
              type="button"
              disabled={saving}
              onClick={(e) => handleSubmit(e, true)}
              className="odyssey-btn-outline w-full sm:w-auto h-10 sm:h-9 px-3.5 text-xs text-emerald-300"
            >
              <ArrowRightCircle className="w-3.5 h-3.5" />
              Salvar e converter em venda
            </button>
          ) : (
            <span />
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="odyssey-btn-outline w-full sm:w-auto h-10 sm:h-9 px-4 text-xs"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="odyssey-btn-primary w-full sm:w-auto h-10 sm:h-9 px-5 text-xs"
            >
              {saving
                ? 'Salvando...'
                : editingQuote
                  ? 'Salvar revisão'
                  : 'Salvar cotação'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
