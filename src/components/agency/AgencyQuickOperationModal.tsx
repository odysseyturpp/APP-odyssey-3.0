import React, { useEffect, useMemo, useState } from 'react';
import {
  Calculator,
  Check,
  Plane,
  Search,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  AgencyOperation,
  AgencyOperationStatus,
  AgencyProductDetails,
  AgencyProductType,
  SupplierAppliedTermsSnapshot,
} from '../../types/domain';
import {
  AGENCY_PRODUCT_MAP,
  AGENCY_PRODUCTS,
  AGENCY_STATUSES,
  isAgencySaleStatus,
} from '../../domain/agencyEngine';
import { formatBRL } from '../../domain/money';
import { formatCPF, normalizeCPF } from '../../domain/rules';
import {
  defaultAgencyService,
  UnifiedClientDirectoryEntry,
} from '../../services/agencyService';
import { MoneyInput } from '../ui/MoneyInput';
import { useToast } from '../ui/Feedback';
import { SupplierSelectorField } from './SupplierSelectorField';

interface AgencyQuickOperationModalProps {
  open: boolean;
  editingOperation?: AgencyOperation | null;
  defaultAsSale?: boolean;
  onClose: () => void;
  onSaved: (operation: AgencyOperation) => void;
}

export const AgencyQuickOperationModal: React.FC<AgencyQuickOperationModalProps> = ({
  open,
  editingOperation,
  defaultAsSale = true,
  onClose,
  onSaved,
}) => {
  const { showToast } = useToast();

  const [clients, setClients] = useState<UnifiedClientDirectoryEntry[]>([]);
  const [knownDestinations, setKnownDestinations] = useState<string[]>([]);

  const [clientSearch, setClientSearch] = useState('');
  const [selectedClientId, setSelectedClientId] = useState<string | undefined>(undefined);
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientCpf, setClientCpf] = useState('');
  const [showNewClientInline, setShowNewClientInline] = useState(false);

  const [productType, setProductType] = useState<AgencyProductType>('aereo');
  const [description, setDescription] = useState('');
  const [destination, setDestination] = useState('');
  const [travelStartDate, setTravelStartDate] = useState('');
  const [travelEndDate, setTravelEndDate] = useState('');
  const [supplierId, setSupplierId] = useState<string | undefined>(undefined);
  const [supplierName, setSupplierName] = useState('');
  const [appliedCommercialTerms, setAppliedCommercialTerms] = useState<
    SupplierAppliedTermsSnapshot | undefined
  >(undefined);
  const [supplierDueDate, setSupplierDueDate] = useState('');
  const [clientDueDate, setClientDueDate] = useState('');
  const [assignedTo, setAssignedTo] = useState('');
  const [travelersCount, setTravelersCount] = useState(1);
  const [status, setStatus] = useState<AgencyOperationStatus>('venda_aprovada');
  const [registerAsSale, setRegisterAsSale] = useState(true);

  const [salePriceCents, setSalePriceCents] = useState(0);
  const [supplierCostCents, setSupplierCostCents] = useState(0);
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
    ]).then(([cList, destList]) => {
      setClients(cList);
      setKnownDestinations(destList);
    });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setSaving(false);

    if (editingOperation) {
      setSelectedClientId(editingOperation.clientId);
      setClientName(editingOperation.clientName);
      setClientPhone(editingOperation.clientPhone);
      setClientCpf(editingOperation.clientCpf);
      setClientSearch('');
      setShowNewClientInline(false);

      setProductType(editingOperation.productType);
      setDescription(editingOperation.description);
      setDestination(editingOperation.destination);
      setTravelStartDate(editingOperation.travelStartDate);
      setTravelEndDate(editingOperation.travelEndDate);
      setSupplierId(
        editingOperation.supplierId || editingOperation.booking.supplierId
      );
      setSupplierName(
        editingOperation.supplierName || editingOperation.booking.supplierName
      );
      setAppliedCommercialTerms(editingOperation.appliedCommercialTerms);
      setSupplierDueDate(editingOperation.supplierDueDate);
      setClientDueDate(editingOperation.clientDueDate || '');
      setAssignedTo(editingOperation.assignedTo || '');
      setTravelersCount(editingOperation.travelersCount || 1);
      setStatus(editingOperation.status);
      setRegisterAsSale(editingOperation.isSale);

      setSalePriceCents(
        editingOperation.isSale
          ? editingOperation.salePriceCents
          : editingOperation.quotedSalePriceCents
      );
      setSupplierCostCents(
        editingOperation.isSale
          ? editingOperation.supplierCostCents
          : editingOperation.quotedSupplierCostCents
      );
      setProductDetails(editingOperation.productDetails || {});
      setShowProductDetails(
        Object.values(editingOperation.productDetails || {}).some(
          (v) => v !== undefined && v !== '' && v !== false
        )
      );
      setNotes(editingOperation.notes);
    } else {
      setSelectedClientId(undefined);
      setClientName('');
      setClientPhone('');
      setClientCpf('');
      setClientSearch('');
      setShowNewClientInline(false);

      setProductType('aereo');
      setDescription('');
      setDestination('');
      setTravelStartDate('');
      setTravelEndDate('');
      setSupplierId(undefined);
      setSupplierName('');
      setAppliedCommercialTerms(undefined);
      setSupplierDueDate('');
      setClientDueDate('');
      setAssignedTo('');
      setTravelersCount(1);
      setStatus(defaultAsSale ? 'venda_aprovada' : 'em_cotacao');
      setRegisterAsSale(defaultAsSale);

      setSalePriceCents(0);
      setSupplierCostCents(0);
      setProductDetails({});
      setShowProductDetails(false);
      setNotes('');
    }
  }, [open, editingOperation, defaultAsSale]);

  const productMeta = AGENCY_PRODUCT_MAP[productType];

  const matchingClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    const qDigits = normalizeCPF(clientSearch);
    if (!q) return clients.slice(0, 6);
    return clients
      .filter((c) => {
        if (c.fullName.toLowerCase().includes(q)) return true;
        if (c.email.toLowerCase().includes(q)) return true;
        if (qDigits && c.cpf.includes(qDigits)) return true;
        if (qDigits && normalizeCPF(c.whatsapp).includes(qDigits)) return true;
        return false;
      })
      .slice(0, 8);
  }, [clients, clientSearch]);

  const estimatedProfitCents = salePriceCents - supplierCostCents;
  const marginPercent =
    salePriceCents > 0
      ? Number(((estimatedProfitCents / salePriceCents) * 100).toFixed(1))
      : 0;

  if (!open) return null;

  const handleSelectUnifiedClient = (entry: UnifiedClientDirectoryEntry) => {
    setSelectedClientId(entry.clientId);
    setClientName(entry.fullName);
    setClientPhone(entry.whatsapp || entry.phone || '');
    setClientCpf(entry.cpf || '');
    setClientSearch('');
    setShowNewClientInline(false);
  };

  const handleStatusChange = (next: AgencyOperationStatus) => {
    setStatus(next);
    if (isAgencySaleStatus(next)) {
      setRegisterAsSale(true);
    }
  };

  const updateDetail = <K extends keyof AgencyProductDetails>(
    key: K,
    value: AgencyProductDetails[K]
  ) => {
    setProductDetails((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrors({});

    const res = await defaultAgencyService.saveOperation({
      id: editingOperation?.id,
      clientId: selectedClientId,
      clientName,
      clientPhone,
      clientCpf,
      productType,
      description,
      destination,
      travelStartDate,
      travelEndDate: productMeta.usesReturnDate ? travelEndDate : '',
      travelersCount,
      supplierId,
      supplierName,
      appliedCommercialTerms,
      assignedTo,
      supplierDueDate,
      clientDueDate: clientDueDate || undefined,
      status,
      isSale: registerAsSale || isAgencySaleStatus(status),
      salePriceCents,
      supplierCostCents,
      productDetails,
      notes,
    });

    setSaving(false);

    if (res.errors) {
      setErrors(res.errors);
      return;
    }

    if (res.operation) {
      showToast(
        'success',
        editingOperation
          ? 'Operação atualizada'
          : res.operation.isSale
            ? 'Venda registrada na Agência'
            : 'Cotação salva na Agência',
        `${res.operation.code} · ${res.operation.clientName}`
      );
      onSaved(res.operation);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={editingOperation ? 'Editar operação da Agência' : 'Nova operação da Agência'}
    >
      <form
        onSubmit={handleSubmit}
        className="glass-modal rounded-t-2xl sm:rounded-2xl max-w-3xl w-full max-h-[94dvh] sm:max-h-[90dvh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-4 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-400 shrink-0">
              <Plane className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-semibold text-white truncate">
                {editingOperation
                  ? `Editar operação ${editingOperation.code}`
                  : 'Nova cotação ou venda — Agência'}
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                Registro rápido: salve cotações em segundos mesmo antes de fechar todos os detalhes.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-white/10 transition-colors"
            aria-label="Fechar janela"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5 space-y-5">
          {errors.general && (
            <div className="rounded-lg bg-red-500/15 border border-red-400/30 text-red-200 text-xs px-3 py-2.5">
              {errors.general}
            </div>
          )}

          {/* Bloco 1: Cliente */}
          <fieldset className="fieldset-card space-y-3">
            <legend>1. Cliente</legend>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={clientSearch}
                  onChange={(e) => setClientSearch(e.target.value)}
                  placeholder="Buscar cliente cadastrado (Agência ou Excursões)..."
                  className="odyssey-input pl-9 text-xs"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  setShowNewClientInline((v) => !v);
                  if (!showNewClientInline) {
                    setSelectedClientId(undefined);
                  }
                }}
                className="odyssey-btn-outline h-9 px-3 text-xs shrink-0"
              >
                <UserPlus className="w-3.5 h-3.5 text-sky-400" />
                {showNewClientInline ? 'Ocultar cadastro rápido' : 'Novo cliente rápido'}
              </button>
            </div>

            {clients.length > 0 && (clientSearch.trim() || (!clientName && !showNewClientInline)) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-36 overflow-y-auto">
                {matchingClients.map((entry) => {
                  const isSelected =
                    (selectedClientId && entry.clientId === selectedClientId) ||
                    (clientName &&
                      entry.fullName.toLowerCase() === clientName.trim().toLowerCase());
                  return (
                    <button
                      key={entry.key}
                      type="button"
                      onClick={() => handleSelectUnifiedClient(entry)}
                      className={`text-left px-2.5 py-2 rounded-lg border text-xs transition-colors flex items-center justify-between gap-2 ${
                        isSelected
                          ? 'bg-sky-500/20 border-sky-400/40 text-white'
                          : 'bg-white/[0.03] border-white/10 text-slate-200 hover:bg-white/[0.07]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-medium truncate">{entry.fullName}</div>
                        <div className="text-[10.5px] text-slate-400 truncate font-mono">
                          {entry.whatsapp || (entry.cpf ? formatCPF(entry.cpf) : 'Sem contato')}
                          {entry.excursionOriginNames.length > 0
                            ? ` · Excursão: ${entry.excursionOriginNames[0]}`
                            : ''}
                        </div>
                      </div>
                      {isSelected && <Check className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
                    </button>
                  );
                })}
                {matchingClients.length === 0 && (
                  <p className="text-[11px] text-slate-400 col-span-full py-1">
                    Nenhum cliente encontrado para &ldquo;{clientSearch}&rdquo;. Preencha os campos abaixo para cadastrar automaticamente.
                  </p>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-1">
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Nome do cliente
                </label>
                <input
                  type="text"
                  value={clientName}
                  onChange={(e) => {
                    setClientName(e.target.value);
                    if (selectedClientId) setSelectedClientId(undefined);
                  }}
                  placeholder="Ex: Maria Clara"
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

          {/* Bloco 2: Produto e viagem */}
          <fieldset className="fieldset-card space-y-3">
            <legend>2. Produto, datas e fornecedor</legend>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Tipo de produto
                </label>
                <select
                  value={productType}
                  onChange={(e) => setProductType(e.target.value as AgencyProductType)}
                  className="odyssey-select text-xs"
                >
                  {AGENCY_PRODUCTS.map((prod) => (
                    <option key={prod.id} value={prod.id}>
                      {prod.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Situação comercial
                </label>
                <select
                  value={status}
                  onChange={(e) =>
                    handleStatusChange(e.target.value as AgencyOperationStatus)
                  }
                  className="odyssey-select text-xs"
                >
                  {AGENCY_STATUSES.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                Descrição rápida da cotação / venda
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ex: Aéreo GRU-MCO ida e volta + bagagem ou 4 diárias Resort Costão"
                className="odyssey-input text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="sm:col-span-2 lg:col-span-1">
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Destino / Rota
                </label>
                <input
                  type="text"
                  list="agency-known-destinations"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  placeholder="Ex: Orlando, Maceió..."
                  className="odyssey-input text-xs"
                />
                <datalist id="agency-known-destinations">
                  {knownDestinations.map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
              </div>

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
            </div>

            <SupplierSelectorField
              label="Fornecedor / Consolidadora"
              serviceFilter={productType}
              supplierId={supplierId}
              supplierName={supplierName}
              appliedTerms={appliedCommercialTerms}
              placeholder="Ex: CVC, Orinter, Decolar"
              onChange={(next) => {
                setSupplierId(next.supplierId);
                setSupplierName(next.supplierName);
                setAppliedCommercialTerms(next.appliedTerms);
              }}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Responsável pela venda (opcional)
                </label>
                <input
                  type="text"
                  value={assignedTo}
                  onChange={(e) => setAssignedTo(e.target.value)}
                  placeholder="Nome do consultor"
                  className="odyssey-input text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Viajantes / Passageiros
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

            {/* Toggle campos especificos do produto */}
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowProductDetails((v) => !v)}
                className="text-xs font-medium text-sky-300 hover:text-sky-200 transition-colors"
              >
                {showProductDetails
                  ? `− Ocultar detalhes de ${productMeta.shortLabel}`
                  : `+ Adicionar detalhes específicos de ${productMeta.shortLabel} (opcional)`}
              </button>

              {showProductDetails && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-3 pt-3 border-t border-white/10">
                  {productType === 'aereo' && (
                    <>
                      <div>
                        <label className="block text-[11px] text-slate-300 mb-1">Origem</label>
                        <input
                          type="text"
                          value={productDetails.originCityOrAirport || ''}
                          onChange={(e) => updateDetail('originCityOrAirport', e.target.value)}
                          placeholder="GRU / PPB"
                          className="odyssey-input text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-300 mb-1">Companhia aérea</label>
                        <input
                          type="text"
                          value={productDetails.airline || ''}
                          onChange={(e) => updateDetail('airline', e.target.value)}
                          placeholder="LATAM, Azul, Gol..."
                          className="odyssey-input text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-300 mb-1">Cabine / Bagagem</label>
                        <input
                          type="text"
                          value={productDetails.cabinOrBaggage || ''}
                          onChange={(e) => updateDetail('cabinOrBaggage', e.target.value)}
                          placeholder="Econômica + 1 mala 23kg"
                          className="odyssey-input text-xs"
                        />
                      </div>
                    </>
                  )}

                  {productType === 'hospedagem' && (
                    <>
                      <div>
                        <label className="block text-[11px] text-slate-300 mb-1">Hotel / Resort</label>
                        <input
                          type="text"
                          value={productDetails.hotelName || ''}
                          onChange={(e) => updateDetail('hotelName', e.target.value)}
                          placeholder="Nome do hotel"
                          className="odyssey-input text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-300 mb-1">Tipo de quarto</label>
                        <input
                          type="text"
                          value={productDetails.roomType || ''}
                          onChange={(e) => updateDetail('roomType', e.target.value)}
                          placeholder="Duplo Luxo"
                          className="odyssey-input text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-300 mb-1">Regime</label>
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
                          <option value="">Selecionar...</option>
                          <option value="sem_cafe">Somente hospedagem</option>
                          <option value="cafe_manha">Café da manhã</option>
                          <option value="meia_pensao">Meia pensão</option>
                          <option value="pensao_completa">Pensão completa</option>
                          <option value="all_inclusive">All Inclusive</option>
                        </select>
                      </div>
                    </>
                  )}

                  {productType === 'pacote' && (
                    <>
                      <div className="sm:col-span-2 flex flex-wrap items-center gap-4 pt-1">
                        <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(productDetails.includesFlight)}
                            onChange={(e) => updateDetail('includesFlight', e.target.checked)}
                          />
                          Inclui aéreo
                        </label>
                        <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(productDetails.includesHotel)}
                            onChange={(e) => updateDetail('includesHotel', e.target.checked)}
                          />
                          Inclui hospedagem
                        </label>
                        <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(productDetails.includesTransfer)}
                            onChange={(e) => updateDetail('includesTransfer', e.target.checked)}
                          />
                          Inclui transfer
                        </label>
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-300 mb-1">Passageiros</label>
                        <input
                          type="number"
                          min={1}
                          value={productDetails.passengersCount || ''}
                          onChange={(e) =>
                            updateDetail(
                              'passengersCount',
                              e.target.value ? Number(e.target.value) : undefined
                            )
                          }
                          placeholder="2"
                          className="odyssey-input text-xs font-mono"
                        />
                      </div>
                    </>
                  )}

                  {productType === 'ingresso' && (
                    <>
                      <div>
                        <label className="block text-[11px] text-slate-300 mb-1">Parque / Atração</label>
                        <input
                          type="text"
                          value={productDetails.parkOrAttraction || ''}
                          onChange={(e) => updateDetail('parkOrAttraction', e.target.value)}
                          placeholder="Magic Kingdom / Beto Carrero"
                          className="odyssey-input text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-300 mb-1">Categoria</label>
                        <input
                          type="text"
                          value={productDetails.ticketCategory || ''}
                          onChange={(e) => updateDetail('ticketCategory', e.target.value)}
                          placeholder="2 dias Park Hopper"
                          className="odyssey-input text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-300 mb-1">Quantidade</label>
                        <input
                          type="number"
                          min={1}
                          value={productDetails.quantity || ''}
                          onChange={(e) =>
                            updateDetail(
                              'quantity',
                              e.target.value ? Number(e.target.value) : undefined
                            )
                          }
                          placeholder="1"
                          className="odyssey-input text-xs font-mono"
                        />
                      </div>
                    </>
                  )}

                  {productType === 'transfer' && (
                    <>
                      <div>
                        <label className="block text-[11px] text-slate-300 mb-1">Embarque</label>
                        <input
                          type="text"
                          value={productDetails.pickupLocation || ''}
                          onChange={(e) => updateDetail('pickupLocation', e.target.value)}
                          placeholder="Aeroporto MCO"
                          className="odyssey-input text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-300 mb-1">Destino</label>
                        <input
                          type="text"
                          value={productDetails.dropoffLocation || ''}
                          onChange={(e) => updateDetail('dropoffLocation', e.target.value)}
                          placeholder="Hotel / Resort"
                          className="odyssey-input text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-300 mb-1">Veículo / Tipo</label>
                        <input
                          type="text"
                          value={productDetails.vehicleOrServiceType || ''}
                          onChange={(e) => updateDetail('vehicleOrServiceType', e.target.value)}
                          placeholder="Privativo Van"
                          className="odyssey-input text-xs"
                        />
                      </div>
                    </>
                  )}

                  {productType === 'seguro' && (
                    <>
                      <div>
                        <label className="block text-[11px] text-slate-300 mb-1">Seguradora / Plano</label>
                        <input
                          type="text"
                          value={productDetails.insurerOrPlan || ''}
                          onChange={(e) => updateDetail('insurerOrPlan', e.target.value)}
                          placeholder="Assist Card AC 60"
                          className="odyssey-input text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-300 mb-1">Cobertura / Região</label>
                        <input
                          type="text"
                          value={productDetails.coverageRegion || ''}
                          onChange={(e) => updateDetail('coverageRegion', e.target.value)}
                          placeholder="Internacional / Europa"
                          className="odyssey-input text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-300 mb-1">Viajantes</label>
                        <input
                          type="number"
                          min={1}
                          value={productDetails.passengersCount || ''}
                          onChange={(e) =>
                            updateDetail(
                              'passengersCount',
                              e.target.value ? Number(e.target.value) : undefined
                            )
                          }
                          placeholder="2"
                          className="odyssey-input text-xs font-mono"
                        />
                      </div>
                    </>
                  )}

                  {productType === 'chip' && (
                    <>
                      <div>
                        <label className="block text-[11px] text-slate-300 mb-1">Operadora / Plano</label>
                        <input
                          type="text"
                          value={productDetails.carrierOrPlan || ''}
                          onChange={(e) => updateDetail('carrierOrPlan', e.target.value)}
                          placeholder="AmericaChip / T-Mobile"
                          className="odyssey-input text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-300 mb-1">Franquia / Dados</label>
                        <input
                          type="text"
                          value={productDetails.dataPackage || ''}
                          onChange={(e) => updateDetail('dataPackage', e.target.value)}
                          placeholder="Ilimitado 5G + eSIM"
                          className="odyssey-input text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-300 mb-1">Quantidade</label>
                        <input
                          type="number"
                          min={1}
                          value={productDetails.quantity || ''}
                          onChange={(e) =>
                            updateDetail(
                              'quantity',
                              e.target.value ? Number(e.target.value) : undefined
                            )
                          }
                          placeholder="1"
                          className="odyssey-input text-xs font-mono"
                        />
                      </div>
                    </>
                  )}

                  {productType === 'cruzeiro' && (
                    <>
                      <div>
                        <label className="block text-[11px] text-slate-300 mb-1">Navio / Armadora</label>
                        <input
                          type="text"
                          value={productDetails.cruiseLineOrShip || ''}
                          onChange={(e) => updateDetail('cruiseLineOrShip', e.target.value)}
                          placeholder="MSC Seaview"
                          className="odyssey-input text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-300 mb-1">Porto de embarque</label>
                        <input
                          type="text"
                          value={productDetails.embarkationPort || ''}
                          onChange={(e) => updateDetail('embarkationPort', e.target.value)}
                          placeholder="Santos"
                          className="odyssey-input text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-300 mb-1">Cabine</label>
                        <input
                          type="text"
                          value={productDetails.cabinCategory || ''}
                          onChange={(e) => updateDetail('cabinCategory', e.target.value)}
                          placeholder="Varanda Fantastica"
                          className="odyssey-input text-xs"
                        />
                      </div>
                    </>
                  )}

                  {productType === 'outro' && (
                    <>
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] text-slate-300 mb-1">Detalhamento do serviço</label>
                        <input
                          type="text"
                          value={productDetails.serviceScope || ''}
                          onChange={(e) => updateDetail('serviceScope', e.target.value)}
                          placeholder="Locação de veículo, visto, passeio privativo..."
                          className="odyssey-input text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-300 mb-1">Quantidade</label>
                        <input
                          type="number"
                          min={1}
                          value={productDetails.quantity || ''}
                          onChange={(e) =>
                            updateDetail(
                              'quantity',
                              e.target.value ? Number(e.target.value) : undefined
                            )
                          }
                          placeholder="1"
                          className="odyssey-input text-xs font-mono"
                        />
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </fieldset>

          {/* Bloco 3: Valores */}
          <fieldset className="fieldset-card space-y-3">
            <legend>3. Valores e classificação</legend>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  {registerAsSale || isAgencySaleStatus(status)
                    ? 'Valor de venda ao cliente'
                    : 'Valor cotado ao cliente'}
                </label>
                <MoneyInput valueCents={salePriceCents} onChangeCents={setSalePriceCents} />
                {errors.salePriceCents && (
                  <p className="text-[11px] text-red-400 mt-1">{errors.salePriceCents}</p>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Custo do fornecedor
                </label>
                <MoneyInput
                  valueCents={supplierCostCents}
                  onChangeCents={setSupplierCostCents}
                />
                {errors.supplierCostCents && (
                  <p className="text-[11px] text-red-400 mt-1">{errors.supplierCostCents}</p>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Vencimento cliente (opcional)
                </label>
                <input
                  type="date"
                  value={clientDueDate}
                  onChange={(e) => setClientDueDate(e.target.value)}
                  className="odyssey-input text-xs font-mono"
                />
                {errors.clientDueDate && (
                  <p className="text-[11px] text-red-400 mt-1">{errors.clientDueDate}</p>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Vencimento fornecedor (opcional)
                </label>
                <input
                  type="date"
                  value={supplierDueDate}
                  onChange={(e) => setSupplierDueDate(e.target.value)}
                  className="odyssey-input text-xs font-mono"
                />
                {errors.supplierDueDate && (
                  <p className="text-[11px] text-red-400 mt-1">{errors.supplierDueDate}</p>
                )}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2 text-xs">
                <Calculator className="w-4 h-4 text-sky-400 shrink-0" />
                <span className="text-slate-300">Lucro bruto estimado:</span>
                <span
                  className={`font-mono font-semibold tabular-nums ${
                    estimatedProfitCents >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {formatBRL(estimatedProfitCents)}
                </span>
                <span className="text-slate-400 font-mono tabular-nums">
                  ({marginPercent}%)
                </span>
              </div>

              {!isAgencySaleStatus(status) && status !== 'cancelada' && status !== 'perdida' && (
                <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={registerAsSale}
                    onChange={(e) => {
                      setRegisterAsSale(e.target.checked);
                      if (e.target.checked && !isAgencySaleStatus(status)) {
                        setStatus('aprovada');
                      }
                    }}
                  />
                  Já registrar como venda confirmada
                </label>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                Observações comerciais (opcional)
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Condições de parcelamento, validade da tarifa, preferências do passageiro..."
                className="odyssey-textarea text-xs"
              />
            </div>
          </fieldset>
        </div>

        {/* Footer */}
        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 px-4 py-3.5 sm:px-6 border-t border-white/10 bg-slate-950/60 shrink-0 pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))] sm:pb-3.5">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <Users className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>
              {registerAsSale || isAgencySaleStatus(status)
                ? 'Entrará nos indicadores confirmados de vendas.'
                : 'Salva como cotação sem inflar o faturamento confirmado.'}
            </span>
          </div>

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
                : editingOperation
                  ? 'Salvar alterações'
                  : registerAsSale || isAgencySaleStatus(status)
                    ? 'Salvar venda'
                    : 'Salvar cotação'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
