import {
  PackageCategory,
  PackageComponentType,
  TravelPackage,
  TravelPackageAppliedSnapshot,
  TravelPackageComponent,
  TravelPackagePricingMode,
  TravelPackageStatus,
} from '../types/domain';
import { calculateNights, isValidISODate } from './dates';

export const PACKAGE_CATEGORIES: Array<{
  id: PackageCategory;
  label: string;
  shortLabel: string;
  gradientClass: string;
}> = [
  {
    id: 'rodoviario',
    label: 'Rodoviário',
    shortLabel: 'Rodoviário',
    gradientClass: 'from-sky-900 via-blue-950 to-slate-950',
  },
  {
    id: 'aereo',
    label: 'Aéreo + Hotel',
    shortLabel: 'Aéreo',
    gradientClass: 'from-blue-800 via-indigo-950 to-slate-950',
  },
  {
    id: 'resort_hotel',
    label: 'Resort / Hotel',
    shortLabel: 'Resort',
    gradientClass: 'from-cyan-900 via-sky-950 to-slate-950',
  },
  {
    id: 'cruzeiro',
    label: 'Cruzeiro',
    shortLabel: 'Cruzeiro',
    gradientClass: 'from-teal-900 via-sky-950 to-slate-950',
  },
  {
    id: 'parque_tematico',
    label: 'Parques e Atrações',
    shortLabel: 'Parques',
    gradientClass: 'from-indigo-900 via-blue-950 to-slate-950',
  },
  {
    id: 'internacional',
    label: 'Internacional',
    shortLabel: 'Internacional',
    gradientClass: 'from-blue-900 via-slate-900 to-slate-950',
  },
  {
    id: 'personalizado',
    label: 'Personalizado',
    shortLabel: 'Sob medida',
    gradientClass: 'from-sky-950 via-slate-900 to-slate-950',
  },
  {
    id: 'outro',
    label: 'Outro formato',
    shortLabel: 'Outro',
    gradientClass: 'from-slate-800 via-slate-900 to-slate-950',
  },
];

export const PACKAGE_CATEGORY_MAP = Object.fromEntries(
  PACKAGE_CATEGORIES.map((c) => [c.id, c])
) as Record<PackageCategory, (typeof PACKAGE_CATEGORIES)[number]>;

export const PACKAGE_STATUSES: Array<{
  id: TravelPackageStatus;
  label: string;
  tone: 'neutral' | 'success' | 'warning' | 'danger' | 'info';
}> = [
  { id: 'em_elaboracao', label: 'Em elaboração', tone: 'neutral' },
  { id: 'disponivel', label: 'Disponível', tone: 'success' },
  { id: 'divulgacao_suspensa', label: 'Divulgação suspensa', tone: 'warning' },
  { id: 'esgotado', label: 'Esgotado', tone: 'danger' },
  { id: 'encerrado', label: 'Encerrado', tone: 'info' },
  { id: 'arquivado', label: 'Arquivado', tone: 'neutral' },
];

export const PACKAGE_STATUS_MAP = Object.fromEntries(
  PACKAGE_STATUSES.map((s) => [s.id, s])
) as Record<TravelPackageStatus, (typeof PACKAGE_STATUSES)[number]>;

export const PACKAGE_COMPONENT_TYPES: Array<{
  id: PackageComponentType;
  label: string;
}> = [
  { id: 'aereo', label: 'Aéreo' },
  { id: 'hospedagem', label: 'Hospedagem' },
  { id: 'ingresso', label: 'Ingresso / Atração' },
  { id: 'transfer', label: 'Transfer' },
  { id: 'seguro', label: 'Seguro viagem' },
  { id: 'alimentacao', label: 'Alimentação' },
  { id: 'cruzeiro', label: 'Cruzeiro' },
  { id: 'passeio', label: 'Passeio / Guia' },
  { id: 'outro', label: 'Outro serviço' },
];

export const PACKAGE_COMPONENT_MAP = Object.fromEntries(
  PACKAGE_COMPONENT_TYPES.map((t) => [t.id, t])
) as Record<PackageComponentType, (typeof PACKAGE_COMPONENT_TYPES)[number]>;

export interface TravelPackagePricingResult {
  componentsTotalCostCents: number;
  additionalCostsCents: number;
  taxesFeesCents: number;
  totalCostCents: number;
  effectiveSalePriceCents: number;
  suggestedSalePriceCents: number;
  estimatedProfitCents: number;
  marginPercent: number;
  markupPercent: number;
  pricePerTravelerCents: number;
  costPerTravelerCents: number;
}

function nonNegativeInt(value: number | undefined): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.round(value as number));
}

export function normalizePackageComponent(
  comp: TravelPackageComponent
): TravelPackageComponent {
  const unitCostCents = nonNegativeInt(comp.unitCostCents);
  const quantity = Math.max(1, Math.round(Number(comp.quantity) || 1));
  return {
    ...comp,
    unitCostCents,
    quantity,
    totalCostCents: unitCostCents * quantity,
  };
}

