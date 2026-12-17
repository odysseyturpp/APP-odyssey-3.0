import {
  Supplier,
  SupplierAppliedTermsSnapshot,
  SupplierCommercialTerms,
  SupplierDocumentKind,
  SupplierServiceType,
  SupplierStatus,
} from '../types/domain';
import { formatBRL, nonNegativeCents } from './money';

export interface SupplierCategoryGroup {
  groupLabel: string;
  items: string[];
}

export const SUPPLIER_CATEGORY_GROUPS: SupplierCategoryGroup[] = [
  {
    groupLabel: 'Operadoras e consolidadoras',
    items: [
      'Operadoras de turismo',
      'Consolidadoras aéreas',
      'Distribuidoras de ingressos',
      'Operadoras internacionais',
      'Operadoras de cruzeiros',
    ],
  },
  {
    groupLabel: 'Prestadores de serviços',
    items: [
      'Hotéis e resorts',
      'Empresas de transporte',
      'Transfers',
      'Guias turísticos',
      'Seguradoras',
      'Empresas de chips internacionais',
      'Outros prestadores',
    ],
  },
];

export const DEFAULT_SUPPLIER_CATEGORIES: string[] =
  SUPPLIER_CATEGORY_GROUPS.flatMap((g) => g.items);

export interface SupplierServiceMeta {
  id: SupplierServiceType;
  label: string;
  shortLabel: string;
}

export const SUPPLIER_SERVICES: SupplierServiceMeta[] = [
  { id: 'aereo', label: 'Passagens aéreas', shortLabel: 'Aéreo' },
  { id: 'hospedagem', label: 'Hospedagens', shortLabel: 'Hospedagem' },
  { id: 'pacote', label: 'Pacotes turísticos', shortLabel: 'Pacote' },
  { id: 'ingresso', label: 'Ingressos', shortLabel: 'Ingresso' },
  { id: 'transfer', label: 'Transfers', shortLabel: 'Transfer' },
  { id: 'seguro', label: 'Seguro viagem', shortLabel: 'Seguro' },
  { id: 'chip', label: 'Chips internacionais', shortLabel: 'Chip' },
  { id: 'cruzeiro', label: 'Cruzeiros', shortLabel: 'Cruzeiro' },
  {
    id: 'transporte_excursao',
    label: 'Transporte para excursões',
    shortLabel: 'Transporte excursões',
  },
  { id: 'outro', label: 'Outros serviços', shortLabel: 'Outro' },
];

export const SUPPLIER_SERVICE_MAP: Record<SupplierServiceType, SupplierServiceMeta> =
  Object.fromEntries(SUPPLIER_SERVICES.map((s) => [s.id, s])) as Record<
    SupplierServiceType,
    SupplierServiceMeta
  >;

export interface SupplierStatusMeta {
  id: SupplierStatus;
  label: string;
  tone: 'confirmed' | 'attention' | 'neutral' | 'cancelled';
  selectableByDefault: boolean;
}

export const SUPPLIER_STATUSES: SupplierStatusMeta[] = [
  { id: 'ativo', label: 'Ativo', tone: 'confirmed', selectableByDefault: true },
  {
    id: 'em_negociacao',
    label: 'Em negociação',
    tone: 'attention',
    selectableByDefault: true,
  },
  { id: 'inativo', label: 'Inativo', tone: 'neutral', selectableByDefault: false },
  { id: 'suspenso', label: 'Suspenso', tone: 'cancelled', selectableByDefault: false },
];

export const SUPPLIER_STATUS_MAP: Record<SupplierStatus, SupplierStatusMeta> =
  Object.fromEntries(SUPPLIER_STATUSES.map((s) => [s.id, s])) as Record<
    SupplierStatus,
    SupplierStatusMeta
  >;

export const SUPPLIER_DOCUMENT_KIND_LABELS: Record<SupplierDocumentKind, string> = {
  contrato: 'Contrato',
  tabela_comercial: 'Tabela comercial',
  comprovante: 'Comprovante',
  politica_comercial: 'Política comercial',
  documento_cadastral: 'Documento cadastral',
  portal: 'Link de portal',
  outro: 'Outro documento',
};

