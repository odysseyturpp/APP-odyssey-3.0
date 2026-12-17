import {
  AgencyClientPayment,
  AgencyInquiry,
  AgencyOperation,
  AgencyQuote,
  AgencySupplierPayment,
  CaravanasTransfer,
  Client,
  CostItem,
  DirectPassenger,
  DirectPassengerPayment,
  Excursion,
  ManualFinanceEntry,
  ManualFinancePayment,
  Participant,
  PaymentTransaction,
  Reservation,
  Supplier,
  SupplierExpense,
  SupplierPayment,
  TravelPackage,
} from '../types/domain';
import { generateId } from '../domain/id';

export { generateId };

export interface OdysseyDatabaseSchema {
  version: number;
  excursions: Excursion[];
  costs: CostItem[];
  clients: Client[];
  reservations: Reservation[];
  participants: Participant[];
  payments: PaymentTransaction[];
  directPassengers: DirectPassenger[];
  directPassengerPayments: DirectPassengerPayment[];
  caravanasTransfers: CaravanasTransfer[];
  supplierExpenses: SupplierExpense[];
  supplierPayments: SupplierPayment[];
  customExpenseCategories: string[];
  suppliers?: Supplier[];
  customSupplierCategories?: string[];
  agencyInquiries?: AgencyInquiry[];
  agencyQuotes?: AgencyQuote[];
  agencyOperations?: AgencyOperation[];
  agencyClientPayments?: AgencyClientPayment[];
  agencySupplierPayments?: AgencySupplierPayment[];
  travelPackages?: TravelPackage[];
  manualFinanceEntries?: ManualFinanceEntry[];
  manualFinancePayments?: ManualFinancePayment[];
}

export interface OdysseyBackupEnvelope {
  schema: 'odyssey-tur-backup';
  version: 1;
  exportedAt: string;
  data: OdysseyDatabaseSchema;
}

export interface StorageHealthStatus {
  healthy: boolean;
  hasPrimaryData: boolean;
  hasBackupData: boolean;
  errorMessage?: string;
  counts?: {
    excursions: number;
    costs: number;
    clients: number;
    reservations: number;
    participants: number;
    payments: number;
    directPassengers: number;
    caravanasTransfers: number;
    supplierExpenses: number;
    suppliers?: number;
    agencyInquiries?: number;
    agencyQuotes?: number;
    agencyOperations?: number;
    travelPackages?: number;
    manualFinanceEntries?: number;
  };
}

export const STORAGE_KEY = 'odyssey_tur_dev_db_v1';
export const BACKUP_SUFFIX = '__backup_v1';

const EMPTY_DB: OdysseyDatabaseSchema = {
  version: 1,
  excursions: [],
  costs: [],
  clients: [],
  reservations: [],
  participants: [],
  payments: [],
  directPassengers: [],
  directPassengerPayments: [],
  caravanasTransfers: [],
  supplierExpenses: [],
  supplierPayments: [],
  customExpenseCategories: [],
  suppliers: [],
  customSupplierCategories: [],
  agencyInquiries: [],
  agencyQuotes: [],
  agencyOperations: [],
  agencyClientPayments: [],
  agencySupplierPayments: [],
  travelPackages: [],
  manualFinanceEntries: [],
  manualFinancePayments: [],
};

export class StorageCorruptionError extends Error {
  readonly storageKey: string;
  readonly rawPayload: string | null;

  constructor(message: string, storageKey: string, rawPayload: string | null) {
    super(message);
    this.name = 'StorageCorruptionError';
    this.storageKey = storageKey;
    this.rawPayload = rawPayload;
  }
}

export interface StorageBackend {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function createMemoryStorageBackend(): StorageBackend {
  const store = new Map<string, string>();
  return {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value);
    },
    removeItem: (key) => {
      store.delete(key);
    },
  };
}