export function computeTravelPackagePricing(params: {
  components: TravelPackageComponent[];
  additionalCostsCents?: number;
  taxesFeesCents?: number;
  pricingMode?: TravelPackagePricingMode;
  desiredMarginPercent?: number;
  salePriceCents?: number;
  travelersBaseCount?: number;
}): TravelPackagePricingResult {
  const normalizedComponents = (params.components || []).map(normalizePackageComponent);
  const componentsTotalCostCents = normalizedComponents.reduce(
    (sum, item) => sum + item.totalCostCents,
    0
  );
  const additionalCostsCents = nonNegativeInt(params.additionalCostsCents);
  const taxesFeesCents = nonNegativeInt(params.taxesFeesCents);
  const totalCostCents = componentsTotalCostCents + additionalCostsCents + taxesFeesCents;

  const mode: TravelPackagePricingMode = params.pricingMode ?? 'target_price';
  const clampedMargin = Math.min(
    95,
    Math.max(0, Number.isFinite(params.desiredMarginPercent) ? Number(params.desiredMarginPercent) : 0)
  );
  const rawSalePrice = nonNegativeInt(params.salePriceCents);

  const suggestedSalePriceCents =
    totalCostCents > 0 && clampedMargin < 100
      ? Math.round(totalCostCents / (1 - clampedMargin / 100))
      : rawSalePrice;

  const effectiveSalePriceCents =
    mode === 'target_margin' && totalCostCents > 0
      ? suggestedSalePriceCents
      : rawSalePrice;

  const estimatedProfitCents = effectiveSalePriceCents - totalCostCents;
  const marginPercent =
    effectiveSalePriceCents > 0
      ? Number(((estimatedProfitCents / effectiveSalePriceCents) * 100).toFixed(1))
      : 0;
  const markupPercent =
    totalCostCents > 0
      ? Number(((estimatedProfitCents / totalCostCents) * 100).toFixed(1))
      : 0;

  const travelers = Math.max(1, Math.round(Number(params.travelersBaseCount) || 1));
  const pricePerTravelerCents = Math.round(effectiveSalePriceCents / travelers);
  const costPerTravelerCents = Math.round(totalCostCents / travelers);

  return {
    componentsTotalCostCents,
    additionalCostsCents,
    taxesFeesCents,
    totalCostCents,
    effectiveSalePriceCents,
    suggestedSalePriceCents,
    estimatedProfitCents,
    marginPercent,
    markupPercent,
    pricePerTravelerCents,
    costPerTravelerCents,
  };
}

export function buildAppliedPackageSnapshot(
  pkg: TravelPackage
): TravelPackageAppliedSnapshot {
  const pricing = computeTravelPackagePricing({
    components: pkg.components,
    additionalCostsCents: pkg.additionalCostsCents,
    taxesFeesCents: pkg.taxesFeesCents,
    pricingMode: pkg.pricingMode,
    desiredMarginPercent: pkg.desiredMarginPercent,
    salePriceCents: pkg.salePriceCents,
    travelersBaseCount: pkg.travelersBaseCount,
  });

  return {
    packageId: pkg.id,
    packageCode: pkg.code,
    packageTitle: pkg.title,
    category: pkg.category,
    destination: pkg.destination,
    durationDays: pkg.durationDays,
    nightsCount: pkg.nightsCount,
    travelersBaseCount: pkg.travelersBaseCount,
    componentsTotalCostCents: pricing.componentsTotalCostCents,
    additionalCostsCents: pricing.additionalCostsCents,
    taxesFeesCents: pricing.taxesFeesCents,
    totalCostCents: pricing.totalCostCents,
    salePriceCents: pricing.effectiveSalePriceCents,
    estimatedProfitCents: pricing.estimatedProfitCents,
    marginPercent: pricing.marginPercent,
    components: pkg.components.map((c) => ({
      ...normalizePackageComponent(c),
      appliedCommercialTerms: c.appliedCommercialTerms
        ? { ...c.appliedCommercialTerms }
        : undefined,
    })),
    inclusions: pkg.inclusions,
    exclusions: pkg.exclusions,
    paymentConditions: pkg.paymentConditions,
    cancellationConditions: pkg.cancellationConditions,
    capturedAt: new Date().toISOString(),
  };
}

export function isValidPackageImageSource(url?: string): boolean {
  if (!url || !url.trim()) return false;
  const trimmed = url.trim();
  if (trimmed.startsWith('data:image/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function computePackageDateDuration(
  startDate?: string,
  endDate?: string
): { valid: boolean; nightsCount: number; durationDays: number } | null {
  if (!startDate || !endDate) return null;
  if (!isValidISODate(startDate) || !isValidISODate(endDate)) return null;
  if (endDate < startDate) {
    return { valid: false, nightsCount: 0, durationDays: 1 };
  }
  const nightsCount = calculateNights(startDate, endDate, 'pernoite');
  return {
    valid: true,
    nightsCount,
    durationDays: nightsCount + 1,
  };
}