export const SUPPLIER_NEGOTIATION_OPTIONS = [
  'Net / Markup',
  'Comissionado',
  'Tarifa acordo',
  'Faturado',
  'Parcelado direto',
  'Outro',
];

export function createEmptyCommercialTerms(): SupplierCommercialTerms {
  return {
    negotiationType: '',
    commissionMode: 'sem_comissao',
    commissionPercent: undefined,
    commissionFixedCents: undefined,
    adminFees: '',
    paymentTerms: '',
    paymentDeadline: '',
    cancellationPolicy: '',
    refundPolicy: '',
    changeRules: '',
    issuanceDeadline: '',
    commercialNotes: '',
  };
}

export function buildAppliedTermsSnapshot(
  supplier: Supplier,
  overrides?: Partial<SupplierCommercialTerms>
): SupplierAppliedTermsSnapshot {
  const base = supplier.commercialTerms || createEmptyCommercialTerms();
  return {
    supplierId: supplier.id,
    supplierName: supplier.tradeName,
    negotiationType: overrides?.negotiationType ?? base.negotiationType,
    commissionMode: overrides?.commissionMode ?? base.commissionMode,
    commissionPercent: overrides?.commissionPercent ?? base.commissionPercent,
    commissionFixedCents:
      overrides?.commissionFixedCents ?? base.commissionFixedCents,
    adminFees: overrides?.adminFees ?? base.adminFees,
    paymentTerms: overrides?.paymentTerms ?? base.paymentTerms,
    paymentDeadline: overrides?.paymentDeadline ?? base.paymentDeadline,
    cancellationPolicy:
      overrides?.cancellationPolicy ?? base.cancellationPolicy,
    refundPolicy: overrides?.refundPolicy ?? base.refundPolicy,
    changeRules: overrides?.changeRules ?? base.changeRules,
    issuanceDeadline: overrides?.issuanceDeadline ?? base.issuanceDeadline,
    commercialNotes: overrides?.commercialNotes ?? base.commercialNotes,
    capturedAt: new Date().toISOString(),
  };
}

export function formatCommissionSummary(
  terms: Pick<
    SupplierCommercialTerms,
    'commissionMode' | 'commissionPercent' | 'commissionFixedCents'
  >
): string {
  if (terms.commissionMode === 'percentual') {
    const pct = Number(terms.commissionPercent ?? 0);
    return pct > 0 ? `${pct}%` : 'Percentual a definir';
  }
  if (terms.commissionMode === 'valor_fixo') {
    const cents = nonNegativeCents(terms.commissionFixedCents ?? 0);
    return cents > 0 ? `${formatBRL(cents)} fixo` : 'Valor fixo a definir';
  }
  return 'Sem comissão / Net';
}

export function isSupplierSelectableByDefault(supplier: Supplier): boolean {
  return SUPPLIER_STATUS_MAP[supplier.status]?.selectableByDefault ?? false;
}

export function supplierOffersService(
  supplier: Supplier,
  service?: SupplierServiceType | 'todos'
): boolean {
  if (!service || service === 'todos') return true;
  if (!supplier.offeredServices || supplier.offeredServices.length === 0) {
    return false;
  }
  return supplier.offeredServices.includes(service);
}

export function hasAnyCommercialTerms(
  terms?: Partial<SupplierCommercialTerms> | null
): boolean {
  if (!terms) return false;
  return Boolean(
    terms.negotiationType?.trim() ||
      (terms.commissionMode && terms.commissionMode !== 'sem_comissao') ||
      terms.adminFees?.trim() ||
      terms.paymentTerms?.trim() ||
      terms.paymentDeadline?.trim() ||
      terms.cancellationPolicy?.trim() ||
      terms.refundPolicy?.trim() ||
      terms.changeRules?.trim() ||
      terms.issuanceDeadline?.trim() ||
      terms.commercialNotes?.trim()
  );
}
