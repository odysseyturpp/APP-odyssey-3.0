import React, { useEffect, useState } from 'react';
import { Briefcase, Edit2, Plus, Search, Users, Wallet } from 'lucide-react';
import { Client } from '../types/domain';
import { defaultClientService } from '../services/clientService';
import { formatCPF } from '../domain/rules';
import { formatDateBR } from '../domain/dates';
import { useToast } from '../components/ui/Feedback';

export const PackagesFuturePage: React.FC = () => (
  <div className="content-band max-w-2xl">
    <div className="flex items-start gap-4">
      <div className="p-3 rounded-xl bg-sky-500/15 border border-sky-400/25 text-sky-400 shrink-0">
        <Briefcase className="w-6 h-6" />
      </div>
      <div>
        <h2 className="font-display text-lg font-semibold text-white">
          Módulo de Pacotes em desenvolvimento futuro
        </h2>
        <p className="mt-2 text-sm text-slate-300 leading-relaxed">
          Esta área será implementada nas próximas etapas da arquitetura Odyssey Tur para gerenciar pacotes rodoviários, aéreos e roteiros personalizados sem duplicar cadastros.
        </p>
        <p className="mt-3 text-xs text-slate-400">
          Nesta etapa, utilize o módulo de Excursões para operar todas as viagens em grupo.
        </p>
      </div>
    </div>
  </div>
);

export const FinanceFuturePage: React.FC<{ onGoToExcursions: () => void }> = ({
  onGoToExcursions,
}) => (
  <div className="content-band max-w-2xl">
    <div className="flex items-start gap-4">
      <div className="p-3 rounded-xl bg-sky-500/15 border border-sky-400/25 text-sky-400 shrink-0">
        <Wallet className="w-6 h-6" />
      </div>
      <div>
        <h2 className="font-display text-lg font-semibold text-white">
          Módulo Financeiro Geral em desenvolvimento futuro
        </h2>
        <p className="mt-2 text-sm text-slate-300 leading-relaxed">
          O financeiro consolidado da agência (contas a pagar, contas a receber gerais e fluxo de caixa) será construído posteriormente sobre a base unificada de custos e recebimentos já estruturada nas excursões.
        </p>
        <button
          type="button"
          onClick={onGoToExcursions}
          className="mt-4 odyssey-btn-primary h-9 px-4 text-xs"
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
      <div className="content-band flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <Users className="w-5 h-5 text-sky-400 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-medium text-white">
              Base mínima centralizada de clientes
            </p>
            <p className="text-xs text-slate-400 mt-0.5">
              Cadastros compartilhados com as reservas de excursões. O módulo completo de CRM e histórico será expandido futuramente.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="odyssey-btn-primary h-9 px-3.5 text-xs shrink-0"
        >
          <Plus className="w-4 h-4" />
          Novo cliente
        </button>
      </div>

      {formOpen && (
        <form onSubmit={handleSave} className="content-band space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-white">
              {editing ? 'Editar cliente' : 'Cadastrar cliente'}
            </h3>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="text-xs text-slate-400 hover:text-white"
            >
              Cancelar
            </button>
          </div>

          {formError && (
            <div className="p-3 rounded-lg bg-red-500/15 border border-red-400/30 text-xs text-red-300">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Nome completo <span className="text-red-400">*</span>
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                className="odyssey-input"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">CPF</label>
              <input
                type="text"
                value={cpf}
                onChange={(e) => setCpf(e.target.value)}
                placeholder="000.000.000-00"
                className="odyssey-input font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Data de nascimento
              </label>
              <input
                type="date"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className="odyssey-input"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Telefone</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="odyssey-input"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">WhatsApp</label>
              <input
                type="text"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                className="odyssey-input"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-300 mb-1">E-mail</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="odyssey-input"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Observações
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="odyssey-input"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="odyssey-btn-outline h-9 px-4 text-xs"
            >
              Cancelar
            </button>
            <button type="submit" className="odyssey-btn-primary h-9 px-4 text-xs">
              Salvar cliente
            </button>
          </div>
        </form>
      )}

      <section className="content-band space-y-4">
        <div className="relative max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome, CPF, telefone ou e-mail..."
            className="odyssey-input pl-10"
          />
        </div>

        {loading ? (
          <div className="py-6 text-sm text-slate-400">Carregando clientes...</div>
        ) : clients.length === 0 ? (
          <div className="empty-state">
            <Users className="w-8 h-8" />
            <h3>Nenhum cliente cadastrado</h3>
            <p>
              Cadastre clientes aqui ou diretamente ao criar reservas dentro de uma excursão.
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="occupancy-table">
                <thead>
                  <tr>
                    <th>Nome completo</th>
                    <th>CPF</th>
                    <th>WhatsApp / Telefone</th>
                    <th>Nascimento</th>
                    <th>E-mail</th>
                    <th className="text-right">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {clients.map((c) => (
                    <tr key={c.id}>
                      <td>{c.fullName}</td>
                      <td className="font-mono text-slate-300">
                        {c.cpf ? formatCPF(c.cpf) : '—'}
                      </td>
                      <td className="text-slate-300">
                        {c.whatsapp || c.phone || '—'}
                      </td>
                      <td className="font-mono text-slate-300">
                        {c.birthDate ? formatDateBR(c.birthDate) : '—'}
                      </td>
                      <td className="text-slate-300">{c.email || '—'}</td>
                      <td className="text-right">
                        <button
                          type="button"
                          onClick={() => openEdit(c)}
                          className="odyssey-btn-outline h-7 px-2.5 text-xs"
                        >
                          <Edit2 className="w-3 h-3 text-sky-400" />
                          Editar
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="occupancy-mobile-list">
              {clients.map((c) => (
                <div key={c.id} className="occupancy-mobile-card">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-semibold text-sm text-white block truncate">
                        {c.fullName}
                      </span>
                      <span className="text-xs text-slate-400 font-mono block mt-0.5">
                        {c.cpf ? formatCPF(c.cpf) : 'CPF não informado'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => openEdit(c)}
                      className="odyssey-btn-outline min-h-10 px-3 text-xs shrink-0"
                    >
                      <Edit2 className="w-3.5 h-3.5 text-sky-400" />
                      Editar
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 pt-1.5 border-t border-white/10">
                    <span>{c.whatsapp || c.phone || 'Sem telefone'}</span>
                    <span className="font-mono text-slate-400">
                      {c.birthDate ? `Nasc. ${formatDateBR(c.birthDate)}` : c.email || '—'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
};