function getDefaultStorageBackend(): StorageBackend {
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return createMemoryStorageBackend();
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateRecordArray<T extends { id: string }>(
  raw: unknown,
  collectionName: string
): T[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    throw new Error(`Coleção "${collectionName}" inválida (esperado array).`);
  }
  const seenIds = new Set<string>();
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!isPlainObject(item)) {
      throw new Error(`Registro #${i + 1} em "${collectionName}" não é um objeto válido.`);
    }
    if (typeof item.id !== 'string' || !item.id.trim()) {
      throw new Error(`Registro #${i + 1} em "${collectionName}" não possui "id" válido.`);
    }
    if (seenIds.has(item.id)) {
      throw new Error(`ID duplicado "${item.id}" encontrado em "${collectionName}".`);
    }
    seenIds.add(item.id);
  }
  return raw as T[];
}

function validateStringArray(raw: unknown, collectionName: string): string[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    throw new Error(`Coleção "${collectionName}" inválida (esperado lista de textos).`);
  }
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(trimmed);
    }
  }
  return out;
}

function validateAndNormalizeSchema(candidate: unknown): OdysseyDatabaseSchema {
  if (!isPlainObject(candidate)) {
    throw new Error('Estrutura raiz do banco de dados inválida (esperado objeto JSON).');
  }

  if (
    candidate.version !== undefined &&
    (typeof candidate.version !== 'number' ||
      !Number.isInteger(candidate.version) ||
      candidate.version !== 1)
  ) {
    throw new Error(`Versão de esquema incompatível: ${String(candidate.version)}.`);
  }

  return {
    version: 1,
    excursions: validateRecordArray<Excursion>(candidate.excursions, 'excursions'),
    costs: validateRecordArray<CostItem>(candidate.costs, 'costs'),
    clients: validateRecordArray<Client>(candidate.clients, 'clients'),
    reservations: validateRecordArray<Reservation>(candidate.reservations, 'reservations'),
    participants: validateRecordArray<Participant>(candidate.participants, 'participants'),
    payments: validateRecordArray<PaymentTransaction>(candidate.payments, 'payments'),
    directPassengers: validateRecordArray<DirectPassenger>(
      candidate.directPassengers,
      'directPassengers'
    ),
    directPassengerPayments: validateRecordArray<DirectPassengerPayment>(
      candidate.directPassengerPayments,
      'directPassengerPayments'
    ),
    caravanasTransfers: validateRecordArray<CaravanasTransfer>(
      candidate.caravanasTransfers,
      'caravanasTransfers'
    ),
    supplierExpenses: validateRecordArray<SupplierExpense>(
      candidate.supplierExpenses,
      'supplierExpenses'
    ),
    supplierPayments: validateRecordArray<SupplierPayment>(
      candidate.supplierPayments,
      'supplierPayments'
    ),
    customExpenseCategories: validateStringArray(
      candidate.customExpenseCategories,
      'customExpenseCategories'
    ),
    suppliers: validateRecordArray<Supplier>(candidate.suppliers, 'suppliers'),
    customSupplierCategories: validateStringArray(
      candidate.customSupplierCategories,
      'customSupplierCategories'
    ),
    agencyInquiries: validateRecordArray<AgencyInquiry>(
      candidate.agencyInquiries,
      'agencyInquiries'
    ),
    agencyQuotes: validateRecordArray<AgencyQuote>(
      candidate.agencyQuotes,
      'agencyQuotes'
    ),
    agencyOperations: validateRecordArray<AgencyOperation>(
      candidate.agencyOperations,
      'agencyOperations'
    ),
    agencyClientPayments: validateRecordArray<AgencyClientPayment>(
      candidate.agencyClientPayments,
      'agencyClientPayments'
    ),
    agencySupplierPayments: validateRecordArray<AgencySupplierPayment>(
      candidate.agencySupplierPayments,
      'agencySupplierPayments'
    ),
    travelPackages: validateRecordArray<TravelPackage>(
      candidate.travelPackages,
      'travelPackages'
    ),
    manualFinanceEntries: validateRecordArray<ManualFinanceEntry>(
      candidate.manualFinanceEntries,
      'manualFinanceEntries'
    ),
    manualFinancePayments: validateRecordArray<ManualFinancePayment>(
      candidate.manualFinancePayments,
      'manualFinancePayments'
    ),
  };
}

