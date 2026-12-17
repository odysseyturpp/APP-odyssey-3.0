import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  Plus,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  Supplier,
  SupplierCommercialTerms,
  SupplierCommissionMode,
  SupplierServiceType,
  SupplierStatus,
} from '../../types/domain';
import { formatTaxId } from '../../domain/rules';
import {
  createEmptyCommercialTerms,
  SUPPLIER_CATEGORY_GROUPS,
  SUPPLIER_NEGOTIATION_OPTIONS,
  SUPPLIER_SERVICES,
  SUPPLIER_STATUSES,
} from '../../domain/supplierEngine';
import {
  defaultSupplierService,
  SupplierDuplicateCandidate,
} from '../../services/supplierService';
import { MoneyInput } from '../ui/MoneyInput';
import { useToast } from '../ui/Feedback';

interface SupplierModalProps {
  open: boolean;
  editingSupplier?: Supplier | null;
  initialMode?: 'quick' | 'full';
  prefillTradeName?: string;
  prefillService?: SupplierServiceType;
  onClose: () => void;
  onSaved: (supplier: Supplier) => void;
  onSelectExisting?: (supplier: Supplier) => void;
}

export const SupplierModal: React.FC<SupplierModalProps> = ({
  open,
  editingSupplier,
  initialMode = 'quick',
  prefillTradeName = '',
  prefillService,
  onClose,
  onSaved,
  onSelectExisting,
}) => {
  const { showToast } = useToast();

  const [mode, setMode] = useState<'quick' | 'full'>(initialMode);
  const [availableCategories, setAvailableCategories] = useState<string[]>([]);
  const [newCategory, setNewCategory] = useState('');
  const [addingCategory, setAddingCategory] = useState(false);

  const [tradeName, setTradeName] = useState('');
  const [legalName, setLegalName] = useState('');
  const [taxId, setTaxId] = useState('');
  const [representativeName, setRepresentativeName] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateUf, setStateUf] = useState('');
  const [notes, setNotes] = useState('');

  const [categories, setCategories] = useState<string[]>([]);
  const [offeredServices, setOfferedServices] = useState<SupplierServiceType[]>([]);
  const [commercialTerms, setCommercialTerms] = useState<SupplierCommercialTerms>(
    createEmptyCommercialTerms()
  );
  const [portalUrl, setPortalUrl] = useState('');
  const [portalAccessNotes, setPortalAccessNotes] = useState('');
  const [status, setStatus] = useState<SupplierStatus>('ativo');
  const [statusReason, setStatusReason] = useState('');

  const [duplicates, setDuplicates] = useState<SupplierDuplicateCandidate[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    defaultSupplierService.listCategories().then(setAvailableCategories);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setDuplicates([]);
    setSaving(false);
    setAddingCategory(false);
    setNewCategory('');

    if (editingSupplier) {
      setMode('full');
      setTradeName(editingSupplier.tradeName);
      setLegalName(editingSupplier.legalName);
      setTaxId(editingSupplier.taxId ? formatTaxId(editingSupplier.taxId) : '');
      setRepresentativeName(editingSupplier.representativeName);
      setWhatsapp(editingSupplier.whatsapp);
      setPhone(editingSupplier.phone);
      setEmail(editingSupplier.email);
      setWebsite(editingSupplier.website);
      setAddress(editingSupplier.address);
      setCity(editingSupplier.city);
      setStateUf(editingSupplier.state);
      setNotes(editingSupplier.notes);
      setCategories(editingSupplier.categories || []);
      setOfferedServices(editingSupplier.offeredServices || []);
      setCommercialTerms({
        ...createEmptyCommercialTerms(),
        ...(editingSupplier.commercialTerms || {}),
      });
      setPortalUrl(editingSupplier.portalUrl || '');
      setPortalAccessNotes(editingSupplier.portalAccessNotes || '');
      setStatus(editingSupplier.status);
      setStatusReason(editingSupplier.statusReason || '');
    } else {
      setMode(initialMode);
      setTradeName(prefillTradeName);
      setLegalName('');
      setTaxId('');
      setRepresentativeName('');
      setWhatsapp('');
      setPhone('');
      setEmail('');
      setWebsite('');
      setAddress('');
      setCity('');
      setStateUf('');
      setNotes('');
      setCategories([]);
      setOfferedServices(prefillService ? [prefillService] : []);
      setCommercialTerms(createEmptyCommercialTerms());
      setPortalUrl('');
      setPortalAccessNotes('');
      setStatus('ativo');
      setStatusReason('');
    }
  }, [open, editingSupplier, initialMode, prefillTradeName, prefillService]);

  if (!open) return null;

  const toggleCategory = (cat: string) => {
    setCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const toggleService = (srv: SupplierServiceType) => {
    setOfferedServices((prev) =>
      prev.includes(srv) ? prev.filter((s) => s !== srv) : [...prev, srv]
    );
  };

  const handleAddCustomCategory = async () => {
    const clean = newCategory.trim();
    if (!clean) return;
    const updated = await defaultSupplierService.addCustomCategory(clean);
    setAvailableCategories(updated);
    if (!categories.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      setCategories((prev) => [...prev, clean]);
    }
    setNewCategory('');
    setAddingCategory(false);
    showToast('success', 'Categoria personalizada criada', clean);
  };

  const updateTerms = <K extends keyof SupplierCommercialTerms>(
    key: K,
    value: SupplierCommercialTerms[K]
  ) => {
    setCommercialTerms((prev) => ({ ...prev, [key]: value }));
  };

  const submitSupplier = async (allowDuplicate = false) => {
    setSaving(true);
    setErrors({});
    if ((status === 'inativo' || status === 'suspenso') && !statusReason.trim()) {
      setSaving(false);
      setErrors({
        statusReason: 'Informe o motivo para inativação ou suspensão.',
      });
      return;
    }

    const res = await defaultSupplierService.saveSupplier(
      {
        id: editingSupplier?.id,
        tradeName,
        legalName,
        taxId,
        representativeName,
        phone,
        whatsapp,
        email,
        website,
        address,
        city,
        state: stateUf,
        notes,
        categories,
        offeredServices,
        commercialTerms,
        portalUrl,
        portalAccessNotes,
        status,
        statusReason,
      },
      { allowDuplicate }
    );

    setSaving(false);

    if (res.errors) {
      setErrors(res.errors);
      if (res.duplicateCandidates) {
        setDuplicates(res.duplicateCandidates);
      }
      return;
    }

    if (res.duplicateCandidates && res.duplicateCandidates.length > 0) {
      setDuplicates(res.duplicateCandidates);
      return;
    }

    if (res.supplier) {
      showToast(
        'success',
        editingSupplier ? 'Fornecedor atualizado' : 'Fornecedor cadastrado',
        `${res.supplier.code} · ${res.supplier.tradeName}`
      );
      onSaved(res.supplier);
    }
  };

  const customOnlyCategories = availableCategories.filter(
    (cat) =>
      !SUPPLIER_CATEGORY_GROUPS.some((grp) =>
        grp.items.some((item) => item.toLowerCase() === cat.toLowerCase())
      )
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={editingSupplier ? 'Editar fornecedor' : 'Novo fornecedor'}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitSupplier(false);
        }}
        className="glass-modal rounded-t-2xl sm:rounded-2xl max-w-3xl w-full max-h-[94dvh] sm:max-h-[90dvh] flex flex-col overflow-hidden"
      >
        <div className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-4 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-400 shrink-0">
              <Building2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-semibold text-white truncate">
                {editingSupplier
                  ? `Editar fornecedor ${editingSupplier.code}`
                  : 'Cadastrar fornecedor centralizado'}
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                Cadastro único integrado às cotações, vendas da Agência e custos de Excursões.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!editingSupplier && (
              <div className="view-tabs">
                <button
                  type="button"
                  aria-pressed={mode === 'quick'}
                  onClick={() => setMode('quick')}
                >
                  Rápido
                </button>
                <button
                  type="button"
                  aria-pressed={mode === 'full'}
                  onClick={() => setMode('full')}
                >
                  Completo
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-white/10 transition-colors"
              aria-label="Fechar"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5 space-y-4">
          {duplicates.length > 0 && (
            <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 p-3.5 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                Possível fornecedor já cadastrado encontrado
              </div>
              <div className="space-y-2">
                {duplicates.map((cand) => (
                  <div
                    key={cand.supplier.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg bg-black/25 border border-white/10 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-white truncate">
                        {cand.supplier.code} · {cand.supplier.tradeName}
                      </div>
                      <div className="text-[11px] text-slate-300">
                        Coincidência por: {cand.matchedBy.join(', ')}
                        {cand.supplier.taxId
                          ? ` · ${formatTaxId(cand.supplier.taxId)}`
                          : ''}
                      </div>
                    </div>
                    {onSelectExisting && (
                      <button
                        type="button"
                        onClick={() => onSelectExisting(cand.supplier)}
                        className="odyssey-btn-primary h-8 px-3 text-[11px] shrink-0"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Usar este fornecedor
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {!errors.taxId && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => submitSupplier(true)}
                    className="odyssey-btn-outline h-8 px-3 text-[11px]"
                  >
                    Cadastrar mesmo assim
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Bloco 1: Identificacao e contato principal */}
          <fieldset className="fieldset-card space-y-3">
            <legend>1. Identificação e contatos</legend>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Nome comercial / fantasia <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  value={tradeName}
                  onChange={(e) => setTradeName(e.target.value)}
                  placeholder="Ex: CVC Operadora, Viação Oceano, Orinter..."
                  className={`odyssey-input text-xs ${
                    errors.tradeName ? 'border-red-400/70' : ''
                  }`}
                />
                {errors.tradeName && (
                  <p className="text-[11px] text-red-400 mt-1">{errors.tradeName}</p>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Situação
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as SupplierStatus)}
                  className="odyssey-select text-xs"
                >
                  {SUPPLIER_STATUSES.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {(status === 'inativo' || status === 'suspenso') && (
              <div>
                <label className="block text-[11px] font-medium text-amber-300 mb-1">
                  Motivo da {status === 'inativo' ? 'inativação' : 'suspensão'}{' '}
                  <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  value={statusReason}
                  onChange={(e) => setStatusReason(e.target.value)}
                  placeholder="Descreva o motivo para registro no histórico..."
                  className={`odyssey-input text-xs ${
                    errors.statusReason ? 'border-red-400/70' : ''
                  }`}
                />
                {errors.statusReason && (
                  <p className="text-[11px] text-red-400 mt-1">{errors.statusReason}</p>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {mode === 'full' && (
                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    Razão social (opcional)
                  </label>
                  <input
                    type="text"
                    value={legalName}
                    onChange={(e) => setLegalName(e.target.value)}
                    placeholder="Razão social completa"
                    className="odyssey-input text-xs"
                  />
                </div>
              )}

              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  CNPJ ou CPF (opcional)
                </label>
                <input
                  type="text"
                  value={taxId}
                  onChange={(e) => setTaxId(e.target.value)}
                  placeholder="00.000.000/0000-00"
                  className={`odyssey-input text-xs font-mono ${
                    errors.taxId ? 'border-red-400/70' : ''
                  }`}
                />
                {errors.taxId && (
                  <p className="text-[11px] text-red-400 mt-1">{errors.taxId}</p>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Representante / Executivo
                </label>
                <input
                  type="text"
                  value={representativeName}
                  onChange={(e) => setRepresentativeName(e.target.value)}
                  placeholder="Nome do contato comercial"
                  className="odyssey-input text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  WhatsApp
                </label>
                <input
                  type="text"
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.value)}
                  placeholder="(18) 99999-0000"
                  className="odyssey-input text-xs font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Telefone comercial
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="(11) 3000-0000"
                  className="odyssey-input text-xs font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  E-mail
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="reservas@fornecedor.com.br"
                  className="odyssey-input text-xs"
                />
              </div>
            </div>

            {mode === 'full' && (
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-1">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    Site oficial
                  </label>
                  <input
                    type="url"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                    placeholder="https://www.fornecedor.com.br"
                    className={`odyssey-input text-xs ${
                      errors.website ? 'border-red-400/70' : ''
                    }`}
                  />
                  {errors.website && (
                    <p className="text-[11px] text-red-400 mt-1">{errors.website}</p>
                  )}
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    Cidade
                  </label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="São Paulo"
                    className="odyssey-input text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    UF
                  </label>
                  <input
                    type="text"
                    maxLength={2}
                    value={stateUf}
                    onChange={(e) => setStateUf(e.target.value.toUpperCase())}
                    placeholder="SP"
                    className="odyssey-input text-xs font-mono uppercase"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    Endereço completo (opcional)
                  </label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Av., número, bairro..."
                    className="odyssey-input text-xs"
                  />
                </div>
              </div>
            )}
          </fieldset>

          {/* Bloco 2: Categorias e Servicos */}
          <fieldset className="fieldset-card space-y-3">
            <legend>2. Produtos atendidos e categorias</legend>

            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1.5">
                Produtos e serviços atendidos (usados para filtrar fornecedores nas cotações e excursões)
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
                {SUPPLIER_SERVICES.map((srv) => {
                  const active = offeredServices.includes(srv.id);
                  return (
                    <label
                      key={srv.id}
                      className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                        active
                          ? 'bg-sky-500/20 border-sky-400/45 text-white'
                          : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/[0.06]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={active}
                        onChange={() => toggleService(srv.id)}
                      />
                      <span className="truncate">{srv.shortLabel}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2.5 pt-2 border-t border-white/10">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-[11px] font-medium text-slate-300">
                  Categorias do fornecedor
                </label>
                <button
                  type="button"
                  onClick={() => setAddingCategory((v) => !v)}
                  className="text-xs font-medium text-sky-300 hover:text-sky-200 inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {addingCategory ? 'Cancelar' : 'Nova categoria'}
                </button>
              </div>

              {addingCategory && (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    placeholder="Nome da categoria personalizada..."
                    className="odyssey-input text-xs flex-1"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomCategory}
                    className="odyssey-btn-primary h-9 px-3.5 text-xs shrink-0"
                  >
                    Adicionar
                  </button>
                </div>
              )}

              <div className="space-y-2">
                {SUPPLIER_CATEGORY_GROUPS.map((grp) => (
                  <div key={grp.groupLabel} className="space-y-1.5">
                    <span className="text-[10.5px] uppercase tracking-wider text-slate-400 font-semibold block">
                      {grp.groupLabel}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {grp.items.map((cat) => {
                        const checked = categories.includes(cat);
                        return (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => toggleCategory(cat)}
                            className={`px-2.5 py-1 rounded-md border text-[11px] transition-colors ${
                              checked
                                ? 'bg-sky-500/20 border-sky-400/45 text-white font-medium'
                                : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/[0.07]'
                            }`}
                          >
                            {checked ? '✓ ' : ''}
                            {cat}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}

                {customOnlyCategories.length > 0 && (
                  <div className="space-y-1.5">
                    <span className="text-[10.5px] uppercase tracking-wider text-slate-400 font-semibold block">
                      Personalizadas
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {customOnlyCategories.map((cat) => {
                        const checked = categories.includes(cat);
                        return (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => toggleCategory(cat)}
                            className={`px-2.5 py-1 rounded-md border text-[11px] transition-colors ${
                              checked
                                ? 'bg-sky-500/20 border-sky-400/45 text-white font-medium'
                                : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/[0.07]'
                            }`}
                          >
                            {checked ? '✓ ' : ''}
                            {cat}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </fieldset>

          {/* Bloco 3: Condicoes comerciais e politicas (completo ou expansivel) */}
          {mode === 'full' && (
            <fieldset className="fieldset-card space-y-3">
              <legend>3. Condições comerciais e políticas</legend>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    Tipo de negociação
                  </label>
                  <select
                    value={commercialTerms.negotiationType}
                    onChange={(e) => updateTerms('negotiationType', e.target.value)}
                    className="odyssey-select text-xs"
                  >
                    <option value="">Selecionar...</option>
                    {SUPPLIER_NEGOTIATION_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    Modelo de comissão
                  </label>
                  <select
                    value={commercialTerms.commissionMode}
                    onChange={(e) =>
                      updateTerms(
                        'commissionMode',
                        e.target.value as SupplierCommissionMode
                      )
                    }
                    className="odyssey-select text-xs"
                  >
                    <option value="sem_comissao">Sem comissão / Net</option>
                    <option value="percentual">Percentual (%)</option>
                    <option value="valor_fixo">Valor fixo (R$)</option>
                  </select>
                </div>

                {commercialTerms.commissionMode === 'percentual' && (
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">
                      Percentual de comissão (%)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min={0}
                      max={100}
                      value={commercialTerms.commissionPercent ?? ''}
                      onChange={(e) =>
                        updateTerms(
                          'commissionPercent',
                          e.target.value ? Number(e.target.value) : undefined
                        )
                      }
                      placeholder="Ex: 10"
                      className="odyssey-input text-xs font-mono"
                    />
                  </div>
                )}

                {commercialTerms.commissionMode === 'valor_fixo' && (
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">
                      Comissão fixa (R$)
                    </label>
                    <MoneyInput
                      valueCents={commercialTerms.commissionFixedCents ?? 0}
                      onChangeCents={(cents) =>
                        updateTerms('commissionFixedCents', cents)
                      }
                    />
                  </div>
                )}

                {commercialTerms.commissionMode === 'sem_comissao' && (
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">
                      Taxas administrativas
                    </label>
                    <input
                      type="text"
                      value={commercialTerms.adminFees}
                      onChange={(e) => updateTerms('adminFees', e.target.value)}
                      placeholder="Ex: DU 7% ou isento"
                      className="odyssey-input text-xs"
                    />
                  </div>
                )}
              </div>

              {commercialTerms.commissionMode !== 'sem_comissao' && (
                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    Taxas administrativas
                  </label>
                  <input
                    type="text"
                    value={commercialTerms.adminFees}
                    onChange={(e) => updateTerms('adminFees', e.target.value)}
                    placeholder="Ex: DU 7%, taxa de emissão..."
                    className="odyssey-input text-xs"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    Formas de pagamento
                  </label>
                  <input
                    type="text"
                    value={commercialTerms.paymentTerms}
                    onChange={(e) => updateTerms('paymentTerms', e.target.value)}
                    placeholder="Pix, boleto, cartão até 10x..."
                    className="odyssey-input text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    Prazo de pagamento
                  </label>
                  <input
                    type="text"
                    value={commercialTerms.paymentDeadline}
                    onChange={(e) => updateTerms('paymentDeadline', e.target.value)}
                    placeholder="Ex: 7 dias antes do embarque"
                    className="odyssey-input text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    Prazo de emissão
                  </label>
                  <input
                    type="text"
                    value={commercialTerms.issuanceDeadline}
                    onChange={(e) => updateTerms('issuanceDeadline', e.target.value)}
                    placeholder="Ex: Até 24h após confirmação"
                    className="odyssey-input text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    Política de cancelamento
                  </label>
                  <textarea
                    rows={2}
                    value={commercialTerms.cancellationPolicy}
                    onChange={(e) =>
                      updateTerms('cancellationPolicy', e.target.value)
                    }
                    placeholder="Multas e prazos..."
                    className="odyssey-textarea text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    Política de reembolso
                  </label>
                  <textarea
                    rows={2}
                    value={commercialTerms.refundPolicy}
                    onChange={(e) => updateTerms('refundPolicy', e.target.value)}
                    placeholder="Regras e prazo de devolução..."
                    className="odyssey-textarea text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    Regras de alteração
                  </label>
                  <textarea
                    rows={2}
                    value={commercialTerms.changeRules}
                    onChange={(e) => updateTerms('changeRules', e.target.value)}
                    placeholder="Remarcação e troca de nome..."
                    className="odyssey-textarea text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Observações comerciais
                </label>
                <textarea
                  rows={2}
                  value={commercialTerms.commercialNotes}
                  onChange={(e) => updateTerms('commercialNotes', e.target.value)}
                  placeholder="Acordos especiais, metas, contatos de plantão..."
                  className="odyssey-textarea text-xs"
                />
              </div>
            </fieldset>
          )}

          {/* Bloco 4: Portal e observacoes */}
          <fieldset className="fieldset-card space-y-3">
            <legend>
              {mode === 'full' ? '4. Portal de atendimento e observações' : '3. Observações'}
            </legend>

            {mode === 'full' && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">
                      Link do portal B2B / emissões
                    </label>
                    <input
                      type="url"
                      value={portalUrl}
                      onChange={(e) => setPortalUrl(e.target.value)}
                      placeholder="https://portal.fornecedor.com.br"
                      className={`odyssey-input text-xs ${
                        errors.portalUrl ? 'border-red-400/70' : ''
                      }`}
                    />
                    {errors.portalUrl && (
                      <p className="text-[11px] text-red-400 mt-1">{errors.portalUrl}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">
                      Referência de acesso (código da agência / login)
                    </label>
                    <input
                      type="text"
                      value={portalAccessNotes}
                      onChange={(e) => setPortalAccessNotes(e.target.value)}
                      placeholder="Ex: Código loja #4821 (não informe senhas)"
                      className={`odyssey-input text-xs ${
                        errors.portalAccessNotes ? 'border-red-400/70' : ''
                      }`}
                    />
                    {errors.portalAccessNotes && (
                      <p className="text-[11px] text-red-400 mt-1">
                        {errors.portalAccessNotes}
                      </p>
                    )}
                  </div>
                </div>
                <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  Por segurança, registre apenas links, códigos de loja ou instruções gerais — nunca armazene senhas em texto livre.
                </p>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                Observações gerais
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Anotações operacionais sobre atendimento, SLA, plantão..."
                className="odyssey-textarea text-xs"
              />
            </div>
          </fieldset>
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 px-4 py-3.5 sm:px-6 border-t border-white/10 bg-slate-950/60 shrink-0 pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))] sm:pb-3.5">
          {mode === 'quick' && !editingSupplier ? (
            <button
              type="button"
              onClick={() => setMode('full')}
              className="text-xs font-medium text-sky-300 hover:text-sky-200 text-left"
            >
              + Expandir condições comerciais e endereço completo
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
                : editingSupplier
                  ? 'Salvar fornecedor'
                  : 'Cadastrar fornecedor'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
