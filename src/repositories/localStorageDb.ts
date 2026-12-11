import {
  Client,
  CostItem,
  Excursion,
  Participant,
  PaymentTransaction,
  Reservation,
} from '../types/domain';

export interface OdysseyDatabaseSchema {
  version: number;
  excursions: Excursion[];
  costs: CostItem[];
  clients: Client[];
  reservations: Reservation[];
  participants: Participant[];
  payments: PaymentTransaction[];
}

export const STORAGE_KEY = 'odyssey_tur_dev_db_v1';

const EMPTY_DB: OdysseyDatabaseSchema = {
  version: 1,
  excursions: [],
  costs: [],
  clients: [],
  reservations: [],
  participants: [],
  payments: [],
};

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

export class LocalStorageDatabase {
  private backend: StorageBackend;
  private storageKey: string;

  constructor(
    backend: StorageBackend = getDefaultStorageBackend(),
    storageKey: string = STORAGE_KEY
  ) {
    this.backend = backend;
    this.storageKey = storageKey;
  }

  read(): OdysseyDatabaseSchema {
    try {
      const raw = this.backend.getItem(this.storageKey);
      if (!raw) {
        return structuredClone(EMPTY_DB);
      }
      const parsed = JSON.parse(raw) as Partial<OdysseyDatabaseSchema>;
      return {
        version: 1,
        excursions: Array.isArray(parsed.excursions) ? parsed.excursions : [],
        costs: Array.isArray(parsed.costs) ? parsed.costs : [],
        clients: Array.isArray(parsed.clients) ? parsed.clients : [],
        reservations: Array.isArray(parsed.reservations) ? parsed.reservations : [],
        participants: Array.isArray(parsed.participants) ? parsed.participants : [],
        payments: Array.isArray(parsed.payments) ? parsed.payments : [],
      };
    } catch {
      return structuredClone(EMPTY_DB);
    }
  }

  write(data: OdysseyDatabaseSchema): void {
    this.backend.setItem(this.storageKey, JSON.stringify(data));
  }

  update(updater: (db: OdysseyDatabaseSchema) => OdysseyDatabaseSchema): OdysseyDatabaseSchema {
    const current = this.read();
    const next = updater(current);
    this.write(next);
    return next;
  }

  clear(): void {
    this.backend.removeItem(this.storageKey);
  }
}

export function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}
