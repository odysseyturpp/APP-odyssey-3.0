import {
  CostCategory,
  CostItem,
  CostStatus,
  Excursion,
  Participant,
  PassengerCategoryMix,
  PricingConfig,
  Reservation,
} from '../types/domain';
import { applyPercentOnCents, nonNegativeCents, toIntCents } from './money';

export interface PricingEvaluationInput {
  excursion: Pick<Excursion, 'nightsCount' | 'transport' | 'pricingConfig'>;
  costs: CostItem[];
  /** Mix real ou simulado de passageiros para o calculo */
  passengerMix: PassengerCategoryMix;
  /** Ocupacao personalizada opcional para cenario customizado */
  customOccupancyCount?: number;
}

export interface CostBreakdownByCategory {
  transporte: number;
  motoristas: number;
  equipe: number;
  hospedagem_alimentacao: number;
  ingressos_passeios: number;
  administrativo_comercial: number;
}

export interface CostBreakdownByStatus {
  previsto: number;
  contratado: number;
  incorrido: number;
  pago: number;
}

export interface EvaluatedCostLine {
  item: CostItem;
  computedTotalCents: number;
  classification: 'fixo' | 'variavel' | 'percentual';
  ignoredDueToFuelInclusion: boolean;
}

export interface OccupancyScenarioResult {
  id: string;
  label: string;
  payingPassengers: number;
  totalPassengers: number;
  occupancyPercent: number;
  revenueCents: number;
  fixedCostsCents: number;
  variableCostsCents: number;
  salePercentageCostsCents: number;
  totalCostsCents: number;
  profitCents: number;
  marginPercent: number;
  avgCostPerPassengerCents: number;
  exceedsCapacity: boolean;
}

export interface PricingEngineResult {
  operationalCapacity: number;
  minTargetPassengers: number;
  payingPassengers: number;
  nonPayingPassengers: number;
  totalPassengers: number;

  byCategory: CostBreakdownByCategory;
  byStatus: CostBreakdownByStatus;
  evaluatedItems: EvaluatedCostLine[];

  fixedCostsCents: number;
  variableCostsCents: number;
  teamTotalCostsCents: number;
  preFeeCostsCents: number;
  salePercentageCostsCents: number;
  totalCostsCents: number;

  costPerPayingPassengerCents: number;
  costPerOnboardPassengerCents: number;

  currentSalePriceCents: number;
  projectedRevenueCents: number;
  projectedProfitCents: number;
  marginPercent: number;
  markupPercent: number;

  totalSaleFeePercent: number;
  suggestedPriceCents: number;
  suggestedPriceWarning: string | null;

  breakEvenPassengers: number | null;
  minimumViablePayingPassengers: number | null;

  scenarios: OccupancyScenarioResult[];

  formulas: {
    suggestedPriceFormula: string;
    marginFormula: string;
    markupFormula: string;
    breakEvenFormula: string;
  };
}

export const DEFAULT_PRICING_CONFIG: PricingConfig = {
  minTargetPassengers: 20,
  currentSalePriceCents: 0,
  childSalePriceCents: 0,
  pricingGoalMode: 'margin',
  desiredMarginPercent: 25,
  desiredProfitCents: 0,
  salesTaxPercent: 0,
  cardFeePercent: 0,
  commissionPercent: 0,
  fuelIncludedInCharter: false,
  simulatedMix: null,
};

/**
 * Calcula o mix de passageiros a partir das reservas reais (nao canceladas e nao lista de espera)
 * ou retorna zeros caso nao haja passageiros.
 */
