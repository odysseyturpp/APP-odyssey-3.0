import {
  defaultDatabase,
  LocalStorageDatabase,
  OdysseyBackupEnvelope,
  OdysseyDatabaseSchema,
  STORAGE_KEY,
  StorageHealthStatus,
} from '../repositories/localStorageDb';

export class StorageService {
  private db: LocalStorageDatabase;

  constructor(db: LocalStorageDatabase = defaultDatabase) {
    this.db = db;
  }

  getPrimaryStorageKey(): string {
    return STORAGE_KEY;
  }

  inspectHealth(): StorageHealthStatus {
    return this.db.inspectHealth();
  }

  getRawPayload(): string | null {
    return this.db.getRawPayload();
  }

  exportBackupJson(): string {
    return this.db.exportBackupJson();
  }

  exportSnapshot(): OdysseyBackupEnvelope {
    return this.db.exportDatabaseSnapshot();
  }

  importBackupJson(rawJson: string): OdysseyDatabaseSchema {
    return this.db.importBackupJson(rawJson);
  }

  restoreLastGoodBackup(): OdysseyDatabaseSchema {
    return this.db.restoreLastGoodBackup();
  }

  resetCorruptedDatabase(): void {
    this.db.resetCorruptedDatabase();
  }
}

export const defaultStorageService = new StorageService();
