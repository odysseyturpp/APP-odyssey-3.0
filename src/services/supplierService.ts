import {
  AgencyOperationFinancialSummary,
  AgencyPaymentMethod,
  AgencyQuote,
  Excursion,
  Supplier,
  SupplierCommercialTerms,
  SupplierDocumentAttachment,
  SupplierDocumentKind,
  SupplierExpenseSummary,
  SupplierPaymentMethod,
  SupplierServiceType,
  SupplierStatus,
} from '../types/domain';
import { computeAgencyOperationFinancialSummary } from '../domain/agencyEngine';
import {
  computeSupplierExpenseSummary,
  isSafeHttpUrl,
} from '../domain/closingEngine';
import { todayISO } from '../domain/dates';
import {
  formatTaxId,
  isValidTaxId,
  normalizeTaxId,
} from '../domain/rules';
import {
  createEmptyCommercialTerms,
  DEFAULT_SUPPLIER_CATEGORIES,
  isSupplierSelectableByDefault,
  supplierOffersService,
} from '../domain/supplierEngine';
import { RepositoryContainer } from '../repositories/interfaces';
import { defaultRepositories } from '../repositories/localRepositories';
import { generateId } from '../repositories/localStorageDb';

export interface SaveSupplierInput {
  id?: string;
  tradeName: string;
  legalName?: string;
  taxId?: string;
  representativeName?: string;
  phone?: string;
  whatsapp?: string;
  email?: string;
  website?: string;
  address?: string;
  city?: string;
  state?: string;
  notes?: string;
  categories?: string[];
  offeredServices?: SupplierServiceType[];
  commercialTerms?: Partial<SupplierCommercialTerms>;
  portalUrl?: string;
  portalAccessNotes?: string;
  status?: SupplierStatus;
  statusReason?: string;
}

export interface SupplierDuplicateCandidate {
  supplier: Supplier;
  matchedBy: Array<'documento' | 'nome' | 'email' | 'telefone'>;
}

export interface SupplierDirectoryFilters {
  query?: string;
  category?: string;
  service?: SupplierServiceType | 'todos';
  status?: SupplierStatus | 'todos';
  city?: string;
  state?: string;
  onlySelectable?: boolean;
}

export interface SupplierSummaryRow {
  supplier: Supplier;
  quotesCount: number;
  salesCount: number;
  excursionsCount: number;
  excursionExpensesCount: number;
  totalOperationsCount: number;
  totalContractedCents: number;
  totalPaidCents: number;
  totalPendingCents: number;
  overdueCount: number;
}

export interface SupplierPayableRecord {
  id: string;
  source: 'agencia' | 'excursao';
  codeOrExcursion: string;
  description: string;
  contractedDate: string;
  dueDate: string;
  contractedCents: number;
  paidCents: number;
  pendingCents: number;
  isOverdue: boolean;
  statusLabel: string;
  operationId?: string;
  excursionId?: string;
}

export interface SupplierFinancialLedgerItem {
  id: string;
  source: 'agencia' | 'excursao';
  type?: 'pagamento' | 'estorno';
  referenceTitle: string;
  paidDate: string;
  amountCents: number;
  method: AgencyPaymentMethod | SupplierPaymentMethod;
  notes: string;
}

export interface SupplierProfileSnapshot {
  supplier: Supplier;
  quotes: AgencyQuote[];
  agencySales: AgencyOperationFinancialSummary[];
  excursionExpenses: Array<{
    summary: SupplierExpenseSummary;
    excursionName: string;
    departureDate: string;
  }>;
  excursionTransports: Array<{
    excursionId: string;
    excursionName: string;
    departureDate: string;
    vehicleId: string;
  }>;
  payables: SupplierPayableRecord[];
  financialHistory: SupplierFinancialLedgerItem[];
  totals: {
    quotesCount: number;
    salesCount: number;
    excursionsCount: number;
    excursionExpensesCount: number;
    activeObligationsCount: number;
    totalContractedCents: number;
    totalPaidCents: number;
    totalPendingCents: number;
    overdueCount: number;
  };
}

export interface LegacySupplierNameCluster {
  name: string;
  agencyQuotesCount: number;
  agencyOpsCount: number;
  excursionExpensesCount: number;
  excursionTransportsCount: number;
  suggestedSupplier?: Supplier;
}