export function derivePassengerMixFromBookings(
  reservations: Reservation[],
  participants: Participant[]
): PassengerCategoryMix {
  const activeResIds = new Set(
    reservations
      .filter((r) => r.status === 'confirmada' || r.status === 'pendente')
      .map((r) => r.id)
  );

  const mix: PassengerCategoryMix = {
    payingAdults: 0,
    payingChildren: 0,
    babies: 0,
    freePassengers: 0,
    complimentary: 0,
  };

  for (const p of participants) {
    if (!activeResIds.has(p.reservationId)) continue;

    if (p.category === 'cortesia') {
      mix.complimentary++;
    } else if (p.category === 'gratuito' || !p.isPaying) {
      if (p.category === 'bebe') {
        mix.babies++;
      } else {
        mix.freePassengers++;
      }
    } else if (p.category === 'crianca') {
      mix.payingChildren++;
    } else if (p.category === 'bebe') {
      mix.babies++;
    } else {
      mix.payingAdults++;
    }
  }

  return mix;
}

/**
 * Calcula o custo individual de um lancamento estruturado de motorista.
 */
export function calculateDriverCostCents(item: CostItem): number {
  if (!item.driverDetails) {
    return nonNegativeCents(Math.round(item.quantity * item.unitValueCents));
  }
  const d = item.driverDetails;
  const baseDaily = nonNegativeCents(d.driverCount) * nonNegativeCents(d.dailyRateCents) * nonNegativeCents(d.days);
  const extras =
    nonNegativeCents(d.overtimeCents) +
    nonNegativeCents(d.mealsCents) +
    nonNegativeCents(d.lodgingCents) +
    nonNegativeCents(d.travelCents) +
    nonNegativeCents(d.extrasCents);
  return nonNegativeCents(baseDaily + extras);
}

/**
 * Calcula o custo individual de um lancamento estruturado de equipe/funcionario.
 */
export function calculateStaffCostCents(item: CostItem): number {
  if (!item.staffDetails) {
    return nonNegativeCents(Math.round(item.quantity * item.unitValueCents));
  }
  const s = item.staffDetails;
  const baseDaily = nonNegativeCents(s.staffCount) * nonNegativeCents(s.dailyRateCents) * nonNegativeCents(s.days);
  const extras =
    nonNegativeCents(s.mealsCents) +
    nonNegativeCents(s.lodgingCents) +
    nonNegativeCents(s.transportCents) +
    nonNegativeCents(s.extrasCents);
  return nonNegativeCents(baseDaily + extras);
}

function resolveVariablePassengerMultiplier(
  item: CostItem,
  mix: PassengerCategoryMix
): number {
  const totalPaying = mix.payingAdults + mix.payingChildren;
  const totalNonPayingWithSeat = mix.freePassengers + mix.complimentary;
  const totalOnboard = totalPaying + totalNonPayingWithSeat + mix.babies;

  if (item.ticketDetails) {
    switch (item.ticketDetails.targetCategory) {
      case 'adulto':
        return mix.payingAdults;
      case 'crianca':
        return mix.payingChildren;
      case 'cortesia':
        return mix.complimentary + mix.freePassengers;
      case 'todos':
      default:
        return item.appliesToComplimentary === false
          ? totalPaying
          : totalPaying + totalNonPayingWithSeat;
    }
  }

  if (item.appliesToComplimentary) {
    return totalOnboard - mix.babies;
  }
  return totalPaying;
}

/**
 * Avalia um unico item de custo para um dado mix de passageiros e receita bruta.
 */
