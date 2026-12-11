import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  ChevronDown,
  ChevronUp,
  Edit2,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  CostCategory,
  CostItem,
  CostStatus,
  CostUnitType,
  Excursion,
  PassengerCategoryMix,
  PricingConfig,
  StaffRole,
} from '../../types/domain';
import {
  calculateDriverCostCents,
  calculateStaffCostCents,
  derivePassengerMixFromBookings,
  evaluateExcursionPricing,
} from '../../domain/pricingEngine';
import { formatBRL } from '../../domain/money';
import { MoneyInput } from '../ui/MoneyInput';
import { ConfirmDialog, useToast } from '../ui/Feedback';
import { defaultExcursionService } from '../../services/excursionService';

interface ExcursionCalculatorPanelProps {
  excursion: Excursion;
  costs: CostItem[];
  realMix: PassengerCategoryMix;
  onUpdatePricingConfig: (config: PricingConfig) => Promise<void>;
  onCostsChanged: () => Promise<void>;
}

const CATEGORY_LABELS: Record<CostCategory, string> = {
  transporte: 'A. Transporte',
  motoristas: 'B. Motoristas',
  equipe: 'C. Funcionários e Equipe',
  hospedagem_alimentacao: 'D. Hospedagem e Alimentação',
  ingressos_passeios: 'E. Ingressos e Passeios',
  administrativo_comercial: 'F. Administrativo e Comercial',
};

const SUBCATEGORY_SUGGESTIONS: Record<CostCategory, string[]> = {
  transporte: [
    'Fretamento',
    'Combustível',
    'Pedágios',
    'Estacionamentos',
    'Taxas rodoviárias',
    'Deslocamentos adicionais',
    'Outros de transporte',
  ],
  motoristas: ['Motorista'],
  equipe: ['Guia', 'Coordenador', 'Monitor', 'Auxiliar', 'Outro profissional'],
  hospedagem_alimentacao: [
    'Hospedagem passageiros',
    'Hospedagem motoristas',
    'Hospedagem equipe',
    'Alimentação passageiros',
    'Alimentação equipe',
    'Café da manhã',
    'Almoço',
    'Jantar',
    'Refeições adicionais',
  ],
  ingressos_passeios: [
    'Ingressos adultos',
    'Ingressos infantis',
    'Cortesias',
    'Passeios opcionais',
    'Guias locais',
    'Taxas de visitação',
  ],
  administrativo_comercial: [
    'Divulgação',
    'Marketing',
    'Comissão comercial',
    'Taxas de cartão',
    'Impostos',
    'Seguro viagem',
    'Despesas administrativas',
    'Reserva para imprevistos',
    'Outros custos',
  ],
};

const UNIT_TYPE_LABELS: Record<CostUnitType, string> = {
  fixo: 'Fixo',
  variavel_passageiro: 'Variável por passageiro',
  por_motorista: 'Por motorista',
  por_funcionario: 'Por funcionário',
  por_diaria: 'Por diária',
  por_noite: 'Por noite',
  por_unidade: 'Por unidade',
  percentual_venda: 'Percentual sobre venda (%)',
  outro: 'Outro',
};

const COST_STATUS_LABELS: Record<CostStatus, string> = {
  previsto: 'Previsto',
  contratado: 'Contratado',
  incorrido: 'Incorrido',
  pago: 'Pago',
};