function normalizeText(value: string | undefined): string {
  return (value || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

function normalizeDigits(value: string | undefined): string {
  return (value || '').replace(/\D/g, '');
}

function phonesMatch(a: string | undefined, b: string | undefined): boolean {
  const da = normalizeDigits(a);
  const db = normalizeDigits(b);
  if (!da || !db) return false;
  if (da === db) return true;
  if (da.length >= 8 && db.length >= 8) {
    return da.slice(-8) === db.slice(-8);
  }
  return false;
}

function containsPlaintextPasswordPattern(text: string | undefined): boolean {
  const raw = (text || '').trim();
  if (!raw) return false;
  return /\b(senha|password|pin)\s*[:=]/i.test(raw);
}

function isSafeDataOrHttpUrl(url: string | undefined): boolean {
  const trimmed = (url || '').trim();
  if (!trimmed) return false;
  if (isSafeHttpUrl(trimmed)) return true;
  return /^data:(image\/(png|jpeg|jpg|webp|gif)|application\/pdf);base64,/i.test(
    trimmed
  );
}

function generateSupplierCode(existingCount: number): string {
  const seq = String(existingCount + 1).padStart(4, '0');
  return `FOR-${seq}`;
}

function matchesSupplierLink(
  record: { supplierId?: string; supplierName?: string },
  supplier: Supplier
): boolean {
  if (record.supplierId) {
    return record.supplierId === supplier.id;
  }
  const recName = normalizeText(record.supplierName);
  if (!recName) return false;
  return (
    recName === normalizeText(supplier.tradeName) ||
    (Boolean(supplier.legalName.trim()) &&
      recName === normalizeText(supplier.legalName))
  );
}

export class SupplierService {
  private repos: RepositoryContainer;

  constructor(repos: RepositoryContainer = defaultRepositories) {
    this.repos = repos;
  }

  async listCategories(): Promise<string[]> {
    const custom = await this.repos.suppliers.getCustomCategories();
    const combined = [...DEFAULT_SUPPLIER_CATEGORIES];
    for (const c of custom) {
      if (!combined.some((d) => d.toLowerCase() === c.toLowerCase())) {
        combined.push(c);
      }
    }
    return combined;
  }

  async addCustomCategory(category: string): Promise<string[]> {
    const clean = category.trim();
    if (!clean) return this.listCategories();
    await this.repos.suppliers.addCustomCategory(clean);
    return this.listCategories();
  }

  async detectDuplicates(input: {
    excludeSupplierId?: string;
    taxId?: string;
    tradeName?: string;
    email?: string;
    whatsapp?: string;
    phone?: string;
  }): Promise<SupplierDuplicateCandidate[]> {
    const all = await this.repos.suppliers.getAll();
    const taxDigits = normalizeTaxId(input.taxId || '');
    const nameNorm = normalizeText(input.tradeName);
    const emailNorm = normalizeText(input.email);
    const phones = [input.whatsapp, input.phone].filter((p) =>
      Boolean(normalizeDigits(p))
    );

    if (!taxDigits && !nameNorm && !emailNorm && phones.length === 0) {
      return [];
    }

    const candidates: SupplierDuplicateCandidate[] = [];
    for (const s of all) {
      if (input.excludeSupplierId && s.id === input.excludeSupplierId) continue;
      const matchedBy: SupplierDuplicateCandidate['matchedBy'] = [];
      if (taxDigits && normalizeTaxId(s.taxId) === taxDigits) {
        matchedBy.push('documento');
      }
      if (nameNorm && normalizeText(s.tradeName) === nameNorm) {
        matchedBy.push('nome');
      }
      if (emailNorm && normalizeText(s.email) === emailNorm) {
        matchedBy.push('email');
      }
      if (
        phones.some((p) => phonesMatch(p, s.whatsapp) || phonesMatch(p, s.phone))
      ) {
        matchedBy.push('telefone');
      }
      if (matchedBy.length > 0) {
        candidates.push({ supplier: s, matchedBy });
      }
    }
    return candidates;
  }

  async listSuppliers(filters?: SupplierDirectoryFilters): Promise<Supplier[]> {
    const all = await this.repos.suppliers.getAll();
    const q = normalizeText(filters?.query);
    const qDigits = normalizeDigits(filters?.query);
    const cityFilter = normalizeText(filters?.city);
    const stateFilter = normalizeText(filters?.state);

    return [...all]
      .filter((s) => {
        if (filters?.onlySelectable && !isSupplierSelectableByDefault(s)) {
          return false;
        }
        if (
          filters?.status &&
          filters.status !== 'todos' &&
          s.status !== filters.status
        ) {
          return false;
        }
        if (
          filters?.category &&
          filters.category !== 'todas' &&
          !s.categories.some(
            (c) => normalizeText(c) === normalizeText(filters.category)
          )
        ) {
          return false;
        }
        if (
          filters?.service &&
          filters.service !== 'todos' &&
          !supplierOffersService(s, filters.service)
        ) {
          return false;
        }
        if (cityFilter && !normalizeText(s.city).includes(cityFilter)) {
          return false;
        }
        if (stateFilter && normalizeText(s.state) !== stateFilter) {
          return false;
        }
        if (q) {
          const hay = normalizeText(
            `${s.code} ${s.tradeName} ${s.legalName} ${s.representativeName} ${s.email} ${s.city} ${s.state} ${s.categories.join(' ')}`
          );
          const docMatch = qDigits ? normalizeTaxId(s.taxId).includes(qDigits) : false;
          const phoneMatch = qDigits
            ? normalizeDigits(s.whatsapp || s.phone).includes(qDigits)
            : false;
          if (!hay.includes(q) && !docMatch && !phoneMatch) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => a.tradeName.localeCompare(b.tradeName, 'pt-BR'));
  }

  async listSelectableSuppliers(
    service?: SupplierServiceType | 'todos'
  ): Promise<Supplier[]> {
    return this.listSuppliers({
      onlySelectable: true,
      service,
    });
  }

  async getSupplierById(id: string): Promise<Supplier | null> {
    return this.repos.suppliers.getById(id);
  }

  async listSupplierSummaries(
    filters?: SupplierDirectoryFilters
  ): Promise<SupplierSummaryRow[]> {
    const [
      suppliers,
      quotes,
      operations,
      agencySupplierPayments,
      excursionExpenses,
      excursionSupplierPayments,
    ] = await Promise.all([
      this.listSuppliers(filters),
      this.repos.agency.getAllQuotes(),
      this.repos.agency.getAllOperations(),
      this.repos.agency.getAllSupplierPayments(),
      this.repos.supplierExpenses.getAllExpenses(),
      this.repos.supplierExpenses.getAllPayments(),
    ]);

    const today = todayISO();

    return suppliers.map((supplier) => {
      const matchedQuotes = quotes.filter((q) =>
        matchesSupplierLink(q, supplier)
      );
      const matchedOps = operations.filter((op) => {
        if (op.supplierAllocations && op.supplierAllocations.length > 0) {
          return (
            op.supplierAllocations.some((a) => matchesSupplierLink(a, supplier)) ||
            matchesSupplierLink(
              {
                supplierId: op.supplierId || op.booking.supplierId,
                supplierName: op.supplierName || op.booking.supplierName,
              },
              supplier
            )
          );
        }
        return matchesSupplierLink(
          {
            supplierId: op.supplierId || op.booking.supplierId,
            supplierName: op.supplierName || op.booking.supplierName,
          },
          supplier
        );
      });
      const matchedExcursionExpenses = excursionExpenses.filter((exp) =>
        matchesSupplierLink(exp, supplier)
      );
      const distinctExcursionsCount = new Set(
        matchedExcursionExpenses.map((e) => e.excursionId)
      ).size;

      const agencySales = matchedOps.filter(
        (op) => op.isSale && op.status !== 'cancelada' && op.status !== 'perdida'
      );
      const legacyQuoteOpsCount = matchedOps.filter(
        (op) => !op.isSale && op.status !== 'perdida' && op.status !== 'cancelada'
      ).length;

      let totalContractedCents = 0;
      let totalPaidCents = 0;
      let totalPendingCents = 0;
      let overdueCount = 0;

      for (const op of agencySales) {
        const sum = computeAgencyOperationFinancialSummary(
          op,
          [],
          agencySupplierPayments,
          today
        );
        if (sum.supplierAllocationSummaries && sum.supplierAllocationSummaries.length > 0) {
          const matchedAllocs = sum.supplierAllocationSummaries.filter((a) =>
            matchesSupplierLink(a.allocation, supplier)
          );
          for (const allocSum of matchedAllocs) {
            totalContractedCents += allocSum.allocation.contractedCostCents;
            totalPaidCents += allocSum.netPaidCents;
            totalPendingCents += allocSum.pendingBalanceCents;
            if (allocSum.isOverdue) overdueCount++;
          }
        } else {
          totalContractedCents += sum.supplierContractedCents;
          totalPaidCents += sum.supplierPaidCents;
          totalPendingCents += sum.supplierPendingBalanceCents;
          if (sum.isSupplierOverdue) overdueCount++;
        }
      }

      for (const exp of matchedExcursionExpenses) {
        if (exp.cancelledAt) continue;
        const expPays = excursionSupplierPayments.filter(
          (p) => p.expenseId === exp.id
        );
        const expSum = computeSupplierExpenseSummary(exp, expPays, today);
        totalContractedCents += expSum.contractedAmountCents;
        totalPaidCents += expSum.totalPaidCents;
        totalPendingCents += expSum.remainingBalanceCents;
        if (expSum.isOverdue) overdueCount++;
      }

      return {
        supplier,
        quotesCount: matchedQuotes.length + legacyQuoteOpsCount,
        salesCount: agencySales.length,
        excursionsCount: distinctExcursionsCount,
        excursionExpensesCount: matchedExcursionExpenses.length,
        totalOperationsCount:
          matchedQuotes.length + matchedOps.length + matchedExcursionExpenses.length,
        totalContractedCents,
        totalPaidCents,
        totalPendingCents,
        overdueCount,
      };
    });
  }

  async saveSupplier(
    input: SaveSupplierInput,
    options?: { allowDuplicate?: boolean }
  ): Promise<{
    supplier?: Supplier;
    duplicateCandidates?: SupplierDuplicateCandidate[];
    errors?: Record<string, string>;
  }> {
    const errors: Record<string, string> = {};
    const cleanTradeName = input.tradeName.trim();
    const taxDigits = normalizeTaxId(input.taxId || '');

    if (cleanTradeName.length < 2) {
      errors.tradeName = 'Informe o nome comercial do fornecedor (mínimo 2 caracteres).';
    }
    if (taxDigits && !isValidTaxId(taxDigits)) {
      errors.taxId = 'CPF ou CNPJ inválido. Verifique os dígitos informados.';
    }
    if (input.website?.trim() && !isSafeHttpUrl(input.website.trim())) {
      errors.website = 'O site deve começar com http:// ou https://.';
    }
    if (input.portalUrl?.trim() && !isSafeHttpUrl(input.portalUrl.trim())) {
      errors.portalUrl = 'O link do portal deve começar com http:// ou https://.';
    }
    if (
      containsPlaintextPasswordPattern(input.portalAccessNotes) ||
      containsPlaintextPasswordPattern(input.notes) ||
      containsPlaintextPasswordPattern(input.commercialTerms?.commercialNotes)
    ) {
      errors.portalAccessNotes =
        'Por segurança, não armazene senhas em campos de observações.';
    }

    if (Object.keys(errors).length > 0) {
      return { errors };
    }

    const existing = input.id
      ? await this.repos.suppliers.getById(input.id)
      : null;

    // Bloqueia taxId duplicado estritamente
    if (taxDigits) {
      const all = await this.repos.suppliers.getAll();
      const dupTax = all.find(
        (s) => s.id !== existing?.id && normalizeTaxId(s.taxId) === taxDigits
      );
      if (dupTax) {
        return {
          duplicateCandidates: [{ supplier: dupTax, matchedBy: ['documento'] }],
          errors: {
            taxId: `Já existe um fornecedor cadastrado com ${formatTaxId(taxDigits)} (${dupTax.tradeName}).`,
          },
        };
      }
    }

    if (!options?.allowDuplicate) {
      const candidates = await this.detectDuplicates({
        excludeSupplierId: existing?.id,
        taxId: taxDigits,
        tradeName: cleanTradeName,
        email: input.email,
        whatsapp: input.whatsapp,
        phone: input.phone,
      });
      if (candidates.length > 0) {
        return { duplicateCandidates: candidates };
      }
    }

    const cleanCategories = Array.from(
      new Set(
        (input.categories ?? existing?.categories ?? [])
          .map((c) => c.trim())
          .filter(Boolean)
      )
    );
    for (const cat of cleanCategories) {
      if (
        !DEFAULT_SUPPLIER_CATEGORIES.some(
          (d) => d.toLowerCase() === cat.toLowerCase()
        )
      ) {
        await this.repos.suppliers.addCustomCategory(cat);
      }
    }

    const cleanServices = Array.from(
      new Set(input.offeredServices ?? existing?.offeredServices ?? [])
    );

    const baseTerms = existing?.commercialTerms ?? createEmptyCommercialTerms();
    const mergedTerms: SupplierCommercialTerms = {
      negotiationType:
        input.commercialTerms?.negotiationType ?? baseTerms.negotiationType,
      commissionMode:
        input.commercialTerms?.commissionMode ?? baseTerms.commissionMode,
      commissionPercent:
        input.commercialTerms?.commissionPercent !== undefined
          ? input.commercialTerms.commissionPercent
          : baseTerms.commissionPercent,
      commissionFixedCents:
        input.commercialTerms?.commissionFixedCents !== undefined
          ? input.commercialTerms.commissionFixedCents
          : baseTerms.commissionFixedCents,
      adminFees: input.commercialTerms?.adminFees ?? baseTerms.adminFees,
      paymentTerms: input.commercialTerms?.paymentTerms ?? baseTerms.paymentTerms,
      paymentDeadline:
        input.commercialTerms?.paymentDeadline ?? baseTerms.paymentDeadline,
      cancellationPolicy:
        input.commercialTerms?.cancellationPolicy ?? baseTerms.cancellationPolicy,
      refundPolicy: input.commercialTerms?.refundPolicy ?? baseTerms.refundPolicy,
      changeRules: input.commercialTerms?.changeRules ?? baseTerms.changeRules,
      issuanceDeadline:
        input.commercialTerms?.issuanceDeadline ?? baseTerms.issuanceDeadline,
      commercialNotes:
        input.commercialTerms?.commercialNotes ?? baseTerms.commercialNotes,
    };

    const nextStatus: SupplierStatus = input.status ?? existing?.status ?? 'ativo';
    const now = new Date().toISOString();
    const allExisting = existing ? [] : await this.repos.suppliers.getAll();

    const record: Supplier = {
      id: existing?.id ?? input.id ?? generateId('sup'),
      code: existing?.code ?? generateSupplierCode(allExisting.length),
      tradeName: cleanTradeName,
      legalName: (input.legalName ?? existing?.legalName ?? '').trim(),
      taxId: taxDigits || existing?.taxId || '',
      representativeName: (
        input.representativeName ??
        existing?.representativeName ??
        ''
      ).trim(),
      phone: (input.phone ?? existing?.phone ?? '').trim(),
      whatsapp: (
        input.whatsapp ??
        existing?.whatsapp ??
        input.phone ??
        ''
      ).trim(),
      email: (input.email ?? existing?.email ?? '').trim(),
      website: (input.website ?? existing?.website ?? '').trim(),
      address: (input.address ?? existing?.address ?? '').trim(),
      city: (input.city ?? existing?.city ?? '').trim(),
      state: (input.state ?? existing?.state ?? '').trim().toUpperCase(),
      notes: (input.notes ?? existing?.notes ?? '').trim(),
      categories: cleanCategories,
      offeredServices: cleanServices,
      commercialTerms: mergedTerms,
      portalUrl: (input.portalUrl ?? existing?.portalUrl ?? '').trim() || undefined,
      portalAccessNotes:
        (input.portalAccessNotes ?? existing?.portalAccessNotes ?? '').trim() ||
        undefined,
      documents: existing?.documents ?? [],
      status: nextStatus,
      statusReason:
        nextStatus === 'inativo' || nextStatus === 'suspenso'
          ? (input.statusReason ?? existing?.statusReason ?? '').trim() || undefined
          : undefined,
      statusChangedAt:
        existing && existing.status !== nextStatus
          ? now
          : existing?.statusChangedAt,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    await this.repos.suppliers.save(record);
    return { supplier: record };
  }

  async changeSupplierStatus(
    supplierId: string,
    status: SupplierStatus,
    reason?: string
  ): Promise<{ supplier?: Supplier; error?: string }> {
    const existing = await this.repos.suppliers.getById(supplierId);
    if (!existing) {
      return { error: 'Fornecedor não encontrado.' };
    }
    if (
      (status === 'inativo' || status === 'suspenso') &&
      !reason?.trim()
    ) {
      return {
        error: 'Informe o motivo da inativação ou suspensão para histórico.',
      };
    }

    const now = new Date().toISOString();
    const updated: Supplier = {
      ...existing,
      status,
      statusReason:
        status === 'inativo' || status === 'suspenso'
          ? reason?.trim()
          : undefined,
      statusChangedAt: now,
      updatedAt: now,
    };
    await this.repos.suppliers.save(updated);
    return { supplier: updated };
  }

  async deleteSupplier(
    supplierId: string
  ): Promise<{ deleted: boolean; error?: string }> {
    const profile = await this.getSupplierProfile(supplierId);
    if (!profile) {
      return { deleted: false, error: 'Fornecedor não encontrado.' };
    }

    if (
      profile.quotes.length > 0 ||
      profile.agencySales.length > 0 ||
      profile.excursionExpenses.length > 0 ||
      profile.excursionTransports.length > 0
    ) {
      return {
        deleted: false,
        error:
          'Este fornecedor possui cotações, vendas ou despesas vinculadas. Utilize a opção "Inativar" para preservar o histórico operacional e financeiro.',
      };
    }

    await this.repos.suppliers.delete(supplierId);
    return { deleted: true };
  }

  async addSupplierDocument(input: {
    supplierId: string;
    title: string;
    kind: SupplierDocumentKind;
    url?: string;
    fileName?: string;
    mimeType?: string;
    dataUrl?: string;
    notes?: string;
  }): Promise<{
    document?: SupplierDocumentAttachment;
    supplier?: Supplier;
    error?: string;
  }> {
    const existing = await this.repos.suppliers.getById(input.supplierId);
    if (!existing) {
      return { error: 'Fornecedor não encontrado.' };
    }
    const cleanTitle = input.title.trim();
    if (!cleanTitle) {
      return { error: 'Informe o título do documento ou link.' };
    }
    if (input.url?.trim() && !isSafeHttpUrl(input.url.trim())) {
      return { error: 'Informe uma URL válida começando com http:// ou https://.' };
    }
    if (input.dataUrl && !isSafeDataOrHttpUrl(input.dataUrl)) {
      return { error: 'Formato de arquivo não suportado.' };
    }
    if (!input.url?.trim() && !input.dataUrl && !input.fileName?.trim()) {
      return { error: 'Informe um link ou selecione um arquivo para anexar.' };
    }
    if (containsPlaintextPasswordPattern(input.notes)) {
      return {
        error: 'Por segurança, não armazene senhas em observações de documentos.',
      };
    }

    const doc: SupplierDocumentAttachment = {
      id: generateId('sdoc'),
      title: cleanTitle,
      kind: input.kind,
      url: input.url?.trim() || undefined,
      fileName: input.fileName?.trim() || undefined,
      mimeType: input.mimeType,
      dataUrl: input.dataUrl,
      notes: input.notes?.trim() || undefined,
      createdAt: new Date().toISOString(),
    };

    const updated: Supplier = {
      ...existing,
      documents: [doc, ...existing.documents],
      updatedAt: new Date().toISOString(),
    };
    await this.repos.suppliers.save(updated);
    return { document: doc, supplier: updated };
  }

  async removeSupplierDocument(
    supplierId: string,
    documentId: string
  ): Promise<{ supplier?: Supplier; error?: string }> {
    const existing = await this.repos.suppliers.getById(supplierId);
    if (!existing) {
      return { error: 'Fornecedor não encontrado.' };
    }
    const updated: Supplier = {
      ...existing,
      documents: existing.documents.filter((d) => d.id !== documentId),
      updatedAt: new Date().toISOString(),
    };
    await this.repos.suppliers.save(updated);
    return { supplier: updated };
  }

  async getSupplierProfile(
    supplierId: string
  ): Promise<SupplierProfileSnapshot | null> {
    const supplier = await this.repos.suppliers.getById(supplierId);
    if (!supplier) return null;

    const [
      allQuotes,
      allOperations,
      allAgencyClientPays,
      allAgencySupPays,
      allExpenses,
      allExpensePays,
      allExcursions,
    ] = await Promise.all([
      this.repos.agency.getAllQuotes(),
      this.repos.agency.getAllOperations(),
      this.repos.agency.getAllClientPayments(),
      this.repos.agency.getAllSupplierPayments(),
      this.repos.supplierExpenses.getAllExpenses(),
      this.repos.supplierExpenses.getAllPayments(),
      this.repos.excursions.getAll(),
    ]);

    const today = todayISO();
    const excursionMap = new Map<string, Excursion>(
      allExcursions.map((e) => [e.id, e])
    );

    const quotes = allQuotes
      .filter((q) => matchesSupplierLink(q, supplier))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    const matchedOps = allOperations
      .filter((op) => {
        if (op.supplierAllocations && op.supplierAllocations.length > 0) {
          return (
            op.supplierAllocations.some((a) => matchesSupplierLink(a, supplier)) ||
            matchesSupplierLink(
              {
                supplierId: op.supplierId || op.booking.supplierId,
                supplierName: op.supplierName || op.booking.supplierName,
              },
              supplier
            )
          );
        }
        return matchesSupplierLink(
          {
            supplierId: op.supplierId || op.booking.supplierId,
            supplierName: op.supplierName || op.booking.supplierName,
          },
          supplier
        );
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    const agencySales = matchedOps
      .filter((op) => op.isSale)
      .map((op) =>
        computeAgencyOperationFinancialSummary(
          op,
          allAgencyClientPays,
          allAgencySupPays,
          today
        )
      );

    const matchedExpenses = allExpenses
      .filter((exp) => matchesSupplierLink(exp, supplier))
      .sort((a, b) => b.dueDate.localeCompare(a.dueDate));

    const excursionExpenses = matchedExpenses.map((exp) => {
      const exc = excursionMap.get(exp.excursionId);
      const pays = allExpensePays.filter((p) => p.expenseId === exp.id);
      return {
        summary: computeSupplierExpenseSummary(exp, pays, today),
        excursionName: exc?.name || 'Excursão',
        departureDate: exc?.departureDate || '',
      };
    });
    const distinctExcursionsCount = new Set(
      matchedExpenses.map((e) => e.excursionId)
    ).size;

    const excursionTransports = allExcursions
      .filter((exc) =>
        matchesSupplierLink(
          {
            supplierId: exc.transport.supplierId,
            supplierName: exc.transport.supplier,
          },
          supplier
        )
      )
      .map((exc) => ({
        excursionId: exc.id,
        excursionName: exc.name,
        departureDate: exc.departureDate,
        vehicleId: exc.transport.vehicleId,
      }));

    // Consolidado de contas a pagar: SOMENTE obrigações efetivamente contratadas (nunca cotações)
    const payables: SupplierPayableRecord[] = [];
    const financialHistory: SupplierFinancialLedgerItem[] = [];

    for (const saleSum of agencySales) {
      const op = saleSum.operation;
      if (saleSum.supplierAllocationSummaries && saleSum.supplierAllocationSummaries.length > 0) {
        const matchedAllocSums = saleSum.supplierAllocationSummaries.filter((a) =>
          matchesSupplierLink(a.allocation, supplier)
        );
        const matchedAllocIds = new Set(matchedAllocSums.map((a) => a.allocation.id));
        if (op.status !== 'cancelada' && op.status !== 'perdida') {
          for (const allocSum of matchedAllocSums) {
            payables.push({
              id: `ag_${op.id}_${allocSum.allocation.id}`,
              source: 'agencia',
              codeOrExcursion: `${op.code} · ${op.clientName}`,
              description: `${allocSum.allocation.title} (${op.description || op.destination || 'Venda Agência'})`,
              contractedDate: (op.convertedToSaleAt || op.createdAt).slice(0, 10),
              dueDate: allocSum.allocation.dueDate || op.supplierDueDate || '',
              contractedCents: allocSum.allocation.contractedCostCents,
              paidCents: allocSum.netPaidCents,
              pendingCents: allocSum.pendingBalanceCents,
              isOverdue: allocSum.isOverdue,
              statusLabel:
                allocSum.status === 'pago'
                  ? 'Pago'
                  : allocSum.isOverdue
                    ? 'Vencido'
                    : allocSum.status === 'parcialmente_pago'
                      ? 'Parcialmente pago'
                      : allocSum.allocation.contractedCostCents === 0
                        ? 'Sem custo'
                        : 'Pendente',
              operationId: op.id,
            });
          }
        }
        for (const pay of saleSum.supplierPayments) {
          if (pay.allocationId && !matchedAllocIds.has(pay.allocationId)) continue;
          if (
            !pay.allocationId &&
            !matchesSupplierLink(
              {
                supplierId: op.supplierId || op.booking.supplierId,
                supplierName: op.supplierName || op.booking.supplierName,
              },
              supplier
            )
          ) {
            continue;
          }
          financialHistory.push({
            id: pay.id,
            source: 'agencia',
            type: pay.type ?? 'pagamento',
            referenceTitle: `${op.code} · ${op.clientName}`,
            paidDate: pay.paidDate,
            amountCents: pay.amountCents,
            method: pay.method,
            notes: [pay.reason, pay.notes].filter(Boolean).join(' — '),
          });
        }
      } else {
        if (op.status !== 'cancelada' && op.status !== 'perdida') {
          payables.push({
            id: `ag_${op.id}`,
            source: 'agencia',
            codeOrExcursion: `${op.code} · ${op.clientName}`,
            description: op.description || op.destination || 'Venda Agência',
            contractedDate: (op.convertedToSaleAt || op.createdAt).slice(0, 10),
            dueDate: op.supplierDueDate || '',
            contractedCents: saleSum.supplierContractedCents,
            paidCents: saleSum.supplierPaidCents,
            pendingCents: saleSum.supplierPendingBalanceCents,
            isOverdue: saleSum.isSupplierOverdue,
            statusLabel:
              saleSum.supplierPaymentStatus === 'pago'
                ? 'Pago'
                : saleSum.isSupplierOverdue
                  ? 'Vencido'
                  : saleSum.supplierPaymentStatus === 'parcialmente_pago'
                    ? 'Parcialmente pago'
                    : saleSum.supplierContractedCents === 0
                      ? 'Sem custo'
                      : 'Pendente',
            operationId: op.id,
          });
        }

        for (const pay of saleSum.supplierPayments) {
          financialHistory.push({
            id: pay.id,
            source: 'agencia',
            type: pay.type ?? 'pagamento',
            referenceTitle: `${op.code} · ${op.clientName}`,
            paidDate: pay.paidDate,
            amountCents: pay.amountCents,
            method: pay.method,
            notes: [pay.reason, pay.notes].filter(Boolean).join(' — '),
          });
        }
      }
    }

    for (const item of excursionExpenses) {
      const exp = item.summary.expense;
      if (!exp.cancelledAt) {
        payables.push({
          id: `exc_${exp.id}`,
          source: 'excursao',
          codeOrExcursion: item.excursionName,
          description: exp.description,
          contractedDate: exp.contractedDate,
          dueDate: item.summary.nextDueDate,
          contractedCents: item.summary.contractedAmountCents,
          paidCents: item.summary.totalPaidCents,
          pendingCents: item.summary.remainingBalanceCents,
          isOverdue: item.summary.isOverdue,
          statusLabel:
            item.summary.status === 'pago'
              ? 'Pago'
              : item.summary.status === 'vencido'
                ? 'Vencido'
                : item.summary.status === 'parcialmente_pago'
                  ? 'Parcialmente pago'
                  : 'Pendente',
          excursionId: exp.excursionId,
        });
      }

      for (const pay of item.summary.payments) {
        financialHistory.push({
          id: pay.id,
          source: 'excursao',
          type: pay.type ?? 'pagamento',
          referenceTitle: `${item.excursionName} · ${exp.description}`,
          paidDate: pay.paidDate,
          amountCents: pay.amountCents,
          method: pay.method,
          notes: [pay.reason, pay.notes].filter(Boolean).join(' — '),
        });
      }
    }

    payables.sort((a, b) => {
      if (a.pendingCents > 0 && b.pendingCents === 0) return -1;
      if (a.pendingCents === 0 && b.pendingCents > 0) return 1;
      return (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31');
    });

    financialHistory.sort((a, b) => b.paidDate.localeCompare(a.paidDate));

    const totalContractedCents = payables.reduce(
      (sum, p) => sum + p.contractedCents,
      0
    );
    const totalPaidCents = payables.reduce((sum, p) => sum + p.paidCents, 0);
    const totalPendingCents = Math.max(0, totalContractedCents - totalPaidCents);
    const overdueCount = payables.filter((p) => p.isOverdue).length;

    return {
      supplier,
      quotes,
      agencySales,
      excursionExpenses,
      excursionTransports,
      payables,
      financialHistory,
      totals: {
        quotesCount: quotes.length,
        salesCount: agencySales.filter((s) => s.isActiveSale).length,
        excursionsCount: distinctExcursionsCount,
        excursionExpensesCount: excursionExpenses.length,
        activeObligationsCount: payables.length,
        totalContractedCents,
        totalPaidCents,
        totalPendingCents,
        overdueCount,
      },
    };
  }

  /**
   * Identifica registros antigos na Agência e nas Excursões que possuem apenas supplierName (sem supplierId)
   * para permitir vinculação segura sem alterar histórico financeiro.
   */
  async listUnlinkedLegacySuppliers(): Promise<LegacySupplierNameCluster[]> {
    const [suppliers, quotes, ops, expenses, excursions] = await Promise.all([
      this.repos.suppliers.getAll(),
      this.repos.agency.getAllQuotes(),
      this.repos.agency.getAllOperations(),
      this.repos.supplierExpenses.getAllExpenses(),
      this.repos.excursions.getAll(),
    ]);

    const clusters = new Map<string, LegacySupplierNameCluster>();
    const ensureCluster = (rawName: string) => {
      const clean = rawName.trim();
      const key = normalizeText(clean);
      let entry = clusters.get(key);
      if (!entry) {
        const suggested = suppliers.find(
          (s) =>
            normalizeText(s.tradeName) === key ||
            (Boolean(s.legalName.trim()) && normalizeText(s.legalName) === key)
        );
        entry = {
          name: clean,
          agencyQuotesCount: 0,
          agencyOpsCount: 0,
          excursionExpensesCount: 0,
          excursionTransportsCount: 0,
          suggestedSupplier: suggested,
        };
        clusters.set(key, entry);
      }
      return entry;
    };

    for (const q of quotes) {
      if (!q.supplierId && q.supplierName.trim()) {
        ensureCluster(q.supplierName).agencyQuotesCount++;
      }
    }
    for (const op of ops) {
      const name = (op.supplierName || op.booking.supplierName).trim();
      if (!op.supplierId && name) {
        ensureCluster(name).agencyOpsCount++;
      }
    }
    for (const exp of expenses) {
      if (!exp.supplierId && exp.supplierName.trim()) {
        ensureCluster(exp.supplierName).excursionExpensesCount++;
      }
    }
    for (const exc of excursions) {
      if (!exc.transport.supplierId && exc.transport.supplier.trim()) {
        ensureCluster(exc.transport.supplier).excursionTransportsCount++;
      }
    }

    return Array.from(clusters.values()).sort((a, b) =>
      a.name.localeCompare(b.name, 'pt-BR')
    );
  }

  /**
   * Vincula registros antigos de texto livre a um fornecedor centralizado existente,
   * preservando integralmente todos os valores, datas, lançamentos e pagamentos.
   */
  async linkLegacyRecordsToSupplier(
    supplierId: string,
    legacyName: string
  ): Promise<{ updatedCount: number; error?: string }> {
    const supplier = await this.repos.suppliers.getById(supplierId);
    if (!supplier) {
      return { updatedCount: 0, error: 'Fornecedor centralizado não encontrado.' };
    }
    const targetNorm = normalizeText(legacyName);
    if (!targetNorm) {
      return { updatedCount: 0, error: 'Nome legado inválido.' };
    }

    const [quotes, ops, expenses, excursions] = await Promise.all([
      this.repos.agency.getAllQuotes(),
      this.repos.agency.getAllOperations(),
      this.repos.supplierExpenses.getAllExpenses(),
      this.repos.excursions.getAll(),
    ]);

    let updatedCount = 0;

    for (const q of quotes) {
      if (!q.supplierId && normalizeText(q.supplierName) === targetNorm) {
        await this.repos.agency.saveQuote({
          ...q,
          supplierId: supplier.id,
          supplierName: supplier.tradeName,
        });
        updatedCount++;
      }
    }

    for (const op of ops) {
      const name = op.supplierName || op.booking.supplierName;
      if (!op.supplierId && normalizeText(name) === targetNorm) {
        await this.repos.agency.saveOperation({
          ...op,
          supplierId: supplier.id,
          supplierName: supplier.tradeName,
          booking: {
            ...op.booking,
            supplierId: supplier.id,
            supplierName: supplier.tradeName,
          },
        });
        updatedCount++;
      }
    }

    for (const exp of expenses) {
      if (!exp.supplierId && normalizeText(exp.supplierName) === targetNorm) {
        await this.repos.supplierExpenses.saveExpense({
          ...exp,
          supplierId: supplier.id,
          supplierName: supplier.tradeName,
        });
        updatedCount++;
      }
    }

    for (const exc of excursions) {
      if (
        !exc.transport.supplierId &&
        normalizeText(exc.transport.supplier) === targetNorm
      ) {
        await this.repos.excursions.save({
          ...exc,
          transport: {
            ...exc.transport,
            supplierId: supplier.id,
            supplier: supplier.tradeName,
          },
        });
        updatedCount++;
      }
    }

    return { updatedCount };
  }
}

export const defaultSupplierService = new SupplierService();
