import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Briefcase,
  Calculator,
  Image as ImageIcon,
  Layers,
  Plus,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  PackageCategory,
  PackageComponentType,
  SupplierAppliedTermsSnapshot,
  TravelPackage,
  TravelPackageComponent,
  TravelPackagePricingMode,
  TravelPackageStatus,
} from '../../types/domain';
import {
  computePackageDateDuration,
  computeTravelPackagePricing,
  isValidPackageImageSource,
  PACKAGE_CATEGORIES,
  PACKAGE_COMPONENT_TYPES,
  PACKAGE_STATUSES,
} from '../../domain/packageEngine';
import { formatBRL } from '../../domain/money';
import { defaultPackageService } from '../../services/packageService';
import { generateId } from '../../domain/id';
import { MoneyInput } from '../ui/MoneyInput';
import { useToast } from '../ui/Feedback';
import { SupplierSelectorField } from '../agency/SupplierSelectorField';

interface PackageFormModalProps {
  open: boolean;
  editingPackage: TravelPackage | null;
  onClose: () => void;
  onSaved: (pkg: TravelPackage) => void;
  onDataChanged: () => void;
}

interface DraftComponent {
  id: string;
  type: PackageComponentType;
  title: string;
  supplierId?: string;
  supplierName: string;
  appliedCommercialTerms?: SupplierAppliedTermsSnapshot;
  unitCostCents: number;
  quantity: number;
  notes: string;
}

const MAX_PACKAGE_IMAGE_BYTES = 400 * 1024; // 400 KB para proteger cota do localStorage

function makeEmptyComponent(): DraftComponent {
  return {
    id: generateId('pkcmp'),
    type: 'hospedagem',
    title: '',
    supplierId: undefined,
    supplierName: '',
    appliedCommercialTerms: undefined,
    unitCostCents: 0,
    quantity: 1,
    notes: '',
  };
}