export const ExcursionCalculatorPanel: React.FC<ExcursionCalculatorPanelProps> = ({
  excursion,
  costs,
  realMix,
  onUpdatePricingConfig,
  onCostsChanged,
}) => {
  const { showToast } = useToast();
  const [config, setConfig] = useState<PricingConfig>(excursion.pricingConfig);
  const [savingConfig, setSavingConfig] = useState(false);

  const [useSimulatedMix, setUseSimulatedMix] = useState<boolean>(
    Boolean(excursion.pricingConfig.simulatedMix)
  );
  const [simMix, setSimMix] = useState<PassengerCategoryMix>(
    excursion.pricingConfig.simulatedMix ?? {
      payingAdults: Math.max(
        realMix.payingAdults,
        excursion.pricingConfig.minTargetPassengers || 20
      ),
      payingChildren: realMix.payingChildren,
      babies: realMix.babies,
      freePassengers: realMix.freePassengers,
      complimentary: realMix.complimentary,
    }
  );

  const [customOccupancy, setCustomOccupancy] = useState<number>(
    Math.max(1, Math.round(excursion.transport.totalCapacity * 0.6))
  );

  const [showFormulas, setShowFormulas] = useState(false);

  // Estado do formulario de custo
  const [costFormOpen, setCostFormOpen] = useState(false);
  const [editingCostId, setEditingCostId] = useState<string | undefined>(undefined);
  const [category, setCategory] = useState<CostCategory>('transporte');
  const [subcategory, setSubcategory] = useState('Fretamento');
  const [description, setDescription] = useState('');
  const [quantity, setQuantity] = useState<number>(1);
  const [unitValueCents, setUnitValueCents] = useState<number>(0);
  const [unitType, setUnitType] = useState<CostUnitType>('fixo');
  const [percentageRate, setPercentageRate] = useState<number>(0);
  const [costStatus, setCostStatus] = useState<CostStatus>('previsto');
  const [isFuelCost, setIsFuelCost] = useState(false);
  const [appliesToComplimentary, setAppliesToComplimentary] = useState(true);

  // Campos especificos Motorista
  const [driverName, setDriverName] = useState('');
  const [driverCount, setDriverCount] = useState(1);
  const [driverDailyRateCents, setDriverDailyRateCents] = useState(0);
  const [driverDays, setDriverDays] = useState(Math.max(1, excursion.nightsCount + 1));
  const [driverOvertimeCents, setDriverOvertimeCents] = useState(0);
  const [driverMealsCents, setDriverMealsCents] = useState(0);
  const [driverLodgingCents, setDriverLodgingCents] = useState(0);
  const [driverTravelCents, setDriverTravelCents] = useState(0);
  const [driverExtrasCents, setDriverExtrasCents] = useState(0);

  // Campos especificos Equipe
  const [staffName, setStaffName] = useState('');
  const [staffRole, setStaffRole] = useState<StaffRole>('guia');
  const [staffCount, setStaffCount] = useState(1);
  const [staffDailyRateCents, setStaffDailyRateCents] = useState(0);
  const [staffDays, setStaffDays] = useState(Math.max(1, excursion.nightsCount + 1));
  const [staffMealsCents, setStaffMealsCents] = useState(0);
  const [staffLodgingCents, setStaffLodgingCents] = useState(0);
  const [staffTransportCents, setStaffTransportCents] = useState(0);
  const [staffExtrasCents, setStaffExtrasCents] = useState(0);

  // Campos Ingressos
  const [ticketTarget, setTicketTarget] = useState<'adulto' | 'crianca' | 'cortesia' | 'todos'>('todos');

  const [costToDelete, setCostToDelete] = useState<CostItem | null>(null);

  const activeMix = useSimulatedMix ? simMix : realMix;

  const evaluation = useMemo(() => {
    return evaluateExcursionPricing({
      excursion: {
        nightsCount: excursion.nightsCount,
        transport: excursion.transport,
        pricingConfig: config,
      },
      costs,
      passengerMix: activeMix,
      customOccupancyCount: customOccupancy,
    });
  }, [excursion.nightsCount, excursion.transport, config, costs, activeMix, customOccupancy]);

  const handlePersistConfig = async (
    nextConfig: PricingConfig,
    nextUseSim = useSimulatedMix,
    nextSimMix = simMix
  ) => {
    const payload: PricingConfig = {
      ...nextConfig,
      simulatedMix: nextUseSim ? nextSimMix : null,
    };
    setConfig(payload);
    setSavingConfig(true);
    await onUpdatePricingConfig(payload);
    setSavingConfig(false);
  };

  const resetCostForm = (targetCat: CostCategory = 'transporte') => {
    setEditingCostId(undefined);
    setCategory(targetCat);
    setSubcategory(SUBCATEGORY_SUGGESTIONS[targetCat][0] || '');
    setDescription('');
    setQuantity(1);
    setUnitValueCents(0);
    setUnitType(
      targetCat === 'ingressos_passeios'
        ? 'variavel_passageiro'
        : targetCat === 'motoristas'
          ? 'por_motorista'
          : targetCat === 'equipe'
            ? 'por_funcionario'
            : 'fixo'
    );
    setPercentageRate(0);
    setCostStatus('previsto');
    setIsFuelCost(false);
    setAppliesToComplimentary(true);
    setDriverName('');
    setDriverCount(1);
    setDriverDailyRateCents(0);
    setDriverDays(Math.max(1, excursion.nightsCount + 1));
    setDriverOvertimeCents(0);
    setDriverMealsCents(0);
    setDriverLodgingCents(0);
    setDriverTravelCents(0);
    setDriverExtrasCents(0);
    setStaffName('');
    setStaffRole('guia');
    setStaffCount(1);
    setStaffDailyRateCents(0);
    setStaffDays(Math.max(1, excursion.nightsCount + 1));
    setStaffMealsCents(0);
    setStaffLodgingCents(0);
    setStaffTransportCents(0);
    setStaffExtrasCents(0);
    setTicketTarget('todos');
  };

  const openEditCost = (item: CostItem) => {
    setEditingCostId(item.id);
    setCategory(item.category);
    setSubcategory(item.subcategory);
    setDescription(item.description);
    setQuantity(item.quantity);
    setUnitValueCents(item.unitValueCents);
    setUnitType(item.unitType);
    setPercentageRate(item.percentageRate ?? 0);
    setCostStatus(item.status);
    setIsFuelCost(Boolean(item.isFuelCost));
    setAppliesToComplimentary(item.appliesToComplimentary ?? true);

    if (item.driverDetails) {
      setDriverName(item.driverDetails.driverName);
      setDriverCount(item.driverDetails.driverCount);
      setDriverDailyRateCents(item.driverDetails.dailyRateCents);
      setDriverDays(item.driverDetails.days);
      setDriverOvertimeCents(item.driverDetails.overtimeCents);
      setDriverMealsCents(item.driverDetails.mealsCents);
      setDriverLodgingCents(item.driverDetails.lodgingCents);
      setDriverTravelCents(item.driverDetails.travelCents);
      setDriverExtrasCents(item.driverDetails.extrasCents);
    }

    if (item.staffDetails) {
      setStaffName(item.staffDetails.staffName);
      setStaffRole(item.staffDetails.role);
      setStaffCount(item.staffDetails.staffCount);
      setStaffDailyRateCents(item.staffDetails.dailyRateCents);
      setStaffDays(item.staffDetails.days);
      setStaffMealsCents(item.staffDetails.mealsCents);
      setStaffLodgingCents(item.staffDetails.lodgingCents);
      setStaffTransportCents(item.staffDetails.transportCents);
      setStaffExtrasCents(item.staffDetails.extrasCents);
    }

    if (item.ticketDetails) {
      setTicketTarget(item.ticketDetails.targetCategory);
    }

    setCostFormOpen(true);
  };

  const handleSaveCost = async (e: React.FormEvent) => {
    e.preventDefault();

    const finalDescription =
      description.trim() ||
      (category === 'motoristas' && driverName.trim()
        ? `Motorista: ${driverName.trim()}`
        : category === 'equipe' && staffName.trim()
          ? `${subcategory}: ${staffName.trim()}`
          : subcategory);

    const payload: Omit<CostItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string } = {
      id: editingCostId,
      excursionId: excursion.id,
      category,
      subcategory,
      description: finalDescription,
      quantity: Math.max(0.01, quantity),
      unitValueCents,
      unitType,
      percentageRate: unitType === 'percentual_venda' ? percentageRate : undefined,
      status: costStatus,
      isFuelCost: category === 'transporte' && (isFuelCost || subcategory.toLowerCase().includes('combust')),
      appliesToComplimentary,
    };

    if (category === 'motoristas') {
      payload.driverDetails = {
        driverName: driverName.trim() || 'Motorista principal',
        driverCount: Math.max(1, driverCount),
        dailyRateCents: driverDailyRateCents,
        days: Math.max(1, driverDays),
        overtimeCents: driverOvertimeCents,
        mealsCents: driverMealsCents,
        lodgingCents: driverLodgingCents,
        travelCents: driverTravelCents,
        extrasCents: driverExtrasCents,
      };
      payload.unitValueCents = calculateDriverCostCents({
        ...payload,
        id: 'tmp',
        createdAt: '',
        updatedAt: '',
      });
      payload.quantity = 1;
      payload.unitType = 'por_motorista';
    }

    if (category === 'equipe') {
      payload.staffDetails = {
        staffName: staffName.trim() || subcategory,
        role: staffRole,
        staffCount: Math.max(1, staffCount),
        dailyRateCents: staffDailyRateCents,
        days: Math.max(1, staffDays),
        mealsCents: staffMealsCents,
        lodgingCents: staffLodgingCents,
        transportCents: staffTransportCents,
        extrasCents: staffExtrasCents,
      };
      payload.unitValueCents = calculateStaffCostCents({
        ...payload,
        id: 'tmp',
        createdAt: '',
        updatedAt: '',
      });
      payload.quantity = 1;
      payload.unitType = 'por_funcionario';
    }

    if (category === 'ingressos_passeios') {
      payload.ticketDetails = {
        targetCategory: ticketTarget,
        ticketType: 'ingresso',
      };
    }

    await defaultExcursionService.saveCostItem(payload);
    await onCostsChanged();
    showToast(
      'success',
      editingCostId ? 'Custo atualizado' : 'Custo adicionado',
      `${finalDescription} salvo na calculadora.`
    );
    setCostFormOpen(false);
    resetCostForm(category);
  };

  const handleConfirmDeleteCost = async () => {
    if (!costToDelete) return;
    const res = await defaultExcursionService.deleteCostItem(
      excursion.id,
      costToDelete.id
    );
    if (!res.deleted) {
      showToast('error', 'Operação bloqueada', res.error);
    } else {
      await onCostsChanged();
      showToast('success', 'Custo removido');
    }
    setCostToDelete(null);
  };

  return (
    <div className="space-y-6">
      {/* 10.7 Resumo da Calculadora */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Custo total previsto</p>
          <p className="mt-1 font-display text-xl font-bold text-slate-900 tabular-nums">
            {formatBRL(evaluation.totalCostsCents)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
            Fixo: {formatBRL(evaluation.fixedCostsCents)} · Var.:{' '}
            {formatBRL(evaluation.variableCostsCents)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Preço sugerido / Atual</p>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-display text-xl font-bold text-[#0B3B60] tabular-nums">
              {formatBRL(evaluation.suggestedPriceCents)}
            </span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              / {formatBRL(evaluation.currentSalePriceCents)}
            </span>
          </div>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
            Custo/pagante: {formatBRL(evaluation.costPerPayingPassengerCents)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Lucro e Margem projetados</p>
          <p
            className={`mt-1 font-display text-xl font-bold tabular-nums ${
              evaluation.projectedProfitCents >= 0 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {formatBRL(evaluation.projectedProfitCents)}
          </p>
          <p className="mt-1 text-[11px] text-slate-600 font-mono tabular-nums">
            Margem: {evaluation.marginPercent.toFixed(1)}% · Markup:{' '}
            {evaluation.markupPercent.toFixed(1)}%
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Ponto de equilíbrio</p>
          <p className="mt-1 font-display text-xl font-bold text-slate-900 tabular-nums">
            {evaluation.breakEvenPassengers === null
              ? 'Inviável'
              : `${evaluation.breakEvenPassengers} pag.`}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
            Meta mín.: {evaluation.minTargetPassengers} · Cap. oper.:{' '}
            {evaluation.operationalCapacity}
          </p>
        </div>
      </section>

      {evaluation.suggestedPriceWarning && (
        <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg flex items-start gap-2.5 text-xs text-amber-800">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{evaluation.suggestedPriceWarning}</span>
        </div>
      )}

      {/* Parametros de Precificacao e Base de Passageiros */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Parâmetros de precificação e encargos
            </h3>
            {savingConfig && (
              <span className="text-[11px] text-slate-500">Salvando...</span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Preço de venda atual (Adulto)
              </label>
              <MoneyInput
                valueCents={config.currentSalePriceCents}
                onChangeCents={(cents) =>
                  handlePersistConfig({ ...config, currentSalePriceCents: cents })
                }
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tarifa criança (opcional)
              </label>
              <MoneyInput
                valueCents={config.childSalePriceCents}
                onChangeCents={(cents) =>
                  handlePersistConfig({ ...config, childSalePriceCents: cents })
                }
                placeholder="Mesmo valor adulto"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Meta mínima de pagantes
              </label>
              <input
                type="number"
                min={1}
                value={config.minTargetPassengers}
                onChange={(e) =>
                  handlePersistConfig({
                    ...config,
                    minTargetPassengers: Math.max(1, Number(e.target.value) || 1),
                  })
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Objetivo do preço sugerido
              </label>
              <div className="flex gap-2">
                <select
                  value={config.pricingGoalMode}
                  onChange={(e) =>
                    handlePersistConfig({
                      ...config,
                      pricingGoalMode: e.target.value as 'margin' | 'profit',
                    })
                  }
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                >
                  <option value="margin">Margem (%)</option>
                  <option value="profit">Lucro (R$)</option>
                </select>
                {config.pricingGoalMode === 'margin' ? (
                  <input
                    type="number"
                    min={0}
                    max={95}
                    step="0.5"
                    value={config.desiredMarginPercent}
                    onChange={(e) =>
                      handlePersistConfig({
                        ...config,
                        desiredMarginPercent: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="flex-1 min-w-0 rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums"
                  />
                ) : (
                  <MoneyInput
                    valueCents={config.desiredProfitCents}
                    onChangeCents={(cents) =>
                      handlePersistConfig({ ...config, desiredProfitCents: cents })
                    }
                    className="flex-1 min-w-0"
                  />
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Impostos sobre venda (%)
              </label>
              <input
                type="number"
                min={0}
                max={60}
                step="0.1"
                value={config.salesTaxPercent}
                onChange={(e) =>
                  handlePersistConfig({
                    ...config,
                    salesTaxPercent: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Taxas de cartão (%)
              </label>
              <input
                type="number"
                min={0}
                max={40}
                step="0.1"
                value={config.cardFeePercent}
                onChange={(e) =>
                  handlePersistConfig({
                    ...config,
                    cardFeePercent: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Comissões sobre venda (%)
              </label>
              <input
                type="number"
                min={0}
                max={50}
                step="0.1"
                value={config.commissionPercent}
                onChange={(e) =>
                  handlePersistConfig({
                    ...config,
                    commissionPercent: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>

            <div className="flex items-end pb-1">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.fuelIncludedInCharter}
                  onChange={(e) =>
                    handlePersistConfig({
                      ...config,
                      fuelIncludedInCharter: e.target.checked,
                    })
                  }
                  className="rounded border-slate-300 text-[#0B3B60] focus:ring-[#0B3B60]"
                />
                Combustível incluso no fretamento
              </label>
            </div>
          </div>
        </section>

        {/* Base de Passageiros & Categorias (10.6) */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Base de passageiros e cortesias
              </h3>
              <p className="text-xs text-slate-500">
                Gratuitos e cortesias consomem assento e custos aplicáveis, sem gerar receita.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
              <button
                type="button"
                onClick={() => {
                  setUseSimulatedMix(false);
                  handlePersistConfig(config, false, simMix);
                }}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  !useSimulatedMix
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                Reservas reais
              </button>
              <button
                type="button"
                onClick={() => {
                  setUseSimulatedMix(true);
                  handlePersistConfig(config, true, simMix);
                }}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  useSimulatedMix
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                Simular mix
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {(
              [
                ['payingAdults', 'Adultos pag.'],
                ['payingChildren', 'Crianças pag.'],
                ['babies', 'Bebês'],
                ['freePassengers', 'Gratuitos'],
                ['complimentary', 'Cortesias'],
              ] as const
            ).map(([field, label]) => (
              <div key={field}>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  {label}
                </label>
                <input
                  type="number"
                  min={0}
                  disabled={!useSimulatedMix}
                  value={activeMix[field]}
                  onChange={(e) => {
                    const nextMix = {
                      ...simMix,
                      [field]: Math.max(0, Number(e.target.value) || 0),
                    };
                    setSimMix(nextMix);
                    handlePersistConfig(config, true, nextMix);
                  }}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm font-mono tabular-nums disabled:bg-slate-50 disabled:text-slate-600"
                />
              </div>
            ))}
          </div>

          {/* Consolidado por categoria e situacao */}
          <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="space-y-1.5">
              <p className="font-semibold text-slate-700">Totais por categoria</p>
              <div className="flex justify-between text-slate-600">
                <span>Transporte</span>
                <span className="font-mono tabular-nums">
                  {formatBRL(evaluation.byCategory.transporte)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Motoristas + Equipe</span>
                <span className="font-mono tabular-nums">
                  {formatBRL(evaluation.teamTotalCostsCents)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Hospedagem / Alim.</span>
                <span className="font-mono tabular-nums">
                  {formatBRL(evaluation.byCategory.hospedagem_alimentacao)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Ingressos / Passeios</span>
                <span className="font-mono tabular-nums">
                  {formatBRL(evaluation.byCategory.ingressos_passeios)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Adm. / Taxas / Comissões</span>
                <span className="font-mono tabular-nums">
                  {formatBRL(evaluation.byCategory.administrativo_comercial)}
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="font-semibold text-slate-700">Situação dos custos</p>
              <div className="flex justify-between text-slate-600">
                <span>Previsto</span>
                <span className="font-mono tabular-nums">
                  {formatBRL(evaluation.byStatus.previsto)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Contratado</span>
                <span className="font-mono tabular-nums">
                  {formatBRL(evaluation.byStatus.contratado)}
                </span>
              </div>
              <div className="flex justify-between text-amber-700">
                <span>Incorrido (não pago)</span>
                <span className="font-mono tabular-nums">
                  {formatBRL(evaluation.byStatus.incorrido)}
                </span>
              </div>
              <div className="flex justify-between text-emerald-700 font-medium">
                <span>Efetivamente pago</span>
                <span className="font-mono tabular-nums">
                  {formatBRL(evaluation.byStatus.pago)}
                </span>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Lancamento e Lista de Custos */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Estrutura de custos da excursão
            </h3>
            <p className="text-xs text-slate-500">
              Todos os lançamentos alimentam automaticamente o motor de precificação
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              resetCostForm('transporte');
              setCostFormOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0B3B60] hover:bg-[#082F4F] text-white text-xs font-medium rounded-lg transition-colors"
          >
            <Plus className="w-4 h-4" />
            Adicionar custo
          </button>
        </div>

        {costFormOpen && (
          <form
            onSubmit={handleSaveCost}
            className="p-5 bg-slate-50 border-b border-slate-200 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-slate-900">
                {editingCostId ? 'Editar lançamento de custo' : 'Novo lançamento de custo'}
              </h4>
              <button
                type="button"
                onClick={() => setCostFormOpen(false)}
                className="text-xs text-slate-500 hover:text-slate-800"
              >
                Fechar
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Categoria
                </label>
                <select
                  value={category}
                  onChange={(e) => {
                    const cat = e.target.value as CostCategory;
                    setCategory(cat);
                    setSubcategory(SUBCATEGORY_SUGGESTIONS[cat][0] || '');
                    if (cat === 'motoristas') setUnitType('por_motorista');
                    else if (cat === 'equipe') setUnitType('por_funcionario');
                    else if (cat === 'ingressos_passeios')
                      setUnitType('variavel_passageiro');
                    else setUnitType('fixo');
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {(Object.keys(CATEGORY_LABELS) as CostCategory[]).map((cat) => (
                    <option key={cat} value={cat}>
                      {CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Item / Subcategoria
                </label>
                <select
                  value={subcategory}
                  onChange={(e) => setSubcategory(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {SUBCATEGORY_SUGGESTIONS[category].map((sub) => (
                    <option key={sub} value={sub}>
                      {sub}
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
                  placeholder={`Ex: ${subcategory}`}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Situação do custo
                </label>
                <select
                  value={costStatus}
                  onChange={(e) => setCostStatus(e.target.value as CostStatus)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {(Object.keys(COST_STATUS_LABELS) as CostStatus[]).map((st) => (
                    <option key={st} value={st}>
                      {COST_STATUS_LABELS[st]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Formulario dedicado para Motoristas */}
            {category === 'motoristas' ? (
              <div className="p-4 bg-white border border-slate-200 rounded-lg space-y-3">
                <p className="text-xs font-semibold text-[#0B3B60]">
                  Detalhamento do motorista (cálculo automático)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Nome / Identificação
                    </label>
                    <input
                      type="text"
                      value={driverName}
                      onChange={(e) => setDriverName(e.target.value)}
                      placeholder="Nome do motorista"
                      className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Qtd. motoristas
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={driverCount}
                      onChange={(e) => setDriverCount(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Valor da diária
                    </label>
                    <MoneyInput
                      valueCents={driverDailyRateCents}
                      onChangeCents={setDriverDailyRateCents}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Qtd. de dias
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={driverDays}
                      onChange={(e) => setDriverDays(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Horas extras
                    </label>
                    <MoneyInput
                      valueCents={driverOvertimeCents}
                      onChangeCents={setDriverOvertimeCents}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Alimentação
                    </label>
                    <MoneyInput
                      valueCents={driverMealsCents}
                      onChangeCents={setDriverMealsCents}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Hospedagem
                    </label>
                    <MoneyInput
                      valueCents={driverLodgingCents}
                      onChangeCents={setDriverLodgingCents}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Deslocamentos
                    </label>
                    <MoneyInput
                      valueCents={driverTravelCents}
                      onChangeCents={setDriverTravelCents}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Outros adicionais
                    </label>
                    <MoneyInput
                      valueCents={driverExtrasCents}
                      onChangeCents={setDriverExtrasCents}
                    />
                  </div>
                </div>
                <p className="text-xs text-slate-700 font-mono tabular-nums">
                  Total calculado:{' '}
                  <strong>
                    {formatBRL(
                      driverCount * driverDailyRateCents * driverDays +
                        driverOvertimeCents +
                        driverMealsCents +
                        driverLodgingCents +
                        driverTravelCents +
                        driverExtrasCents
                    )}
                  </strong>
                </p>
              </div>
            ) : category === 'equipe' ? (
              <div className="p-4 bg-white border border-slate-200 rounded-lg space-y-3">
                <p className="text-xs font-semibold text-[#0B3B60]">
                  Detalhamento de equipe / funcionário (cálculo automático)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Identificação / Nome
                    </label>
                    <input
                      type="text"
                      value={staffName}
                      onChange={(e) => setStaffName(e.target.value)}
                      placeholder="Nome do profissional"
                      className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Função
                    </label>
                    <select
                      value={staffRole}
                      onChange={(e) => setStaffRole(e.target.value as StaffRole)}
                      className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                    >
                      <option value="guia">Guia</option>
                      <option value="coordenador">Coordenador</option>
                      <option value="monitor">Monitor</option>
                      <option value="auxiliar">Auxiliar</option>
                      <option value="outro">Outro</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Quantidade
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={staffCount}
                      onChange={(e) => setStaffCount(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Valor da diária
                    </label>
                    <MoneyInput
                      valueCents={staffDailyRateCents}
                      onChangeCents={setStaffDailyRateCents}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Dias
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={staffDays}
                      onChange={(e) => setStaffDays(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Alimentação
                    </label>
                    <MoneyInput
                      valueCents={staffMealsCents}
                      onChangeCents={setStaffMealsCents}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Hospedagem
                    </label>
                    <MoneyInput
                      valueCents={staffLodgingCents}
                      onChangeCents={setStaffLodgingCents}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Transporte
                    </label>
                    <MoneyInput
                      valueCents={staffTransportCents}
                      onChangeCents={setStaffTransportCents}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Extras
                    </label>
                    <MoneyInput
                      valueCents={staffExtrasCents}
                      onChangeCents={setStaffExtrasCents}
                    />
                  </div>
                </div>
                <p className="text-xs text-slate-700 font-mono tabular-nums">
                  Total calculado:{' '}
                  <strong>
                    {formatBRL(
                      staffCount * staffDailyRateCents * staffDays +
                        staffMealsCents +
                        staffLodgingCents +
                        staffTransportCents +
                        staffExtrasCents
                    )}
                  </strong>
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-end">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Tipo de custo
                  </label>
                  <select
                    value={unitType}
                    onChange={(e) => setUnitType(e.target.value as CostUnitType)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {(Object.keys(UNIT_TYPE_LABELS) as CostUnitType[]).map((ut) => (
                      <option key={ut} value={ut}>
                        {UNIT_TYPE_LABELS[ut]}
                      </option>
                    ))}
                  </select>
                </div>

                {unitType === 'percentual_venda' ? (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Percentual sobre venda (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.1"
                      value={percentageRate}
                      onChange={(e) =>
                        setPercentageRate(Math.max(0, Number(e.target.value) || 0))
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono"
                    />
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Quantidade
                      </label>
                      <input
                        type="number"
                        min={0.01}
                        step="1"
                        value={quantity}
                        onChange={(e) =>
                          setQuantity(Math.max(0.01, Number(e.target.value) || 1))
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Valor unitário
                      </label>
                      <MoneyInput
                        valueCents={unitValueCents}
                        onChangeCents={setUnitValueCents}
                      />
                    </div>
                  </>
                )}

                {category === 'ingressos_passeios' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Categoria de passageiro
                    </label>
                    <select
                      value={ticketTarget}
                      onChange={(e) =>
                        setTicketTarget(
                          e.target.value as 'adulto' | 'crianca' | 'cortesia' | 'todos'
                        )
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="todos">Todos os passageiros</option>
                      <option value="adulto">Somente adultos</option>
                      <option value="crianca">Somente crianças</option>
                      <option value="cortesia">Cortesias / Gratuitos</option>
                    </select>
                  </div>
                )}

                {category === 'transporte' && (
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 pb-2">
                    <input
                      type="checkbox"
                      checked={isFuelCost || subcategory.toLowerCase().includes('combust')}
                      onChange={(e) => setIsFuelCost(e.target.checked)}
                    />
                    Item de combustível
                  </label>
                )}

                {unitType === 'variavel_passageiro' && (
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 pb-2">
                    <input
                      type="checkbox"
                      checked={appliesToComplimentary}
                      onChange={(e) => setAppliesToComplimentary(e.target.checked)}
                    />
                    Incidir em cortesias/gratuitos
                  </label>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCostFormOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-[#0B3B60] hover:bg-[#082F4F] rounded-lg"
              >
                {editingCostId ? 'Salvar alterações' : 'Incluir custo'}
              </button>
            </div>
          </form>
        )}

        {evaluation.evaluatedItems.length === 0 ? (
          <div className="p-8 text-center">
            <Calculator className="w-7 h-7 text-slate-300 mx-auto" />
            <p className="mt-2 text-sm font-medium text-slate-800">
              Nenhum custo cadastrado nesta excursão
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Adicione fretamento, motoristas, equipe, hospedagem, ingressos e despesas comerciais para calcular a precificação.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Categoria / Descrição</th>
                  <th className="py-2.5 px-4">Tipo</th>
                  <th className="py-2.5 px-4 text-right">Qtd × Unitário</th>
                  <th className="py-2.5 px-4">Situação</th>
                  <th className="py-2.5 px-4 text-right">Total calculado</th>
                  <th className="py-2.5 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {evaluation.evaluatedItems.map((line) => (
                  <tr
                    key={line.item.id}
                    className={`hover:bg-slate-50/70 ${
                      line.ignoredDueToFuelInclusion ? 'opacity-55' : ''
                    }`}
                  >
                    <td className="py-2.5 px-4">
                      <p className="font-medium text-slate-900">{line.item.description}</p>
                      <p className="text-xs text-slate-500">
                        {CATEGORY_LABELS[line.item.category]} · {line.item.subcategory}
                        {line.ignoredDueToFuelInclusion &&
                          ' · Desconsiderado (combustível incluso no fretamento)'}
                      </p>
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600">
                      {UNIT_TYPE_LABELS[line.item.unitType]}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-slate-600">
                      {line.item.unitType === 'percentual_venda'
                        ? `${line.item.percentageRate ?? 0}%`
                        : `${line.item.quantity} × ${formatBRL(line.item.unitValueCents)}`}
                    </td>
                    <td className="py-2.5 px-4 text-xs font-medium text-slate-700">
                      {COST_STATUS_LABELS[line.item.status]}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums text-slate-900">
                      {formatBRL(line.computedTotalCents)}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEditCost(line.item)}
                        className="p-1.5 text-slate-500 hover:text-[#0B3B60] rounded"
                        title="Editar custo"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setCostToDelete(line.item)}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded"
                        title="Excluir custo"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 10.5 Simulacao de Ocupacao */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Simulação de ocupação e viabilidade
            </h3>
            <p className="text-xs text-slate-500">
              Considera custos fixos, variáveis por passageiro, taxas de venda e capacidade real ({evaluation.operationalCapacity} assentos)
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <label className="text-slate-600 font-medium">
              Simulação personalizada (pagantes):
            </label>
            <input
              type="number"
              min={0}
              max={200}
              value={customOccupancy}
              onChange={(e) => setCustomOccupancy(Math.max(0, Number(e.target.value) || 0))}
              className="w-20 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-mono tabular-nums"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4">Cenário</th>
                <th className="py-2.5 px-4 text-right">Pagantes</th>
                <th className="py-2.5 px-4 text-right">Ocupação</th>
                <th className="py-2.5 px-4 text-right">Receita</th>
                <th className="py-2.5 px-4 text-right">Custos totais</th>
                <th className="py-2.5 px-4 text-right">Lucro / Prejuízo</th>
                <th className="py-2.5 px-4 text-right">Margem</th>
                <th className="py-2.5 px-4 text-right">Custo médio</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {evaluation.scenarios.map((sc) => (
                <tr key={sc.id} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-4 font-medium text-slate-900">
                    {sc.label}
                    {sc.exceedsCapacity && (
                      <span className="ml-2 text-[11px] text-red-600 font-normal">
                        (Acima da capacidade)
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {sc.payingPassengers}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                    {sc.occupancyPercent.toFixed(1)}%
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {formatBRL(sc.revenueCents)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                    {formatBRL(sc.totalCostsCents)}
                  </td>
                  <td
                    className={`py-2.5 px-4 text-right font-mono font-semibold tabular-nums ${
                      sc.profitCents >= 0 ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {formatBRL(sc.profitCents)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {sc.marginPercent.toFixed(1)}%
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                    {formatBRL(sc.avgCostPerPassengerCents)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Transparencia das formulas */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setShowFormulas((v) => !v)}
          className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-slate-50 transition-colors"
        >
          <span className="text-xs font-semibold text-slate-700">
            Fórmulas e memória de cálculo utilizadas pelo motor financeiro
          </span>
          {showFormulas ? (
            <ChevronUp className="w-4 h-4 text-slate-500" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-500" />
          )}
        </button>
        {showFormulas && (
          <div className="px-5 pb-4 pt-1 border-t border-slate-100 space-y-2 text-xs text-slate-600 font-mono">
            <p>{evaluation.formulas.suggestedPriceFormula}</p>
            <p>{evaluation.formulas.marginFormula}</p>
            <p>{evaluation.formulas.markupFormula}</p>
            <p>{evaluation.formulas.breakEvenFormula}</p>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(costToDelete)}
        title="Excluir lançamento de custo?"
        description={`Deseja remover "${costToDelete?.description}" da calculadora?`}
        confirmLabel="Excluir custo"
        onConfirm={handleConfirmDeleteCost}
        onCancel={() => setCostToDelete(null)}
      />
    </div>
  );
};