export function evaluateSingleCostItem(
  item: CostItem,
  nightsCount: number,
  mix: PassengerCategoryMix,
  grossRevenueCents: number,
  fuelIncludedInCharter: boolean
): EvaluatedCostLine {
  const ignoredDueToFuelInclusion =
    item.category === 'transporte' && Boolean(item.isFuelCost) && fuelIncludedInCharter;

  if (ignoredDueToFuelInclusion) {
    return {
      item,
      computedTotalCents: 0,
      classification: 'fixo',
      ignoredDueToFuelInclusion: true,
    };
  }

  if (item.unitType === 'percentual_venda') {
    const rate = Math.max(0, item.percentageRate ?? 0);
    return {
      item,
      computedTotalCents: applyPercentOnCents(grossRevenueCents, rate),
      classification: 'percentual',
      ignoredDueToFuelInclusion: false,
    };
  }

  if (item.category === 'motoristas' && item.driverDetails) {
    return {
      item,
      computedTotalCents: calculateDriverCostCents(item),
      classification: 'fixo',
      ignoredDueToFuelInclusion: false,
    };
  }

  if (item.category === 'equipe' && item.staffDetails) {
    return {
      item,
      computedTotalCents: calculateStaffCostCents(item),
      classification: 'fixo',
      ignoredDueToFuelInclusion: false,
    };
  }

  if (item.unitType === 'variavel_passageiro') {
    const paxMultiplier = resolveVariablePassengerMultiplier(item, mix);
    const total = Math.round(nonNegativeCents(item.quantity) * nonNegativeCents(item.unitValueCents) * paxMultiplier);
    return {
      item,
      computedTotalCents: total,
      classification: 'variavel',
      ignoredDueToFuelInclusion: false,
    };
  }

  if (item.unitType === 'por_noite') {
    const effectiveNights = Math.max(1, nightsCount);
    const total = Math.round(nonNegativeCents(item.quantity) * nonNegativeCents(item.unitValueCents) * effectiveNights);
    return {
      item,
      computedTotalCents: total,
      classification: 'fixo',
      ignoredDueToFuelInclusion: false,
    };
  }

  const total = Math.round(nonNegativeCents(item.quantity) * nonNegativeCents(item.unitValueCents));
  return {
    item,
    computedTotalCents: total,
    classification: 'fixo',
    ignoredDueToFuelInclusion: false,
  };
}

function computeScenarioForPayingCount(
  id: string,
  label: string,
  payingCount: number,
  nonPayingMix: Pick<PassengerCategoryMix, 'babies' | 'freePassengers' | 'complimentary'>,
  operationalCapacity: number,
  nightsCount: number,
  costs: CostItem[],
  pricingConfig: PricingConfig
): OccupancyScenarioResult {
  const safePaying = Math.max(0, Math.round(payingCount));
  const scenarioMix: PassengerCategoryMix = {
    payingAdults: safePaying,
    payingChildren: 0,
    babies: nonPayingMix.babies,
    freePassengers: nonPayingMix.freePassengers,
    complimentary: nonPayingMix.complimentary,
  };

  const totalPassengers =
    safePaying +
    nonPayingMix.freePassengers +
    nonPayingMix.complimentary +
    nonPayingMix.babies;

  const revenueCents = safePaying * nonNegativeCents(pricingConfig.currentSalePriceCents);

  let fixedCostsCents = 0;
  let variableCostsCents = 0;
  let itemPercentageCostsCents = 0;

  for (const item of costs) {
    const evaluated = evaluateSingleCostItem(
      item,
      nightsCount,
      scenarioMix,
      revenueCents,
      pricingConfig.fuelIncludedInCharter
    );
    if (evaluated.classification === 'fixo') {
      fixedCostsCents += evaluated.computedTotalCents;
    } else if (evaluated.classification === 'variavel') {
      variableCostsCents += evaluated.computedTotalCents;
    } else {
      itemPercentageCostsCents += evaluated.computedTotalCents;
    }
  }

  const configFeePercent =
    Math.max(0, pricingConfig.salesTaxPercent) +
    Math.max(0, pricingConfig.cardFeePercent) +
    Math.max(0, pricingConfig.commissionPercent);

  const configFeeCents = applyPercentOnCents(revenueCents, configFeePercent);
  const salePercentageCostsCents = itemPercentageCostsCents + configFeeCents;
  const totalCostsCents = fixedCostsCents + variableCostsCents + salePercentageCostsCents;
  const profitCents = revenueCents - totalCostsCents;
  const marginPercent = revenueCents > 0 ? (profitCents / revenueCents) * 100 : 0;

  const avgCostPerPassengerCents =
    safePaying > 0 ? Math.round(totalCostsCents / safePaying) : totalCostsCents;

  const occupiedWithSeats =
    safePaying + nonPayingMix.freePassengers + nonPayingMix.complimentary;

  const occupancyPercent =
    operationalCapacity > 0
      ? Math.round((occupiedWithSeats / operationalCapacity) * 1000) / 10
      : 0;

  return {
    id,
    label,
    payingPassengers: safePaying,
    totalPassengers,
    occupancyPercent,
    revenueCents,
    fixedCostsCents,
    variableCostsCents,
    salePercentageCostsCents,
    totalCostsCents,
    profitCents,
    marginPercent,
    avgCostPerPassengerCents,
    exceedsCapacity: operationalCapacity > 0 && occupiedWithSeats > operationalCapacity,
  };
}

