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
import { calculateExcursionDays } from './dates';
import { applyPercentOnCents, nonNegativeCents, toIntCents } from './money';
import { getValidBlockedSeatsSet } from './rules';

export interface PricingEvaluationInput {
  excursion: Pick<Excursion, 'nightsCount' | 'transport' | 'pricingConfig'> & {
    departureDate?: string;
    returnDate?: string;
  };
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
  payingAdults: number;
  payingChildren: number;
  nonPayingPassengers: number;
  nonPayingSeatedPassengers: number;
  totalPassengers: number;
  seatedPassengers: number;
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
  capacityWarning?: string;
}

export interface PricingEngineResult {
  operationalCapacity: number;
  remainingCapacityForPaying: number;
  daysCount: number;
  nightsCount: number;
  minTargetPassengers: number;
  payingPassengers: number;
  nonPayingPassengers: number;
  seatedPassengers: number;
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
  unitVariableAdultCents: number;
  unitVariableChildCents: number;

  currentSalePriceCents: number;
  effectiveChildPriceCents: number;
  projectedRevenueCents: number;
  projectedProfitCents: number;
  marginPercent: number;
  markupPercent: number;

  totalSaleFeePercent: number;
  suggestedPriceCents: number;
  suggestedChildPriceCents: number;
  suggestedPriceWarning: string | null;
  capacityAlert: string | null;
  duplicateFeeWarnings: string[];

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
 * Unifica a derivacao de mix de passageiros com as regras reais de ocupacao.
 * Reservas canceladas ou em lista de espera nao compoem a ocupacao ativa.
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
    babiesWithSeat: 0,
    freePassengers: 0,
    complimentary: 0,
  };

  for (const p of participants) {
    if (!activeResIds.has(p.reservationId)) continue;

    if (p.category === 'cortesia') {
      mix.complimentary++;
    } else if (p.category === 'gratuito' || !p.isPaying) {
      if (p.category === 'bebe') {
        if (p.occupiesSeat) {
          mix.babiesWithSeat = (mix.babiesWithSeat ?? 0) + 1;
        } else {
          mix.babies++;
        }
      } else {
        mix.freePassengers++;
      }
    } else if (p.category === 'crianca') {
      mix.payingChildren++;
    } else if (p.category === 'bebe') {
      if (p.occupiesSeat) {
        mix.babiesWithSeat = (mix.babiesWithSeat ?? 0) + 1;
      } else {
        mix.babies++;
      }
    } else {
      mix.payingAdults++;
    }
  }

  return mix;
}

/**
 * Calcula o custo individual de um lancamento estruturado de motorista.
 * Formula: (qtd motoristas * [diarias ou 1x viagem] * valor unitario) + extras aplicaveis.
 */
