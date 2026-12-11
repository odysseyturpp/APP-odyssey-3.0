import React, { useEffect, useState } from 'react';
import { Briefcase, Edit2, Plus, Search, Users, Wallet } from 'lucide-react';
import { Client } from '../types/domain';
import { defaultClientService } from '../services/clientService';
import { formatCPF } from '../domain/rules';
import { formatDateBR } from '../domain/dates';
import { useToast } from '../components/ui/Feedback';

export const PackagesFuturePage: React.FC = () => (
  <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-2xl">
    <div className="flex items-start gap-4">
      <div className="p-3 rounded-lg bg-[#E6F0F8] text-[#0B3B60] shrink-0">
        <Briefcase className="w-6 h-6" />
      </div>
      <div>
        <h2 className="font-display text-lg font-semibold text-slate-900">
          Módulo de Pacotes em desenvolvimento futuro
        </h2>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
          Esta área será implementada nas próximas etapas da arquitetura Odyssey Tur para gerenciar pacotes rodoviários, aéreos e roteiros personalizados sem duplicar cadastros.
        </p>
        <p className="mt-3 text-xs text-slate-500">
          Nesta etapa, utilize o módulo de Excursões para operar todas as viagens em grupo.
        </p>
      </div>
    </div>
  </div>
);

export const FinanceFuturePage: React.FC<{ onGoToExcursions: () => void }> = ({
  onGoToExcursions,
}) => (
  <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-2xl">
    <div className="flex items-start gap-4">
      <div className="p-3 rounded-lg bg-[#E6F0F8] text-[#0B3B60] shrink-0">
        <Wallet className="w-6 h-6" />
      </div>
      <div>
        <h2 className="font-display text-lg font-semibold text-slate-900">
          Módulo Financeiro Geral em desenvolvimento futuro
        </h2>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
          O financeiro consolidado da agência (contas a pagar, contas a receber gerais e fluxo de caixa) será construído posteriormente sobre a base unificada de custos e recebimentos já estruturada nas excursões.
        </p>
        <button
          type="button"
          onClick={onGoToExcursions}
          className="mt-4 px-4 py-2 bg-[#0B3B60] hover:bg-[#082F4F] text-white text-xs font-medium rounded-lg transition-colors"
        >
          Gerenciar pagamentos por excursão
        </button>
      </div>
    </div>
  </div>
);

export const ClientsDirectoryPage: React.FC = () => {
  const { showToast } = useToast();
  const [clients, setClients] = useState<Client[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Client | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  const [fullName, setFullName] = useState('');
  const [cpf, setCpf] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [email, setEmail] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');

  const loadClients = async (query = search) => {
    setLoading(true);
    const list = await defaultClientService.search(query);
    setClients(list);
    setLoading(false);
  };

  useEffect(() => {
    loadClients();
  }, [search]);

  const openNew = () => {
    setEditing(null);
    setFullName('');
    setCpf('');
    setBirthDate('');
    setPhone('');
    setWhatsapp('');
    setEmail('');
    setNotes('');
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = (client: Client) => {
    setEditing(client);
    setFullName(client.fullName);
    setCpf(formatCPF(client.cpf));
    setBirthDate(client.birthDate);
    setPhone(client.phone);
    setWhatsapp(client.whatsapp);
    setEmail(client.email);
    setNotes(client.notes);
    setFormError('');
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const result = await defaultClientService.saveClient({
      id: editing?.id,
      fullName,
      cpf,
      birthDate,
      phone,
      whatsapp,
      email,
      notes,
    });
    if (result.error) {
      setFormError(result.error);
      return;
    }
    showToast(
      'success',
      editing ? 'Cliente atualizado' : 'Cliente cadastrado',
      `${result.client?.fullName} salvo na base centralizada.`
    );
    setFormOpen(false);
    await loadClients();
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <Users className="w-5 h-5 text-[#0B3B60] shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-medium text-slate-900">
              Base mínima centralizada de clientes
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              Cadastros compartilhados com as reservas de excursões. O módulo completo de CRM e histórico será expandido futuramente.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0B3B60] hover:bg-[#082F4F] text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Novo cliente
        </button>
      </div>

      {formOpen && (
        <form
          onSubmit={handleSave}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              {editing ? 'Editar cliente' : 'Cadastrar cliente'}
            </h3>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              Cancelar
            </button>
          </div>

          {formError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nome completo <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">CPF</label>
              <input
                type="text"
                value={cpf}
                onChange={(e) => setCpf(e.target.value)}
                placeholder="000.000.000-00"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Data de nascimento
              </label>
              <input
                type="date"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Telefone</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">WhatsApp</label>
              <input
                type="text"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">E-mail</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Observações
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-[#0B3B60] hover:bg-[#082F4F] rounded-lg"
            >
              Salvar cliente
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200">
          <div className="relative max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nome, CPF, telefone ou e-mail..."
              className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B3B60]/25 focus:border-[#0B3B60]"
            />
          </div>
        </div>

        {loading ? (
          <div className="p-6 text-sm text-slate-500">Carregando clientes...</div>
        ) : clients.length === 0 ? (
          <div className="p-10 text-center">
            <Users className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="mt-2 text-sm font-medium text-slate-800">
              Nenhum cliente cadastrado
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Cadastre clientes aqui ou diretamente ao criar reservas dentro de uma excursão.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Nome completo</th>
                  <th className="py-2.5 px-4">CPF</th>
                  <th className="py-2.5 px-4">WhatsApp / Telefone</th>
                  <th className="py-2.5 px-4">Nascimento</th>
                  <th className="py-2.5 px-4">E-mail</th>
                  <th className="py-2.5 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {clients.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-medium text-slate-900">{c.fullName}</td>
                    <td className="py-2.5 px-4 font-mono text-xs tabular-nums text-slate-600">
                      {c.cpf ? formatCPF(c.cpf) : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600">
                      {c.whatsapp || c.phone || '—'}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs tabular-nums text-slate-600">
                      {c.birthDate ? formatDateBR(c.birthDate) : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600">
                      {c.email || '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => openEdit(c)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#0B3B60] hover:bg-[#E6F0F8] rounded-md"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                        Editar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
