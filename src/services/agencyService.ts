import {
  AgencyBookingInfo,
  AgencyClientPayment,
  AgencyDocumentAttachment,
  AgencyDocumentKind,
  AgencyFollowUp,
  AgencyFunnelStage,
  AgencyHistoryEntry,
  AgencyInquiry,
  AgencyLeadOrigin,
  AgencyOperation,
  AgencyOperationFinancialSummary,
  AgencyOperationStatus,
  AgencyPaymentMethod,
  AgencyProductDetails,
  AgencyProductType,
  AgencyQuote,
  AgencyQuoteStatus,
  AgencySupplierAllocation,
  AgencySupplierPayment,
  Client,
  Excursion,
  SupplierAppliedTermsSnapshot,
  SupplierRecoveryStatus,
} from '../types/domain';
import {
  AGENCY_FUNNEL_STAGE_MAP,
  AGENCY_QUOTE_STATUS_MAP,
  AGENCY_STATUS_MAP,
  computeAgencyOperationFinancialSummary,
  getAdaptiveSaleStatusLabel,
  isAgencySaleStatus,
  validateAgencyClientPayment,
  validateAgencySupplierPayment,
} from '../domain/agencyEngine';
import {
  buildAppliedTermsSnapshot,
  isSupplierSelectableByDefault,
} from '../domain/supplierEngine';
import { isSafeHttpUrl } from '../domain/closingEngine';
import { isValidISODate, todayISO } from '../domain/dates';
import { formatBRL, nonNegativeCents } from '../domain/money';
import { findDuplicateClientByCPF, isValidCPF, normalizeCPF } from '../domain/rules';
import { RepositoryContainer } from '../repositories/interfaces';
import { defaultRepositories } from '../repositories/localRepositories';
import { generateId } from '../repositories/localStorageDb';

export interface UnifiedClientDirectoryEntry {
  key: string;
  source: 'central' | 'excursao_direto';
  clientId?: string;
  fullName: string;
  cpf: string;
  whatsapp: string;
  phone: string;
  email: string;
  birthDate: string;
  city: string;
  state: string;
  origin?: AgencyLeadOrigin;
  assignedTo: string;
  travelPreferences: string;
  interestedDestinations: string;
  interestedProducts: AgencyProductType[];
  firstContactDate: string;
  commercialNotes: string;
  notes: string;
  excursionOriginNames: string[];
}

export interface ClientDuplicateCandidate {
  key: string;
  source: 'central' | 'excursao_direto';
  clientId?: string;
  fullName: string;
  cpf: string;
  whatsapp: string;
  phone: string;
  email: string;
  matchedBy: Array<'cpf' | 'telefone' | 'email'>;
  excursionOriginName?: string;
}

export interface SaveCrmClientInput {
  id?: string;
  fullName: string;
  cpf?: string;
  birthDate?: string;
  whatsapp?: string;
  phone?: string;
  email?: string;
  city?: string;
  state?: string;
  origin?: AgencyLeadOrigin;
  assignedTo?: string;
  travelPreferences?: string;
  interestedDestinations?: string;
  interestedProducts?: AgencyProductType[];
  firstContactDate?: string;
  commercialNotes?: string;
  notes?: string;
}

export interface ClientHistorySnapshot {
  client?: Client;
  profile: {
    fullName: string;
    cpf: string;
    whatsapp: string;
    phone: string;
    email: string;
    birthDate: string;
    city: string;
    state: string;
    origin?: AgencyLeadOrigin;
    assignedTo: string;
    travelPreferences: string;
    interestedDestinations: string;
    interestedProducts: AgencyProductType[];
    firstContactDate: string;
    commercialNotes: string;
    notes: string;
  };
  inquiries: AgencyInquiry[];
  quotes: AgencyQuote[];
  agencyOperations: AgencyOperationFinancialSummary[];
  excursionRecords: Array<{
    source: 'passageiro_direto' | 'reserva';
    excursionId: string;
    excursionName: string;
    departureDate: string;
    seatNumber: string;
    statusLabel: string;
    chargedCents: number;
    paidCents: number;
  }>;
  totals: {
    totalSoldCents: number;
    totalReceivedCents: number;
    totalPendingCents: number;
    openInquiriesCount: number;
    activeQuotesCount: number;
  };
}

export interface ClientDeletionImpact {
  client: Client;
  inquiriesCount: number;
  quotesCount: number;
  operationsCount: number;
  activeSalesCount: number;
  clientPaymentsCount: number;
  clientNetReceivedCents: number;
  supplierPaymentsCount: number;
  excursionRecordsCount: number;
  hasAgencyLinks: boolean;
  hasFinancialHistory: boolean;
}

export interface DeleteClientResult {
  deleted: boolean;
  mode?: 'cadastro_apenas' | 'completo';
  removedInquiriesCount?: number;
  removedQuotesCount?: number;
  removedOperationsCount?: number;
  removedClientPaymentsCount?: number;
  removedSupplierPaymentsCount?: number;
  removedExcursionPassengersCount?: number;
  removedExcursionPaymentsCount?: number;
  error?: string;
}

export interface SaveAgencyInquiryInput {
  id?: string;
  clientId?: string;
  clientName: string;
  clientPhone?: string;
  clientEmail?: string;
  clientCpf?: string;
  contactDate?: string;
  channel?: AgencyLeadOrigin;
  productType: AgencyProductType;
  destination?: string;
  desiredTravelDate?: string;
  travelersCount?: number;
  assignedTo?: string;
  description?: string;
  stage?: AgencyFunnelStage;
  lossReason?: string;
  lossNotes?: string;
  nextFollowUp?: {
    date: string;
    time?: string;
    reason: string;
    assignedTo?: string;
    notes?: string;
  } | null;
}

export interface SaveAgencyQuoteInput {
  id?: string;
  inquiryId?: string;
  clientId?: string;
  clientName: string;
  clientPhone?: string;
  clientCpf?: string;
  productType: AgencyProductType;
  destination?: string;
  travelStartDate?: string;
  travelEndDate?: string;
  travelersCount?: number;
  supplierId?: string;
  supplierName?: string;
  appliedCommercialTerms?: SupplierAppliedTermsSnapshot;
  assignedTo?: string;
  description?: string;
  estimatedCostCents: number;
  proposedPriceCents: number;
  validUntil?: string;
  productDetails?: AgencyProductDetails;
  status?: AgencyQuoteStatus;
  notes?: string;
}

export interface ConvertAgencyQuoteToSaleInput {
  quoteId: string;
  targetStatus?: AgencyOperationStatus;
  salePriceCents?: number;
  supplierCostCents?: number;
  supplierId?: string;
  supplierName?: string;
  appliedCommercialTerms?: SupplierAppliedTermsSnapshot;
  supplierDueDate?: string;
  assignedTo?: string;
  travelersCount?: number;
  locator?: string;
  confirmationCode?: string;
  notes?: string;
  requireReviewedStatus?: boolean;
  draftConversionConfirmed?: boolean;
}

export interface SaveAgencyOperationInput {
  id?: string;
  inquiryId?: string;
  quoteId?: string;
  clientId?: string;
  clientName: string;
  clientPhone?: string;
  clientCpf?: string;
  clientDueDate?: string;
  productType: AgencyProductType;
  description: string;
  destination?: string;
  travelStartDate?: string;
  travelEndDate?: string;
  travelersCount?: number;
  supplierId?: string;
  supplierName?: string;
  appliedCommercialTerms?: SupplierAppliedTermsSnapshot;
  assignedTo?: string;
  status: AgencyOperationStatus;
  /** Quando true, registra diretamente como venda (ou mantém como venda se já convertida) */
  isSale?: boolean;
  salePriceCents: number;
  supplierCostCents: number;
  supplierDueDate?: string;
  supplierAllocations?: AgencySupplierAllocation[];
  productDetails?: AgencyProductDetails;
  booking?: Partial<AgencyBookingInfo>;
  notes?: string;
  packageId?: string;
  packageCode?: string;
  appliedPackageSnapshot?: import('../types/domain').TravelPackageAppliedSnapshot;
}

export interface ConvertQuoteToSaleInput {
  operationId: string;
  targetStatus?: AgencyOperationStatus;
  salePriceCents?: number;
  supplierCostCents?: number;
  supplierId?: string;
  supplierName?: string;
  appliedCommercialTerms?: SupplierAppliedTermsSnapshot;
  supplierDueDate?: string;
  locator?: string;
  confirmationCode?: string;
  notes?: string;
}

export interface AddAgencyClientPaymentInput {
  operationId: string;
  type: 'pagamento' | 'estorno';
  amountCents: number;
  date: string;
  method: AgencyPaymentMethod;
  notes: string;
  reversedPaymentId?: string;
}

export interface AddAgencySupplierPaymentInput {
  operationId: string;
  type?: 'pagamento' | 'estorno';
  allocationId?: string;
  reversedPaymentId?: string;
  reason?: string;
  amountCents: number;
  paidDate: string;
  method: AgencyPaymentMethod;
  notes: string;
}

export interface AddAgencyDocumentInput {
  operationId: string;
  title: string;
  kind: AgencyDocumentKind;
  url?: string;
  fileName?: string;
  mimeType?: string;
  dataUrl?: string;
  notes?: string;
}

function normalizePhoneDigits(phoneOrWhatsapp: string | undefined): string {
  return (phoneOrWhatsapp || '').replace(/\D/g, '');
}

function phonesMatch(a: string | undefined, b: string | undefined): boolean {
  const da = normalizePhoneDigits(a);
  const db = normalizePhoneDigits(b);
  if (!da || !db) return false;
  if (da === db) return true;
  if (da.length >= 8 && db.length >= 8) {
    return da.slice(-8) === db.slice(-8);
  }
  return false;
}

function normalizeEmail(email: string | undefined): string {
  return (email || '').trim().toLowerCase();
}

function normalizeNamePhoneKey(fullName: string, phoneOrWhatsapp: string): string {
  const n = fullName.trim().toLowerCase().replace(/\s+/g, ' ');
  const p = normalizePhoneDigits(phoneOrWhatsapp);
  return `${n}|${p}`;
}

function makeHistoryEntry(
  type: AgencyHistoryEntry['type'],
  title: string,
  details?: string
): AgencyHistoryEntry {
  return {
    id: generateId('hist'),
    timestamp: new Date().toISOString(),
    type,
    title,
    details: details?.trim() || undefined,
  };
}

function generateSequentialCode(prefix: string, existingCount: number): string {
  const year = new Date().getFullYear().toString().slice(-2);
  const seq = String(existingCount + 1).padStart(4, '0');
  return `${prefix}-${year}${seq}`;
}

function isSafeDataOrHttpUrl(url: string | undefined): boolean {
  const trimmed = (url || '').trim();
  if (!trimmed) return false;
  if (isSafeHttpUrl(trimmed)) return true;
  return /^data:(image\/(png|jpeg|jpg|webp|gif)|application\/pdf);base64,/i.test(
    trimmed
  );
}

export class AgencyService {
  private repos: RepositoryContainer;

  constructor(repos: RepositoryContainer = defaultRepositories) {
    this.repos = repos;
  }

  /* ========================================================================
     CLIENTES CRM & DETECÇÃO DE DUPLICIDADE (BASE COMPARTILHADA COM EXCURSÕES)
     ======================================================================== */

  async detectClientDuplicates(input: {
    excludeClientId?: string;
    cpf?: string;
    whatsapp?: string;
    phone?: string;
    email?: string;
  }): Promise<ClientDuplicateCandidate[]> {
    const [clients, directPassengers, excursions] = await Promise.all([
      this.repos.clients.getAll(),
      this.repos.directPassengers.getAllPassengers(),
      this.repos.excursions.getAll(),
    ]);

    const cpfDigits = normalizeCPF(input.cpf || '');
    const emailNorm = normalizeEmail(input.email);
    const inputPhones = [input.whatsapp, input.phone].filter((p) =>
      Boolean(normalizePhoneDigits(p))
    );

    if (!cpfDigits && !emailNorm && inputPhones.length === 0) {
      return [];
    }

    const excursionMap = new Map<string, Excursion>(
      excursions.map((e) => [e.id, e])
    );
    const candidates: ClientDuplicateCandidate[] = [];

    for (const c of clients) {
      if (input.excludeClientId && c.id === input.excludeClientId) continue;

      const matchedBy: Array<'cpf' | 'telefone' | 'email'> = [];
      if (cpfDigits && normalizeCPF(c.cpf) === cpfDigits) {
        matchedBy.push('cpf');
      }
      if (
        inputPhones.some(
          (p) => phonesMatch(p, c.whatsapp) || phonesMatch(p, c.phone)
        )
      ) {
        matchedBy.push('telefone');
      }
      if (emailNorm && normalizeEmail(c.email) === emailNorm) {
        matchedBy.push('email');
      }

      if (matchedBy.length > 0) {
        candidates.push({
          key: `central_${c.id}`,
          source: 'central',
          clientId: c.id,
          fullName: c.fullName,
          cpf: normalizeCPF(c.cpf),
          whatsapp: c.whatsapp,
          phone: c.phone,
          email: c.email,
          matchedBy,
        });
      }
    }

    for (const dp of directPassengers) {
      if (dp.deletedAt) continue;
      const dpCpf = normalizeCPF(dp.cpf);
      const matchedBy: Array<'cpf' | 'telefone' | 'email'> = [];
      if (cpfDigits && dpCpf === cpfDigits) {
        matchedBy.push('cpf');
      }
      if (inputPhones.some((p) => phonesMatch(p, dp.whatsapp))) {
        matchedBy.push('telefone');
      }
      if (matchedBy.length === 0) continue;

      // Evita duplicar candidato se já apareceu na base central pelo mesmo CPF/telefone
      const alreadyInCentral = candidates.some(
        (cand) =>
          cand.source === 'central' &&
          ((dpCpf && cand.cpf === dpCpf) ||
            phonesMatch(dp.whatsapp, cand.whatsapp || cand.phone))
      );
      if (alreadyInCentral) continue;

      candidates.push({
        key: `dp_${dp.id}`,
        source: 'excursao_direto',
        fullName: dp.fullName,
        cpf: dpCpf,
        whatsapp: dp.whatsapp,
        phone: '',
        email: '',
        matchedBy,
        excursionOriginName: excursionMap.get(dp.excursionId)?.name || 'Excursão',
      });
    }

    return candidates;
  }