function validateReferentialIntegrity(data: OdysseyDatabaseSchema): void {
  const excursionIds = new Set(data.excursions.map((e) => e.id));
  const reservationIds = new Set(data.reservations.map((r) => r.id));
  const participantIds = new Set(data.participants.map((p) => p.id));
  const directPassengerIds = new Set(data.directPassengers.map((p) => p.id));
  const supplierExpenseIds = new Set(data.supplierExpenses.map((e) => e.id));

  for (const cost of data.costs) {
    if (!excursionIds.has(cost.excursionId)) {
      throw new Error(
        `Custo "${cost.id}" referencia excursão inexistente "${cost.excursionId}".`
      );
    }
  }
  for (const res of data.reservations) {
    if (!excursionIds.has(res.excursionId)) {
      throw new Error(
        `Reserva "${res.id}" referencia excursão inexistente "${res.excursionId}".`
      );
    }
  }
  for (const part of data.participants) {
    if (!excursionIds.has(part.excursionId) || !reservationIds.has(part.reservationId)) {
      throw new Error(
        `Participante "${part.id}" referencia excursão ou reserva inexistente.`
      );
    }
  }
  for (const pay of data.payments) {
    if (
      !excursionIds.has(pay.excursionId) ||
      !reservationIds.has(pay.reservationId) ||
      !participantIds.has(pay.participantId)
    ) {
      throw new Error(
        `Movimentação "${pay.id}" referencia excursão, reserva ou participante inexistente.`
      );
    }
  }
  for (const dp of data.directPassengers) {
    if (!excursionIds.has(dp.excursionId)) {
      throw new Error(
        `Passageiro direto "${dp.id}" referencia excursão inexistente "${dp.excursionId}".`
      );
    }
  }
  for (const dpp of data.directPassengerPayments) {
    if (!excursionIds.has(dpp.excursionId) || !directPassengerIds.has(dpp.passengerId)) {
      throw new Error(
        `Pagamento direto "${dpp.id}" referencia excursão ou passageiro inexistente.`
      );
    }
  }
  for (const tr of data.caravanasTransfers) {
    if (!excursionIds.has(tr.excursionId)) {
      throw new Error(
        `Repasse Caravanas "${tr.id}" referencia excursão inexistente "${tr.excursionId}".`
      );
    }
  }
  for (const exp of data.supplierExpenses) {
    if (!excursionIds.has(exp.excursionId)) {
      throw new Error(
        `Despesa de fornecedor "${exp.id}" referencia excursão inexistente "${exp.excursionId}".`
      );
    }
  }
  for (const sp of data.supplierPayments) {
    if (!excursionIds.has(sp.excursionId) || !supplierExpenseIds.has(sp.expenseId)) {
      throw new Error(
        `Pagamento de fornecedor "${sp.id}" referencia excursão ou despesa inexistente.`
      );
    }
  }
  const agencyOpIds = new Set((data.agencyOperations ?? []).map((o) => o.id));
  for (const acp of data.agencyClientPayments ?? []) {
    if (!agencyOpIds.has(acp.operationId)) {
      throw new Error(
        `Pagamento de cliente da Agência "${acp.id}" referencia operação inexistente "${acp.operationId}".`
      );
    }
  }
  for (const asp of data.agencySupplierPayments ?? []) {
    if (!agencyOpIds.has(asp.operationId)) {
      throw new Error(
        `Pagamento de fornecedor da Agência "${asp.id}" referencia operação inexistente "${asp.operationId}".`
      );
    }
  }
  const manualEntryIds = new Set((data.manualFinanceEntries ?? []).map((e) => e.id));
  for (const mfp of data.manualFinancePayments ?? []) {
    if (!manualEntryIds.has(mfp.entryId)) {
      throw new Error(
        `Pagamento financeiro "${mfp.id}" referencia lançamento inexistente "${mfp.entryId}".`
      );
    }
  }
}