/**
 * Motor central de calculo da calculadora de custos e precificacao.
 * Fonte unica de verdade para toda a aplicacao.
 */
export function evaluateExcursionPricing(input: PricingEvaluationInput): PricingEngineResult {
  const { excursion, costs, passengerMix, customOccupancyCount } = input;
  const pricing = excursion.pricingConfig ?? DEFAULT_PRICING_CONFIG;

  const totalCap = Math.max(0, excursion.transport?.totalCapacity ?? 0);
  const blockedCount = excursion.transport?.blockedSeats?.length ?? 0;
  const operationalCapacity = Math.max(0, totalCap - blockedCount);

  const payingAdults = Math.max(0, passengerMix.payingAdults);
  const payingChildren = Math.max(0, passengerMix.payingChildren);
  const babies = Math.max(0, passengerMix.babies);
  const freePassengers = Math.max(0, passengerMix.freePassengers);
  const complimentary = Math.max(0, passengerMix.complimentary);

  const payingPassengers = payingAdults + payingChildren;
  const nonPayingPassengers = babies + freePassengers + complimentary;
  const totalPassengers = payingPassengers + nonPayingPassengers;

  const adultPrice = nonNegativeCents(pricing.currentSalePriceCents);
  const childPrice =
    pricing.childSalePriceCents > 0
      ? nonNegativeCents(pricing.childSalePriceCents)
      : adultPrice;

  const projectedRevenueCents =
    payingAdults * adultPrice + payingChildren * childPrice;

  const byCategory: CostBreakdownByCategory = {
    transporte: 0,
    motoristas: 0,
    equipe: 0,
    hospedagem_alimentacao: 0,
    ingressos_passeios: 0,
    administrativo_comercial: 0,
  };

  const byStatus: CostBreakdownByStatus = {
    previsto: 0,
    contratado: 0,
    incorrido: 0,
    pago: 0,
  };

  const evaluatedItems: EvaluatedCostLine[] = [];

  let fixedCostsCents = 0;
  let variableCostsCents = 0;
  let itemPercentageCostsCents = 0;
  let itemPercentageRateSum = 0;

  for (const item of costs) {
    const evaluated = evaluateSingleCostItem(
      item,
      excursion.nightsCount,
      passengerMix,
      projectedRevenueCents,
      pricing.fuelIncludedInCharter
    );
    evaluatedItems.push(evaluated);

    if (!evaluated.ignoredDueToFuelInclusion) {
      byCategory[item.category as CostCategory] += evaluated.computedTotalCents;
      byStatus[item.status as CostStatus] += evaluated.computedTotalCents;
    }

    if (evaluated.classification === 'fixo') {
      fixedCostsCents += evaluated.computedTotalCents;
    } else if (evaluated.classification === 'variavel') {
      variableCostsCents += evaluated.computedTotalCents;
    } else {
      itemPercentageCostsCents += evaluated.computedTotalCents;
      itemPercentageRateSum += Math.max(0, item.percentageRate ?? 0);
    }
  }

  const configSaleFeePercent =
    Math.max(0, pricing.salesTaxPercent) +
    Math.max(0, pricing.cardFeePercent) +
    Math.max(0, pricing.commissionPercent);

  const totalSaleFeePercent = configSaleFeePercent + itemPercentageRateSum;
  const configSaleFeeCents = applyPercentOnCents(projectedRevenueCents, configSaleFeePercent);
  const salePercentageCostsCents = itemPercentageCostsCents + configSaleFeeCents;

  // Taxas configuradas sobre venda entram no breakdown administrativo/comercial para fechamento exato
  byCategory.administrativo_comercial += configSaleFeeCents;
  byStatus.previsto += configSaleFeeCents;

  const preFeeCostsCents = fixedCostsCents + variableCostsCents;
  const totalCostsCents = preFeeCostsCents + salePercentageCostsCents;
  const teamTotalCostsCents = byCategory.motoristas + byCategory.equipe;

  const costPerPayingPassengerCents =
    payingPassengers > 0 ? Math.round(totalCostsCents / payingPassengers) : 0;

  const costPerOnboardPassengerCents =
    totalPassengers > 0 ? Math.round(totalCostsCents / totalPassengers) : 0;

  const projectedProfitCents = toIntCents(projectedRevenueCents - totalCostsCents);

  const marginPercent =
    projectedRevenueCents > 0
      ? (projectedProfitCents / projectedRevenueCents) * 100
      : 0;

  const markupPercent =
    preFeeCostsCents > 0
      ? ((projectedRevenueCents - salePercentageCostsCents - preFeeCostsCents) /
          preFeeCostsCents) *
        100
      : 0;

  // Calculo do preco sugerido com base na meta minima de pagantes (ou pagantes atuais se meta for 0)
  const minTarget = Math.max(0, Math.round(pricing.minTargetPassengers));
  const pricingRefPayingCount = Math.max(1, minTarget || payingPassengers || 1);

  // Calcula custos variaveis unitarios medios por passageiro pagante
  const unitMixForOne: PassengerCategoryMix = {
    payingAdults: 1,
    payingChildren: 0,
    babies: 0,
    freePassengers: 0,
    complimentary: 0,
  };
  let unitVariableCostPerPayingCents = 0;
  let fixedNonPayingVariableImpactCents = 0;

  for (const item of costs) {
    if (item.unitType === 'variavel_passageiro') {
      const onePaxEval = evaluateSingleCostItem(
        item,
        excursion.nightsCount,
        unitMixForOne,
        0,
        pricing.fuelIncludedInCharter
      );
      unitVariableCostPerPayingCents += onePaxEval.computedTotalCents;

      const nonPayingOnlyMix: PassengerCategoryMix = {
        payingAdults: 0,
        payingChildren: 0,
        babies,
        freePassengers,
        complimentary,
      };
      const nonPayingEval = evaluateSingleCostItem(
        item,
        excursion.nightsCount,
        nonPayingOnlyMix,
        0,
        pricing.fuelIncludedInCharter
      );
      fixedNonPayingVariableImpactCents += nonPayingEval.computedTotalCents;
    }
  }

  const fixedBaseAtRef = fixedCostsCents + fixedNonPayingVariableImpactCents;
  const totalBaseCostAtRef =
    fixedBaseAtRef + unitVariableCostPerPayingCents * pricingRefPayingCount;
  const baseCostPerRefPaying = totalBaseCostAtRef / pricingRefPayingCount;

  const feeFraction = totalSaleFeePercent / 100;
  let suggestedPriceCents = 0;
  let suggestedPriceWarning: string | null = null;

  if (pricing.pricingGoalMode === 'margin') {
    const marginFraction = Math.max(0, pricing.desiredMarginPercent) / 100;
    const denominator = 1 - feeFraction - marginFraction;
    if (denominator <= 0.01) {
      suggestedPriceWarning =
        'A soma das taxas sobre venda e da margem desejada atinge ou ultrapassa 100%. Reduza a margem ou as taxas.';
      suggestedPriceCents = 0;
    } else {
      suggestedPriceCents = Math.ceil(baseCostPerRefPaying / denominator);
    }
  } else {
    const denominator = 1 - feeFraction;
    if (denominator <= 0.01) {
      suggestedPriceWarning =
        'As taxas percentuais sobre venda atingem ou ultrapassam 100%.';
      suggestedPriceCents = 0;
    } else {
      suggestedPriceCents = Math.ceil(
        (totalBaseCostAtRef + nonNegativeCents(pricing.desiredProfitCents)) /
          (pricingRefPayingCount * denominator)
      );
    }
  }

  // Ponto de equilibrio (Break-even) usando o preco atual de venda
  let breakEvenPassengers: number | null = null;
  if (adultPrice > 0) {
    const netContributionPerPax =
      adultPrice * (1 - feeFraction) - unitVariableCostPerPayingCents;
    if (netContributionPerPax > 0) {
      breakEvenPassengers =
        fixedBaseAtRef === 0
          ? 0
          : Math.ceil(fixedBaseAtRef / netContributionPerPax);
    }
  }

  // Cenarios de ocupacao (respeitando capacidade operacional real)
  const nonPayingMix = { babies, freePassengers, complimentary };
  const scenarioTargets: Array<{ id: string; label: string; count: number }> = [
    {
      id: 'meta_minima',
      label: `Meta mínima (${minTarget} pag.)`,
      count: minTarget,
    },
    {
      id: 'occ_25',
      label: '25% de ocupação',
      count: operationalCapacity > 0 ? Math.max(1, Math.round(operationalCapacity * 0.25)) : 0,
    },
    {
      id: 'occ_50',
      label: '50% de ocupação',
      count: operationalCapacity > 0 ? Math.max(1, Math.round(operationalCapacity * 0.5)) : 0,
    },
    {
      id: 'occ_75',
      label: '75% de ocupação',
      count: operationalCapacity > 0 ? Math.max(1, Math.round(operationalCapacity * 0.75)) : 0,
    },
    {
      id: 'occ_100',
      label: '100% de ocupação',
      count: operationalCapacity,
    },
  ];

  if (customOccupancyCount !== undefined && customOccupancyCount >= 0) {
    scenarioTargets.push({
      id: 'personalizada',
      label: `Personalizada (${Math.round(customOccupancyCount)} pag.)`,
      count: Math.round(customOccupancyCount),
    });
  }

  const scenarios = scenarioTargets.map((s) =>
    computeScenarioForPayingCount(
      s.id,
      s.label,
      s.count,
      nonPayingMix,
      operationalCapacity,
      excursion.nightsCount,
      costs,
      pricing
    )
  );

  return {
    operationalCapacity,
    minTargetPassengers: minTarget,
    payingPassengers,
    nonPayingPassengers,
    totalPassengers,
    byCategory,
    byStatus,
    evaluatedItems,
    fixedCostsCents,
    variableCostsCents,
    teamTotalCostsCents,
    preFeeCostsCents,
    salePercentageCostsCents,
    totalCostsCents,
    costPerPayingPassengerCents,
    costPerOnboardPassengerCents,
    currentSalePriceCents: adultPrice,
    projectedRevenueCents,
    projectedProfitCents,
    marginPercent,
    markupPercent,
    totalSaleFeePercent,
    suggestedPriceCents,
    suggestedPriceWarning,
    breakEvenPassengers,
    minimumViablePayingPassengers: breakEvenPassengers,
    scenarios,
    formulas: {
      suggestedPriceFormula:
        pricing.pricingGoalMode === 'margin'
          ? 'Preço Sugerido = Custo Base por Pagante ÷ (1 - Taxas sobre Venda% - Margem Desejada%)'
          : 'Preço Sugerido = (Custo Total Base + Lucro Desejado) ÷ (Pagantes Meta × (1 - Taxas sobre Venda%))',
      marginFormula: 'Margem de Lucro (%) = (Lucro Projetado ÷ Receita Bruta) × 100',
      markupFormula:
        'Markup sobre Custo (%) = ((Receita Líquida de Taxas - Custo Base) ÷ Custo Base) × 100',
      breakEvenFormula:
        'Ponto de Equilíbrio = Custos Fixos ÷ (Preço de Venda × (1 - Taxas%) - Custo Variável Unitário)',
    },
  };
}
