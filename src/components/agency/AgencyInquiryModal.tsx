import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  Check,
  FileSpreadsheet,
  MessageSquarePlus,
  Search,
  X,
} from 'lucide-react';
import {
  AgencyFunnelStage,
  AgencyInquiry,
  AgencyLeadOrigin,
  AgencyProductType,
} from '../../types/domain';
import {
  AGENCY_FUNNEL_STAGES,
  AGENCY_LEAD_ORIGIN_LABELS,
  AGENCY_PRODUCTS,
} from '../../domain/agencyEngine';
import { formatDateBR, todayISO } from '../../domain/dates';
import { formatCPF, normalizeCPF } from '../../domain/rules';
import {
  defaultAgencyService,
  UnifiedClientDirectoryEntry,
} from '../../services/agencyService';
import { useToast } from '../ui/Feedback';

interface AgencyInquiryModalProps {
  open: boolean;
  editingInquiry?: AgencyInquiry | null;
  initialStage?: AgencyFunnelStage;
  prefillClient?: {
    clientId?: string;
    fullName: string;
    phone?: string;
    email?: string;
    cpf?: string;
  } | null;
  onClose: () => void;
  onSaved: (inquiry: AgencyInquiry) => void;
  onCreateQuoteFromInquiry?: (inquiry: AgencyInquiry) => void;
}

