import { Client } from '../types/domain';
import { RepositoryContainer } from '../repositories/interfaces';
import { defaultRepositories } from '../repositories/localRepositories';
import { generateId } from '../repositories/localStorageDb';
import { findDuplicateClientByCPF, isValidCPF, normalizeCPF } from '../domain/rules';

export class ClientService {
  private repos: RepositoryContainer;

  constructor(repos: RepositoryContainer = defaultRepositories) {
    this.repos = repos;
  }

  async listAll(): Promise<Client[]> {
    const list = await this.repos.clients.getAll();
    return [...list].sort((a, b) => a.fullName.localeCompare(b.fullName, 'pt-BR'));
  }

  async search(query: string): Promise<Client[]> {
    const all = await this.listAll();
    const q = query.trim().toLowerCase();
    if (!q) return all;
    const qDigits = normalizeCPF(query);
    return all.filter((c) => {
      if (c.fullName.toLowerCase().includes(q)) return true;
      if (c.email.toLowerCase().includes(q)) return true;
      if (qDigits && normalizeCPF(c.cpf).includes(qDigits)) return true;
      if (qDigits && normalizeCPF(c.phone).includes(qDigits)) return true;
      if (qDigits && normalizeCPF(c.whatsapp).includes(qDigits)) return true;
      return false;
    });
  }

  async saveClient(
    input: Omit<Client, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): Promise<{ client?: Client; error?: string }> {
    const cleanName = input.fullName.trim();
    if (cleanName.length < 3) {
      return { error: 'Informe o nome completo do cliente.' };
    }

    const cpfDigits = normalizeCPF(input.cpf);
    if (cpfDigits && !isValidCPF(cpfDigits)) {
      return { error: 'O CPF informado é inválido.' };
    }

    const existingList = await this.repos.clients.getAll();
    if (cpfDigits) {
      const duplicate = findDuplicateClientByCPF(existingList, cpfDigits, input.id);
      if (duplicate) {
        return {
          error: `Já existe um cliente cadastrado com este CPF (${duplicate.fullName}). Selecione o cadastro existente para evitar duplicidade.`,
        };
      }
    }

    const existing = input.id
      ? existingList.find((c) => c.id === input.id)
      : undefined;
    const now = new Date().toISOString();

    const saved: Client = {
      ...input,
      id: existing?.id ?? input.id ?? generateId('cli'),
      fullName: cleanName,
      cpf: cpfDigits,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    await this.repos.clients.save(saved);
    return { client: saved };
  }
}

export const defaultClientService = new ClientService();
