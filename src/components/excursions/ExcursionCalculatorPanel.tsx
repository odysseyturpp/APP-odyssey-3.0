import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  Check,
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
import { calculateExcursionDays } from '../../domain/dates';
import {
  calculateDriverCostCents,
  calculateStaffCostCents,
  EvaluatedCostLine,
  evaluateExcursionPricing,
  PricingEngineResult,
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
  onConfigDraftSync?: (config: PricingConfig) => void;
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

function buildDefaultSimMix(
  excursion: Excursion,
  realMix: PassengerCategoryMix
): PassengerCategoryMix {
  if (excursion.pricingConfig.simulatedMix) {
    return {
      ...excursion.pricingConfig.simulatedMix,
      babiesWithSeat: excursion.pricingConfig.simulatedMix.babiesWithSeat ?? 0,
    };
  }
  return {
    payingAdults: Math.max(
      realMix.payingAdults,
      excursion.pricingConfig.minTargetPassengers || 20
    ),
    payingChildren: realMix.payingChildren,
    babies: realMix.babies,
    babiesWithSeat: realMix.babiesWithSeat ?? 0,
    freePassengers: realMix.freePassengers,
    complimentary: realMix.complimentary,
  };
}

function formatCostCalculationDetail(
  line: EvaluatedCostLine,
  evaluation: PricingEngineResult,
  mix: PassengerCategoryMix
): string {
  const { item } = line;
  if (line.ignoredDueToFuelInclusion) {
    return 'Incluso no fretamento';
  }
  if (item.unitType === 'percentual_venda') {
    return `${item.percentageRate ?? 0}% s/ venda`;
  }
  if (
    item.unitType === 'por_motorista' ||
    (item.category === 'motoristas' && item.driverDetails)
  ) {
    const d = item.driverDetails;
    if (!d) return `${item.quantity} × ${formatBRL(item.unitValueCents)}`;
    const extras =
      d.overtimeCents + d.mealsCents + d.lodgingCents + d.travelCents + d.extrasCents;
    const baseText =
      d.chargeBasis === 'fixo_viagem'
        ? `${d.driverCount} mot. × ${formatBRL(d.dailyRateCents)} (viagem)`
        : `${d.driverCount} mot. × ${d.days}d × ${formatBRL(d.dailyRateCents)}`;
    return extras > 0 ? `${baseText} + ${formatBRL(extras)}` : baseText;
  }
  if (
    item.unitType === 'por_funcionario' ||
    (item.category === 'equipe' && item.staffDetails)
  ) {
    const s = item.staffDetails;
    if (!s) return `${item.quantity} × ${formatBRL(item.unitValueCents)}`;
    const extras = s.mealsCents + s.lodgingCents + s.transportCents + s.extrasCents;
    const baseText =
      s.chargeBasis === 'fixo_viagem'
        ? `${s.staffCount} func. × ${formatBRL(s.dailyRateCents)} (viagem)`
        : `${s.staffCount} func. × ${s.days}d × ${formatBRL(s.dailyRateCents)}`;
    return extras > 0 ? `${baseText} + ${formatBRL(extras)}` : baseText;
  }
  if (item.unitType === 'por_diaria') {
    return `${item.quantity} × ${formatBRL(item.unitValueCents)} × ${evaluation.daysCount} diária(s)`;
  }
  if (item.unitType === 'por_noite') {
    return evaluation.nightsCount <= 0
      ? '0 noite(s) (bate-volta)'
      : `${item.quantity} × ${formatBRL(item.unitValueCents)} × ${evaluation.nightsCount} noite(s)`;
  }
  if (item.unitType === 'variavel_passageiro') {
    const paying = Math.max(0, mix.payingAdults) + Math.max(0, mix.payingChildren);
    const nonPayingSeated =
      Math.max(0, mix.freePassengers) +
      Math.max(0, mix.complimentary) +
      Math.max(0, mix.babiesWithSeat ?? 0);
    let pax = paying + (item.appliesToComplimentary ? nonPayingSeated : 0);
    if (item.ticketDetails) {
      if (item.ticketDetails.targetCategory === 'adulto') pax = Math.max(0, mix.payingAdults);
      else if (item.ticketDetails.targetCategory === 'crianca')
        pax = Math.max(0, mix.payingChildren);
      else if (item.ticketDetails.targetCategory === 'cortesia')
        pax = Math.max(0, mix.complimentary) + Math.max(0, mix.freePassengers);
      else pax = item.appliesToComplimentary === false ? paying : paying + nonPayingSeated;
    }
    return `${item.quantity} × ${formatBRL(item.unitValueCents)} × ${pax} pax`;
  }
  return `${item.quantity} × ${formatBRL(item.unitValueCents)}`;
}

export const ExcursionCalculatorPanel: React.FC<ExcursionCalculatorPanelProps> = ({
  excursion,
  costs,
  realMix,
  onUpdatePricingConfig,
  onConfigDraftSync,
  onCostsChanged,
}) => {
  const { showToast } = useToast();
  const [config, setConfig] = useState<PricingConfig>(excursion.pricingConfig);
  const [savingConfig, setSavingConfig] = useState(false);

  const [useSimulatedMix, setUseSimulatedMix] = useState<boolean>(
    Boolean(excursion.pricingConfig.simulatedMix)
  );
  const tripDays = calculateExcursionDays(
    excursion.departureDate,
    excursion.returnDate
  );

  const [simMix, setSimMix] = useState<PassengerCategoryMix>(() =>
    buildDefaultSimMix(excursion, realMix)
  );

  const [customOccupancy, setCustomOccupancy] = useState<number>(
    Math.max(1, Math.round(excursion.transport.totalCapacity * 0.6))
  );

  const [showFormulas, setShowFormulas] = useState(false);

  // Refs para persistência com debounce sem atrasar digitação
  const persistTimerRef = useRef<number | null>(null);
  const pendingPayloadRef = useRef<PricingConfig | null>(null);
  const onUpdatePricingConfigRef = useRef(onUpdatePricingConfig);
  onUpdatePricingConfigRef.current = onUpdatePricingConfig;

  const flushPendingConfig = async () => {
    if (persistTimerRef.current !== null) {
      window.clearTimeout(persistTimerRef.current);
      persistTimerRef.current = null;
    }
    const payload = pendingPayloadRef.current;
    if (!payload) return;
    pendingPayloadRef.current = null;
    setSavingConfig(true);
    try {
      await onUpdatePricingConfigRef.current(payload);
    } finally {
      setSavingConfig(false);
    }
  };

  // Sincroniza quando outra excursão é aberta no wizard
  const loadedExcursionIdRef = useRef(excursion.id);
  useEffect(() => {
    if (loadedExcursionIdRef.current !== excursion.id) {
      void flushPendingConfig();
      loadedExcursionIdRef.current = excursion.id;
      setConfig(excursion.pricingConfig);
      setUseSimulatedMix(Boolean(excursion.pricingConfig.simulatedMix));
      setSimMix(buildDefaultSimMix(excursion, realMix));
      setCustomOccupancy(Math.max(1, Math.round(excursion.transport.totalCapacity * 0.6)));
    }
  }, [
    excursion.id,
    excursion.pricingConfig,
    excursion.transport.totalCapacity,
    realMix,
  ]);

  useEffect(() => {
    return () => {
      if (persistTimerRef.current !== null) {
        window.clearTimeout(persistTimerRef.current);
        persistTimerRef.current = null;
      }
      if (pendingPayloadRef.current) {
        const pending = pendingPayloadRef.current;
        pendingPayloadRef.current = null;
        void onUpdatePricingConfigRef.current(pending);
      }
    };
  }, []);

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
  const [driverChargeBasis, setDriverChargeBasis] = useState<'diaria' | 'fixo_viagem'>('diaria');
  const [driverDailyRateCents, setDriverDailyRateCents] = useState(0);
  const [driverDays, setDriverDays] = useState(tripDays);
  const [driverOvertimeCents, setDriverOvertimeCents] = useState(0);
  const [driverMealsCents, setDriverMealsCents] = useState(0);
  const [driverLodgingCents, setDriverLodgingCents] = useState(0);
  const [driverTravelCents, setDriverTravelCents] = useState(0);
  const [driverExtrasCents, setDriverExtrasCents] = useState(0);

  // Campos especificos Equipe
  const [staffName, setStaffName] = useState('');
  const [staffRole, setStaffRole] = useState<StaffRole>('guia');
  const [staffCount, setStaffCount] = useState(1);
  const [staffChargeBasis, setStaffChargeBasis] = useState<'diaria' | 'fixo_viagem'>('diaria');
  const [staffDailyRateCents, setStaffDailyRateCents] = useState(0);
  const [staffDays, setStaffDays] = useState(tripDays);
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
        departureDate: excursion.departureDate,
        returnDate: excursion.returnDate,
        transport: excursion.transport,
        pricingConfig: config,
      },
      costs,
      passengerMix: activeMix,
      customOccupancyCount: customOccupancy,
    });
  }, [
    excursion.nightsCount,
    excursion.departureDate,
    excursion.returnDate,
    excursion.transport,
    config,
    costs,
    activeMix,
    customOccupancy,
  ]);

  const handlePersistConfig = (
    nextConfig: PricingConfig,
    nextUseSim = useSimulatedMix,
    nextSimMix = simMix,
    immediate = false
  ) => {
    const payload: PricingConfig = {
      ...nextConfig,
      simulatedMix: nextUseSim ? nextSimMix : null,
    };
    setConfig(payload);
    onConfigDraftSync?.(payload);
    pendingPayloadRef.current = payload;

    if (immediate) {
      void flushPendingConfig();
      return;
    }

    if (persistTimerRef.current !== null) {
      window.clearTimeout(persistTimerRef.current);
    }
    persistTimerRef.current = window.setTimeout(() => {
      void flushPendingConfig();
    }, 300);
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
    setDriverChargeBasis('diaria');
    setDriverDailyRateCents(0);
    setDriverDays(tripDays);
    setDriverOvertimeCents(0);
    setDriverMealsCents(0);
    setDriverLodgingCents(0);
    setDriverTravelCents(0);
    setDriverExtrasCents(0);
    setStaffName('');
    setStaffRole('guia');
    setStaffCount(1);
    setStaffChargeBasis('diaria');
    setStaffDailyRateCents(0);
    setStaffDays(tripDays);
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
      setDriverChargeBasis(item.driverDetails.chargeBasis ?? 'diaria');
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
      setStaffChargeBasis(item.staffDetails.chargeBasis ?? 'diaria');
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
        chargeBasis: driverChargeBasis,
        dailyRateCents: driverDailyRateCents,
        days: driverChargeBasis === 'fixo_viagem' ? 1 : Math.max(1, driverDays),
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
        chargeBasis: staffChargeBasis,
        dailyRateCents: staffDailyRateCents,
        days: staffChargeBasis === 'fixo_viagem' ? 1 : Math.max(1, staffDays),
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
      <section className="metrics metrics-4 mb-0!">
        <div className="metric">
          <div className="metric-label">Custo total previsto</div>
          <div className="metric-value money-value tabular-nums">
            {formatBRL(evaluation.totalCostsCents)}
          </div>
          <div className="metric-caption tabular-nums">
            Fixo: {formatBRL(evaluation.fixedCostsCents)} · Var.:{' '}
            {formatBRL(evaluation.variableCostsCents)}
          </div>
        </div>

        <div className="metric">
          <div className="metric-label">
            <span>Preço sugerido</span>
            {evaluation.suggestedPriceCents > 0 &&
              evaluation.suggestedPriceCents !== evaluation.currentSalePriceCents && (
                <button
                  type="button"
                  onClick={() => {
                    const nextChild =
                      config.childSalePriceCents > 0
                        ? evaluation.suggestedChildPriceCents
                        : config.childSalePriceCents;
                    handlePersistConfig(
                      {
                        ...config,
                        currentSalePriceCents: evaluation.suggestedPriceCents,
                        childSalePriceCents: nextChild,
                      },
                      useSimulatedMix,
                      simMix,
                      true
                    );
                    showToast(
                      'success',
                      'Preço sugerido aplicado',
                      `Valor de venda atualizado para ${formatBRL(evaluation.suggestedPriceCents)}.`
                    );
                  }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-500/20 border border-sky-400/35 text-[10px] font-semibold text-sky-200 hover:bg-sky-500/30 transition-colors"
                >
                  <Check className="w-3 h-3" />
                  Aplicar
                </button>
              )}
          </div>
          <div className="metric-value money-value text-sky-300! tabular-nums">
            {formatBRL(evaluation.suggestedPriceCents)}
          </div>
          <div className="metric-caption tabular-nums">
            Cobrado: <strong className="text-slate-200">{formatBRL(evaluation.currentSalePriceCents)}</strong>
            {(config.childSalePriceCents > 0 || activeMix.payingChildren > 0) &&
              ` · Criança: ${formatBRL(evaluation.suggestedChildPriceCents)}`}
            {' · '}Custo/pag.: {formatBRL(evaluation.costPerPayingPassengerCents)}
          </div>
        </div>

        <div className="metric">
          <div className="metric-label">Lucro e Margem projetados</div>
          <div
            className={`metric-value money-value tabular-nums ${
              evaluation.projectedProfitCents >= 0 ? 'positive' : 'danger-text'
            }`}
          >
            {formatBRL(evaluation.projectedProfitCents)}
          </div>
          <div className="metric-caption font-mono tabular-nums">
            Margem: {evaluation.marginPercent.toFixed(1)}% · Markup:{' '}
            {evaluation.markupPercent.toFixed(1)}%
          </div>
        </div>

        <div className="metric">
          <div className="metric-label">Ponto de equilíbrio</div>
          <div className="metric-value money-value tabular-nums">
            {evaluation.breakEvenPassengers === null
              ? 'Inviável'
              : `${evaluation.breakEvenPassengers} pag.`}
          </div>
          <div className="metric-caption tabular-nums">
            Meta mín.: {evaluation.minTargetPassengers} · Cap. oper.:{' '}
            {evaluation.operationalCapacity}
          </div>
        </div>
      </section>

      {evaluation.suggestedPriceWarning && (
        <div className="p-3.5 bg-amber-500/15 border border-amber-400/30 rounded-xl flex items-start gap-2.5 text-xs text-amber-200">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
          <span>{evaluation.suggestedPriceWarning}</span>
        </div>
      )}

      {evaluation.capacityAlert && (
        <div className="p-3.5 bg-red-500/15 border border-red-400/30 rounded-xl flex items-start gap-2.5 text-xs text-red-200">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-300" />
          <span>{evaluation.capacityAlert}</span>
        </div>
      )}

      {evaluation.duplicateFeeWarnings.length > 0 && (
        <div className="p-3.5 bg-amber-500/15 border border-amber-400/30 rounded-xl space-y-1 text-xs text-amber-200">
          <div className="flex items-center gap-2 font-semibold text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Atenção para possível duplicidade de taxas percentuais</span>
          </div>
          {evaluation.duplicateFeeWarnings.map((warn, i) => (
            <p key={i}>{warn}</p>
          ))}
        </div>
      )}

      {/* Parametros de Precificacao e Base de Passageiros */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="content-band space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-white">
              Parâmetros de precificação e encargos
            </h3>
            {savingConfig && (
              <span className="text-[11px] text-sky-300">Salvando...</span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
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
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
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
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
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
                className="odyssey-input font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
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
                  className="odyssey-select w-auto! px-2.5! text-xs!"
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
                    className="odyssey-input flex-1 min-w-0 font-mono tabular-nums"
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
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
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
                className="odyssey-input font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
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
                className="odyssey-input font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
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
                className="odyssey-input font-mono tabular-nums"
              />
            </div>

            <div className="flex items-end pb-1.5">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.fuelIncludedInCharter}
                  onChange={(e) =>
                    handlePersistConfig({
                      ...config,
                      fuelIncludedInCharter: e.target.checked,
                    })
                  }
                  className="rounded border-white/25 bg-black/30 text-sky-500 focus:ring-sky-400"
                />
                Combustível incluso no fretamento
              </label>
            </div>
          </div>
        </section>

        {/* Base de Passageiros & Categorias (10.6) */}
        <section className="content-band space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-semibold text-white">
                Base de passageiros e cortesias
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Gratuitos e cortesias consomem assento e custos aplicáveis, sem gerar receita.
              </p>
            </div>
            <div className="view-tabs view-tabs-equal" role="group" aria-label="Origem da base">
              <button
                type="button"
                aria-pressed={!useSimulatedMix}
                onClick={() => {
                  setUseSimulatedMix(false);
                  handlePersistConfig(config, false, simMix, true);
                }}
              >
                Reservas reais
              </button>
              <button
                type="button"
                aria-pressed={useSimulatedMix}
                onClick={() => {
                  setUseSimulatedMix(true);
                  handlePersistConfig(config, true, simMix, true);
                }}
              >
                Simular mix
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {(
              [
                ['payingAdults', 'Adultos pag.'],
                ['payingChildren', 'Crianças pag.'],
                ['babies', 'Bebês (colo)'],
                ['babiesWithSeat', 'Bebês c/ assento'],
                ['freePassengers', 'Gratuitos'],
                ['complimentary', 'Cortesias'],
              ] as const
            ).map(([field, label]) => (
              <div key={field}>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  {label}
                </label>
                <input
                  type="number"
                  min={0}
                  disabled={!useSimulatedMix}
                  value={activeMix[field] ?? 0}
                  onChange={(e) => {
                    const nextMix = {
                      ...simMix,
                      [field]: Math.max(0, Number(e.target.value) || 0),
                    };
                    setSimMix(nextMix);
                    handlePersistConfig(config, true, nextMix);
                  }}
                  className="odyssey-input px-2.5! py-1.5! font-mono tabular-nums"
                />
              </div>
            ))}
          </div>

          {/* Consolidado por categoria e situacao */}
          <div className="pt-3 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="space-y-1.5">
              <p className="font-semibold text-white">Totais por categoria</p>
              <div className="flex justify-between text-slate-300">
                <span>Transporte</span>
                <span className="font-mono tabular-nums text-white">
                  {formatBRL(evaluation.byCategory.transporte)}
                </span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>Motoristas + Equipe</span>
                <span className="font-mono tabular-nums text-white">
                  {formatBRL(evaluation.teamTotalCostsCents)}
                </span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>Hospedagem / Alim.</span>
                <span className="font-mono tabular-nums text-white">
                  {formatBRL(evaluation.byCategory.hospedagem_alimentacao)}
                </span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>Ingressos / Passeios</span>
                <span className="font-mono tabular-nums text-white">
                  {formatBRL(evaluation.byCategory.ingressos_passeios)}
                </span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>Adm. / Taxas / Comissões</span>
                <span className="font-mono tabular-nums text-white">
                  {formatBRL(evaluation.byCategory.administrativo_comercial)}
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="font-semibold text-white">Situação dos custos</p>
              <div className="flex justify-between text-slate-300">
                <span>Previsto</span>
                <span className="font-mono tabular-nums text-white">
                  {formatBRL(evaluation.byStatus.previsto)}
                </span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>Contratado</span>
                <span className="font-mono tabular-nums text-white">
                  {formatBRL(evaluation.byStatus.contratado)}
                </span>
              </div>
              <div className="flex justify-between text-amber-300">
                <span>Incorrido (não pago)</span>
                <span className="font-mono tabular-nums">
                  {formatBRL(evaluation.byStatus.incorrido)}
                </span>
              </div>
              <div className="flex justify-between text-emerald-400 font-medium">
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
      <section className="content-band space-y-5">
        <div className="section-heading flex-wrap">
          <div>
            <h2>Estrutura de custos da excursão</h2>
            <p>
              Todos os lançamentos alimentam automaticamente o motor de precificação
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              resetCostForm('transporte');
              setCostFormOpen(true);
            }}
            className="odyssey-btn-primary px-3.5 py-2 text-xs"
          >
            <Plus className="w-4 h-4" />
            Adicionar custo
          </button>
        </div>

        {costFormOpen && (
          <form
            onSubmit={handleSaveCost}
            className="p-5 bg-white/[0.03] border border-white/10 rounded-xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h4 className="text-sm font-semibold text-white">
                {editingCostId ? 'Editar lançamento de custo' : 'Novo lançamento de custo'}
              </h4>
              <button
                type="button"
                onClick={() => setCostFormOpen(false)}
                className="text-xs text-slate-400 hover:text-white transition-colors"
              >
                Fechar
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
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
                  className="odyssey-select"
                >
                  {(Object.keys(CATEGORY_LABELS) as CostCategory[]).map((cat) => (
                    <option key={cat} value={cat}>
                      {CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Item / Subcategoria
                </label>
                <select
                  value={subcategory}
                  onChange={(e) => setSubcategory(e.target.value)}
                  className="odyssey-select"
                >
                  {SUBCATEGORY_SUGGESTIONS[category].map((sub) => (
                    <option key={sub} value={sub}>
                      {sub}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Descrição
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={`Ex: ${subcategory}`}
                  className="odyssey-input"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Situação do custo
                </label>
                <select
                  value={costStatus}
                  onChange={(e) => setCostStatus(e.target.value as CostStatus)}
                  className="odyssey-select"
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
              <div className="p-4 bg-white/[0.03] border border-white/10 rounded-xl space-y-3">
                <p className="text-xs font-semibold text-sky-300">
                  Detalhamento do motorista (cálculo automático)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">
                      Nome / Identificação
                    </label>
                    <input
                      type="text"
                      value={driverName}
                      onChange={(e) => setDriverName(e.target.value)}
                      placeholder="Nome do motorista"
                      className="odyssey-input"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">
                      Qtd. motoristas
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={driverCount}
                      onChange={(e) => setDriverCount(Math.max(1, Number(e.target.value) || 1))}
                      className="odyssey-input font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">
                      Base de cobrança
                    </label>
                    <select
                      value={driverChargeBasis}
                      onChange={(e) =>
                        setDriverChargeBasis(e.target.value as 'diaria' | 'fixo_viagem')
                      }
                      className="odyssey-select text-xs"
                    >
                      <option value="diaria">Por diária</option>
                      <option value="fixo_viagem">Valor fixo por viagem</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">
                      {driverChargeBasis === 'fixo_viagem'
                        ? 'Valor por viagem'
                        : 'Valor da diária'}
                    </label>
                    <MoneyInput
                      valueCents={driverDailyRateCents}
                      onChangeCents={setDriverDailyRateCents}
                    />
                  </div>
                  {driverChargeBasis === 'diaria' && (
                    <div>
                      <label className="block text-[11px] font-medium text-slate-300 mb-1">
                        Qtd. de dias
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={driverDays}
                        onChange={(e) => setDriverDays(Math.max(1, Number(e.target.value) || 1))}
                        className="odyssey-input font-mono"
                      />
                    </div>
                  )}
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">
                      Horas extras
                    </label>
                    <MoneyInput
                      valueCents={driverOvertimeCents}
                      onChangeCents={setDriverOvertimeCents}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">
                      Alimentação
                    </label>
                    <MoneyInput
                      valueCents={driverMealsCents}
                      onChangeCents={setDriverMealsCents}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">
                      Hospedagem
                    </label>
                    <MoneyInput
                      valueCents={driverLodgingCents}
                      onChangeCents={setDriverLodgingCents}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">
                      Deslocamentos
                    </label>
                    <MoneyInput
                      valueCents={driverTravelCents}
                      onChangeCents={setDriverTravelCents}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">
                      Outros adicionais
                    </label>
                    <MoneyInput
                      valueCents={driverExtrasCents}
                      onChangeCents={setDriverExtrasCents}
                    />
                  </div>
                </div>
                <p className="text-xs text-slate-300 font-mono tabular-nums">
                  Total calculado:{' '}
                  <strong className="text-white">
                    {formatBRL(
                      driverCount *
                        driverDailyRateCents *
                        (driverChargeBasis === 'fixo_viagem' ? 1 : driverDays) +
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
              <div className="p-4 bg-white/[0.03] border border-white/10 rounded-xl space-y-3">
                <p className="text-xs font-semibold text-sky-300">
                  Detalhamento de equipe / funcionário (cálculo automático)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">
                      Identificação / Nome
                    </label>
                    <input
                      type="text"
                      value={staffName}
                      onChange={(e) => setStaffName(e.target.value)}
                      placeholder="Nome do profissional"
                      className="odyssey-input"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">
                      Função
                    </label>
                    <select
                      value={staffRole}
                      onChange={(e) => setStaffRole(e.target.value as StaffRole)}
                      className="odyssey-select"
                    >
                      <option value="guia">Guia</option>
                      <option value="coordenador">Coordenador</option>
                      <option value="monitor">Monitor</option>
                      <option value="auxiliar">Auxiliar</option>
                      <option value="outro">Outro</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">
                      Quantidade
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={staffCount}
                      onChange={(e) => setStaffCount(Math.max(1, Number(e.target.value) || 1))}
                      className="odyssey-input font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">
                      Base de cobrança
                    </label>
                    <select
                      value={staffChargeBasis}
                      onChange={(e) =>
                        setStaffChargeBasis(e.target.value as 'diaria' | 'fixo_viagem')
                      }
                      className="odyssey-select text-xs"
                    >
                      <option value="diaria">Por diária</option>
                      <option value="fixo_viagem">Valor fixo por viagem</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">
                      {staffChargeBasis === 'fixo_viagem'
                        ? 'Valor por viagem'
                        : 'Valor da diária'}
                    </label>
                    <MoneyInput
                      valueCents={staffDailyRateCents}
                      onChangeCents={setStaffDailyRateCents}
                    />
                  </div>
                  {staffChargeBasis === 'diaria' && (
                    <div>
                      <label className="block text-[11px] font-medium text-slate-300 mb-1">
                        Dias
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={staffDays}
                        onChange={(e) => setStaffDays(Math.max(1, Number(e.target.value) || 1))}
                        className="odyssey-input font-mono"
                      />
                    </div>
                  )}
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">
                      Alimentação
                    </label>
                    <MoneyInput
                      valueCents={staffMealsCents}
                      onChangeCents={setStaffMealsCents}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">
                      Hospedagem
                    </label>
                    <MoneyInput
                      valueCents={staffLodgingCents}
                      onChangeCents={setStaffLodgingCents}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">
                      Transporte
                    </label>
                    <MoneyInput
                      valueCents={staffTransportCents}
                      onChangeCents={setStaffTransportCents}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">
                      Extras
                    </label>
                    <MoneyInput
                      valueCents={staffExtrasCents}
                      onChangeCents={setStaffExtrasCents}
                    />
                  </div>
                </div>
                <p className="text-xs text-slate-300 font-mono tabular-nums">
                  Total calculado:{' '}
                  <strong className="text-white">
                    {formatBRL(
                      staffCount *
                        staffDailyRateCents *
                        (staffChargeBasis === 'fixo_viagem' ? 1 : staffDays) +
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
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Tipo de custo
                  </label>
                  <select
                    value={unitType}
                    onChange={(e) => setUnitType(e.target.value as CostUnitType)}
                    className="odyssey-select"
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
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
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
                      className="odyssey-input font-mono"
                    />
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">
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
                        className="odyssey-input font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">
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
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Categoria de passageiro
                    </label>
                    <select
                      value={ticketTarget}
                      onChange={(e) =>
                        setTicketTarget(
                          e.target.value as 'adulto' | 'crianca' | 'cortesia' | 'todos'
                        )
                      }
                      className="odyssey-select"
                    >
                      <option value="todos">Todos os passageiros</option>
                      <option value="adulto">Somente adultos</option>
                      <option value="crianca">Somente crianças</option>
                      <option value="cortesia">Cortesias / Gratuitos</option>
                    </select>
                  </div>
                )}

                {category === 'transporte' && (
                  <label className="inline-flex items-center gap-2 text-xs text-slate-200 pb-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isFuelCost || subcategory.toLowerCase().includes('combust')}
                      onChange={(e) => setIsFuelCost(e.target.checked)}
                      className="rounded border-white/25 bg-black/30 text-sky-500"
                    />
                    Item de combustível
                  </label>
                )}

                {unitType === 'variavel_passageiro' && (
                  <label className="inline-flex items-center gap-2 text-xs text-slate-200 pb-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={appliesToComplimentary}
                      onChange={(e) => setAppliesToComplimentary(e.target.checked)}
                      className="rounded border-white/25 bg-black/30 text-sky-500"
                    />
                    Incidir em cortesias/gratuitos
                  </label>
                )}
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setCostFormOpen(false)}
                className="odyssey-btn-outline w-full sm:w-auto px-4 py-2 text-xs"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="odyssey-btn-primary w-full sm:w-auto px-4 py-2 text-xs"
              >
                {editingCostId ? 'Salvar alterações' : 'Incluir custo'}
              </button>
            </div>
          </form>
        )}

        {evaluation.evaluatedItems.length === 0 ? (
          <div className="empty-state">
            <Calculator className="w-7 h-7" />
            <h3>Nenhum custo cadastrado nesta excursão</h3>
            <p>
              Adicione fretamento, motoristas, equipe, hospedagem, ingressos e despesas comerciais para calcular a precificação.
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="occupancy-table">
                <thead>
                  <tr>
                    <th>Categoria / Descrição</th>
                    <th>Tipo</th>
                    <th className="text-right!">Memória de cálculo</th>
                    <th className="pl-4!">Situação</th>
                    <th className="text-right!">Total calculado</th>
                    <th className="text-right! pr-0!">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {evaluation.evaluatedItems.map((line) => (
                    <tr
                      key={line.item.id}
                      className={line.ignoredDueToFuelInclusion ? 'opacity-55' : ''}
                    >
                      <td>
                        <p className="font-medium text-white">{line.item.description}</p>
                        <small>
                          {CATEGORY_LABELS[line.item.category]} · {line.item.subcategory}
                          {line.ignoredDueToFuelInclusion &&
                            ' · Desconsiderado (combustível incluso no fretamento)'}
                        </small>
                      </td>
                      <td className="text-xs text-slate-300">
                        {UNIT_TYPE_LABELS[line.item.unitType]}
                      </td>
                      <td className="text-right font-mono text-xs tabular-nums text-slate-300">
                        {formatCostCalculationDetail(line, evaluation, activeMix)}
                      </td>
                      <td className="pl-4! text-xs font-medium text-slate-200">
                        {COST_STATUS_LABELS[line.item.status]}
                      </td>
                      <td className="text-right font-mono font-semibold tabular-nums text-white">
                        {formatBRL(line.computedTotalCents)}
                      </td>
                      <td className="text-right whitespace-nowrap pr-0!">
                        <button
                          type="button"
                          onClick={() => openEditCost(line.item)}
                          className="p-1.5 text-slate-400 hover:text-sky-300 rounded transition-colors"
                          title="Editar custo"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setCostToDelete(line.item)}
                          className="p-1.5 text-slate-400 hover:text-red-400 rounded transition-colors"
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

            <div className="occupancy-mobile-list">
              {evaluation.evaluatedItems.map((line) => (
                <div
                  key={line.item.id}
                  className={`occupancy-mobile-card ${
                    line.ignoredDueToFuelInclusion ? 'opacity-60' : ''
                  }`}
                >
                  <div className="occupancy-mobile-head">
                    <div className="min-w-0">
                      <span className="block truncate font-semibold text-white">
                        {line.item.description}
                      </span>
                      <small className="block text-[11px] text-slate-400 mt-0.5">
                        {CATEGORY_LABELS[line.item.category]} · {line.item.subcategory}
                      </small>
                    </div>
                    <strong className="shrink-0 font-mono text-sm tabular-nums text-white">
                      {formatBRL(line.computedTotalCents)}
                    </strong>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 pt-1">
                    <span>
                      {UNIT_TYPE_LABELS[line.item.unitType]} · {COST_STATUS_LABELS[line.item.status]}
                    </span>
                    <span className="font-mono text-[11px] text-sky-200 tabular-nums">
                      {formatCostCalculationDetail(line, evaluation, activeMix)}
                    </span>
                  </div>

                  {line.ignoredDueToFuelInclusion && (
                    <p className="text-[11px] text-amber-300">
                      Desconsiderado (combustível incluso no fretamento)
                    </p>
                  )}

                  <div className="flex items-center gap-2 pt-2 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => openEditCost(line.item)}
                      className="odyssey-btn-outline flex-1 min-h-10 px-3 text-xs"
                    >
                      <Edit2 className="w-3.5 h-3.5 text-sky-400" />
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => setCostToDelete(line.item)}
                      className="inline-flex items-center justify-center gap-1.5 min-h-10 px-3 rounded-lg bg-red-500/15 border border-red-400/25 text-xs font-medium text-red-300 hover:bg-red-500/25 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Excluir
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      {/* 10.5 Simulacao de Ocupacao */}
      <section className="content-band space-y-4">
        <div className="section-heading flex-wrap">
          <div>
            <h2>Simulação de ocupação e viabilidade</h2>
            <p>
              Considera custos fixos, variáveis por passageiro, taxas de venda e capacidade real ({evaluation.operationalCapacity} assentos)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs w-full sm:w-auto justify-between sm:justify-end">
            <label className="text-slate-300 font-medium">
              Simulação personalizada (pagantes):
            </label>
            <input
              type="number"
              min={0}
              max={999}
              value={customOccupancy}
              onChange={(e) => setCustomOccupancy(Math.max(0, Number(e.target.value) || 0))}
              className="odyssey-input w-24! min-h-10! py-1! px-2.5! font-mono tabular-nums"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="occupancy-table">
            <thead>
              <tr>
                <th>Cenário</th>
                <th className="text-right!">Pagantes / Não pag.</th>
                <th className="text-right!">Ocupação</th>
                <th className="text-right!">Receita</th>
                <th className="text-right!">Custos totais</th>
                <th className="text-right!">Lucro / Prejuízo</th>
                <th className="text-right!">Margem</th>
                <th className="text-right! pr-0!">Custo médio</th>
              </tr>
            </thead>
            <tbody>
              {evaluation.scenarios.map((sc) => (
                <tr key={sc.id}>
                  <td>
                    <span>{sc.label}</span>
                    {sc.exceedsCapacity && (
                      <small className="text-red-400!">
                        {sc.capacityWarning || 'Acima da capacidade operacional'}
                      </small>
                    )}
                  </td>
                  <td className="text-right font-mono tabular-nums text-white">
                    {sc.payingPassengers} pag.
                    {sc.nonPayingPassengers > 0 ? ` + ${sc.nonPayingPassengers} n/pag.` : ''}
                    <span className="block text-[10px] text-slate-400">
                      {sc.seatedPassengers} assentos ({sc.totalPassengers} a bordo)
                    </span>
                  </td>
                  <td className="text-right font-mono tabular-nums text-slate-300">
                    {sc.occupancyPercent.toFixed(1)}%
                  </td>
                  <td className="text-right font-mono tabular-nums text-white">
                    {formatBRL(sc.revenueCents)}
                  </td>
                  <td className="text-right font-mono tabular-nums text-slate-300">
                    {formatBRL(sc.totalCostsCents)}
                    <span className="block text-[10px] text-slate-400">
                      Taxas: {formatBRL(sc.salePercentageCostsCents)}
                    </span>
                  </td>
                  <td
                    className={`text-right font-mono font-semibold tabular-nums ${
                      sc.profitCents >= 0 ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {formatBRL(sc.profitCents)}
                  </td>
                  <td className="text-right font-mono tabular-nums text-slate-200">
                    {sc.marginPercent.toFixed(1)}%
                  </td>
                  <td className="text-right font-mono tabular-nums text-slate-300 pr-0!">
                    {formatBRL(sc.avgCostPerPassengerCents)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="occupancy-mobile-list">
          {evaluation.scenarios.map((sc) => (
            <div key={sc.id} className="occupancy-mobile-card">
              <div className="occupancy-mobile-head">
                <div className="min-w-0">
                  <span className="block truncate font-semibold text-white">{sc.label}</span>
                  <small className="block text-[11px] text-slate-400 mt-0.5 tabular-nums">
                    {sc.payingPassengers} pag.
                    {sc.nonPayingPassengers > 0 ? ` + ${sc.nonPayingPassengers} n/pag.` : ''} ·{' '}
                    {sc.occupancyPercent.toFixed(1)}% ({sc.seatedPassengers} assentos)
                  </small>
                </div>
                <strong
                  className={`shrink-0 font-mono text-sm tabular-nums ${
                    sc.profitCents >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {formatBRL(sc.profitCents)}
                </strong>
              </div>

              {sc.exceedsCapacity && (
                <p className="text-[11px] text-red-400">
                  {sc.capacityWarning || 'Acima da capacidade operacional'}
                </p>
              )}

              <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-white/10 text-xs tabular-nums">
                <div>
                  <span className="text-slate-400 block text-[10px]">Receita</span>
                  <span className="font-mono text-white">{formatBRL(sc.revenueCents)}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">Custos (c/ taxas)</span>
                  <span className="font-mono text-slate-200">
                    {formatBRL(sc.totalCostsCents)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">Margem</span>
                  <span className="font-mono text-slate-200">
                    {sc.marginPercent.toFixed(1)}%
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">Custo médio/pag.</span>
                  <span className="font-mono text-slate-200">
                    {formatBRL(sc.avgCostPerPassengerCents)}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Transparencia das formulas */}
      <section className="content-band p-0! overflow-hidden">
        <button
          type="button"
          onClick={() => setShowFormulas((v) => !v)}
          className="w-full px-4 sm:px-6 py-4 flex items-center justify-between gap-2 text-left hover:bg-white/[0.03] transition-colors"
        >
          <span className="text-xs font-semibold text-slate-200">
            Fórmulas e memória de cálculo utilizadas pelo motor financeiro
          </span>
          {showFormulas ? (
            <ChevronUp className="w-4 h-4 text-sky-300 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
          )}
        </button>
        {showFormulas && (
          <div className="px-4 sm:px-6 pb-5 pt-3 border-t border-white/10 space-y-2 text-xs text-slate-300 font-mono">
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