export function calculateDriverCostCents(item: CostItem): number {
  if (!item.driverDetails) {
    return nonNegativeCents(Math.round(item.quantity * item.unitValueCents));
  }
  const d = item.driverDetails;
  const temporalMultiplier =
    d.chargeBasis === 'fixo_viagem' ? 1 : nonNegativeCents(d.days);
  const baseDaily =
    nonNegativeCents(d.driverCount) *
    nonNegativeCents(d.dailyRateCents) *
    temporalMultiplier;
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
 * Formula: (qtd funcionarios * [diarias ou 1x viagem] * valor unitario) + extras aplicaveis.
 */
export function calculateStaffCostCents(item: CostItem): number {
  if (!item.staffDetails) {
    return nonNegativeCents(Math.round(item.quantity * item.unitValueCents));
  }
  const s = item.staffDetails;
  const temporalMultiplier =
    s.chargeBasis === 'fixo_viagem' ? 1 : nonNegativeCents(s.days);
  const baseDaily =
    nonNegativeCents(s.staffCount) *
    nonNegativeCents(s.dailyRateCents) *
    temporalMultiplier;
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
  const totalPaying = Math.max(0, mix.payingAdults) + Math.max(0, mix.payingChildren);
  const nonPayingSeated =
    Math.max(0, mix.freePassengers) +
    Math.max(0, mix.complimentary) +
    Math.max(0, mix.babiesWithSeat ?? 0);

  if (item.ticketDetails) {
    switch (item.ticketDetails.targetCategory) {
      case 'adulto':
        return Math.max(0, mix.payingAdults);
      case 'crianca':
        return Math.max(0, mix.payingChildren);
      case 'cortesia':
        return Math.max(0, mix.complimentary) + Math.max(0, mix.freePassengers);
      case 'todos':
      default:
        return item.appliesToComplimentary === false
          ? totalPaying
          : totalPaying + nonPayingSeated;
    }
  }

  if (item.appliesToComplimentary) {
    return totalPaying + nonPayingSeated;
  }
  return totalPaying;
}

/**
 * Avalia um unico item de custo respeitando exatamente cada unidade de calculo.
 * - Bate e volta (0 noites) nao gera custo por_noite.
 * - por_diaria multiplica pelo numero de diarias da excursao.
 */
export function evaluateSingleCostItem(
  item: CostItem,
  nightsCount: number,
  daysCount: number,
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

  if (item.unitType === 'por_motorista' || (item.category === 'motoristas' && item.driverDetails)) {
    return {
      item,
      computedTotalCents: calculateDriverCostCents(item),
      classification: 'fixo',
      ignoredDueToFuelInclusion: false,
    };
  }

  if (item.unitType === 'por_funcionario' || (item.category === 'equipe' && item.staffDetails)) {
    return {
      item,
      computedTotalCents: calculateStaffCostCents(item),
      classification: 'fixo',
      ignoredDueToFuelInclusion: false,
    };
  }

  if (item.unitType === 'variavel_passageiro') {
    const paxMultiplier = resolveVariablePassengerMultiplier(item, mix);
    const total = Math.round(
      Math.max(0, item.quantity) * nonNegativeCents(item.unitValueCents) * paxMultiplier
    );
    return {
      item,
      computedTotalCents: total,
      classification: 'variavel',
      ignoredDueToFuelInclusion: false,
    };
  }

  if (item.unitType === 'por_noite') {
    const safeNights = Math.max(0, Math.round(nightsCount));
    // Regra obrigatoria: excursao bate e volta (0 noites) nao gera custo de hospedagem por noite
    if (safeNights <= 0) {
      return {
        item,
        computedTotalCents: 0,
        classification: 'fixo',
        ignoredDueToFuelInclusion: false,
      };
    }
    const total = Math.round(
      Math.max(0, item.quantity) * nonNegativeCents(item.unitValueCents) * safeNights
    );
    return {
      item,
      computedTotalCents: total,
      classification: 'fixo',
      ignoredDueToFuelInclusion: false,
    };
  }

  if (item.unitType === 'por_diaria') {
    const safeDays = Math.max(1, Math.round(daysCount));
    const total = Math.round(
      Math.max(0, item.quantity) * nonNegativeCents(item.unitValueCents) * safeDays
    );
    return {
      item,
      computedTotalCents: total,
      classification: 'fixo',
      ignoredDueToFuelInclusion: false,
    };
  }

  // fixo, por_unidade, outro
  const total = Math.round(Math.max(0, item.quantity) * nonNegativeCents(item.unitValueCents));
  return {
    item,
    computedTotalCents: total,
    classification: 'fixo',
    ignoredDueToFuelInclusion: false,
  };
}

function splitPayingByRatio(
  totalPaying: number,
  baseMix: PassengerCategoryMix
): { payingAdults: number; payingChildren: number } {
  const safeTotal = Math.max(0, Math.round(totalPaying));
  const baseAdults = Math.max(0, baseMix.payingAdults);
  const baseChildren = Math.max(0, baseMix.payingChildren);
  const baseSum = baseAdults + baseChildren;

  if (baseSum === 0 || baseChildren === 0) {
    return { payingAdults: safeTotal, payingChildren: 0 };
  }
  const payingChildren = Math.round((safeTotal * baseChildren) / baseSum);
  const payingAdults = Math.max(0, safeTotal - payingChildren);
  return { payingAdults, payingChildren };
}

function computeScenarioForPayingCount(
  id: string,
  label: string,
  payingCount: number,
  baseMix: PassengerCategoryMix,
  operationalCapacity: number,
  nightsCount: number,
  daysCount: number,
  costs: CostItem[],
  pricingConfig: PricingConfig
): OccupancyScenarioResult {
  const safePaying = Math.max(0, Math.round(payingCount));
  const { payingAdults, payingChildren } = splitPayingByRatio(safePaying, baseMix);

  const babiesLap = Math.max(0, baseMix.babies);
  const babiesWithSeat = Math.max(0, baseMix.babiesWithSeat ?? 0);
  const freePassengers = Math.max(0, baseMix.freePassengers);
  const complimentary = Math.max(0, baseMix.complimentary);

  const scenarioMix: PassengerCategoryMix = {
    payingAdults,
    payingChildren,
    babies: babiesLap,
    babiesWithSeat,
    freePassengers,
    complimentary,
  };

  const nonPayingSeatedPassengers = freePassengers + complimentary + babiesWithSeat;
  const nonPayingPassengers = nonPayingSeatedPassengers + babiesLap;
  const seatedPassengers = safePaying + nonPayingSeatedPassengers;
  const totalPassengers = seatedPassengers + babiesLap;

  const adultPrice = nonNegativeCents(pricingConfig.currentSalePriceCents);
  const childPrice =
    pricingConfig.childSalePriceCents > 0
      ? nonNegativeCents(pricingConfig.childSalePriceCents)
      : adultPrice;

  const revenueCents = payingAdults * adultPrice + payingChildren * childPrice;

  let fixedCostsCents = 0;
  let variableCostsCents = 0;
  let itemPercentageCostsCents = 0;

  for (const item of costs) {
    const evaluated = evaluateSingleCostItem(
      item,
      nightsCount,
      daysCount,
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

  const occupancyPercent =
    operationalCapacity > 0
      ? Math.round((seatedPassengers / operationalCapacity) * 1000) / 10
      : 0;

  const exceedsCapacity =
    operationalCapacity > 0
      ? seatedPassengers > operationalCapacity
      : seatedPassengers > 0;

  return {
    id,
    label,
    payingPassengers: safePaying,
    payingAdults,
    payingChildren,
    nonPayingPassengers,
    nonPayingSeatedPassengers,
    totalPassengers,
    seatedPassengers,
    occupancyPercent,
    revenueCents,
    fixedCostsCents,
    variableCostsCents,
    salePercentageCostsCents,
    totalCostsCents,
    profitCents,
    marginPercent,
    avgCostPerPassengerCents,
    exceedsCapacity,
    capacityWarning: exceedsCapacity
      ? `Cenário exige ${seatedPassengers} assentos, acima da capacidade operacional (${operationalCapacity}).`
      : undefined,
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
  const validBlockedSeats = getValidBlockedSeatsSet(
    totalCap,
    excursion.transport?.blockedSeats ?? []
  );
  const operationalCapacity = Math.max(0, totalCap - validBlockedSeats.size);

  const safeNights = Math.max(0, Math.round(excursion.nightsCount ?? 0));
  const daysCount =
    excursion.departureDate && excursion.returnDate
      ? calculateExcursionDays(excursion.departureDate, excursion.returnDate)
      : Math.max(1, safeNights + 1);

  const payingAdults = Math.max(0, passengerMix.payingAdults);
  const payingChildren = Math.max(0, passengerMix.payingChildren);
  const babiesLap = Math.max(0, passengerMix.babies);
  const babiesWithSeat = Math.max(0, passengerMix.babiesWithSeat ?? 0);
  const freePassengers = Math.max(0, passengerMix.freePassengers);
  const complimentary = Math.max(0, passengerMix.complimentary);

  const payingPassengers = payingAdults + payingChildren;
  const nonPayingPassengers = babiesLap + babiesWithSeat + freePassengers + complimentary;
  const nonPayingSeatOccupants = freePassengers + complimentary + babiesWithSeat;
  const seatedPassengers = payingPassengers + nonPayingSeatOccupants;
  const totalPassengers = seatedPassengers + babiesLap;

  const adultPrice = nonNegativeCents(pricing.currentSalePriceCents);
  const effectiveChildPriceCents =
    pricing.childSalePriceCents > 0
      ? nonNegativeCents(pricing.childSalePriceCents)
      : adultPrice;

  const projectedRevenueCents =
    payingAdults * adultPrice + payingChildren * effectiveChildPriceCents;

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
      safeNights,
      daysCount,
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
    projectedRevenueCents > 0 && preFeeCostsCents > 0
      ? ((projectedRevenueCents - salePercentageCostsCents - preFeeCostsCents) /
          preFeeCostsCents) *
        100
      : 0;

  // Custos variaveis unitarios por categoria (adulto vs crianca) e impacto de nao pagantes
  const oneAdultMix: PassengerCategoryMix = {
    payingAdults: 1,
    payingChildren: 0,
    babies: 0,
    babiesWithSeat: 0,
    freePassengers: 0,
    complimentary: 0,
  };
  const oneChildMix: PassengerCategoryMix = {
    payingAdults: 0,
    payingChildren: 1,
    babies: 0,
    babiesWithSeat: 0,
    freePassengers: 0,
    complimentary: 0,
  };
  const nonPayingOnlyMix: PassengerCategoryMix = {
    payingAdults: 0,
    payingChildren: 0,
    babies: babiesLap,
    babiesWithSeat,
    freePassengers,
    complimentary,
  };

  let unitVariableAdultCents = 0;
  let unitVariableChildCents = 0;
  let fixedNonPayingVariableImpactCents = 0;

  for (const item of costs) {
    if (item.unitType === 'variavel_passageiro') {
      unitVariableAdultCents += evaluateSingleCostItem(
        item,
        safeNights,
        daysCount,
        oneAdultMix,
        0,
        pricing.fuelIncludedInCharter
      ).computedTotalCents;

      unitVariableChildCents += evaluateSingleCostItem(
        item,
        safeNights,
        daysCount,
        oneChildMix,
        0,
        pricing.fuelIncludedInCharter
      ).computedTotalCents;

      fixedNonPayingVariableImpactCents += evaluateSingleCostItem(
        item,
        safeNights,
        daysCount,
        nonPayingOnlyMix,
        0,
        pricing.fuelIncludedInCharter
      ).computedTotalCents;
    }
  }

  // Participacao proporcional entre adultos e criancas pagantes
  const adultShare = payingPassengers > 0 ? payingAdults / payingPassengers : 1;
  const childShare = payingPassengers > 0 ? payingChildren / payingPassengers : 0;

  const weightedUnitVarPerPaying =
    adultShare * unitVariableAdultCents + childShare * unitVariableChildCents;

  const minTarget = Math.max(0, Math.round(pricing.minTargetPassengers));
  const pricingRefPayingCount = Math.max(1, minTarget || payingPassengers || 1);

  const fixedBaseAtRef = fixedCostsCents + fixedNonPayingVariableImpactCents;
  const totalBaseCostAtRef =
    fixedBaseAtRef + Math.round(weightedUnitVarPerPaying * pricingRefPayingCount);
  const baseCostPerRefPaying = totalBaseCostAtRef / pricingRefPayingCount;

  // Razao tarifaria crianca/adulto para manter consistencia quando ha tarifas diferenciadas
  const childToAdultTariffRatio =
    adultPrice > 0 && pricing.childSalePriceCents > 0
      ? effectiveChildPriceCents / adultPrice
      : 1;
  const weightedTariffFactor = Math.max(
    0.01,
    adultShare + childShare * childToAdultTariffRatio
  );

  const feeFraction = totalSaleFeePercent / 100;
  let suggestedPriceCents = 0;
  let suggestedChildPriceCents = 0;
  let suggestedPriceWarning: string | null = null;

  if (pricing.pricingGoalMode === 'margin') {
    const marginFraction = Math.max(0, pricing.desiredMarginPercent) / 100;
    const denominator = (1 - feeFraction - marginFraction) * weightedTariffFactor;
    if (1 - feeFraction - marginFraction <= 0.01) {
      suggestedPriceWarning =
        'A soma das taxas sobre venda e da margem desejada atinge ou ultrapassa 100%. Reduza a margem ou as taxas.';
      suggestedPriceCents = 0;
      suggestedChildPriceCents = 0;
    } else {
      suggestedPriceCents = Math.ceil(baseCostPerRefPaying / denominator);
      suggestedChildPriceCents = Math.ceil(
        suggestedPriceCents * childToAdultTariffRatio
      );
    }
  } else {
    const denominator = (1 - feeFraction) * weightedTariffFactor;
    if (1 - feeFraction <= 0.01) {
      suggestedPriceWarning =
        'As taxas percentuais sobre venda atingem ou ultrapassam 100%.';
      suggestedPriceCents = 0;
      suggestedChildPriceCents = 0;
    } else {
      suggestedPriceCents = Math.ceil(
        (totalBaseCostAtRef + nonNegativeCents(pricing.desiredProfitCents)) /
          (pricingRefPayingCount * denominator)
      );
      suggestedChildPriceCents = Math.ceil(
        suggestedPriceCents * childToAdultTariffRatio
      );
    }
  }

  // Ponto de equilibrio (Break-even) considerando preco efetivo e custo variavel ponderado por categoria
  const weightedEffectivePrice =
    adultShare * adultPrice + childShare * effectiveChildPriceCents;
  let breakEvenPassengers: number | null = null;
  if (weightedEffectivePrice > 0) {
    const netContributionPerPax =
      weightedEffectivePrice * (1 - feeFraction) - weightedUnitVarPerPaying;
    if (netContributionPerPax > 0) {
      breakEvenPassengers =
        fixedBaseAtRef === 0
          ? 0
          : Math.ceil(fixedBaseAtRef / netContributionPerPax);
    }
  }

  const duplicateFeeWarnings: string[] = [];
  const pctItems = costs.filter(
    (c) => c.unitType === 'percentual_venda' && (c.percentageRate ?? 0) > 0
  );
  if (pctItems.length > 0) {
    const norm = (v: string) =>
      (v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

    for (const pctItem of pctItems) {
      const labelNorm = norm(`${pctItem.subcategory} ${pctItem.description}`);
      if (
        pricing.salesTaxPercent > 0 &&
        (labelNorm.includes('impost') || labelNorm.includes('tribut'))
      ) {
        duplicateFeeWarnings.push(
          `Possível duplicidade de imposto: "${pctItem.description}" (${pctItem.percentageRate}%) somado aos ${pricing.salesTaxPercent}% configurados nos parâmetros.`
        );
      }
      if (pricing.cardFeePercent > 0 && labelNorm.includes('cart')) {
        duplicateFeeWarnings.push(
          `Possível duplicidade de taxa de cartão: "${pctItem.description}" (${pctItem.percentageRate}%) somado aos ${pricing.cardFeePercent}% configurados nos parâmetros.`
        );
      }
      if (pricing.commissionPercent > 0 && labelNorm.includes('comiss')) {
        duplicateFeeWarnings.push(
          `Possível duplicidade de comissão: "${pctItem.description}" (${pctItem.percentageRate}%) somado aos ${pricing.commissionPercent}% configurados nos parâmetros.`
        );
      }
    }
  }

  // Cenarios de ocupacao: primeiro desconta assentos ocupados por nao pagantes, depois preenche pagantes
  const remainingCapacityForPaying = Math.max(
    0,
    operationalCapacity - nonPayingSeatOccupants
  );

  const capacityAlert =
    minTarget > remainingCapacityForPaying
      ? operationalCapacity === 0
        ? `A meta mínima (${minTarget} pagantes) exige assentos, mas a capacidade operacional atual do veículo é 0.`
        : `A meta mínima (${minTarget} pagantes) supera os ${remainingCapacityForPaying} assentos disponíveis para pagantes (capacidade operacional de ${operationalCapacity}, descontando ${nonPayingSeatOccupants} não pagantes com assento).`
      : null;

  const payingForRatio = (ratio: number): number => {
    if (operationalCapacity <= 0) return 0;
    const targetSeated = Math.round(operationalCapacity * ratio);
    return Math.max(
      0,
      Math.min(remainingCapacityForPaying, targetSeated - nonPayingSeatOccupants)
    );
  };

  const scenarioTargets: Array<{ id: string; label: string; count: number }> = [
    {
      id: 'meta_minima',
      label: `Meta mínima (${minTarget} pag.)`,
      count: minTarget,
    },
    {
      id: 'occ_25',
      label: '25% de ocupação',
      count: payingForRatio(0.25),
    },
    {
      id: 'occ_50',
      label: '50% de ocupação',
      count: payingForRatio(0.5),
    },
    {
      id: 'occ_75',
      label: '75% de ocupação',
      count: payingForRatio(0.75),
    },
    {
      id: 'occ_100',
      label: '100% de ocupação',
      count: remainingCapacityForPaying,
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
      passengerMix,
      operationalCapacity,
      safeNights,
      daysCount,
      costs,
      pricing
    )
  );

  return {
    operationalCapacity,
    remainingCapacityForPaying,
    daysCount,
    nightsCount: safeNights,
    minTargetPassengers: minTarget,
    payingPassengers,
    nonPayingPassengers,
    seatedPassengers,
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
    unitVariableAdultCents: unitVariableAdultCents,
    unitVariableChildCents: unitVariableChildCents,
    currentSalePriceCents: adultPrice,
    effectiveChildPriceCents,
    projectedRevenueCents,
    projectedProfitCents,
    marginPercent,
    markupPercent,
    totalSaleFeePercent,
    suggestedPriceCents,
    suggestedChildPriceCents,
    suggestedPriceWarning,
    capacityAlert,
    duplicateFeeWarnings,
    breakEvenPassengers,
    minimumViablePayingPassengers: breakEvenPassengers,
    scenarios,
    formulas: {
      suggestedPriceFormula:
        pricing.pricingGoalMode === 'margin'
          ? 'Preço Sugerido = Custo Base por Pagante ÷ ((1 - Taxas% - Margem Desejada%) × Fator Tarifário)'
          : 'Preço Sugerido = (Custo Base Total + Lucro Desejado) ÷ (Pagantes Meta × (1 - Taxas%) × Fator Tarifário)',
      marginFormula: 'Margem (%) = (Lucro ÷ Receita Bruta) × 100',
      markupFormula:
        'Markup (%) = ((Receita Bruta - Taxas sobre Venda - Custo-Base) ÷ Custo-Base) × 100',
      breakEvenFormula:
        'Ponto de Equilíbrio = Custos Fixos ÷ (Preço Efetivo × (1 - Taxas%) - Custo Variável Unitário)',
    },
  };
}