export const AgencyInquiryModal: React.FC<AgencyInquiryModalProps> = ({
  open,
  editingInquiry,
  initialStage = 'novo_contato',
  prefillClient,
  onClose,
  onSaved,
  onCreateQuoteFromInquiry,
}) => {
  const { showToast } = useToast();

  const [clients, setClients] = useState<UnifiedClientDirectoryEntry[]>([]);
  const [knownDestinations, setKnownDestinations] = useState<string[]>([]);
  const [knownAssignees, setKnownAssignees] = useState<string[]>([]);

  const [clientSearch, setClientSearch] = useState('');
  const [clientId, setClientId] = useState<string | undefined>(undefined);
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [clientCpf, setClientCpf] = useState('');

  const [contactDate, setContactDate] = useState(todayISO());
  const [channel, setChannel] = useState<AgencyLeadOrigin>('whatsapp');
  const [productType, setProductType] = useState<AgencyProductType>('pacote');
  const [destination, setDestination] = useState('');
  const [desiredTravelDate, setDesiredTravelDate] = useState('');
  const [travelersCount, setTravelersCount] = useState(1);
  const [assignedTo, setAssignedTo] = useState('');
  const [stage, setStage] = useState<AgencyFunnelStage>(initialStage);
  const [lossReason, setLossReason] = useState('');
  const [lossNotes, setLossNotes] = useState('');
  const [description, setDescription] = useState('');

  // Follow-up opcional
  const [scheduleFollowUp, setScheduleFollowUp] = useState(false);
  const [followUpDate, setFollowUpDate] = useState('');
  const [followUpTime, setFollowUpTime] = useState('');
  const [followUpReason, setFollowUpReason] = useState('');
  const [followUpNotes, setFollowUpNotes] = useState('');

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    Promise.all([
      defaultAgencyService.listUnifiedClients(),
      defaultAgencyService.listKnownDestinations(),
      defaultAgencyService.listKnownAssignees(),
    ]).then(([cList, dList, aList]) => {
      setClients(cList);
      setKnownDestinations(dList);
      setKnownAssignees(aList);
    });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setSaving(false);
    setClientSearch('');

    if (editingInquiry) {
      setClientId(editingInquiry.clientId);
      setClientName(editingInquiry.clientName);
      setClientPhone(editingInquiry.clientPhone);
      setClientEmail(editingInquiry.clientEmail || '');
      setClientCpf(editingInquiry.clientCpf || '');
      setContactDate(editingInquiry.contactDate);
      setChannel(editingInquiry.channel);
      setProductType(editingInquiry.productType);
      setDestination(editingInquiry.destination);
      setDesiredTravelDate(editingInquiry.desiredTravelDate);
      setTravelersCount(editingInquiry.travelersCount || 1);
      setAssignedTo(editingInquiry.assignedTo);
      setStage(editingInquiry.stage);
      setLossReason(editingInquiry.lossReason || '');
      setLossNotes(editingInquiry.lossNotes || '');
      setDescription(editingInquiry.description);

      const pendingFup =
        editingInquiry.nextFollowUp && editingInquiry.nextFollowUp.status === 'pendente'
          ? editingInquiry.nextFollowUp
          : null;
      setScheduleFollowUp(Boolean(pendingFup));
      setFollowUpDate(pendingFup?.date || '');
      setFollowUpTime(pendingFup?.time || '');
      setFollowUpReason(pendingFup?.reason || '');
      setFollowUpNotes(pendingFup?.notes || '');
    } else {
      setClientId(prefillClient?.clientId);
      setClientName(prefillClient?.fullName || '');
      setClientPhone(prefillClient?.phone || '');
      setClientEmail(prefillClient?.email || '');
      setClientCpf(prefillClient?.cpf || '');
      setContactDate(todayISO());
      setChannel('whatsapp');
      setProductType('pacote');
      setDestination('');
      setDesiredTravelDate('');
      setTravelersCount(1);
      setAssignedTo('');
      setStage(initialStage);
      setLossReason('');
      setLossNotes('');
      setDescription('');
      setScheduleFollowUp(false);
      setFollowUpDate('');
      setFollowUpTime('');
      setFollowUpReason('');
      setFollowUpNotes('');
    }
  }, [open, editingInquiry, initialStage, prefillClient]);

  const matchingClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    const qDigits = normalizeCPF(clientSearch);
    if (!q) return clients.slice(0, 4);
    return clients
      .filter((c) => {
        if (c.fullName.toLowerCase().includes(q)) return true;
        if (c.email.toLowerCase().includes(q)) return true;
        if (qDigits && c.cpf.includes(qDigits)) return true;
        if (qDigits && normalizeCPF(c.whatsapp).includes(qDigits)) return true;
        return false;
      })
      .slice(0, 6);
  }, [clients, clientSearch]);

  if (!open) return null;

  const handleSelectClient = (entry: UnifiedClientDirectoryEntry) => {
    setClientId(entry.clientId);
    setClientName(entry.fullName);
    setClientPhone(entry.whatsapp || entry.phone || '');
    setClientEmail(entry.email || '');
    setClientCpf(entry.cpf || '');
    if (!assignedTo && entry.assignedTo) setAssignedTo(entry.assignedTo);
    setClientSearch('');
  };

  const handleSubmit = async (e: React.FormEvent, goToQuote = false) => {
    e.preventDefault();
    setSaving(true);
    setErrors({});

    const res = await defaultAgencyService.saveInquiry({
      id: editingInquiry?.id,
      clientId,
      clientName,
      clientPhone,
      clientEmail,
      clientCpf,
      contactDate,
      channel,
      productType,
      destination,
      desiredTravelDate,
      travelersCount,
      assignedTo,
      description,
      stage,
      lossReason: stage === 'perdida' ? lossReason : undefined,
      lossNotes: stage === 'perdida' ? lossNotes : undefined,
      nextFollowUp:
        scheduleFollowUp && followUpDate
          ? {
              date: followUpDate,
              time: followUpTime,
              reason: followUpReason,
              assignedTo,
              notes: followUpNotes,
            }
          : undefined,
    });

    setSaving(false);

    if (res.errors) {
      setErrors(res.errors);
      return;
    }

    if (res.inquiry) {
      showToast(
        'success',
        editingInquiry ? 'Atendimento atualizado' : 'Atendimento registrado no funil',
        `${res.inquiry.code} · ${res.inquiry.clientName}`
      );
      onSaved(res.inquiry);
      if (goToQuote && onCreateQuoteFromInquiry) {
        onCreateQuoteFromInquiry(res.inquiry);
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={editingInquiry ? 'Editar atendimento' : 'Novo atendimento / oportunidade'}
    >
      <form
        onSubmit={(e) => handleSubmit(e, false)}
        className="glass-modal rounded-t-2xl sm:rounded-2xl max-w-3xl w-full max-h-[94dvh] sm:max-h-[90dvh] flex flex-col overflow-hidden"
      >
        <div className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-4 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-400 shrink-0">
              <MessageSquarePlus className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-semibold text-white truncate">
                {editingInquiry
                  ? `Atendimento ${editingInquiry.code} — ${editingInquiry.clientName}`
                  : initialStage === 'levantamento' || initialStage === 'em_cotacao'
                    ? 'Nova oportunidade comercial'
                    : 'Novo atendimento rápido (CRM)'}
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                Registre rapidamente mesmo com informações parciais; agende retorno ou gere a cotação em 1 clique.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-white/10 transition-colors"
            aria-label="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5 space-y-4">
          {errors.general && (
            <div className="rounded-lg bg-red-500/15 border border-red-400/30 text-red-200 text-xs px-3 py-2">
              {errors.general}
            </div>
          )}

          <fieldset className="fieldset-card space-y-3">
            <legend>1. Cliente</legend>

            {!editingInquiry && clients.length > 0 && (
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={clientSearch}
                    onChange={(e) => setClientSearch(e.target.value)}
                    placeholder="Buscar cliente já cadastrado (CRM ou Excursões)..."
                    className="odyssey-input pl-9 text-xs"
                  />
                </div>
                {(clientSearch.trim() || !clientName) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-28 overflow-y-auto">
                    {matchingClients.map((entry) => {
                      const selected = clientId && entry.clientId === clientId;
                      return (
                        <button
                          key={entry.key}
                          type="button"
                          onClick={() => handleSelectClient(entry)}
                          className={`text-left px-2.5 py-1.5 rounded-lg border text-xs transition-colors flex items-center justify-between gap-2 ${
                            selected
                              ? 'bg-sky-500/20 border-sky-400/40 text-white'
                              : 'bg-white/[0.03] border-white/10 text-slate-200 hover:bg-white/[0.07]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-medium truncate">{entry.fullName}</div>
                            <div className="text-[10.5px] text-slate-400 font-mono truncate">
                              {entry.whatsapp || (entry.cpf ? formatCPF(entry.cpf) : 'Sem contato')}
                            </div>
                          </div>
                          {selected && <Check className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Nome do cliente
                </label>
                <input
                  type="text"
                  value={clientName}
                  onChange={(e) => {
                    setClientName(e.target.value);
                    if (clientId) setClientId(undefined);
                  }}
                  placeholder="Nome ou apelido"
                  className="odyssey-input text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  WhatsApp / Telefone
                </label>
                <input
                  type="text"
                  value={clientPhone}
                  onChange={(e) => setClientPhone(e.target.value)}
                  placeholder="(18) 99999-0000"
                  className="odyssey-input text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  CPF (opcional)
                </label>
                <input
                  type="text"
                  value={clientCpf}
                  onChange={(e) => setClientCpf(e.target.value)}
                  placeholder="000.000.000-00"
                  className="odyssey-input text-xs font-mono"
                />
                {errors.clientCpf && (
                  <p className="text-[11px] text-red-400 mt-1">{errors.clientCpf}</p>
                )}
              </div>
            </div>
          </fieldset>

          <fieldset className="fieldset-card space-y-3">
            <legend>2. Interesse e etapa no funil</legend>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Produto de interesse
                </label>
                <select
                  value={productType}
                  onChange={(e) => setProductType(e.target.value as AgencyProductType)}
                  className="odyssey-select text-xs"
                >
                  {AGENCY_PRODUCTS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Canal de origem
                </label>
                <select
                  value={channel}
                  onChange={(e) => setChannel(e.target.value as AgencyLeadOrigin)}
                  className="odyssey-select text-xs"
                >
                  {Object.entries(AGENCY_LEAD_ORIGIN_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Etapa do funil
                </label>
                <select
                  value={stage}
                  onChange={(e) => setStage(e.target.value as AgencyFunnelStage)}
                  className="odyssey-select text-xs"
                >
                  {AGENCY_FUNNEL_STAGES.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {stage === 'perdida' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-red-400/25 bg-red-500/[0.06] p-3">
                <div>
                  <label className="block text-[11px] font-medium text-red-200 mb-1">
                    Motivo da perda <span className="text-red-400">*</span>
                  </label>
                  <input
                    type="text"
                    value={lossReason}
                    onChange={(e) => setLossReason(e.target.value)}
                    placeholder="Ex: Preço acima do orçamento, fechou com concorrente..."
                    className="odyssey-input text-xs"
                  />
                  {errors.lossReason && (
                    <p className="text-[11px] text-red-400 mt-1">{errors.lossReason}</p>
                  )}
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    Detalhes da perda (opcional)
                  </label>
                  <input
                    type="text"
                    value={lossNotes}
                    onChange={(e) => setLossNotes(e.target.value)}
                    placeholder="Observações para recontato futuro"
                    className="odyssey-input text-xs"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Destino / Serviço procurado
                </label>
                <input
                  type="text"
                  list="inquiry-known-destinations"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  placeholder="Ex: Maceió, Disney, Cruzeiro..."
                  className="odyssey-input text-xs"
                />
                <datalist id="inquiry-known-destinations">
                  {knownDestinations.map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Data pretendida
                </label>
                <input
                  type="date"
                  value={desiredTravelDate}
                  onChange={(e) => setDesiredTravelDate(e.target.value)}
                  className="odyssey-input text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Pessoas
                </label>
                <input
                  type="number"
                  min={1}
                  value={travelersCount}
                  onChange={(e) =>
                    setTravelersCount(Math.max(1, Number(e.target.value) || 1))
                  }
                  className="odyssey-input text-xs font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Data do contato
                </label>
                <input
                  type="date"
                  value={contactDate}
                  onChange={(e) => setContactDate(e.target.value)}
                  className="odyssey-input text-xs font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Responsável pelo atendimento
                </label>
                <input
                  type="text"
                  list="inquiry-known-assignees"
                  value={assignedTo}
                  onChange={(e) => setAssignedTo(e.target.value)}
                  placeholder="Nome do consultor / atendente"
                  className="odyssey-input text-xs"
                />
                <datalist id="inquiry-known-assignees">
                  {knownAssignees.map((a) => (
                    <option key={a} value={a} />
                  ))}
                </datalist>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                Descrição rápida da necessidade
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ex: Família com 2 adultos e 1 criança procurando resort all inclusive para julho..."
                className="odyssey-textarea text-xs"
              />
            </div>
          </fieldset>

          <fieldset className="fieldset-card space-y-3">
            <legend>3. Follow-up / Próximo retorno (opcional)</legend>
            <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={scheduleFollowUp}
                onChange={(e) => {
                  setScheduleFollowUp(e.target.checked);
                  if (e.target.checked && !followUpDate) {
                    setFollowUpDate(todayISO());
                  }
                }}
              />
              <CalendarClock className="w-3.5 h-3.5 text-sky-400" />
              Agendar próximo retorno para não esquecer este cliente
            </label>

            {scheduleFollowUp && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <div>
                  <label className="block text-[11px] text-slate-300 mb-1">
                    Data do retorno <span className="text-red-400">*</span>
                  </label>
                  <input
                    type="date"
                    value={followUpDate}
                    onChange={(e) => setFollowUpDate(e.target.value)}
                    className="odyssey-input text-xs font-mono"
                  />
                  {errors.followUpDate && (
                    <p className="text-[11px] text-red-400 mt-1">{errors.followUpDate}</p>
                  )}
                </div>
                <div>
                  <label className="block text-[11px] text-slate-300 mb-1">
                    Horário (opcional)
                  </label>
                  <input
                    type="time"
                    value={followUpTime}
                    onChange={(e) => setFollowUpTime(e.target.value)}
                    className="odyssey-input text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-300 mb-1">
                    Motivo do retorno <span className="text-red-400">*</span>
                  </label>
                  <input
                    type="text"
                    value={followUpReason}
                    onChange={(e) => setFollowUpReason(e.target.value)}
                    placeholder="Enviar cotação / Cobrar retorno"
                    className="odyssey-input text-xs"
                  />
                  {errors.followUpReason && (
                    <p className="text-[11px] text-red-400 mt-1">{errors.followUpReason}</p>
                  )}
                </div>
                <div className="sm:col-span-3">
                  <input
                    type="text"
                    value={followUpNotes}
                    onChange={(e) => setFollowUpNotes(e.target.value)}
                    placeholder="Observação do follow-up (opcional)"
                    className="odyssey-input text-xs"
                  />
                </div>
              </div>
            )}
          </fieldset>

          {editingInquiry && editingInquiry.history.length > 0 && (
            <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3 space-y-2 max-h-40 overflow-y-auto">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Histórico cronológico ({editingInquiry.history.length})
              </div>
              {editingInquiry.history.map((h) => (
                <div
                  key={h.id}
                  className="flex items-start justify-between gap-2 text-[11px] border-b border-white/[0.05] pb-1 last:border-b-0"
                >
                  <div className="min-w-0">
                    <span className="text-slate-200 font-medium">{h.title}</span>
                    {h.details && <span className="text-slate-400"> · {h.details}</span>}
                  </div>
                  <span className="font-mono text-slate-400 shrink-0">
                    {formatDateBR(h.timestamp.slice(0, 10))}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 px-4 py-3.5 sm:px-6 border-t border-white/10 bg-slate-950/60 shrink-0 pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))] sm:pb-3.5">
          {onCreateQuoteFromInquiry ? (
            <button
              type="button"
              disabled={saving}
              onClick={(e) => handleSubmit(e, true)}
              className="odyssey-btn-outline w-full sm:w-auto h-10 sm:h-9 px-3.5 text-xs"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-sky-400" />
              Salvar e criar cotação
            </button>
          ) : (
            <span />
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="odyssey-btn-outline w-full sm:w-auto h-10 sm:h-9 px-4 text-xs"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="odyssey-btn-primary w-full sm:w-auto h-10 sm:h-9 px-5 text-xs"
            >
              {saving
                ? 'Salvando...'
                : editingInquiry
                  ? 'Salvar alterações'
                  : 'Salvar atendimento'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