  async saveCrmClient(
    input: SaveCrmClientInput,
    options?: { allowDuplicate?: boolean }
  ): Promise<{
    client?: Client;
    duplicateCandidates?: ClientDuplicateCandidate[];
    errors?: Record<string, string>;
  }> {
    const errors: Record<string, string> = {};
    const cleanName = input.fullName.trim();
    const cleanWhatsapp = (input.whatsapp || '').trim();
    const cleanPhone = (input.phone || '').trim();
    const cleanEmail = (input.email || '').trim();
    const cpfDigits = normalizeCPF(input.cpf || '');

    if (cleanName.length < 2) {
      errors.fullName = 'Informe o nome do cliente (mínimo 2 caracteres).';
    }
    if (!input.id && !cleanWhatsapp && !cleanPhone) {
      errors.phone = 'Informe ao menos um telefone ou WhatsApp para contato rápido.';
    }
    if (cpfDigits && !isValidCPF(cpfDigits)) {
      errors.cpf = 'O CPF informado é inválido.';
    }
    if (input.firstContactDate && !isValidISODate(input.firstContactDate)) {
      errors.firstContactDate = 'Data de primeiro contato inválida.';
    }
    if (input.birthDate && !isValidISODate(input.birthDate)) {
      errors.birthDate = 'Data de nascimento inválida.';
    }

    const nextStage: AgencyFunnelStage = input.stage ?? 'novo_contato';
    if (nextStage === 'perdida' && !(input.lossReason || '').trim()) {
      errors.lossReason = 'Informe o motivo da perda da oportunidade.';
    }

    if (Object.keys(errors).length > 0) {
      return { errors };
    }

    const allClients = await this.repos.clients.getAll();
    const existing = input.id ? allClients.find((c) => c.id === input.id) : undefined;

    if (cpfDigits) {
      const dupCpf = findDuplicateClientByCPF(allClients, cpfDigits, existing?.id);
      if (dupCpf) {
        const candidates = await this.detectClientDuplicates({
          excludeClientId: existing?.id,
          cpf: cpfDigits,
          whatsapp: cleanWhatsapp,
          phone: cleanPhone,
          email: cleanEmail,
        });
        return {
          duplicateCandidates: candidates,
          errors: {
            cpf: `Já existe um cliente cadastrado com este CPF (${dupCpf.fullName}). Utilize o cadastro existente.`,
          },
        };
      }
    }

    if (!options?.allowDuplicate) {
      const candidates = await this.detectClientDuplicates({
        excludeClientId: existing?.id,
        cpf: cpfDigits,
        whatsapp: cleanWhatsapp,
        phone: cleanPhone,
        email: cleanEmail,
      });
      if (candidates.length > 0) {
        return { duplicateCandidates: candidates };
      }
    }

    const now = new Date().toISOString();
    const record: Client = {
      id: existing?.id ?? generateId('cli'),
      fullName: cleanName,
      cpf: cpfDigits || existing?.cpf || '',
      birthDate: input.birthDate ?? existing?.birthDate ?? '',
      phone: cleanPhone || existing?.phone || '',
      whatsapp: cleanWhatsapp || cleanPhone || existing?.whatsapp || '',
      email: cleanEmail || existing?.email || '',
      city: input.city !== undefined ? input.city.trim() : existing?.city ?? '',
      state:
        input.state !== undefined ? input.state.trim().toUpperCase() : existing?.state ?? '',
      origin: input.origin ?? existing?.origin,
      assignedTo:
        input.assignedTo !== undefined
          ? input.assignedTo.trim()
          : existing?.assignedTo ?? '',
      travelPreferences:
        input.travelPreferences !== undefined
          ? input.travelPreferences.trim()
          : existing?.travelPreferences ?? '',
      interestedDestinations:
        input.interestedDestinations !== undefined
          ? input.interestedDestinations.trim()
          : existing?.interestedDestinations ?? '',
      interestedProducts:
        input.interestedProducts ?? existing?.interestedProducts ?? [],
      firstContactDate:
        input.firstContactDate !== undefined
          ? input.firstContactDate
          : existing?.firstContactDate ?? todayISO(),
      commercialNotes:
        input.commercialNotes !== undefined
          ? input.commercialNotes.trim()
          : existing?.commercialNotes ?? '',
      notes: input.notes !== undefined ? input.notes.trim() : existing?.notes ?? '',
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    await this.repos.clients.save(record);
    return { client: record };
  }

  /**
   * Lista unificada e sem duplicidades de clientes centrais + passageiros diretos das excursões (somente leitura).
   */
  async listUnifiedClients(query = ''): Promise<UnifiedClientDirectoryEntry[]> {
    const [clients, directPassengers, excursions] = await Promise.all([
      this.repos.clients.getAll(),
      this.repos.directPassengers.getAllPassengers(),
      this.repos.excursions.getAll(),
    ]);

    const excursionMap = new Map<string, Excursion>(
      excursions.map((e) => [e.id, e])
    );

    const byCpf = new Map<string, UnifiedClientDirectoryEntry>();
    const byNamePhone = new Map<string, UnifiedClientDirectoryEntry>();
    const byPhone = new Map<string, UnifiedClientDirectoryEntry>();
    const entries: UnifiedClientDirectoryEntry[] = [];

    for (const c of clients) {
      const cpfDigits = normalizeCPF(c.cpf);
      const entry: UnifiedClientDirectoryEntry = {
        key: `central_${c.id}`,
        source: 'central',
        clientId: c.id,
        fullName: c.fullName,
        cpf: cpfDigits,
        whatsapp: c.whatsapp,
        phone: c.phone,
        email: c.email,
        birthDate: c.birthDate,
        city: c.city || '',
        state: c.state || '',
        origin: c.origin,
        assignedTo: c.assignedTo || '',
        travelPreferences: c.travelPreferences || '',
        interestedDestinations: c.interestedDestinations || '',
        interestedProducts: c.interestedProducts || [],
        firstContactDate: c.firstContactDate || c.createdAt.slice(0, 10),
        commercialNotes: c.commercialNotes || '',
        notes: c.notes,
        excursionOriginNames: [],
      };
      entries.push(entry);
      if (cpfDigits) byCpf.set(cpfDigits, entry);
      const np = normalizeNamePhoneKey(c.fullName, c.whatsapp || c.phone);
      if (c.fullName.trim()) byNamePhone.set(np, entry);
      const pd = normalizePhoneDigits(c.whatsapp || c.phone);
      if (pd.length >= 8) byPhone.set(pd.slice(-8), entry);
    }

    for (const dp of directPassengers) {
      if (dp.deletedAt) continue;
      const excName = excursionMap.get(dp.excursionId)?.name || 'Excursão';
      const dpCpf = normalizeCPF(dp.cpf);
      const dpNp = normalizeNamePhoneKey(dp.fullName, dp.whatsapp);
      const dpPhoneTail = normalizePhoneDigits(dp.whatsapp).slice(-8);

      const matched =
        (dpCpf ? byCpf.get(dpCpf) : undefined) ||
        byNamePhone.get(dpNp) ||
        (dpPhoneTail.length >= 8 ? byPhone.get(dpPhoneTail) : undefined);

      if (matched) {
        if (!matched.excursionOriginNames.includes(excName)) {
          matched.excursionOriginNames.push(excName);
        }
        if (!matched.whatsapp && dp.whatsapp) matched.whatsapp = dp.whatsapp;
        continue;
      }

      const newEntry: UnifiedClientDirectoryEntry = {
        key: `dp_${dp.id}`,
        source: 'excursao_direto',
        fullName: dp.fullName,
        cpf: dpCpf,
        whatsapp: dp.whatsapp,
        phone: '',
        email: '',
        birthDate: '',
        city: '',
        state: '',
        assignedTo: '',
        travelPreferences: '',
        interestedDestinations: '',
        interestedProducts: [],
        firstContactDate: dp.createdAt.slice(0, 10),
        commercialNotes: '',
        notes: dp.notes || '',
        excursionOriginNames: [excName],
      };
      entries.push(newEntry);
      if (dpCpf) byCpf.set(dpCpf, newEntry);
      if (dp.fullName.trim()) byNamePhone.set(dpNp, newEntry);
      if (dpPhoneTail.length >= 8) byPhone.set(dpPhoneTail, newEntry);
    }

    const sorted = entries.sort((a, b) =>
      a.fullName.localeCompare(b.fullName, 'pt-BR')
    );

    const q = query.trim().toLowerCase();
    if (!q) return sorted;
    const qDigits = normalizePhoneDigits(query);
    return sorted.filter((entry) => {
      if (entry.fullName.toLowerCase().includes(q)) return true;
      if (entry.email.toLowerCase().includes(q)) return true;
      if (entry.city.toLowerCase().includes(q)) return true;
      if (entry.interestedDestinations.toLowerCase().includes(q)) return true;
      if (qDigits && entry.cpf.includes(qDigits)) return true;
      if (qDigits && normalizePhoneDigits(entry.whatsapp).includes(qDigits)) return true;
      if (qDigits && normalizePhoneDigits(entry.phone).includes(qDigits)) return true;
      return false;
    });
  }

  /**
   * Promove ou reutiliza um cliente centralizado sem duplicar por CPF, telefone ou e-mail.
   */
  async ensureCentralClient(input: {
    clientId?: string;
    fullName: string;
    cpf?: string;
    whatsapp?: string;
    phone?: string;
    email?: string;
    birthDate?: string;
    notes?: string;
    origin?: AgencyLeadOrigin;
    assignedTo?: string;
  }): Promise<{ client?: Client; error?: string; reusedExisting?: boolean }> {
    const cleanName = input.fullName.trim();
    if (cleanName.length < 2) {
      return { error: 'Informe o nome do cliente (mínimo 2 caracteres).' };
    }

    const cpfDigits = normalizeCPF(input.cpf || '');
    if (cpfDigits && !isValidCPF(cpfDigits)) {
      return { error: 'O CPF informado é inválido.' };
    }

    const allClients = await this.repos.clients.getAll();

    if (input.clientId) {
      const existingById = allClients.find((c) => c.id === input.clientId);
      if (existingById) {
        if (cpfDigits) {
          const dup = findDuplicateClientByCPF(allClients, cpfDigits, existingById.id);
          if (dup) {
            return {
              error: `Já existe outro cliente cadastrado com este CPF (${dup.fullName}).`,
            };
          }
        }
        const updated: Client = {
          ...existingById,
          fullName: cleanName,
          cpf: cpfDigits || existingById.cpf,
          whatsapp: input.whatsapp?.trim() || existingById.whatsapp,
          phone: input.phone?.trim() || existingById.phone,
          email: input.email?.trim() || existingById.email,
          birthDate: input.birthDate || existingById.birthDate,
          notes: input.notes !== undefined ? input.notes.trim() : existingById.notes,
          origin: input.origin ?? existingById.origin,
          assignedTo: input.assignedTo?.trim() || existingById.assignedTo,
          updatedAt: new Date().toISOString(),
        };
        await this.repos.clients.save(updated);
        return { client: updated, reusedExisting: true };
      }
    }

    if (cpfDigits) {
      const duplicateByCpf = findDuplicateClientByCPF(allClients, cpfDigits);
      if (duplicateByCpf) {
        return { client: duplicateByCpf, reusedExisting: true };
      }
    }

    const emailNorm = normalizeEmail(input.email);
    if (emailNorm) {
      const duplicateByEmail = allClients.find(
        (c) => normalizeEmail(c.email) === emailNorm
      );
      if (duplicateByEmail) {
        return { client: duplicateByEmail, reusedExisting: true };
      }
    }

    // Verifica correspondência nome + telefone/whatsapp ou telefone idêntico para evitar duplicidade sem CPF
    const phoneInput = input.whatsapp || input.phone || '';
    const phoneDigits = normalizePhoneDigits(phoneInput);
    if (phoneDigits) {
      const targetKey = normalizeNamePhoneKey(cleanName, phoneDigits);
      const duplicateByNamePhone = allClients.find(
        (c) =>
          normalizeNamePhoneKey(c.fullName, c.whatsapp || c.phone) === targetKey ||
          (c.fullName.trim().toLowerCase() === cleanName.toLowerCase() &&
            (phonesMatch(phoneInput, c.whatsapp) || phonesMatch(phoneInput, c.phone)))
      );
      if (duplicateByNamePhone) {
        return { client: duplicateByNamePhone, reusedExisting: true };
      }
    }

    const now = new Date().toISOString();
    const created: Client = {
      id: generateId('cli'),
      fullName: cleanName,
      cpf: cpfDigits,
      birthDate: input.birthDate || '',
      phone: input.phone?.trim() || '',
      whatsapp: input.whatsapp?.trim() || input.phone?.trim() || '',
      email: input.email?.trim() || '',
      origin: input.origin,
      assignedTo: input.assignedTo?.trim() || '',
      firstContactDate: todayISO(),
      notes: input.notes?.trim() || '',
      createdAt: now,
      updatedAt: now,
    };
    await this.repos.clients.save(created);
    return { client: created, reusedExisting: false };
  }

  /**
   * Consulta o perfil individual unificado de um cliente (CRM + Atendimentos + Cotações + Vendas + Excursões somente leitura).
   */
  async getClientHistory(params: {
    clientId?: string;
    fullName?: string;
    cpf?: string;
    whatsapp?: string;
    email?: string;
  }): Promise<ClientHistorySnapshot> {
    const [
      clients,
      allInquiries,
      allQuotes,
      allSummaries,
      directPassengers,
      directPayments,
      excursions,
      reservations,
      participants,
      participantPayments,
    ] = await Promise.all([
      this.repos.clients.getAll(),
      this.listInquiries(),
      this.listQuotes(),
      this.listOperationSummaries(),
      this.repos.directPassengers.getAllPassengers(),
      this.repos.directPassengers.getAllPayments(),
      this.repos.excursions.getAll(),
      this.repos.reservations.getAllReservations(),
      this.repos.reservations.getAllParticipants(),
      this.repos.payments.getAll(),
    ]);

    const cpfDigits = normalizeCPF(params.cpf || '');
    const emailNorm = normalizeEmail(params.email);
    const client =
      (params.clientId ? clients.find((c) => c.id === params.clientId) : undefined) ||
      (cpfDigits ? clients.find((c) => normalizeCPF(c.cpf) === cpfDigits) : undefined) ||
      (emailNorm ? clients.find((c) => normalizeEmail(c.email) === emailNorm) : undefined);

    const profile = {
      fullName: client?.fullName || params.fullName || '',
      cpf: client?.cpf || cpfDigits,
      whatsapp: client?.whatsapp || params.whatsapp || '',
      phone: client?.phone || '',
      email: client?.email || params.email || '',
      birthDate: client?.birthDate || '',
      city: client?.city || '',
      state: client?.state || '',
      origin: client?.origin,
      assignedTo: client?.assignedTo || '',
      travelPreferences: client?.travelPreferences || '',
      interestedDestinations: client?.interestedDestinations || '',
      interestedProducts: client?.interestedProducts || [],
      firstContactDate: client?.firstContactDate || client?.createdAt.slice(0, 10) || '',
      commercialNotes: client?.commercialNotes || '',
      notes: client?.notes || '',
    };

    const matchName = profile.fullName.trim().toLowerCase();
    const matchCpf = normalizeCPF(profile.cpf);
    const matchPhone = profile.whatsapp || profile.phone;

    const matchesPerson = (record: {
      clientId?: string;
      clientName: string;
      clientCpf?: string;
      clientPhone?: string;
      clientEmail?: string;
    }) => {
      if (client && record.clientId === client.id) return true;
      if (matchCpf && normalizeCPF(record.clientCpf || '') === matchCpf) return true;
      if (emailNorm && normalizeEmail(record.clientEmail) === emailNorm) return true;
      if (
        matchName &&
        record.clientName.trim().toLowerCase() === matchName &&
        (!normalizePhoneDigits(matchPhone) ||
          !normalizePhoneDigits(record.clientPhone) ||
          phonesMatch(matchPhone, record.clientPhone))
      ) {
        return true;
      }
      return false;
    };

    const inquiries = allInquiries.filter((inq) => matchesPerson(inq));
    const quotes = allQuotes.filter((q) => matchesPerson(q));
    const agencyOperations = allSummaries.filter((s) => matchesPerson(s.operation));

    const excursionMap = new Map(excursions.map((e) => [e.id, e]));
    const excursionRecords: ClientHistorySnapshot['excursionRecords'] = [];

    for (const dp of directPassengers) {
      if (dp.deletedAt) continue;
      const dpCpf = normalizeCPF(dp.cpf);
      const dpName = dp.fullName.trim().toLowerCase();
      const isMatch =
        (matchCpf && dpCpf === matchCpf) ||
        (matchName &&
          dpName === matchName &&
          (!normalizePhoneDigits(matchPhone) ||
            !normalizePhoneDigits(dp.whatsapp) ||
            phonesMatch(matchPhone, dp.whatsapp)));
      if (!isMatch) continue;

      const exc = excursionMap.get(dp.excursionId);
      const paidCents = directPayments
        .filter((p) => p.passengerId === dp.id)
        .reduce(
          (sum, p) =>
            p.type === 'pagamento'
              ? sum + nonNegativeCents(p.amountCents)
              : sum - nonNegativeCents(p.amountCents),
          0
        );

      excursionRecords.push({
        source: 'passageiro_direto',
        excursionId: dp.excursionId,
        excursionName: exc?.name || 'Excursão',
        departureDate: exc?.departureDate || '',
        seatNumber: dp.seatNumber,
        statusLabel:
          dp.blockStatus === 'ativo'
            ? 'Bloqueio ativo'
            : dp.blockStatus === 'liberado'
              ? 'Liberado'
              : 'Cancelado',
        chargedCents: dp.chargedValueCents,
        paidCents: Math.max(0, paidCents),
      });
    }

    if (client) {
      const resById = new Map(reservations.map((r) => [r.id, r]));
      for (const part of participants) {
        const res = resById.get(part.reservationId);
        const matchesClient =
          part.clientId === client.id ||
          (res?.responsibleClientId === client.id &&
            part.fullName.trim().toLowerCase() === matchName);
        if (!matchesClient) continue;
        const exc = excursionMap.get(part.excursionId);
        const paidCents = participantPayments
          .filter((p) => p.participantId === part.id)
          .reduce(
            (sum, p) =>
              p.type === 'pagamento'
                ? sum + nonNegativeCents(p.amountCents)
                : sum - nonNegativeCents(p.amountCents),
            0
          );
        excursionRecords.push({
          source: 'reserva',
          excursionId: part.excursionId,
          excursionName: exc?.name || 'Excursão',
          departureDate: exc?.departureDate || '',
          seatNumber: part.seatNumber || '',
          statusLabel: res?.status || 'confirmada',
          chargedCents: part.contractedValueCents,
          paidCents: Math.max(0, paidCents),
        });
      }
    }

    const totalSoldCents = agencyOperations
      .filter((s) => s.isActiveSale)
      .reduce((sum, s) => sum + s.clientChargedCents, 0);
    const totalReceivedCents = agencyOperations.reduce(
      (sum, s) => sum + s.clientNetReceivedCents,
      0
    );
    const totalPendingCents = agencyOperations
      .filter((s) => s.isActiveSale)
      .reduce((sum, s) => sum + s.clientPendingBalanceCents, 0);
    const openInquiriesCount = inquiries.filter(
      (inq) => AGENCY_FUNNEL_STAGE_MAP[inq.stage]?.isOpen
    ).length;
    const activeQuotesCount = quotes.filter(
      (q) => AGENCY_QUOTE_STATUS_MAP[q.status]?.isActive
    ).length;

    return {
      client,
      profile,
      inquiries,
      quotes,
      agencyOperations,
      excursionRecords,
      totals: {
        totalSoldCents,
        totalReceivedCents,
        totalPendingCents,
        openInquiriesCount,
        activeQuotesCount,
      },
    };
  }

  private matchesClientOwnership(
    client: Client,
    record: {
      clientId?: string;
      clientCpf?: string;
      clientEmail?: string;
    }
  ): boolean {
    if (record.clientId === client.id) return true;
    if (record.clientId && record.clientId !== client.id) return false;
    const cpf = normalizeCPF(client.cpf);
    if (cpf && normalizeCPF(record.clientCpf || '') === cpf) return true;
    const email = normalizeEmail(client.email);
    if (email && normalizeEmail(record.clientEmail) === email) return true;
    return false;
  }

  async inspectClientDeletionImpact(
    clientId: string
  ): Promise<{ impact?: ClientDeletionImpact; error?: string }> {
    const client = await this.repos.clients.getById(clientId);
    if (!client) {
      return { error: 'Cliente não encontrado no cadastro do CRM.' };
    }

    const [
      allInquiries,
      allQuotes,
      allOperations,
      allClientPayments,
      allSupplierPayments,
      directPassengers,
      reservations,
      participants,
    ] = await Promise.all([
      this.repos.agency.getAllInquiries(),
      this.repos.agency.getAllQuotes(),
      this.repos.agency.getAllOperations(),
      this.repos.agency.getAllClientPayments(),
      this.repos.agency.getAllSupplierPayments(),
      this.repos.directPassengers.getAllPassengers(),
      this.repos.reservations.getAllReservations(),
      this.repos.reservations.getAllParticipants(),
    ]);

    const linkedInquiries = allInquiries.filter((inq) =>
      this.matchesClientOwnership(client, inq)
    );
    const linkedQuotes = allQuotes.filter((q) =>
      this.matchesClientOwnership(client, q)
    );
    const linkedOperations = allOperations.filter((op) =>
      this.matchesClientOwnership(client, op)
    );

    const linkedOpIds = new Set(linkedOperations.map((op) => op.id));
    const linkedClientPayments = allClientPayments.filter((p) =>
      linkedOpIds.has(p.operationId)
    );
    const linkedSupplierPayments = allSupplierPayments.filter((p) =>
      linkedOpIds.has(p.operationId)
    );

    const clientNetReceivedCents = linkedClientPayments.reduce(
      (sum, p) =>
        p.type === 'pagamento'
          ? sum + nonNegativeCents(p.amountCents)
          : sum - nonNegativeCents(p.amountCents),
      0
    );

    const activeSalesCount = linkedOperations.filter(
      (op) => op.isSale && op.status !== 'cancelada'
    ).length;

    const matchCpf = normalizeCPF(client.cpf);
    const matchName = client.fullName.trim().toLowerCase();
    const matchPhone = client.whatsapp || client.phone;

    const directCount = directPassengers.filter((dp) => {
      if (dp.deletedAt) return false;
      const dpCpf = normalizeCPF(dp.cpf);
      if (matchCpf && dpCpf === matchCpf) return true;
      return Boolean(
        matchName &&
          dp.fullName.trim().toLowerCase() === matchName &&
          (!normalizePhoneDigits(matchPhone) ||
            !normalizePhoneDigits(dp.whatsapp) ||
            phonesMatch(matchPhone, dp.whatsapp))
      );
    }).length;

    const resById = new Map(reservations.map((r) => [r.id, r]));
    const participantCount = participants.filter((part) => {
      const res = resById.get(part.reservationId);
      return (
        part.clientId === client.id ||
        (res?.responsibleClientId === client.id &&
          part.fullName.trim().toLowerCase() === matchName)
      );
    }).length;

    const hasAgencyLinks =
      linkedInquiries.length > 0 ||
      linkedQuotes.length > 0 ||
      linkedOperations.length > 0;
    const hasFinancialHistory =
      linkedOperations.length > 0 ||
      linkedClientPayments.length > 0 ||
      linkedSupplierPayments.length > 0;

    return {
      impact: {
        client,
        inquiriesCount: linkedInquiries.length,
        quotesCount: linkedQuotes.length,
        operationsCount: linkedOperations.length,
        activeSalesCount,
        clientPaymentsCount: linkedClientPayments.length,
        clientNetReceivedCents: Math.max(0, clientNetReceivedCents),
        supplierPaymentsCount: linkedSupplierPayments.length,
        excursionRecordsCount: directCount + participantCount,
        hasAgencyLinks,
        hasFinancialHistory,
      },
    };
  }

  /**
   * Exclui um cliente do CRM central.
   * - removeAgencyHistory = false (padrão seguro): remove apenas o registro do CRM e desvincula clientId,
   *   preservando operações, vendas e histórico de pagamentos no módulo Agência e no Financeiro Central.
   * - removeAgencyHistory = true: remove também atendimentos, cotações, vendas/operações e todo o histórico
   *   de pagamentos vinculado àquele cliente na Agência (e consequentemente no Financeiro Central).
   */
  async deleteClient(
    clientId: string,
    options?: { removeAgencyHistory?: boolean; removeExcursionDirect?: boolean }
  ): Promise<DeleteClientResult> {
    const removeHistory = Boolean(options?.removeAgencyHistory);
    const removeExcursionDirect = Boolean(options?.removeExcursionDirect);

    const run = async (repos: RepositoryContainer): Promise<DeleteClientResult> => {
      const client = await repos.clients.getById(clientId);
      if (!client) {
        return { deleted: false, error: 'Cliente não encontrado.' };
      }

      const [
        allInquiries,
        allQuotes,
        allOperations,
        allClientPayments,
        allSupplierPayments,
      ] = await Promise.all([
        repos.agency.getAllInquiries(),
        repos.agency.getAllQuotes(),
        repos.agency.getAllOperations(),
        repos.agency.getAllClientPayments(),
        repos.agency.getAllSupplierPayments(),
      ]);

      const linkedInquiries = allInquiries.filter((inq) =>
        this.matchesClientOwnership(client, inq)
      );
      const linkedQuotes = allQuotes.filter((q) =>
        this.matchesClientOwnership(client, q)
      );
      const linkedOperations = allOperations.filter((op) =>
        this.matchesClientOwnership(client, op)
      );

      let removedExcursionPassengersCount = 0;
      let removedExcursionPaymentsCount = 0;

      if (removeHistory) {
        const opIds = new Set(linkedOperations.map((op) => op.id));
        const removedClientPaymentsCount = allClientPayments.filter((p) =>
          opIds.has(p.operationId)
        ).length;
        const removedSupplierPaymentsCount = allSupplierPayments.filter((p) =>
          opIds.has(p.operationId)
        ).length;

        for (const inq of linkedInquiries) {
          await repos.agency.deleteInquiry(inq.id);
        }
        for (const q of linkedQuotes) {
          await repos.agency.deleteQuote(q.id);
        }
        for (const op of linkedOperations) {
          await repos.agency.deleteOperation(op.id);
        }

        if (removeExcursionDirect) {
          const [directPassengers, directPayments] = await Promise.all([
            repos.directPassengers.getAllPassengers(),
            repos.directPassengers.getAllPayments(),
          ]);
          const matchCpf = normalizeCPF(client.cpf);
          const matchName = client.fullName.trim().toLowerCase();
          const matchPhone = client.whatsapp || client.phone;

          for (const dp of directPassengers) {
            if (dp.deletedAt) continue;
            const dpCpf = normalizeCPF(dp.cpf);
            const matches =
              (matchCpf && dpCpf === matchCpf) ||
              (matchName &&
                dp.fullName.trim().toLowerCase() === matchName &&
                (!normalizePhoneDigits(matchPhone) ||
                  !normalizePhoneDigits(dp.whatsapp) ||
                  phonesMatch(matchPhone, dp.whatsapp)));
            if (!matches) continue;

            const dpPays = directPayments.filter((p) => p.passengerId === dp.id);
            removedExcursionPassengersCount++;
            removedExcursionPaymentsCount += dpPays.length;
            await repos.directPassengers.deletePaymentsByPassengerId(dp.id);
            await repos.directPassengers.deletePassenger(dp.id);
          }
        }

        await repos.clients.delete(client.id);

        return {
          deleted: true,
          mode: 'completo',
          removedInquiriesCount: linkedInquiries.length,
          removedQuotesCount: linkedQuotes.length,
          removedOperationsCount: linkedOperations.length,
          removedClientPaymentsCount,
          removedSupplierPaymentsCount,
          removedExcursionPassengersCount,
          removedExcursionPaymentsCount,
        };
      }

      if (removeExcursionDirect) {
        const [directPassengers, directPayments] = await Promise.all([
          repos.directPassengers.getAllPassengers(),
          repos.directPassengers.getAllPayments(),
        ]);
        const matchCpf = normalizeCPF(client.cpf);
        const matchName = client.fullName.trim().toLowerCase();
        const matchPhone = client.whatsapp || client.phone;

        for (const dp of directPassengers) {
          if (dp.deletedAt) continue;
          const dpCpf = normalizeCPF(dp.cpf);
          const matches =
            (matchCpf && dpCpf === matchCpf) ||
            (matchName &&
              dp.fullName.trim().toLowerCase() === matchName &&
              (!normalizePhoneDigits(matchPhone) ||
                !normalizePhoneDigits(dp.whatsapp) ||
                phonesMatch(matchPhone, dp.whatsapp)));
          if (!matches) continue;

          const dpPays = directPayments.filter((p) => p.passengerId === dp.id);
          removedExcursionPassengersCount++;
          removedExcursionPaymentsCount += dpPays.length;
          await repos.directPassengers.deletePaymentsByPassengerId(dp.id);
          await repos.directPassengers.deletePassenger(dp.id);
        }
      }

      // Modo seguro: desvincula clientId preservando nomes históricos e todo o histórico financeiro
      const now = new Date().toISOString();
      for (const inq of linkedInquiries) {
        if (inq.clientId === client.id) {
          await repos.agency.saveInquiry({
            ...inq,
            clientId: undefined,
            updatedAt: now,
          });
        }
      }
      for (const q of linkedQuotes) {
        if (q.clientId === client.id) {
          await repos.agency.saveQuote({
            ...q,
            clientId: undefined,
            updatedAt: now,
          });
        }
      }
      for (const op of linkedOperations) {
        if (op.clientId === client.id) {
          await repos.agency.saveOperation({
            ...op,
            clientId: undefined,
            updatedAt: now,
          });
        }
      }

      await repos.clients.delete(client.id);
      return {
        deleted: true,
        mode: 'cadastro_apenas',
        removedInquiriesCount: 0,
        removedQuotesCount: 0,
        removedOperationsCount: 0,
        removedClientPaymentsCount: 0,
        removedSupplierPaymentsCount: 0,
        removedExcursionPassengersCount: 0,
        removedExcursionPaymentsCount: 0,
      };
    };

    if (this.repos.runAtomic) {
      return this.repos.runAtomic(run);
    }
    return run(this.repos);
  }

  /* ========================================================================
     ATENDIMENTOS, FUNIL DE OPORTUNIDADES E FOLLOW-UPS (CRM)
     ======================================================================== */

  async listInquiries(): Promise<AgencyInquiry[]> {
    const list = await this.repos.agency.getAllInquiries();
    return [...list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async saveInquiry(input: SaveAgencyInquiryInput): Promise<{
    inquiry?: AgencyInquiry;
    errors?: Record<string, string>;
  }> {
    const errors: Record<string, string> = {};
    const cleanClientName = input.clientName.trim();
    const cleanDescription = (input.description || '').trim();
    const cleanDestination = (input.destination || '').trim();

    if (!cleanClientName && !cleanDescription && !cleanDestination) {
      errors.general =
        'Informe pelo menos o nome do cliente, destino ou uma descrição rápida do atendimento.';
    }

    const cpfDigits = normalizeCPF(input.clientCpf || '');
    if (cpfDigits && !isValidCPF(cpfDigits)) {
      errors.clientCpf = 'CPF inválido. Corrija ou deixe em branco.';
    }
    if (input.contactDate && !isValidISODate(input.contactDate)) {
      errors.contactDate = 'Data do contato inválida.';
    }
    if (input.desiredTravelDate && !isValidISODate(input.desiredTravelDate)) {
      errors.desiredTravelDate = 'Data pretendida da viagem inválida.';
    }
    if (input.nextFollowUp && input.nextFollowUp.date) {
      if (!isValidISODate(input.nextFollowUp.date)) {
        errors.followUpDate = 'Data do próximo retorno inválida.';
      }
      if (!input.nextFollowUp.reason.trim()) {
        errors.followUpReason = 'Informe o motivo do próximo retorno.';
      }
    }

    if (Object.keys(errors).length > 0) {
      return { errors };
    }

    const existing = input.id
      ? await this.repos.agency.getInquiryById(input.id)
      : null;

    let resolvedClientId = input.clientId || existing?.clientId;
    let resolvedClientName = cleanClientName || existing?.clientName || 'Cliente a definir';
    let resolvedPhone = (input.clientPhone ?? existing?.clientPhone ?? '').trim();
    let resolvedEmail = (input.clientEmail ?? existing?.clientEmail ?? '').trim();
    let resolvedCpf = cpfDigits || existing?.clientCpf || '';

    if (cleanClientName.length >= 2) {
      const clientRes = await this.ensureCentralClient({
        clientId: resolvedClientId,
        fullName: cleanClientName,
        cpf: resolvedCpf,
        whatsapp: resolvedPhone,
        email: resolvedEmail,
        origin: input.channel ?? existing?.channel,
        assignedTo: input.assignedTo?.trim() || existing?.assignedTo,
      });
      if (clientRes.client) {
        resolvedClientId = clientRes.client.id;
        resolvedClientName = clientRes.client.fullName;
        resolvedPhone = resolvedPhone || clientRes.client.whatsapp || clientRes.client.phone;
        resolvedEmail = resolvedEmail || clientRes.client.email;
        resolvedCpf = resolvedCpf || clientRes.client.cpf;
      }
    }

    const allInqs = existing ? [] : await this.repos.agency.getAllInquiries();
    const now = new Date().toISOString();
    const stage: AgencyFunnelStage = input.stage ?? existing?.stage ?? 'novo_contato';

    const history: AgencyHistoryEntry[] = existing ? [...existing.history] : [];
    const followUpHistory: AgencyFollowUp[] = existing
      ? [...existing.followUpHistory]
      : [];

    let nextFollowUp: AgencyFollowUp | null | undefined = existing?.nextFollowUp;
    if (input.nextFollowUp && input.nextFollowUp.date) {
      const newFollowUp: AgencyFollowUp = {
        id: generateId('fup'),
        date: input.nextFollowUp.date,
        time: input.nextFollowUp.time?.trim() || undefined,
        reason: input.nextFollowUp.reason.trim(),
        assignedTo:
          input.nextFollowUp.assignedTo?.trim() ||
          input.assignedTo?.trim() ||
          existing?.assignedTo ||
          undefined,
        notes: input.nextFollowUp.notes?.trim() || undefined,
        status: 'pendente',
        createdAt: now,
      };
      nextFollowUp = newFollowUp;
      followUpHistory.unshift(newFollowUp);
      history.unshift(
        makeHistoryEntry(
          'followup',
          `Retorno agendado para ${newFollowUp.date}`,
          `${newFollowUp.reason}${newFollowUp.time ? ` às ${newFollowUp.time}` : ''}`
        )
      );
    }

    if (!existing) {
      history.push(
        makeHistoryEntry(
          'criacao',
          'Atendimento registrado',
          `${AGENCY_FUNNEL_STAGE_MAP[stage].label}${
            cleanDescription ? ` · ${cleanDescription}` : ''
          }`
        )
      );
    } else if (existing.stage !== stage) {
      history.unshift(
        makeHistoryEntry(
          'etapa',
          `Etapa alterada para ${AGENCY_FUNNEL_STAGE_MAP[stage].label}`,
          `Anterior: ${AGENCY_FUNNEL_STAGE_MAP[existing.stage].label}`
        )
      );
    } else {
      history.unshift(
        makeHistoryEntry('edicao', 'Dados do atendimento atualizados')
      );
    }

    const cleanLossReason =
      stage === 'perdida'
        ? (input.lossReason ?? existing?.lossReason ?? '').trim()
        : undefined;
    const cleanLossNotes =
      stage === 'perdida'
        ? (input.lossNotes ?? existing?.lossNotes ?? '').trim() || undefined
        : undefined;

    const saved: AgencyInquiry = {
      id: existing?.id ?? input.id ?? generateId('agatin'),
      code: existing?.code ?? generateSequentialCode('AT', allInqs.length),
      clientId: resolvedClientId,
      clientName: resolvedClientName,
      clientPhone: resolvedPhone,
      clientEmail: resolvedEmail || undefined,
      clientCpf: resolvedCpf || undefined,
      contactDate: input.contactDate || existing?.contactDate || todayISO(),
      channel: input.channel ?? existing?.channel ?? 'whatsapp',
      productType: input.productType,
      destination: cleanDestination,
      desiredTravelDate: input.desiredTravelDate ?? existing?.desiredTravelDate ?? '',
      travelersCount: Math.max(
        1,
        Math.round(input.travelersCount ?? existing?.travelersCount ?? 1)
      ),
      assignedTo: (input.assignedTo ?? existing?.assignedTo ?? '').trim(),
      description: cleanDescription,
      stage,
      lossReason: cleanLossReason,
      lossNotes: cleanLossNotes,
      archivedAt: existing?.archivedAt,
      archiveReason: existing?.archiveReason,
      nextFollowUp: nextFollowUp ?? null,
      followUpHistory,
      linkedQuoteIds: existing?.linkedQuoteIds ?? [],
      linkedOperationId: existing?.linkedOperationId,
      history,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    await this.repos.agency.saveInquiry(saved);
    return { inquiry: saved };
  }

  async changeInquiryStage(
    inquiryId: string,
    nextStage: AgencyFunnelStage,
    detailsOrOptions?: string | { details?: string; lossReason?: string; lossNotes?: string }
  ): Promise<{ inquiry?: AgencyInquiry; error?: string }> {
    const existing = await this.repos.agency.getInquiryById(inquiryId);
    if (!existing) {
      return { error: 'Atendimento / oportunidade não encontrado.' };
    }

    const opts =
      typeof detailsOrOptions === 'string'
        ? { details: detailsOrOptions }
        : detailsOrOptions || {};
    const resolvedLossReason =
      nextStage === 'perdida'
        ? (opts.lossReason || opts.details || existing.lossReason || '').trim()
        : undefined;

    if (nextStage === 'perdida' && !resolvedLossReason) {
      return { error: 'Informe o motivo da perda da oportunidade.' };
    }

    if (existing.stage === nextStage && (nextStage !== 'perdida' || existing.lossReason === resolvedLossReason)) {
      return { inquiry: existing };
    }

    const now = new Date().toISOString();
    const noteDetail =
      nextStage === 'perdida'
        ? `Motivo: ${resolvedLossReason}${opts.lossNotes?.trim() ? ` · ${opts.lossNotes.trim()}` : ''}`
        : opts.details?.trim() || `Anterior: ${AGENCY_FUNNEL_STAGE_MAP[existing.stage].label}`;

    const updated: AgencyInquiry = {
      ...existing,
      stage: nextStage,
      lossReason: resolvedLossReason,
      lossNotes: nextStage === 'perdida' ? opts.lossNotes?.trim() || existing.lossNotes : undefined,
      history: [
        makeHistoryEntry(
          'etapa',
          `Etapa alterada para ${AGENCY_FUNNEL_STAGE_MAP[nextStage].label}`,
          noteDetail
        ),
        ...existing.history,
      ],
      updatedAt: now,
    };

    await this.repos.agency.saveInquiry(updated);
    return { inquiry: updated };
  }

  async archiveInquiry(
    inquiryId: string,
    reason?: string
  ): Promise<{ inquiry?: AgencyInquiry; error?: string }> {
    const existing = await this.repos.agency.getInquiryById(inquiryId);
    if (!existing) {
      return { error: 'Atendimento / oportunidade não encontrado.' };
    }
    if (existing.archivedAt) {
      return { inquiry: existing };
    }
    const now = new Date().toISOString();
    const cleanReason = reason?.trim() || 'Arquivado pelo operador';
    const updated: AgencyInquiry = {
      ...existing,
      archivedAt: now,
      archiveReason: cleanReason,
      history: [
        makeHistoryEntry('edicao', 'Atendimento arquivado', cleanReason),
        ...existing.history,
      ],
      updatedAt: now,
    };
    await this.repos.agency.saveInquiry(updated);
    return { inquiry: updated };
  }

  async unarchiveInquiry(
    inquiryId: string
  ): Promise<{ inquiry?: AgencyInquiry; error?: string }> {
    const existing = await this.repos.agency.getInquiryById(inquiryId);
    if (!existing) {
      return { error: 'Atendimento / oportunidade não encontrado.' };
    }
    if (!existing.archivedAt) {
      return { inquiry: existing };
    }
    const now = new Date().toISOString();
    const updated: AgencyInquiry = {
      ...existing,
      archivedAt: undefined,
      archiveReason: undefined,
      history: [
        makeHistoryEntry('edicao', 'Atendimento desarquivado'),
        ...existing.history,
      ],
      updatedAt: now,
    };
    await this.repos.agency.saveInquiry(updated);
    return { inquiry: updated };
  }

  async scheduleInquiryFollowUp(
    inquiryId: string,
    input: {
      date: string;
      time?: string;
      reason: string;
      assignedTo?: string;
      notes?: string;
    }
  ): Promise<{ inquiry?: AgencyInquiry; error?: string }> {
    const existing = await this.repos.agency.getInquiryById(inquiryId);
    if (!existing) {
      return { error: 'Atendimento não encontrado.' };
    }
    if (!input.date || !isValidISODate(input.date)) {
      return { error: 'Informe uma data válida para o retorno.' };
    }
    if (!input.reason.trim()) {
      return { error: 'Informe o motivo do follow-up / retorno.' };
    }

    const now = new Date().toISOString();
    const followUp: AgencyFollowUp = {
      id: generateId('fup'),
      date: input.date,
      time: input.time?.trim() || undefined,
      reason: input.reason.trim(),
      assignedTo: input.assignedTo?.trim() || existing.assignedTo || undefined,
      notes: input.notes?.trim() || undefined,
      status: 'pendente',
      createdAt: now,
    };

    const updated: AgencyInquiry = {
      ...existing,
      nextFollowUp: followUp,
      followUpHistory: [followUp, ...existing.followUpHistory],
      history: [
        makeHistoryEntry(
          'followup',
          `Follow-up agendado para ${followUp.date}`,
          `${followUp.reason}${followUp.time ? ` às ${followUp.time}` : ''}`
        ),
        ...existing.history,
      ],
      updatedAt: now,
    };

    await this.repos.agency.saveInquiry(updated);
    return { inquiry: updated };
  }

  async completeInquiryFollowUp(
    inquiryId: string,
    completionNotes?: string
  ): Promise<{ inquiry?: AgencyInquiry; error?: string }> {
    const existing = await this.repos.agency.getInquiryById(inquiryId);
    if (!existing) {
      return { error: 'Atendimento não encontrado.' };
    }
    if (!existing.nextFollowUp) {
      return { error: 'Não há follow-up pendente neste atendimento.' };
    }

    const now = new Date().toISOString();
    const completed: AgencyFollowUp = {
      ...existing.nextFollowUp,
      status: 'concluido',
      completedAt: now,
      notes: completionNotes?.trim() || existing.nextFollowUp.notes,
    };

    const updatedHistoryList = existing.followUpHistory.map((item) =>
      item.id === completed.id ? completed : item
    );
    if (!updatedHistoryList.some((item) => item.id === completed.id)) {
      updatedHistoryList.unshift(completed);
    }

    const updated: AgencyInquiry = {
      ...existing,
      nextFollowUp: completed,
      followUpHistory: updatedHistoryList,
      history: [
        makeHistoryEntry(
          'followup',
          `Follow-up concluído (${completed.reason})`,
          completionNotes?.trim() || undefined
        ),
        ...existing.history,
      ],
      updatedAt: now,
    };

    await this.repos.agency.saveInquiry(updated);
    return { inquiry: updated };
  }

  async deleteInquiry(
    inquiryId: string
  ): Promise<{ deleted: boolean; error?: string }> {
    const existing = await this.repos.agency.getInquiryById(inquiryId);
    if (!existing) {
      return { deleted: false, error: 'Atendimento não encontrado.' };
    }
    if (existing.linkedOperationId) {
      return {
        deleted: false,
        error:
          'Este atendimento já gerou uma venda confirmada. Arquive ou marque como perdida para preservar o histórico.',
      };
    }
    const allQuotes = await this.repos.agency.getAllQuotes();
    const hasLinkedQuotes =
      existing.linkedQuoteIds.length > 0 ||
      allQuotes.some((q) => q.inquiryId === inquiryId);
    if (hasLinkedQuotes) {
      return {
        deleted: false,
        error:
          'Este atendimento possui cotações vinculadas e não pode ser excluído diretamente. Utilize a opção "Arquivar" para ocultá-lo preservando o histórico.',
      };
    }
    await this.repos.agency.deleteInquiry(inquiryId);
    return { deleted: true };
  }

  /* ========================================================================
     COTAÇÕES & PROPOSTAS COM HISTÓRICO E CONVERSÃO EM 1 CLIQUE
     ======================================================================== */

  async syncExpiredQuotes(referenceDateISO: string = todayISO()): Promise<AgencyQuote[]> {
    const list = await this.repos.agency.getAllQuotes();
    const activeAutoExpireStatuses: AgencyQuoteStatus[] = [
      'em_elaboracao',
      'enviada',
      'aguardando_resposta',
      'em_negociacao',
    ];
    const now = new Date().toISOString();
    const result: AgencyQuote[] = [];
    for (const q of list) {
      if (
        !q.convertedOperationId &&
        activeAutoExpireStatuses.includes(q.status) &&
        q.validUntil &&
        isValidISODate(q.validUntil) &&
        q.validUntil < referenceDateISO
      ) {
        const expired: AgencyQuote = {
          ...q,
          status: 'expirada',
          history: [
            makeHistoryEntry(
              'status',
              'Cotação marcada como expirada automaticamente',
              `Validade encerrada em ${q.validUntil}`
            ),
            ...q.history,
          ],
          updatedAt: now,
        };
        await this.repos.agency.saveQuote(expired);
        result.push(expired);
      } else {
        result.push(q);
      }
    }
    return result;
  }

  async listQuotes(): Promise<AgencyQuote[]> {
    const list = await this.syncExpiredQuotes();
    return [...list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async duplicateQuote(
    quoteId: string
  ): Promise<{ quote?: AgencyQuote; error?: string }> {
    const source = await this.repos.agency.getQuoteById(quoteId);
    if (!source) {
      return { error: 'Cotação de origem não encontrada.' };
    }
    const allQuotes = await this.repos.agency.getAllQuotes();
    const now = new Date().toISOString();
    const copy: AgencyQuote = {
      ...structuredClone(source),
      id: generateId('agqt'),
      code: generateSequentialCode('COT', allQuotes.length),
      status: 'em_elaboracao',
      validUntil: '',
      convertedOperationId: undefined,
      duplicatedFromQuoteId: source.id,
      history: [
        makeHistoryEntry(
          'criacao',
          `Cotação duplicada a partir de ${source.code}`,
          `Proposto: ${formatBRL(source.proposedPriceCents)}`
        ),
      ],
      createdAt: now,
      updatedAt: now,
    };
    await this.repos.agency.saveQuote(copy);

    if (copy.inquiryId) {
      const inq = await this.repos.agency.getInquiryById(copy.inquiryId);
      if (inq) {
        await this.repos.agency.saveInquiry({
          ...inq,
          linkedQuoteIds: inq.linkedQuoteIds.includes(copy.id)
            ? inq.linkedQuoteIds
            : [copy.id, ...inq.linkedQuoteIds],
          history: [
            makeHistoryEntry(
              'edicao',
              `Nova cotação ${copy.code} gerada a partir de ${source.code}`
            ),
            ...inq.history,
          ],
          updatedAt: now,
        });
      }
    }

    return { quote: copy };
  }

  async saveQuote(input: SaveAgencyQuoteInput): Promise<{
    quote?: AgencyQuote;
    errors?: Record<string, string>;
  }> {
    const errors: Record<string, string> = {};
    const cleanClientName = input.clientName.trim();
    const cleanDescription = (input.description || '').trim();
    const cleanDestination = (input.destination || '').trim();

    if (!cleanClientName && !cleanDescription && !cleanDestination) {
      errors.general =
        'Informe pelo menos o cliente, destino ou descrição para salvar a cotação.';
    }

    const cpfDigits = normalizeCPF(input.clientCpf || '');
    if (cpfDigits && !isValidCPF(cpfDigits)) {
      errors.clientCpf = 'CPF inválido.';
    }
    if (input.travelStartDate && !isValidISODate(input.travelStartDate)) {
      errors.travelStartDate = 'Data inicial inválida.';
    }
    if (input.travelEndDate && !isValidISODate(input.travelEndDate)) {
      errors.travelEndDate = 'Data final inválida.';
    }
    if (
      input.travelStartDate &&
      input.travelEndDate &&
      isValidISODate(input.travelStartDate) &&
      isValidISODate(input.travelEndDate) &&
      input.travelEndDate < input.travelStartDate
    ) {
      errors.travelEndDate = 'A data final não pode ser anterior à data inicial.';
    }
    if (input.validUntil && !isValidISODate(input.validUntil)) {
      errors.validUntil = 'Data de validade inválida.';
    }

    if (Object.keys(errors).length > 0) {
      return { errors };
    }

    const existing = input.id
      ? await this.repos.agency.getQuoteById(input.id)
      : null;

    let resolvedClientId = input.clientId || existing?.clientId;
    let resolvedClientName = cleanClientName || existing?.clientName || 'Cliente a definir';
    let resolvedPhone = (input.clientPhone ?? existing?.clientPhone ?? '').trim();
    let resolvedCpf = cpfDigits || existing?.clientCpf || '';

    if (cleanClientName.length >= 2) {
      const clientRes = await this.ensureCentralClient({
        clientId: resolvedClientId,
        fullName: cleanClientName,
        cpf: resolvedCpf,
        whatsapp: resolvedPhone,
        assignedTo: input.assignedTo?.trim() || existing?.assignedTo,
      });
      if (clientRes.client) {
        resolvedClientId = clientRes.client.id;
        resolvedClientName = clientRes.client.fullName;
        resolvedPhone = resolvedPhone || clientRes.client.whatsapp || clientRes.client.phone;
        resolvedCpf = resolvedCpf || clientRes.client.cpf;
      }
    }

    const allQuotes = existing ? [] : await this.repos.agency.getAllQuotes();
    const now = new Date().toISOString();
    const status: AgencyQuoteStatus =
      input.status ?? existing?.status ?? 'em_elaboracao';
    const estimatedCostCents = nonNegativeCents(input.estimatedCostCents);
    const proposedPriceCents = nonNegativeCents(input.proposedPriceCents);

    const history: AgencyHistoryEntry[] = existing ? [...existing.history] : [];
    if (!existing) {
      history.unshift(
        makeHistoryEntry(
          'criacao',
          `Cotação registrada (${AGENCY_QUOTE_STATUS_MAP[status].label})`,
          `Proposto: ${formatBRL(proposedPriceCents)} · Custo est.: ${formatBRL(estimatedCostCents)}`
        )
      );
    } else {
      const changes: string[] = [];
      if (existing.proposedPriceCents !== proposedPriceCents) {
        changes.push(
          `Preço: ${formatBRL(existing.proposedPriceCents)} → ${formatBRL(proposedPriceCents)}`
        );
      }
      if (existing.estimatedCostCents !== estimatedCostCents) {
        changes.push(
          `Custo: ${formatBRL(existing.estimatedCostCents)} → ${formatBRL(estimatedCostCents)}`
        );
      }
      if (existing.status !== status) {
        changes.push(
          `Status: ${AGENCY_QUOTE_STATUS_MAP[existing.status].label} → ${AGENCY_QUOTE_STATUS_MAP[status].label}`
        );
      }
      history.unshift(
        makeHistoryEntry(
          existing.status !== status ? 'status' : 'edicao',
          changes.length > 0 ? 'Revisão da cotação' : 'Dados da cotação atualizados',
          changes.join(' · ') || undefined
        )
      );
    }

    const inquiryId = input.inquiryId ?? existing?.inquiryId;
    const resolvedSupplierId =
      input.supplierId !== undefined
        ? input.supplierId.trim() || undefined
        : existing?.supplierId;
    const linkedSupplier = resolvedSupplierId
      ? await this.repos.suppliers.getById(resolvedSupplierId)
      : null;
    const resolvedSupplierName = (
      input.supplierName ??
      (resolvedSupplierId !== existing?.supplierId
        ? linkedSupplier?.tradeName
        : undefined) ??
      existing?.supplierName ??
      linkedSupplier?.tradeName ??
      ''
    ).trim();

    let resolvedAppliedTerms = existing?.appliedCommercialTerms;
    if (input.appliedCommercialTerms) {
      resolvedAppliedTerms = input.appliedCommercialTerms;
    } else if (!resolvedSupplierId) {
      resolvedAppliedTerms = undefined;
    } else if (
      linkedSupplier &&
      (resolvedSupplierId !== existing?.supplierId || !existing?.appliedCommercialTerms)
    ) {
      resolvedAppliedTerms = buildAppliedTermsSnapshot(linkedSupplier);
    }

    const saved: AgencyQuote = {
      id: existing?.id ?? input.id ?? generateId('agqt'),
      code: existing?.code ?? generateSequentialCode('COT', allQuotes.length),
      inquiryId,
      clientId: resolvedClientId,
      clientName: resolvedClientName,
      clientPhone: resolvedPhone,
      clientCpf: resolvedCpf || undefined,
      productType: input.productType,
      destination: cleanDestination,
      travelStartDate: input.travelStartDate ?? existing?.travelStartDate ?? '',
      travelEndDate: input.travelEndDate ?? existing?.travelEndDate ?? '',
      travelersCount: Math.max(
        1,
        Math.round(input.travelersCount ?? existing?.travelersCount ?? 1)
      ),
      supplierId: resolvedSupplierId,
      supplierName: resolvedSupplierName,
      appliedCommercialTerms: resolvedAppliedTerms,
      assignedTo: (input.assignedTo ?? existing?.assignedTo ?? '').trim(),
      description: cleanDescription,
      estimatedCostCents,
      proposedPriceCents,
      validUntil: input.validUntil ?? existing?.validUntil ?? '',
      productDetails: input.productDetails ?? existing?.productDetails ?? {},
      status,
      notes: (input.notes ?? existing?.notes ?? '').trim(),
      convertedOperationId: existing?.convertedOperationId,
      duplicatedFromQuoteId: existing?.duplicatedFromQuoteId,
      history,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    await this.repos.agency.saveQuote(saved);

    // Vincula cotação ao atendimento/oportunidade e atualiza estágio quando apropriado
    if (inquiryId) {
      const linkedInq = await this.repos.agency.getInquiryById(inquiryId);
      if (linkedInq) {
        const linkedQuoteIds = linkedInq.linkedQuoteIds.includes(saved.id)
          ? linkedInq.linkedQuoteIds
          : [saved.id, ...linkedInq.linkedQuoteIds];

        let nextStage = linkedInq.stage;
        const earlyStages: AgencyFunnelStage[] = [
          'novo_contato',
          'em_atendimento',
          'levantamento',
          'em_cotacao',
        ];
        if (earlyStages.includes(linkedInq.stage)) {
          if (status === 'enviada' || status === 'aguardando_resposta') {
            nextStage = 'cotacao_enviada';
          } else if (linkedInq.stage !== 'em_cotacao') {
            nextStage = 'em_cotacao';
          }
        }

        const inqHistory = [...linkedInq.history];
        if (!existing) {
          inqHistory.unshift(
            makeHistoryEntry(
              'edicao',
              `Cotação ${saved.code} vinculada`,
              `Valor proposto: ${formatBRL(saved.proposedPriceCents)}`
            )
          );
        }
        if (nextStage !== linkedInq.stage) {
          inqHistory.unshift(
            makeHistoryEntry(
              'etapa',
              `Etapa atualizada para ${AGENCY_FUNNEL_STAGE_MAP[nextStage].label}`,
              `Automático pela cotação ${saved.code}`
            )
          );
        }

        await this.repos.agency.saveInquiry({
          ...linkedInq,
          stage: nextStage,
          linkedQuoteIds,
          history: inqHistory,
          updatedAt: now,
        });
      }
    }

    return { quote: saved };
  }

  async changeQuoteStatus(
    quoteId: string,
    nextStatus: AgencyQuoteStatus
  ): Promise<{ quote?: AgencyQuote; error?: string }> {
    const existing = await this.repos.agency.getQuoteById(quoteId);
    if (!existing) {
      return { error: 'Cotação não encontrada.' };
    }
    if (existing.status === nextStatus) {
      return { quote: existing };
    }

    const now = new Date().toISOString();
    const updated: AgencyQuote = {
      ...existing,
      status: nextStatus,
      history: [
        makeHistoryEntry(
          'status',
          `Situação alterada para ${AGENCY_QUOTE_STATUS_MAP[nextStatus].label}`,
          `Anterior: ${AGENCY_QUOTE_STATUS_MAP[existing.status].label}`
        ),
        ...existing.history,
      ],
      updatedAt: now,
    };
    await this.repos.agency.saveQuote(updated);
    return { quote: updated };
  }

  /**
   * Converte uma cotação (AgencyQuote) em venda confirmada (AgencyOperation)
   * reaproveitando cliente, produto, fornecedor, valores e preservando histórico.
   */
  async convertQuoteRecordToSale(input: ConvertAgencyQuoteToSaleInput): Promise<{
    operation?: AgencyOperation;
    quote?: AgencyQuote;
    error?: string;
  }> {
    const quote = await this.repos.agency.getQuoteById(input.quoteId);
    if (!quote) {
      return { error: 'Cotação não encontrada.' };
    }
    if (quote.convertedOperationId) {
      const alreadyOp = await this.repos.agency.getOperationById(quote.convertedOperationId);
      if (alreadyOp) {
        return { operation: alreadyOp, quote };
      }
    }
    if (quote.status === 'recusada') {
      return { error: 'Esta cotação está marcada como recusada. Reabra ou duplique antes de converter.' };
    }
    if (quote.status === 'expirada') {
      return {
        error:
          'Esta cotação está expirada. Atualize a validade ou duplique a cotação antes de converter em venda.',
      };
    }
    if (
      input.requireReviewedStatus &&
      quote.status === 'em_elaboracao' &&
      !input.draftConversionConfirmed
    ) {
      return {
        error:
          'Esta cotação ainda está em elaboração. Confirme explicitamente a conversão antes de gerar a venda.',
      };
    }
    if (input.supplierDueDate && !isValidISODate(input.supplierDueDate)) {
      return { error: 'Data de vencimento do fornecedor inválida.' };
    }

    const targetStatus: AgencyOperationStatus =
      input.targetStatus ?? 'venda_aprovada';
    const salePriceCents =
      input.salePriceCents !== undefined
        ? nonNegativeCents(input.salePriceCents)
        : quote.proposedPriceCents;
    const supplierCostCents =
      input.supplierCostCents !== undefined
        ? nonNegativeCents(input.supplierCostCents)
        : quote.estimatedCostCents;
    const resolvedSupplierId =
      input.supplierId !== undefined
        ? input.supplierId.trim() || undefined
        : quote.supplierId;
    const resolvedSupplier =
      resolvedSupplierId && resolvedSupplierId !== quote.supplierId
        ? await this.repos.suppliers.getById(resolvedSupplierId)
        : null;
    const supplierName = (
      input.supplierName ??
      resolvedSupplier?.tradeName ??
      quote.supplierName ??
      ''
    ).trim();
    const appliedCommercialTerms =
      input.appliedCommercialTerms ??
      (resolvedSupplierId === quote.supplierId
        ? quote.appliedCommercialTerms
        : resolvedSupplier
          ? buildAppliedTermsSnapshot(resolvedSupplier)
          : undefined);
    const assignedTo = (input.assignedTo ?? quote.assignedTo ?? '').trim();
    const travelersCount = Math.max(
      1,
      Math.round(input.travelersCount ?? quote.travelersCount ?? 1)
    );

    const createOpRes = await this.saveOperation({
      inquiryId: quote.inquiryId,
      quoteId: quote.id,
      clientId: quote.clientId,
      clientName: quote.clientName,
      clientPhone: quote.clientPhone,
      clientCpf: quote.clientCpf,
      productType: quote.productType,
      description: quote.description || `${quote.destination || 'Serviço'} (${quote.code})`,
      destination: quote.destination,
      travelStartDate: quote.travelStartDate,
      travelEndDate: quote.travelEndDate,
      travelersCount,
      supplierId: resolvedSupplierId,
      supplierName,
      appliedCommercialTerms,
      assignedTo,
      status: targetStatus,
      isSale: true,
      salePriceCents,
      supplierCostCents,
      supplierDueDate: input.supplierDueDate || '',
      productDetails: quote.productDetails,
      booking: {
        supplierId: resolvedSupplierId,
        supplierName,
        locator: input.locator?.trim() || '',
        confirmationCode: input.confirmationCode?.trim() || '',
      },
      notes: input.notes !== undefined ? input.notes : quote.notes,
    });

    if (createOpRes.errors || !createOpRes.operation) {
      return {
        error: createOpRes.errors
          ? Object.values(createOpRes.errors)[0]
          : 'Erro ao converter cotação em venda.',
      };
    }

    const now = new Date().toISOString();
    // Preserva valores originais cotados e adiciona histórico completo da cotação na operação
    const opWithQuoteContext: AgencyOperation = {
      ...createOpRes.operation,
      quotedSalePriceCents: quote.proposedPriceCents,
      quotedSupplierCostCents: quote.estimatedCostCents,
      history: [
        makeHistoryEntry(
          'conversao_venda',
          `Originada da cotação ${quote.code}`,
          `Cotado: ${formatBRL(quote.proposedPriceCents)} · Venda confirmada: ${formatBRL(salePriceCents)}`
        ),
        ...quote.history,
        ...createOpRes.operation.history.filter((h) => h.type !== 'criacao'),
      ],
      updatedAt: now,
    };
    await this.repos.agency.saveOperation(opWithQuoteContext);

    const updatedQuote: AgencyQuote = {
      ...quote,
      status: 'aprovada',
      convertedOperationId: opWithQuoteContext.id,
      history: [
        makeHistoryEntry(
          'conversao_venda',
          `Convertida na venda ${opWithQuoteContext.code}`,
          `Venda: ${formatBRL(salePriceCents)} · Custo: ${formatBRL(supplierCostCents)}`
        ),
        ...quote.history,
      ],
      updatedAt: now,
    };
    await this.repos.agency.saveQuote(updatedQuote);

    if (quote.inquiryId) {
      const linkedInq = await this.repos.agency.getInquiryById(quote.inquiryId);
      if (linkedInq) {
        await this.repos.agency.saveInquiry({
          ...linkedInq,
          stage: 'venda_aprovada',
          linkedOperationId: opWithQuoteContext.id,
          history: [
            makeHistoryEntry(
              'conversao_venda',
              `Venda aprovada (${opWithQuoteContext.code})`,
              `Convertida a partir da cotação ${quote.code}`
            ),
            ...linkedInq.history,
          ],
          updatedAt: now,
        });
      }
    }

    return { operation: opWithQuoteContext, quote: updatedQuote };
  }

  async deleteQuote(
    quoteId: string
  ): Promise<{ deleted: boolean; error?: string }> {
    const existing = await this.repos.agency.getQuoteById(quoteId);
    if (!existing) {
      return { deleted: false, error: 'Cotação não encontrada.' };
    }
    if (existing.convertedOperationId) {
      return {
        deleted: false,
        error:
          'Esta cotação já foi convertida em venda e é mantida no histórico.',
      };
    }
    await this.repos.agency.deleteQuote(quoteId);
    return { deleted: true };
  }

  /* ========================================================================
     VENDAS, OPERAÇÕES, RESERVAS E FINANCEIRO
     ======================================================================== */

  async listOperationSummaries(): Promise<AgencyOperationFinancialSummary[]> {
    const [operations, clientPayments, supplierPayments] = await Promise.all([
      this.repos.agency.getAllOperations(),
      this.repos.agency.getAllClientPayments(),
      this.repos.agency.getAllSupplierPayments(),
    ]);
    const today = todayISO();

    return [...operations]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((op) =>
        computeAgencyOperationFinancialSummary(
          op,
          clientPayments,
          supplierPayments,
          today
        )
      );
  }

  async getOperationSummary(
    operationId: string
  ): Promise<AgencyOperationFinancialSummary | null> {
    const op = await this.repos.agency.getOperationById(operationId);
    if (!op) return null;
    const [clientPayments, supplierPayments] = await Promise.all([
      this.repos.agency.getClientPaymentsByOperationId(operationId),
      this.repos.agency.getSupplierPaymentsByOperationId(operationId),
    ]);
    return computeAgencyOperationFinancialSummary(
      op,
      clientPayments,
      supplierPayments,
      todayISO()
    );
  }

  /**
   * Salva operação/venda (ou cotação legada) da Agência.
   */
  async saveOperation(input: SaveAgencyOperationInput): Promise<{
    operation?: AgencyOperation;
    errors?: Record<string, string>;
  }> {
    const errors: Record<string, string> = {};
    const cleanClientName = input.clientName.trim();
    const cleanDescription = input.description.trim();

    if (!cleanClientName && !cleanDescription) {
      errors.general =
        'Informe pelo menos o nome do cliente ou uma descrição rápida para salvar a operação.';
    }

    const cpfDigits = normalizeCPF(input.clientCpf || '');
    if (cpfDigits && !isValidCPF(cpfDigits)) {
      errors.clientCpf = 'CPF inválido. Corrija ou deixe em branco.';
    }

    if (input.travelStartDate && !isValidISODate(input.travelStartDate)) {
      errors.travelStartDate = 'Data da viagem/utilização inválida.';
    }
    if (input.travelEndDate && !isValidISODate(input.travelEndDate)) {
      errors.travelEndDate = 'Data de retorno/término inválida.';
    }
    if (
      input.travelStartDate &&
      input.travelEndDate &&
      isValidISODate(input.travelStartDate) &&
      isValidISODate(input.travelEndDate) &&
      input.travelEndDate < input.travelStartDate
    ) {
      errors.travelEndDate = 'A data final não pode ser anterior à data inicial.';
    }
    if (input.supplierDueDate && !isValidISODate(input.supplierDueDate)) {
      errors.supplierDueDate = 'Data de vencimento do fornecedor inválida.';
    }
    if (input.clientDueDate && !isValidISODate(input.clientDueDate)) {
      errors.clientDueDate = 'Data de vencimento do cliente inválida.';
    }

    if (Object.keys(errors).length > 0) {
      return { errors };
    }

    const existing = input.id
      ? await this.repos.agency.getOperationById(input.id)
      : null;

    if (existing) {
      const [clientPayments, supplierPayments] = await Promise.all([
        this.repos.agency.getClientPaymentsByOperationId(existing.id),
        this.repos.agency.getSupplierPaymentsByOperationId(existing.id),
      ]);
      const currentSummary = computeAgencyOperationFinancialSummary(
        existing,
        clientPayments,
        supplierPayments
      );
      if (
        (input.isSale ?? existing.isSale) &&
        input.salePriceCents < currentSummary.clientNetReceivedCents
      ) {
        return {
          errors: {
            salePriceCents: `O valor de venda não pode ser menor que o líquido já recebido do cliente (${formatBRL(currentSummary.clientNetReceivedCents)}). Registre um estorno antes.`,
          },
        };
      }
      if (
        (input.isSale ?? existing.isSale) &&
        input.supplierCostCents < currentSummary.supplierPaidCents
      ) {
        return {
          errors: {
            supplierCostCents: `O custo contratado não pode ser menor que o total já pago ao fornecedor (${formatBRL(currentSummary.supplierPaidCents)}).`,
          },
        };
      }
    }

    let resolvedClientId = input.clientId || existing?.clientId;
    let resolvedClientName = cleanClientName || 'Cliente a definir';
    let resolvedPhone = (input.clientPhone || '').trim();
    let resolvedCpf = cpfDigits;

    if (cleanClientName.length >= 2) {
      const clientRes = await this.ensureCentralClient({
        clientId: resolvedClientId,
        fullName: cleanClientName,
        cpf: cpfDigits,
        whatsapp: resolvedPhone,
        assignedTo: input.assignedTo?.trim() || existing?.assignedTo,
      });
      if (clientRes.client) {
        resolvedClientId = clientRes.client.id;
        resolvedClientName = clientRes.client.fullName;
        resolvedPhone = resolvedPhone || clientRes.client.whatsapp || clientRes.client.phone;
        resolvedCpf = resolvedCpf || clientRes.client.cpf;
      }
    }

    const allOps = existing ? [] : await this.repos.agency.getAllOperations();
    const now = new Date().toISOString();

    const shouldBeSale =
      input.isSale !== undefined
        ? Boolean(input.isSale || isAgencySaleStatus(input.status))
        : Boolean(existing?.isSale || isAgencySaleStatus(input.status));

    const safeSaleCents = nonNegativeCents(input.salePriceCents);
    const safeCostCents = nonNegativeCents(input.supplierCostCents);

    const quotedSalePriceCents = existing
      ? existing.isSale
        ? existing.quotedSalePriceCents
        : safeSaleCents
      : safeSaleCents;
    const quotedSupplierCostCents = existing
      ? existing.isSale
        ? existing.quotedSupplierCostCents
        : safeCostCents
      : safeCostCents;

    const salePriceCents = shouldBeSale ? safeSaleCents : existing?.salePriceCents ?? 0;
    const supplierCostCents = shouldBeSale
      ? safeCostCents
      : existing?.supplierCostCents ?? 0;

    const resolvedSupplierId =
      input.supplierId !== undefined
        ? input.supplierId.trim() || undefined
        : input.booking?.supplierId !== undefined
          ? input.booking.supplierId.trim() || undefined
          : existing?.supplierId ?? existing?.booking.supplierId;
    const linkedSupplier = resolvedSupplierId
      ? await this.repos.suppliers.getById(resolvedSupplierId)
      : null;

    const cleanSupplier = (
      input.supplierName ??
      input.booking?.supplierName ??
      (resolvedSupplierId !== existing?.supplierId
        ? linkedSupplier?.tradeName
        : undefined) ??
      linkedSupplier?.tradeName ??
      ''
    ).trim();

    let resolvedAppliedTerms = existing?.appliedCommercialTerms;
    if (input.appliedCommercialTerms) {
      resolvedAppliedTerms = input.appliedCommercialTerms;
    } else if (!resolvedSupplierId) {
      resolvedAppliedTerms = undefined;
    } else if (
      linkedSupplier &&
      (resolvedSupplierId !== existing?.supplierId || !existing?.appliedCommercialTerms)
    ) {
      resolvedAppliedTerms = buildAppliedTermsSnapshot(linkedSupplier);
    }

    const booking: AgencyBookingInfo = {
      supplierId: resolvedSupplierId,
      supplierName: (input.booking?.supplierName ?? cleanSupplier).trim(),
      locator: (input.booking?.locator ?? existing?.booking.locator ?? '').trim(),
      confirmationCode: (
        input.booking?.confirmationCode ??
        existing?.booking.confirmationCode ??
        ''
      ).trim(),
      ticketNumber: (
        input.booking?.ticketNumber ??
        existing?.booking.ticketNumber ??
        ''
      ).trim(),
      issueDate: input.booking?.issueDate ?? existing?.booking.issueDate ?? '',
      deadlineDate: input.booking?.deadlineDate ?? existing?.booking.deadlineDate ?? '',
      issuanceNotes: (
        input.booking?.issuanceNotes ??
        existing?.booking.issuanceNotes ??
        ''
      ).trim(),
      documents: input.booking?.documents ?? existing?.booking.documents ?? [],
    };

    const history: AgencyHistoryEntry[] = existing ? [...existing.history] : [];
    const statusLabel = getAdaptiveSaleStatusLabel(input.status, input.productType);
    if (!existing) {
      history.unshift(
        makeHistoryEntry(
          'criacao',
          shouldBeSale ? 'Venda cadastrada' : 'Cotação registrada',
          `${statusLabel}${cleanDescription ? ` · ${cleanDescription}` : ''}`
        )
      );
    } else {
      if (!existing.isSale && shouldBeSale) {
        history.unshift(
          makeHistoryEntry(
            'conversao_venda',
            'Cotação convertida em venda',
            `Venda: ${formatBRL(salePriceCents)} · Custo: ${formatBRL(supplierCostCents)}`
          )
        );
      } else if (existing.status !== input.status) {
        history.unshift(
          makeHistoryEntry(
            'status',
            `Situação alterada para ${statusLabel}`,
            `Anterior: ${AGENCY_STATUS_MAP[existing.status]?.label || existing.status}`
          )
        );
      } else {
        history.unshift(
          makeHistoryEntry('edicao', 'Dados da operação atualizados')
        );
      }
    }

    const saved: AgencyOperation = {
      id: existing?.id ?? input.id ?? generateId('agop'),
      code: existing?.code ?? generateSequentialCode('AG', allOps.length),
      inquiryId: input.inquiryId ?? existing?.inquiryId,
      quoteId: input.quoteId ?? existing?.quoteId,
      clientId: resolvedClientId,
      clientName: resolvedClientName,
      clientPhone: resolvedPhone,
      clientCpf: resolvedCpf,
      clientDueDate: input.clientDueDate ?? existing?.clientDueDate ?? '',
      productType: input.productType,
      description: cleanDescription,
      destination: (input.destination || '').trim(),
      travelStartDate: input.travelStartDate || '',
      travelEndDate: input.travelEndDate || '',
      travelersCount:
        input.travelersCount ?? existing?.travelersCount ?? input.productDetails?.passengersCount ?? 1,
      supplierId: resolvedSupplierId,
      supplierName: cleanSupplier,
      appliedCommercialTerms: resolvedAppliedTerms,
      assignedTo: (input.assignedTo ?? existing?.assignedTo ?? '').trim(),
      status: input.status,
      isSale: shouldBeSale,
      quotedSalePriceCents,
      quotedSupplierCostCents,
      salePriceCents,
      supplierCostCents,
      supplierDueDate: input.supplierDueDate || '',
      supplierAllocations:
        input.supplierAllocations ?? existing?.supplierAllocations,
      supplierRefundStatus: existing?.supplierRefundStatus,
      supplierCreditCents: existing?.supplierCreditCents,
      supplierRefundNotes: existing?.supplierRefundNotes,
      productDetails: input.productDetails ?? existing?.productDetails ?? {},
      booking,
      notes: (input.notes || '').trim(),
      history,
      convertedToSaleAt:
        existing?.convertedToSaleAt ?? (shouldBeSale ? now : undefined),
      cancelledAt:
        input.status === 'cancelada'
          ? existing?.cancelledAt ?? now
          : undefined,
      cancellationReason:
        input.status === 'cancelada' ? existing?.cancellationReason : undefined,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      packageId: input.packageId ?? existing?.packageId,
      packageCode: input.packageCode ?? existing?.packageCode,
      appliedPackageSnapshot:
        input.appliedPackageSnapshot ?? existing?.appliedPackageSnapshot,
    };

    await this.repos.agency.saveOperation(saved);
    return { operation: saved };
  }

  /**
   * Altera rapidamente a situação comercial da operação (com promoção automática quando entra em estágio de venda).
   */
  async changeOperationStatus(
    operationId: string,
    nextStatus: AgencyOperationStatus,
    options?: { cancellationReason?: string }
  ): Promise<{ operation?: AgencyOperation; error?: string }> {
    const existing = await this.repos.agency.getOperationById(operationId);
    if (!existing) {
      return { error: 'Operação não encontrada.' };
    }
    if (existing.status === nextStatus) {
      return { operation: existing };
    }
    if (nextStatus === 'cancelada' && !options?.cancellationReason?.trim()) {
      return { error: 'Informe o motivo do cancelamento.' };
    }

    const now = new Date().toISOString();
    const promotesToSale = !existing.isSale && isAgencySaleStatus(nextStatus);
    const salePriceCents = promotesToSale
      ? existing.salePriceCents || existing.quotedSalePriceCents
      : existing.salePriceCents;
    const supplierCostCents = promotesToSale
      ? existing.supplierCostCents || existing.quotedSupplierCostCents
      : existing.supplierCostCents;

    const nextLabel = getAdaptiveSaleStatusLabel(nextStatus, existing.productType);
    const prevLabel = getAdaptiveSaleStatusLabel(existing.status, existing.productType);

    const historyEntry =
      nextStatus === 'cancelada'
        ? makeHistoryEntry(
            'cancelamento',
            'Operação cancelada',
            options?.cancellationReason?.trim()
          )
        : promotesToSale
          ? makeHistoryEntry(
              'conversao_venda',
              `Convertida em venda (${nextLabel})`,
              `Valor acordado: ${formatBRL(salePriceCents)}`
            )
          : makeHistoryEntry(
              'status',
              `Situação alterada para ${nextLabel}`,
              `Anterior: ${prevLabel}`
            );

    const updated: AgencyOperation = {
      ...existing,
      status: nextStatus,
      isSale: existing.isSale || promotesToSale,
      salePriceCents,
      supplierCostCents,
      convertedToSaleAt:
        existing.convertedToSaleAt ?? (promotesToSale ? now : undefined),
      cancelledAt: nextStatus === 'cancelada' ? now : undefined,
      cancellationReason:
        nextStatus === 'cancelada'
          ? options?.cancellationReason?.trim()
          : undefined,
      history: [historyEntry, ...existing.history],
      updatedAt: now,
    };

    await this.repos.agency.saveOperation(updated);
    return { operation: updated };
  }

  /**
   * Converte uma operação ainda em cotação (legada) em venda preservando dados.
   */
  async convertQuoteToSale(input: ConvertQuoteToSaleInput): Promise<{
    operation?: AgencyOperation;
    error?: string;
  }> {
    const existing = await this.repos.agency.getOperationById(input.operationId);
    if (!existing) {
      return { error: 'Operação não encontrada.' };
    }
    if (existing.status === 'cancelada') {
      return { error: 'Não é possível converter uma operação cancelada.' };
    }

    const targetStatus = input.targetStatus ?? 'venda_aprovada';
    const salePriceCents =
      input.salePriceCents !== undefined
        ? nonNegativeCents(input.salePriceCents)
        : existing.salePriceCents || existing.quotedSalePriceCents;
    const supplierCostCents =
      input.supplierCostCents !== undefined
        ? nonNegativeCents(input.supplierCostCents)
        : existing.supplierCostCents || existing.quotedSupplierCostCents;

    if (input.supplierDueDate && !isValidISODate(input.supplierDueDate)) {
      return { error: 'Informe uma data de vencimento válida para o fornecedor.' };
    }

    const now = new Date().toISOString();
    const resolvedSupplierId =
      input.supplierId !== undefined
        ? input.supplierId.trim() || undefined
        : existing.supplierId ?? existing.booking.supplierId;
    const resolvedSupplier = resolvedSupplierId
      ? await this.repos.suppliers.getById(resolvedSupplierId)
      : null;
    const supplierName = (
      input.supplierName ??
      (resolvedSupplierId !== existing.supplierId
        ? resolvedSupplier?.tradeName
        : undefined) ??
      existing.supplierName ??
      existing.booking.supplierName ??
      resolvedSupplier?.tradeName ??
      ''
    ).trim();

    const appliedCommercialTerms =
      input.appliedCommercialTerms ??
      (resolvedSupplierId === existing.supplierId && existing.appliedCommercialTerms
        ? existing.appliedCommercialTerms
        : resolvedSupplier
          ? buildAppliedTermsSnapshot(resolvedSupplier)
          : undefined);

    const updated: AgencyOperation = {
      ...existing,
      status: targetStatus,
      isSale: true,
      salePriceCents,
      supplierCostCents,
      supplierId: resolvedSupplierId,
      supplierName,
      appliedCommercialTerms,
      supplierDueDate: input.supplierDueDate ?? existing.supplierDueDate,
      booking: {
        ...existing.booking,
        supplierId: resolvedSupplierId ?? existing.booking.supplierId,
        supplierName: supplierName || existing.booking.supplierName,
        locator: (input.locator ?? existing.booking.locator).trim(),
        confirmationCode: (
          input.confirmationCode ?? existing.booking.confirmationCode
        ).trim(),
      },
      notes: input.notes !== undefined ? input.notes.trim() : existing.notes,
      convertedToSaleAt: existing.convertedToSaleAt ?? now,
      history: [
        makeHistoryEntry(
          'conversao_venda',
          `Cotação convertida em venda (${getAdaptiveSaleStatusLabel(targetStatus, existing.productType)})`,
          `Venda: ${formatBRL(salePriceCents)} · Custo: ${formatBRL(supplierCostCents)}`
        ),
        ...existing.history,
      ],
      updatedAt: now,
    };

    await this.repos.agency.saveOperation(updated);
    return { operation: updated };
  }

  async addClientPaymentOrRefund(input: AddAgencyClientPaymentInput): Promise<{
    payment?: AgencyClientPayment;
    summary?: AgencyOperationFinancialSummary;
    error?: string;
  }> {
    const summary = await this.getOperationSummary(input.operationId);
    if (!summary) {
      return { error: 'Operação não encontrada.' };
    }

    const check = validateAgencyClientPayment({
      summary,
      type: input.type,
      amountCents: input.amountCents,
      date: input.date || todayISO(),
      reversedPaymentId: input.reversedPaymentId,
      notes: input.notes,
    });
    if (!check.valid) {
      return { error: check.error };
    }

    const record: AgencyClientPayment = {
      id: generateId('acpay'),
      operationId: summary.operation.id,
      type: input.type,
      amountCents: Math.round(input.amountCents),
      date: input.date || todayISO(),
      method: input.method,
      notes: input.notes.trim(),
      reversedPaymentId: input.reversedPaymentId,
      createdAt: new Date().toISOString(),
    };

    await this.repos.agency.appendClientPayment(record);

    const updatedOp: AgencyOperation = {
      ...summary.operation,
      history: [
        makeHistoryEntry(
          input.type === 'pagamento' ? 'pagamento_cliente' : 'estorno_cliente',
          input.type === 'pagamento'
            ? `Recebimento do cliente: ${formatBRL(record.amountCents)}`
            : `Estorno ao cliente: ${formatBRL(record.amountCents)}`,
          record.notes || undefined
        ),
        ...summary.operation.history,
      ],
      updatedAt: new Date().toISOString(),
    };
    await this.repos.agency.saveOperation(updatedOp);

    const updatedSummary = await this.getOperationSummary(summary.operation.id);
    return { payment: record, summary: updatedSummary ?? undefined };
  }

  async addSupplierPaymentOrRefund(input: AddAgencySupplierPaymentInput): Promise<{
    payment?: AgencySupplierPayment;
    summary?: AgencyOperationFinancialSummary;
    error?: string;
  }> {
    const summary = await this.getOperationSummary(input.operationId);
    if (!summary) {
      return { error: 'Operação não encontrada.' };
    }

    const txType = input.type ?? 'pagamento';
    const check = validateAgencySupplierPayment({
      summary,
      type: txType,
      amountCents: input.amountCents,
      paidDate: input.paidDate || todayISO(),
      reversedPaymentId: input.reversedPaymentId,
      allocationId: input.allocationId,
      reason: input.reason,
      notes: input.notes,
    });
    if (!check.valid) {
      return { error: check.error };
    }

    const record: AgencySupplierPayment = {
      id: generateId('aspay'),
      operationId: summary.operation.id,
      type: txType,
      allocationId: input.allocationId?.trim() || undefined,
      reversedPaymentId: txType === 'estorno' ? input.reversedPaymentId : undefined,
      reason: txType === 'estorno' ? (input.reason || input.notes).trim() : undefined,
      amountCents: Math.round(input.amountCents),
      paidDate: input.paidDate || todayISO(),
      method: input.method,
      notes: input.notes.trim(),
      createdAt: new Date().toISOString(),
    };

    await this.repos.agency.appendSupplierPayment(record);

    const allocLabel = record.allocationId
      ? summary.operation.supplierAllocations?.find((a) => a.id === record.allocationId)?.supplierName
      : undefined;
    const historyTitle =
      txType === 'estorno'
        ? `Estorno / devolução de fornecedor: ${formatBRL(record.amountCents)}`
        : `Pagamento ao fornecedor: ${formatBRL(record.amountCents)}`;
    const historyDetails = [
      allocLabel || summary.operation.supplierName,
      record.reason,
      record.notes,
    ]
      .filter(Boolean)
      .join(' · ');

    const updatedOp: AgencyOperation = {
      ...summary.operation,
      history: [
        makeHistoryEntry(
          txType === 'estorno' ? 'estorno_fornecedor' : 'pagamento_fornecedor',
          historyTitle,
          historyDetails || undefined
        ),
        ...summary.operation.history,
      ],
      updatedAt: new Date().toISOString(),
    };
    await this.repos.agency.saveOperation(updatedOp);

    const updatedSummary = await this.getOperationSummary(summary.operation.id);
    return { payment: record, summary: updatedSummary ?? undefined };
  }

  async addSupplierPayment(input: AddAgencySupplierPaymentInput): Promise<{
    payment?: AgencySupplierPayment;
    summary?: AgencyOperationFinancialSummary;
    error?: string;
  }> {
    return this.addSupplierPaymentOrRefund(input);
  }

  async updateOperationSupplierRecovery(
    operationId: string,
    params: {
      supplierRefundStatus: SupplierRecoveryStatus;
      supplierCreditCents: number;
      supplierRefundNotes?: string;
    }
  ): Promise<{ operation?: AgencyOperation; error?: string }> {
    const existing = await this.repos.agency.getOperationById(operationId);
    if (!existing) {
      return { error: 'Operação não encontrada.' };
    }
    const updated: AgencyOperation = {
      ...existing,
      supplierRefundStatus: params.supplierRefundStatus,
      supplierCreditCents: nonNegativeCents(params.supplierCreditCents),
      supplierRefundNotes: (params.supplierRefundNotes || '').trim(),
      history: [
        makeHistoryEntry(
          'edicao',
          'Recuperação junto ao fornecedor atualizada',
          `Status: ${params.supplierRefundStatus} · Crédito: ${formatBRL(nonNegativeCents(params.supplierCreditCents))}`
        ),
        ...existing.history,
      ],
      updatedAt: new Date().toISOString(),
    };
    await this.repos.agency.saveOperation(updated);
    return { operation: updated };
  }

  async addDocumentAttachment(input: AddAgencyDocumentInput): Promise<{
    document?: AgencyDocumentAttachment;
    operation?: AgencyOperation;
    error?: string;
  }> {
    const existing = await this.repos.agency.getOperationById(input.operationId);
    if (!existing) {
      return { error: 'Operação não encontrada.' };
    }
    const cleanTitle = input.title.trim();
    if (!cleanTitle) {
      return { error: 'Informe o título ou descrição do documento.' };
    }
    if (input.url && !isSafeHttpUrl(input.url)) {
      return { error: 'Informe um link válido começando com http:// ou https://.' };
    }
    if (input.dataUrl && !isSafeDataOrHttpUrl(input.dataUrl)) {
      return { error: 'Formato de arquivo não suportado.' };
    }
    if (!input.url?.trim() && !input.dataUrl && !input.fileName?.trim()) {
      return { error: 'Informe um link ou selecione um arquivo para anexar.' };
    }

    const doc: AgencyDocumentAttachment = {
      id: generateId('adoc'),
      title: cleanTitle,
      kind: input.kind,
      url: input.url?.trim() || undefined,
      fileName: input.fileName?.trim() || undefined,
      mimeType: input.mimeType,
      dataUrl: input.dataUrl,
      notes: input.notes?.trim() || undefined,
      createdAt: new Date().toISOString(),
    };

    const updated: AgencyOperation = {
      ...existing,
      booking: {
        ...existing.booking,
        documents: [doc, ...existing.booking.documents],
      },
      history: [
        makeHistoryEntry('documento', `Documento anexado: ${doc.title}`),
        ...existing.history,
      ],
      updatedAt: new Date().toISOString(),
    };
    await this.repos.agency.saveOperation(updated);
    return { document: doc, operation: updated };
  }

  async removeDocumentAttachment(
    operationId: string,
    documentId: string
  ): Promise<{ operation?: AgencyOperation; error?: string }> {
    const existing = await this.repos.agency.getOperationById(operationId);
    if (!existing) {
      return { error: 'Operação não encontrada.' };
    }
    const target = existing.booking.documents.find((d) => d.id === documentId);
    if (!target) {
      return { error: 'Documento não encontrado.' };
    }

    const updated: AgencyOperation = {
      ...existing,
      booking: {
        ...existing.booking,
        documents: existing.booking.documents.filter((d) => d.id !== documentId),
      },
      history: [
        makeHistoryEntry('documento', `Documento removido: ${target.title}`),
        ...existing.history,
      ],
      updatedAt: new Date().toISOString(),
    };
    await this.repos.agency.saveOperation(updated);
    return { operation: updated };
  }

  async deleteOperation(
    operationId: string
  ): Promise<{ deleted: boolean; error?: string }> {
    const summary = await this.getOperationSummary(operationId);
    if (!summary) {
      return { deleted: false, error: 'Operação não encontrada.' };
    }

    if (
      summary.clientPayments.length > 0 ||
      summary.supplierPayments.length > 0
    ) {
      return {
        deleted: false,
        error:
          'Esta operação possui pagamentos registrados e não pode ser excluída para preservar o histórico financeiro. Utilize o cancelamento.',
      };
    }

    await this.repos.agency.deleteOperation(operationId);
    return { deleted: true };
  }

  async deleteClientPayment(
    paymentId: string
  ): Promise<{ deleted: boolean; error?: string }> {
    const allPayments = await this.repos.agency.getAllClientPayments();
    const target = allPayments.find((p) => p.id === paymentId);
    if (!target) {
      return { deleted: false, error: 'Pagamento do cliente não encontrado.' };
    }
    const op = await this.repos.agency.getOperationById(target.operationId);
    await this.repos.agency.deleteClientPayment(paymentId);
    if (op) {
      await this.repos.agency.saveOperation({
        ...op,
        history: [
          makeHistoryEntry(
            'pagamento_cliente',
            `Recebimento removido: ${formatBRL(target.amountCents)}`,
            target.notes || undefined
          ),
          ...op.history,
        ],
        updatedAt: new Date().toISOString(),
      });
    }
    return { deleted: true };
  }

  async listKnownSuppliers(): Promise<string[]> {
    const [centralSuppliers, ops, quotes, expenses] = await Promise.all([
      this.repos.suppliers.getAll(),
      this.repos.agency.getAllOperations(),
      this.repos.agency.getAllQuotes(),
      this.repos.supplierExpenses.getAllExpenses(),
    ]);
    const set = new Set<string>();
    for (const s of centralSuppliers) {
      if (isSupplierSelectableByDefault(s) && s.tradeName.trim()) {
        set.add(s.tradeName.trim());
      }
    }
    for (const op of ops) {
      if (op.supplierName.trim()) set.add(op.supplierName.trim());
      if (op.booking.supplierName.trim()) set.add(op.booking.supplierName.trim());
    }
    for (const q of quotes) {
      if (q.supplierName.trim()) set.add(q.supplierName.trim());
    }
    for (const exp of expenses) {
      if (exp.supplierName.trim()) set.add(exp.supplierName.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }

  async listKnownDestinations(): Promise<string[]> {
    const [ops, quotes, inquiries] = await Promise.all([
      this.repos.agency.getAllOperations(),
      this.repos.agency.getAllQuotes(),
      this.repos.agency.getAllInquiries(),
    ]);
    const set = new Set<string>();
    for (const op of ops) {
      if (op.destination.trim()) set.add(op.destination.trim());
    }
    for (const q of quotes) {
      if (q.destination.trim()) set.add(q.destination.trim());
    }
    for (const inq of inquiries) {
      if (inq.destination.trim()) set.add(inq.destination.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }

  async listKnownAssignees(): Promise<string[]> {
    const [clients, ops, quotes, inquiries] = await Promise.all([
      this.repos.clients.getAll(),
      this.repos.agency.getAllOperations(),
      this.repos.agency.getAllQuotes(),
      this.repos.agency.getAllInquiries(),
    ]);
    const set = new Set<string>();
    for (const c of clients) {
      if (c.assignedTo?.trim()) set.add(c.assignedTo.trim());
    }
    for (const op of ops) {
      if (op.assignedTo?.trim()) set.add(op.assignedTo.trim());
    }
    for (const q of quotes) {
      if (q.assignedTo.trim()) set.add(q.assignedTo.trim());
    }
    for (const inq of inquiries) {
      if (inq.assignedTo.trim()) set.add(inq.assignedTo.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }
}

export const defaultAgencyService = new AgencyService();