export const PackageFormModal: React.FC<PackageFormModalProps> = ({
  open,
  editingPackage,
  onClose,
  onSaved,
  onDataChanged,
}) => {
  const { showToast } = useToast();
  const imageFileInputRef = useRef<HTMLInputElement | null>(null);

  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [category, setCategory] = useState<PackageCategory>('aereo');
  const [destination, setDestination] = useState('');
  const [originCity, setOriginCity] = useState('');
  const [departurePeriodLabel, setDeparturePeriodLabel] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [durationDays, setDurationDays] = useState(4);
  const [nightsCount, setNightsCount] = useState(3);
  const [travelersBaseCount, setTravelersBaseCount] = useState(2);
  const [imageUrl, setImageUrl] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState('');
  const [status, setStatus] = useState<TravelPackageStatus>('disponivel');

  const [components, setComponents] = useState<DraftComponent[]>([makeEmptyComponent()]);
  const [additionalCostsCents, setAdditionalCostsCents] = useState(0);
  const [taxesFeesCents, setTaxesFeesCents] = useState(0);
  const [pricingMode, setPricingMode] = useState<TravelPackagePricingMode>('target_price');
  const [desiredMarginPercent, setDesiredMarginPercent] = useState(20);
  const [salePriceCents, setSalePriceCents] = useState(0);

  const [inclusions, setInclusions] = useState('');
  const [exclusions, setExclusions] = useState('');
  const [paymentConditions, setPaymentConditions] = useState('');
  const [cancellationConditions, setCancellationConditions] = useState('');
  const [notes, setNotes] = useState('');

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    if (editingPackage) {
      setTitle(editingPackage.title);
      setSubtitle(editingPackage.subtitle);
      setCategory(editingPackage.category);
      setDestination(editingPackage.destination);
      setOriginCity(editingPackage.originCity);
      setDeparturePeriodLabel(editingPackage.departurePeriodLabel);
      setStartDate(editingPackage.startDate);
      setEndDate(editingPackage.endDate);
      setDurationDays(editingPackage.durationDays);
      setNightsCount(editingPackage.nightsCount);
      setTravelersBaseCount(editingPackage.travelersBaseCount);
      setImageUrl(editingPackage.imageUrl || '');
      setImageDataUrl(editingPackage.imageDataUrl || '');
      setStatus(editingPackage.status);
      setComponents(
        editingPackage.components.length > 0
          ? editingPackage.components.map((c) => ({
              id: c.id,
              type: c.type,
              title: c.title,
              supplierId: c.supplierId,
              supplierName: c.supplierName,
              appliedCommercialTerms: c.appliedCommercialTerms,
              unitCostCents: c.unitCostCents,
              quantity: c.quantity,
              notes: c.notes,
            }))
          : [makeEmptyComponent()]
      );
      setAdditionalCostsCents(editingPackage.additionalCostsCents);
      setTaxesFeesCents(editingPackage.taxesFeesCents);
      setPricingMode(editingPackage.pricingMode);
      setDesiredMarginPercent(editingPackage.desiredMarginPercent);
      setSalePriceCents(editingPackage.salePriceCents);
      setInclusions(editingPackage.inclusions);
      setExclusions(editingPackage.exclusions);
      setPaymentConditions(editingPackage.paymentConditions);
      setCancellationConditions(editingPackage.cancellationConditions);
      setNotes(editingPackage.notes);
    } else {
      setTitle('');
      setSubtitle('');
      setCategory('aereo');
      setDestination('');
      setOriginCity('');
      setDeparturePeriodLabel('');
      setStartDate('');
      setEndDate('');
      setDurationDays(4);
      setNightsCount(3);
      setTravelersBaseCount(2);
      setImageUrl('');
      setImageDataUrl('');
      setStatus('disponivel');
      setComponents([makeEmptyComponent()]);
      setAdditionalCostsCents(0);
      setTaxesFeesCents(0);
      setPricingMode('target_price');
      setDesiredMarginPercent(20);
      setSalePriceCents(0);
      setInclusions('');
      setExclusions('');
      setPaymentConditions('');
      setCancellationConditions('');
      setNotes('');
    }
  }, [open, editingPackage]);

  const livePricing = useMemo(() => {
    const normalized: TravelPackageComponent[] = components.map((c) => ({
      ...c,
      totalCostCents: c.unitCostCents * Math.max(1, c.quantity),
    }));
    return computeTravelPackagePricing({
      components: normalized,
      additionalCostsCents,
      taxesFeesCents,
      pricingMode,
      desiredMarginPercent,
      salePriceCents,
      travelersBaseCount,
    });
  }, [
    components,
    additionalCostsCents,
    taxesFeesCents,
    pricingMode,
    desiredMarginPercent,
    salePriceCents,
    travelersBaseCount,
  ]);

  const dateDurationHint = useMemo(
    () => computePackageDateDuration(startDate, endDate),
    [startDate, endDate]
  );

  if (!open) return null;

  const handleDateChange = (nextStart: string, nextEnd: string) => {
    setStartDate(nextStart);
    setEndDate(nextEnd);
    const calc = computePackageDateDuration(nextStart, nextEnd);
    if (calc?.valid) {
      setNightsCount(calc.nightsCount);
      setDurationDays(calc.durationDays);
    }
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_PACKAGE_IMAGE_BYTES) {
      showToast(
        'error',
        'Imagem muito grande',
        'Selecione uma imagem com até 400 KB para preservar o armazenamento local.'
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const updateComponent = (id: string, patch: Partial<DraftComponent>) => {
    setComponents((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  const removeComponent = (id: string) => {
    setComponents((prev) => {
      if (prev.length <= 1) return [makeEmptyComponent()];
      return prev.filter((c) => c.id !== id);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrors({});
    try {
      const res = await defaultPackageService.savePackage({
        id: editingPackage?.id,
        title,
        subtitle,
        category,
        destination,
        originCity,
        departurePeriodLabel,
        startDate,
        endDate,
        durationDays,
        nightsCount,
        travelersBaseCount,
        imageUrl: imageUrl.trim() || undefined,
        imageDataUrl: imageDataUrl.trim() || undefined,
        components: components.map((c) => ({
          ...c,
          totalCostCents: c.unitCostCents * Math.max(1, c.quantity),
        })),
        additionalCostsCents,
        taxesFeesCents,
        pricingMode,
        desiredMarginPercent,
        salePriceCents:
          pricingMode === 'target_margin'
            ? livePricing.effectiveSalePriceCents
            : salePriceCents,
        inclusions,
        exclusions,
        paymentConditions,
        cancellationConditions,
        notes,
        status,
      });

      if (res.errors || !res.pkg) {
        setErrors(res.errors ?? { general: 'Verifique os campos obrigatórios.' });
        return;
      }

      showToast(
        'success',
        editingPackage ? 'Pacote atualizado' : 'Pacote cadastrado',
        `${res.pkg.code} · ${res.pkg.title}`
      );
      onDataChanged();
      onSaved(res.pkg);
    } finally {
      setSaving(false);
    }
  };

  const previewImage = isValidPackageImageSource(imageDataUrl)
    ? imageDataUrl
    : isValidPackageImageSource(imageUrl)
      ? imageUrl
      : '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-2.5 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={editingPackage ? 'Editar pacote' : 'Novo pacote'}
    >
      <div
        className="glass-modal rounded-2xl w-full max-w-4xl max-h-[92dvh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/10 shrink-0">
          <div>
            <h2 className="font-display text-base font-semibold text-white flex items-center gap-2">
              <Briefcase className="w-4 h-4 text-sky-400" />
              {editingPackage
                ? `Editar pacote · ${editingPackage.code}`
                : 'Novo pacote turístico'}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Estruture componentes, vincule fornecedores e simule custos e margem antes de vender na Agência.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
            aria-label="Fechar modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-6">
          {errors.general && (
            <div className="rounded-xl border border-red-400/30 bg-red-500/15 px-3.5 py-2.5 text-xs text-red-200">
              {errors.general}
            </div>
          )}

          {/* Bloco 1: Identidade do Pacote */}
          <div className="rounded-xl border border-white/10 bg-white/[0.025] p-4 space-y-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-sky-300">
              1. Identidade e apresentação
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div className="md:col-span-2">
                <label className="odyssey-label">Título comercial do pacote *</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex.: Porto de Galinhas All Inclusive — 4 noites"
                  className="odyssey-input"
                  required
                />
                {errors.title && (
                  <p className="text-[11px] text-red-300 mt-1">{errors.title}</p>
                )}
              </div>

              <div>
                <label className="odyssey-label">Subtítulo / chamada</label>
                <input
                  type="text"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  placeholder="Ex.: Aéreo + Resort pé na areia + Transfer"
                  className="odyssey-input"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="odyssey-label">Categoria</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as PackageCategory)}
                    className="odyssey-select"
                  >
                    {PACKAGE_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="odyssey-label">Situação</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as TravelPackageStatus)}
                    className="odyssey-select"
                  >
                    {PACKAGE_STATUSES.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="odyssey-label">Destino principal *</label>
                <input
                  type="text"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  placeholder="Ex.: Porto de Galinhas - PE"
                  className="odyssey-input"
                  required
                />
                {errors.destination && (
                  <p className="text-[11px] text-red-300 mt-1">{errors.destination}</p>
                )}
              </div>

              <div>
                <label className="odyssey-label">Cidade/aeroporto de origem</label>
                <input
                  type="text"
                  value={originCity}
                  onChange={(e) => setOriginCity(e.target.value)}
                  placeholder="Ex.: Presidente Prudente / GRU"
                  className="odyssey-input"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="odyssey-label">Data de ida (opcional)</label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => handleDateChange(e.target.value, endDate)}
                    className="odyssey-input font-mono"
                  />
                  {errors.startDate && (
                    <p className="text-[11px] text-red-300 mt-1">{errors.startDate}</p>
                  )}
                </div>
                <div>
                  <label className="odyssey-label">Data de retorno</label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => handleDateChange(startDate, e.target.value)}
                    className="odyssey-input font-mono"
                  />
                  {errors.endDate && (
                    <p className="text-[11px] text-red-300 mt-1">{errors.endDate}</p>
                  )}
                </div>
              </div>

              <div>
                <label className="odyssey-label">Período / referência de saídas</label>
                <input
                  type="text"
                  value={departurePeriodLabel}
                  onChange={(e) => setDeparturePeriodLabel(e.target.value)}
                  placeholder="Ex.: Temporada Julho 2026 ou Feriado Tiradentes"
                  className="odyssey-input"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 md:col-span-2">
                <div>
                  <label className="odyssey-label">Dias</label>
                  <input
                    type="number"
                    min={1}
                    value={durationDays}
                    onChange={(e) => setDurationDays(Math.max(1, Number(e.target.value) || 1))}
                    className="odyssey-input font-mono"
                  />
                </div>
                <div>
                  <label className="odyssey-label">Noites</label>
                  <input
                    type="number"
                    min={0}
                    value={nightsCount}
                    onChange={(e) => setNightsCount(Math.max(0, Number(e.target.value) || 0))}
                    className="odyssey-input font-mono"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="odyssey-label">Base viajantes</label>
                  <input
                    type="number"
                    min={1}
                    value={travelersBaseCount}
                    onChange={(e) =>
                      setTravelersBaseCount(Math.max(1, Number(e.target.value) || 1))
                    }
                    className="odyssey-input font-mono"
                  />
                </div>
              </div>

              {dateDurationHint && !dateDurationHint.valid && (
                <div className="md:col-span-2 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-[11px] text-red-200">
                  A data de retorno está anterior à data de ida.
                </div>
              )}

              {dateDurationHint?.valid &&
                (dateDurationHint.nightsCount !== nightsCount ||
                  dateDurationHint.durationDays !== durationDays) && (
                  <div className="md:col-span-2 rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      As datas informadas correspondem a{' '}
                      <strong>
                        {dateDurationHint.durationDays} dia(s) / {dateDurationHint.nightsCount}{' '}
                        noite(s)
                      </strong>
                      .
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setNightsCount(dateDurationHint.nightsCount);
                        setDurationDays(dateDurationHint.durationDays);
                      }}
                      className="text-sky-300 hover:text-sky-200 font-medium underline"
                    >
                      Ajustar pelas datas
                    </button>
                  </div>
                )}

              {/* Imagem do card */}
              <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-end pt-1">
                <div>
                  <label className="odyssey-label">
                    Imagem do cartão (URL opcional ou arquivo local)
                  </label>
                  <input
                    type="url"
                    value={imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                    placeholder="https://... (deixe em branco para usar capa azul oceânico padrão)"
                    className="odyssey-input"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => imageFileInputRef.current?.click()}
                    className="odyssey-btn-outline h-10 px-3 text-xs"
                  >
                    <Upload className="w-3.5 h-3.5 text-sky-400" />
                    Enviar foto
                  </button>
                  {(imageDataUrl || imageUrl) && (
                    <button
                      type="button"
                      onClick={() => {
                        setImageDataUrl('');
                        setImageUrl('');
                      }}
                      className="odyssey-btn-outline h-10 px-3 text-xs text-slate-300"
                    >
                      Remover foto
                    </button>
                  )}
                  <input
                    ref={imageFileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleImageUpload}
                    className="hidden"
                  />
                </div>
              </div>

              {previewImage && (
                <div className="md:col-span-2 flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.02] p-2.5">
                  <img
                    src={previewImage}
                    alt="Prévia do pacote"
                    className="w-20 h-14 object-cover rounded-lg border border-white/10"
                  />
                  <div className="text-xs text-slate-300">
                    <span className="font-medium text-white flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5 text-sky-400" />
                      Imagem personalizada ativa no cartão do pacote
                    </span>
                    <span className="text-[11px] text-slate-400">
                      Exibida no topo do card com contraste para manter legibilidade.
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Bloco 2: Composição e Fornecedores */}
          <div className="rounded-xl border border-white/10 bg-white/[0.025] p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5" />
                  2. Componentes do pacote e fornecedores
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Vincule os serviços (aéreo, hotel, transfer, passeios) e seus custos unitários para somar automaticamente.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setComponents((prev) => [...prev, makeEmptyComponent()])}
                className="odyssey-btn-outline h-8 px-3 text-xs"
              >
                <Plus className="w-3.5 h-3.5 text-sky-400" />
                Adicionar item
              </button>
            </div>

            <div className="space-y-3">
              {components.map((comp, idx) => {
                const subtotal = comp.unitCostCents * Math.max(1, comp.quantity);
                return (
                  <div
                    key={comp.id}
                    className="rounded-xl border border-white/10 bg-slate-950/40 p-3 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-300">
                        Componente #{idx + 1}
                      </span>
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-xs font-semibold text-sky-300 tabular-nums">
                          Subtotal: {formatBRL(subtotal)}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeComponent(comp.id)}
                          className="text-slate-400 hover:text-red-300 p-1 rounded"
                          title="Remover item"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                      <div>
                        <label className="odyssey-label">Tipo</label>
                        <select
                          value={comp.type}
                          onChange={(e) =>
                            updateComponent(comp.id, {
                              type: e.target.value as PackageComponentType,
                            })
                          }
                          className="odyssey-select"
                        >
                          {PACKAGE_COMPONENT_TYPES.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="lg:col-span-2">
                        <label className="odyssey-label">Descrição do item</label>
                        <input
                          type="text"
                          value={comp.title}
                          onChange={(e) =>
                            updateComponent(comp.id, { title: e.target.value })
                          }
                          placeholder="Ex.: Passagem aérea ida/volta ou 3 diárias c/ café"
                          className="odyssey-input"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="odyssey-label">Qtd</label>
                          <input
                            type="number"
                            min={1}
                            value={comp.quantity}
                            onChange={(e) =>
                              updateComponent(comp.id, {
                                quantity: Math.max(1, Number(e.target.value) || 1),
                              })
                            }
                            className="odyssey-input font-mono"
                          />
                        </div>
                        <div>
                          <label className="odyssey-label">Custo unit.</label>
                          <MoneyInput
                            valueCents={comp.unitCostCents}
                            onChangeCents={(cents) =>
                              updateComponent(comp.id, { unitCostCents: cents })
                            }
                          />
                        </div>
                      </div>
                    </div>

                    <SupplierSelectorField
                      label="Fornecedor do componente"
                      supplierId={comp.supplierId}
                      supplierName={comp.supplierName}
                      appliedTerms={comp.appliedCommercialTerms}
                      onChange={({ supplierId: supId, supplierName: supName, appliedTerms }) =>
                        updateComponent(comp.id, {
                          supplierId: supId,
                          supplierName: supName,
                          appliedCommercialTerms: appliedTerms,
                        })
                      }
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bloco 3: Precificação e Margem */}
          <div className="rounded-xl border border-sky-400/20 bg-sky-500/[0.04] p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
                <Calculator className="w-3.5 h-3.5" />
                3. Custos adicionais e calculadora de preço
              </h3>

              <div className="view-tabs" role="group" aria-label="Modo de cálculo do pacote">
                <button
                  type="button"
                  aria-pressed={pricingMode === 'target_price'}
                  onClick={() => setPricingMode('target_price')}
                >
                  Definir preço de venda
                </button>
                <button
                  type="button"
                  aria-pressed={pricingMode === 'target_margin'}
                  onClick={() => setPricingMode('target_margin')}
                >
                  Calcular por margem (%)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="odyssey-label">Custos adicionais</label>
                <MoneyInput
                  valueCents={additionalCostsCents}
                  onChangeCents={setAdditionalCostsCents}
                />
              </div>

              <div>
                <label className="odyssey-label">Taxas e impostos</label>
                <MoneyInput
                  valueCents={taxesFeesCents}
                  onChangeCents={setTaxesFeesCents}
                />
              </div>

              {pricingMode === 'target_price' ? (
                <div>
                  <label className="odyssey-label">Preço final de venda (total)</label>
                  <MoneyInput
                    valueCents={salePriceCents}
                    onChangeCents={setSalePriceCents}
                  />
                </div>
              ) : (
                <div>
                  <label className="odyssey-label">Margem desejada (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={95}
                    step={0.5}
                    value={desiredMarginPercent}
                    onChange={(e) =>
                      setDesiredMarginPercent(
                        Math.min(95, Math.max(0, Number(e.target.value) || 0))
                      )
                    }
                    className="odyssey-input font-mono"
                  />
                  {errors.desiredMarginPercent && (
                    <p className="text-[11px] text-red-300 mt-1">
                      {errors.desiredMarginPercent}
                    </p>
                  )}
                </div>
              )}

              <div className="rounded-xl border border-white/10 bg-slate-950/50 px-3 py-2 flex flex-col justify-center">
                <span className="text-[10px] uppercase tracking-wider text-slate-400">
                  Preço / viajante ({travelersBaseCount} base)
                </span>
                <strong className="font-mono text-sm text-white tabular-nums">
                  {formatBRL(livePricing.pricePerTravelerCents)}
                </strong>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-white/10 text-xs">
              <div className="rounded-lg bg-slate-950/50 px-3 py-2 border border-white/5">
                <span className="text-[11px] text-slate-400 block">Custo total</span>
                <strong className="font-mono text-white tabular-nums">
                  {formatBRL(livePricing.totalCostCents)}
                </strong>
              </div>
              <div className="rounded-lg bg-slate-950/50 px-3 py-2 border border-white/5">
                <span className="text-[11px] text-slate-400 block">
                  {pricingMode === 'target_margin' ? 'Preço sugerido' : 'Preço de venda'}
                </span>
                <strong className="font-mono text-sky-300 tabular-nums">
                  {formatBRL(livePricing.effectiveSalePriceCents)}
                </strong>
              </div>
              <div className="rounded-lg bg-slate-950/50 px-3 py-2 border border-white/5">
                <span className="text-[11px] text-slate-400 block">Lucro estimado</span>
                <strong
                  className={`font-mono tabular-nums ${
                    livePricing.estimatedProfitCents >= 0
                      ? 'text-emerald-400'
                      : 'text-red-400'
                  }`}
                >
                  {formatBRL(livePricing.estimatedProfitCents)}
                </strong>
              </div>
              <div className="rounded-lg bg-slate-950/50 px-3 py-2 border border-white/5">
                <span className="text-[11px] text-slate-400 block">Margem / Markup</span>
                <strong className="font-mono text-white tabular-nums">
                  {livePricing.marginPercent}% · {livePricing.markupPercent}%
                </strong>
              </div>
            </div>
          </div>

          {/* Bloco 4: Condições e Observações */}
          <div className="rounded-xl border border-white/10 bg-white/[0.025] p-4 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-sky-300">
              4. Itens inclusos e condições comerciais
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="odyssey-label">O que está incluso</label>
                <textarea
                  rows={2}
                  value={inclusions}
                  onChange={(e) => setInclusions(e.target.value)}
                  placeholder="Ex.: Passagem aérea, bagagem 23kg, 3 diárias com café e transfer..."
                  className="odyssey-textarea"
                />
              </div>
              <div>
                <label className="odyssey-label">Não incluso / extras</label>
                <textarea
                  rows={2}
                  value={exclusions}
                  onChange={(e) => setExclusions(e.target.value)}
                  placeholder="Ex.: Taxa de turismo local, passeios opcionais, refeições extras..."
                  className="odyssey-textarea"
                />
              </div>
              <div>
                <label className="odyssey-label">Condições de pagamento</label>
                <input
                  type="text"
                  value={paymentConditions}
                  onChange={(e) => setPaymentConditions(e.target.value)}
                  placeholder="Ex.: Entrada 20% + até 10x sem juros ou PIX com desconto"
                  className="odyssey-input"
                />
              </div>
              <div>
                <label className="odyssey-label">Política de cancelamento / remarcação</label>
                <input
                  type="text"
                  value={cancellationConditions}
                  onChange={(e) => setCancellationConditions(e.target.value)}
                  placeholder="Ex.: Reembolso integral até 30 dias antes do embarque"
                  className="odyssey-input"
                />
              </div>
              <div className="md:col-span-2">
                <label className="odyssey-label">Observações internas</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Anotações para a equipe comercial..."
                  className="odyssey-textarea"
                />
              </div>
            </div>
          </div>
        </form>

        <div className="px-5 py-3.5 border-t border-white/10 flex flex-wrap items-center justify-end gap-2.5 shrink-0 bg-slate-950/40">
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
            {saving
              ? 'Salvando...'
              : editingPackage
                ? 'Salvar alterações'
                : 'Cadastrar pacote'}
          </button>
        </div>
      </div>
    </div>
  );
};