/**
 * Persistencia local baseada em localStorage do navegador atual.
 * Limitação conhecida: os dados ficam restritos ao navegador/dispositivo local,
 * sem sincronizacao automatica entre computadores. Utilize exportacao/importacao .json
 * para backup e portabilidade.
 */
export class LocalStorageDatabase {
  private backend: StorageBackend;
  private storageKey: string;
  private backupKey: string;

  constructor(
    backend: StorageBackend = getDefaultStorageBackend(),
    storageKey: string = STORAGE_KEY
  ) {
    this.backend = backend;
    this.storageKey = storageKey;
    this.backupKey = `${storageKey}${BACKUP_SUFFIX}`;
  }

  private parseRawOrThrow(raw: string, keyLabel: string): OdysseyDatabaseSchema {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'JSON malformado';
      throw new StorageCorruptionError(
        `Dados locais corrompidos em "${keyLabel}": ${reason}.`,
        keyLabel,
        raw
      );
    }

    try {
      return validateAndNormalizeSchema(parsed);
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Esquema inválido';
      throw new StorageCorruptionError(
        `Estrutura dos dados locais inválida em "${keyLabel}": ${reason}`,
        keyLabel,
        raw
      );
    }
  }

  read(): OdysseyDatabaseSchema {
    const raw = this.backend.getItem(this.storageKey);
    if (raw === null || raw.trim() === '') {
      return structuredClone(EMPTY_DB);
    }
    return this.parseRawOrThrow(raw, this.storageKey);
  }

  write(data: OdysseyDatabaseSchema): void {
    const normalized = validateAndNormalizeSchema(data);
    const serialized = JSON.stringify(normalized);
    try {
      this.backend.setItem(this.storageKey, serialized);
    } catch (err) {
      const isQuotaError =
        err instanceof Error &&
        (err.name === 'QuotaExceededError' ||
          err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
          err.message.toLowerCase().includes('quota'));
      if (isQuotaError) {
        throw new Error(
          'Limite de armazenamento local do navegador atingido. Exporte um backup (.json) e remova anexos ou imagens muito grandes.'
        );
      }
      throw err;
    }
    try {
      this.backend.setItem(this.backupKey, serialized);
    } catch {
      // Nao falha operacao principal caso cota do navegador nao comporte duplicacao no backup
    }
  }

  update(updater: (db: OdysseyDatabaseSchema) => OdysseyDatabaseSchema): OdysseyDatabaseSchema {
    const current = this.read();
    const next = updater(current);
    this.write(next);
    return next;
  }

  async runInTransaction<T>(operation: () => Promise<T> | T): Promise<T> {
    // Valida estado antes de iniciar para evitar sobrescrita em base corrompida
    this.read();
    const primarySnapshot = this.backend.getItem(this.storageKey);
    const backupSnapshot = this.backend.getItem(this.backupKey);

    try {
      return await operation();
    } catch (err) {
      if (primarySnapshot === null) {
        this.backend.removeItem(this.storageKey);
      } else {
        this.backend.setItem(this.storageKey, primarySnapshot);
      }

      if (backupSnapshot === null) {
        this.backend.removeItem(this.backupKey);
      } else {
        this.backend.setItem(this.backupKey, backupSnapshot);
      }

      throw err;
    }
  }

  inspectHealth(): StorageHealthStatus {
    const rawPrimary = this.backend.getItem(this.storageKey);
    const rawBackup = this.backend.getItem(this.backupKey);

    let hasBackupData = false;
    if (rawBackup && rawBackup.trim() !== '') {
      try {
        this.parseRawOrThrow(rawBackup, this.backupKey);
        hasBackupData = true;
      } catch {
        hasBackupData = false;
      }
    }

    if (rawPrimary === null || rawPrimary.trim() === '') {
      return {
        healthy: true,
        hasPrimaryData: false,
        hasBackupData,
        counts: {
          excursions: 0,
          costs: 0,
          clients: 0,
          reservations: 0,
          participants: 0,
          payments: 0,
          directPassengers: 0,
          caravanasTransfers: 0,
          supplierExpenses: 0,
          suppliers: 0,
          agencyInquiries: 0,
          agencyQuotes: 0,
          agencyOperations: 0,
          travelPackages: 0,
          manualFinanceEntries: 0,
        },
      };
    }

    try {
      const data = this.parseRawOrThrow(rawPrimary, this.storageKey);
      return {
        healthy: true,
        hasPrimaryData: true,
        hasBackupData,
        counts: {
          excursions: data.excursions.length,
          costs: data.costs.length,
          clients: data.clients.length,
          reservations: data.reservations.length,
          participants: data.participants.length,
          payments: data.payments.length,
          directPassengers: data.directPassengers.length,
          caravanasTransfers: data.caravanasTransfers.length,
          supplierExpenses: data.supplierExpenses.length,
          suppliers: (data.suppliers ?? []).length,
          agencyInquiries: (data.agencyInquiries ?? []).length,
          agencyQuotes: (data.agencyQuotes ?? []).length,
          agencyOperations: (data.agencyOperations ?? []).length,
          travelPackages: (data.travelPackages ?? []).length,
          manualFinanceEntries: (data.manualFinanceEntries ?? []).length,
        },
      };
    } catch (err) {
      return {
        healthy: false,
        hasPrimaryData: true,
        hasBackupData,
        errorMessage:
          err instanceof Error ? err.message : 'Dados locais corrompidos.',
      };
    }
  }

  getRawPayload(): string | null {
    return this.backend.getItem(this.storageKey);
  }

  restoreLastGoodBackup(): OdysseyDatabaseSchema {
    const rawBackup = this.backend.getItem(this.backupKey);
    if (!rawBackup || rawBackup.trim() === '') {
      throw new Error('Nenhum backup automático válido disponível para restauração.');
    }
    const data = this.parseRawOrThrow(rawBackup, this.backupKey);
    this.backend.setItem(this.storageKey, JSON.stringify(data));
    return data;
  }

  exportBackupJson(): string {
    const data = this.read();
    const envelope: OdysseyBackupEnvelope = {
      schema: 'odyssey-tur-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      data,
    };
    return JSON.stringify(envelope, null, 2);
  }

  importBackupJson(rawJson: string): OdysseyDatabaseSchema {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      throw new Error('O arquivo selecionado não contém JSON válido.');
    }

    const candidate =
      isPlainObject(parsed) &&
      parsed.schema === 'odyssey-tur-backup' &&
      'data' in parsed
        ? parsed.data
        : parsed;

    const normalized = validateAndNormalizeSchema(candidate);
    validateReferentialIntegrity(normalized);

    const previousRaw = this.backend.getItem(this.storageKey);
    try {
      this.write(normalized);
      return normalized;
    } catch (err) {
      if (previousRaw === null) {
        this.backend.removeItem(this.storageKey);
      } else {
        this.backend.setItem(this.storageKey, previousRaw);
      }
      throw err;
    }
  }

  exportDatabaseSnapshot(): OdysseyBackupEnvelope {
    const data = this.read();
    return {
      schema: 'odyssey-tur-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      data,
    };
  }

  importDatabaseSnapshot(snapshot: OdysseyDatabaseSchema | OdysseyBackupEnvelope): OdysseyDatabaseSchema {
    const candidate =
      isPlainObject(snapshot) &&
      snapshot.schema === 'odyssey-tur-backup' &&
      'data' in snapshot
        ? snapshot.data
        : snapshot;
    const normalized = validateAndNormalizeSchema(candidate);
    validateReferentialIntegrity(normalized);
    this.write(normalized);
    return normalized;
  }

  resetCorruptedDatabase(): void {
    this.backend.removeItem(this.storageKey);
  }

  clear(): void {
    this.backend.removeItem(this.storageKey);
    this.backend.removeItem(this.backupKey);
  }
}

export const defaultDatabase = new LocalStorageDatabase();
