import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bus,
  Check,
  Edit3,
  FileSpreadsheet,
  MessageSquarePlus,
  Plane,
  Plus,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  AgencyInquiry,
  AgencyLeadOrigin,
  AgencyProductType,
  AgencyQuote,
} from '../../types/domain';
import {
  AGENCY_LEAD_ORIGIN_LABELS,
  AGENCY_PRODUCT_MAP,
  AGENCY_PRODUCTS,
} from '../../domain/agencyEngine';
import { formatDateBR, todayISO } from '../../domain/dates';
import { formatBRL } from '../../domain/money';
import { formatCPF } from '../../domain/rules';
import {
  ClientDuplicateCandidate,
  ClientHistorySnapshot,
  defaultAgencyService,
  UnifiedClientDirectoryEntry,
} from '../../services/agencyService';
import {
  AgencyFunnelStageLabel,
  AgencyOperationStatusLabel,
  AgencyQuoteStatusLabel,
  useToast,
} from '../ui/Feedback';
import { DeleteClientModal } from './DeleteClientModal';

interface AgencyClientModalProps {
  open: boolean;
  mode: 'create' | 'edit' | 'profile';
  initialClientEntry?: UnifiedClientDirectoryEntry | null;
  initialTarget?: {
    clientId?: string;
    fullName?: string;
    cpf?: string;
    whatsapp?: string;
    email?: string;
  } | null;
  onClose: () => void;
  onSaved?: () => void;
  onSelectOperation?: (operationId: string) => void;
  onCreateInquiryForClient?: (client: {
    clientId?: string;
    fullName: string;
    phone?: string;
    email?: string;
    cpf?: string;
  }) => void;
  onCreateQuoteForClient?: (client: {
    clientId?: string;
    fullName: string;
    phone?: string;
    cpf?: string;
  }) => void;
  onEditQuote?: (quote: AgencyQuote) => void;
  onEditInquiry?: (inquiry: AgencyInquiry) => void;
}

export const AgencyClientModal: React.FC<AgencyClientModalProps> = ({
  open,
  mode: initialMode,
  initialClientEntry,
  initialTarget,
  onClose,
  onSaved,
  onSelectOperation,
  onCreateInquiryForClient,
  onCreateQuoteForClient,
  onEditQuote,
  onEditInquiry,
}) => {
  const { showToast } = useToast();

  const [mode, setMode] = useState<'create' | 'edit' | 'profile'>(initialMode);
  const [snapshot, setSnapshot] = useState<ClientHistorySnapshot | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);

  // Form fields
  const [editingClientId, setEditingClientId] = useState<string | undefined>(undefined);
  const [fullName, setFullName] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [phone, setPhone] = useState('');
  const [cpf, setCpf] = useState('');
  const [email, setEmail] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [city, setCity] = useState('');
  const [stateUf, setStateUf] = useState('');
  const [origin, setOrigin] = useState<AgencyLeadOrigin>('whatsapp');
  const [assignedTo, setAssignedTo] = useState('');
  const [firstContactDate, setFirstContactDate] = useState(todayISO());
  const [interestedDestinations, setInterestedDestinations] = useState('');
  const [interestedProducts, setInterestedProducts] = useState<AgencyProductType[]>([]);
  const [travelPreferences, setTravelPreferences] = useState('');
  const [commercialNotes, setCommercialNotes] = useState('');
  const [notes, setNotes] = useState('');
  const [showExtendedFields, setShowExtendedFields] = useState(false);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [duplicateCandidates, setDuplicateCandidates] = useState<
    ClientDuplicateCandidate[]
  >([]);
  const [saving, setSaving] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);

  const populateFormFromSnapshot = (snap: ClientHistorySnapshot) => {
    setEditingClientId(snap.client?.id);
    setFullName(snap.profile.fullName);
    setWhatsapp(snap.profile.whatsapp);
    setPhone(snap.profile.phone);
    setCpf(snap.profile.cpf);
    setEmail(snap.profile.email);
    setBirthDate(snap.profile.birthDate);
    setCity(snap.profile.city);
    setStateUf(snap.profile.state);
    setOrigin(snap.profile.origin || 'whatsapp');
    setAssignedTo(snap.profile.assignedTo);
    setFirstContactDate(snap.profile.firstContactDate || todayISO());
    setInterestedDestinations(snap.profile.interestedDestinations);
    setInterestedProducts(snap.profile.interestedProducts || []);
    setTravelPreferences(snap.profile.travelPreferences);
    setCommercialNotes(snap.profile.commercialNotes);
    setNotes(snap.profile.notes);
    setShowExtendedFields(true);
  };

  const loadProfile = async (target: {
    clientId?: string;
    fullName?: string;
    cpf?: string;
    whatsapp?: string;
    email?: string;
  }) => {
    setLoadingProfile(true);
    try {
      const snap = await defaultAgencyService.getClientHistory(target);
      setSnapshot(snap);
      return snap;
    } finally {
      setLoadingProfile(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setDuplicateCandidates([]);
    setSaving(false);
    setDeleteModalOpen(false);
    setMode(initialMode);

    if (initialMode === 'create') {
      setSnapshot(null);
      setEditingClientId(undefined);
      setFullName('');
      setWhatsapp('');
      setPhone('');
      setCpf('');
      setEmail('');
      setBirthDate('');
      setCity('');
      setStateUf('');
      setOrigin('whatsapp');
      setAssignedTo('');
      setFirstContactDate(todayISO());
      setInterestedDestinations('');
      setInterestedProducts([]);
      setTravelPreferences('');
      setCommercialNotes('');
      setNotes('');
      setShowExtendedFields(false);
    } else if (initialClientEntry) {
      loadProfile({
        clientId: initialClientEntry.clientId,
        fullName: initialClientEntry.fullName,
        cpf: initialClientEntry.cpf,
        whatsapp: initialClientEntry.whatsapp,
        email: initialClientEntry.email,
      }).then((snap) => {
        if (initialMode === 'edit' && snap) {
          populateFormFromSnapshot(snap);
        }
      });
    } else if (initialTarget) {
      loadProfile(initialTarget).then((snap) => {
        if (initialMode === 'edit' && snap) {
          populateFormFromSnapshot(snap);
        }
      });
    }
  }, [open, initialMode, initialClientEntry, initialTarget]);

  if (!open) return null;

  const toggleProductInterest = (prod: AgencyProductType) => {
    setInterestedProducts((prev) =>
      prev.includes(prod) ? prev.filter((p) => p !== prod) : [...prev, prod]
    );
  };

  const handleSave = async (e: React.FormEvent, allowDuplicate = false) => {
    e.preventDefault();
    setSaving(true);
    setErrors({});

    const res = await defaultAgencyService.saveCrmClient(
      {
        id: editingClientId,
        fullName,
        whatsapp,
        phone,
        cpf,
        email,
        birthDate,
        city,
        state: stateUf,
        origin,
        assignedTo,
        firstContactDate,
        interestedDestinations,
        interestedProducts,
        travelPreferences,
        commercialNotes,
        notes,
      },
      { allowDuplicate }
    );

    setSaving(false);

    if (res.errors) {
      setErrors(res.errors);
      if (res.duplicateCandidates) {
        setDuplicateCandidates(res.duplicateCandidates);
      }
      return;
    }

    if (res.duplicateCandidates && res.duplicateCandidates.length > 0 && !allowDuplicate) {
      setDuplicateCandidates(res.duplicateCandidates);
      return;
    }

    if (res.client) {
      showToast(
        'success',
        editingClientId ? 'Cadastro do cliente atualizado' : 'Cliente cadastrado no CRM',
        res.client.fullName
      );
      onSaved?.();
      const updatedSnap = await loadProfile({
        clientId: res.client.id,
        fullName: res.client.fullName,
        cpf: res.client.cpf,
        whatsapp: res.client.whatsapp,
        email: res.client.email,
      });
      if (updatedSnap) {
        setMode('profile');
      }
    }
  };

  const handleUseExistingCandidate = async (cand: ClientDuplicateCandidate) => {
    setDuplicateCandidates([]);
    setErrors({});
    if (cand.source === 'central' && cand.clientId) {
      const snap = await loadProfile({
        clientId: cand.clientId,
        fullName: cand.fullName,
        cpf: cand.cpf,
        whatsapp: cand.whatsapp,
        email: cand.email,
      });
      if (snap) {
        showToast('info', 'Cadastro existente selecionado', cand.fullName);
        setMode('profile');
      }
    } else {
      // Passageiro direto de excursão -> promove para cliente central reutilizando os dados sem duplicar
      const promoted = await defaultAgencyService.ensureCentralClient({
        fullName: cand.fullName,
        cpf: cand.cpf,
        whatsapp: cand.whatsapp,
        email: cand.email,
      });
      if (promoted.client) {
        onSaved?.();
        await loadProfile({
          clientId: promoted.client.id,
          fullName: promoted.client.fullName,
          cpf: promoted.client.cpf,
          whatsapp: promoted.client.whatsapp,
        });
        showToast(
          'success',
          'Cliente das Excursões vinculado ao CRM',
          promoted.client.fullName
        );
        setMode('profile');
      }
    }
  };

  const handlePromoteCurrentExcursionProfile = async () => {
    if (!snapshot || snapshot.client) return;
    const res = await defaultAgencyService.ensureCentralClient({
      fullName: snapshot.profile.fullName,
      cpf: snapshot.profile.cpf,
      whatsapp: snapshot.profile.whatsapp,
      phone: snapshot.profile.phone,
      email: snapshot.profile.email,
      origin: 'presencial',
    });
    if (res.error) {
      showToast('error', 'Não foi possível vincular', res.error);
      return;
    }
    if (res.client) {
      showToast('success', 'Cliente salvo no CRM central', res.client.fullName);
      onSaved?.();
      await loadProfile({
        clientId: res.client.id,
        fullName: res.client.fullName,
        cpf: res.client.cpf,
        whatsapp: res.client.whatsapp,
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="CRM de clientes — Odyssey Agência"
    >
      <div className="glass-modal rounded-t-2xl sm:rounded-2xl max-w-4xl w-full max-h-[94dvh] sm:max-h-[90dvh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-4 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {mode === 'edit' && snapshot && (
              <button
                type="button"
                onClick={() => setMode('profile')}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
                title="Voltar ao perfil"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-400 shrink-0">
              <Users className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-semibold text-white truncate">
                {mode === 'create'
                  ? 'Novo cliente (Cadastro rápido CRM)'
                  : mode === 'edit'
                    ? `Editar cliente — ${fullName || snapshot?.profile.fullName || ''}`
                    : `Perfil do cliente — ${snapshot?.profile.fullName || 'Carregando...'}`}
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                {mode === 'profile'
                  ? 'Histórico unificado de atendimentos, cotações, vendas e participações em excursões.'
                  : 'Informe apenas nome e WhatsApp/telefone para salvar rápido ou preencha os dados comerciais.'}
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

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5 space-y-5">
          {loadingProfile ? (
            <div className="py-12 text-center text-xs text-slate-400">
              Carregando ficha do cliente...
            </div>
          ) : mode === 'profile' && snapshot ? (
            <div className="space-y-5">
              {/* Cabeçalho do Perfil */}
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-display text-lg font-semibold text-white">
                        {snapshot.profile.fullName}
                      </h3>
                      {snapshot.client ? (
                        <span className="status-badge status-confirmed">
                          <span className="dot" />
                          CRM Central
                        </span>
                      ) : (
                        <span className="status-badge status-scheduled">
                          <span className="dot" />
                          Origem: Excursão (leitura)
                        </span>
                      )}
                      {snapshot.profile.origin && (
                        <span className="status-badge status-neutral">
                          Origem: {AGENCY_LEAD_ORIGIN_LABELS[snapshot.profile.origin]}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-300 font-mono">
                      {snapshot.profile.whatsapp || snapshot.profile.phone || 'Sem telefone'}
                      {snapshot.profile.cpf ? ` · CPF ${formatCPF(snapshot.profile.cpf)}` : ''}
                      {snapshot.profile.email ? ` · ${snapshot.profile.email}` : ''}
                    </p>
                    {(snapshot.profile.city || snapshot.profile.assignedTo) && (
                      <p className="text-[11px] text-slate-400">
                        {snapshot.profile.city
                          ? `${snapshot.profile.city}${snapshot.profile.state ? `/${snapshot.profile.state}` : ''}`
                          : ''}
                        {snapshot.profile.city && snapshot.profile.assignedTo ? ' · ' : ''}
                        {snapshot.profile.assignedTo
                          ? `Responsável: ${snapshot.profile.assignedTo}`
                          : ''}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {!snapshot.client && (
                      <button
                        type="button"
                        onClick={handlePromoteCurrentExcursionProfile}
                        className="odyssey-btn-outline h-9 px-3 text-xs"
                      >
                        <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
                        Vincular ao CRM
                      </button>
                    )}
                    {snapshot.client && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            populateFormFromSnapshot(snapshot);
                            setMode('edit');
                          }}
                          className="odyssey-btn-outline h-9 px-3 text-xs"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-sky-400" />
                          Editar dados
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteModalOpen(true)}
                          className="odyssey-btn-outline h-9 px-3 text-xs text-red-300 border-red-400/25 hover:bg-red-500/15"
                        >
                          <Trash2 className="w-3.5 h-3.5 text-red-400" />
                          Excluir cliente
                        </button>
                      </>
                    )}
                    {onCreateInquiryForClient && (
                      <button
                        type="button"
                        onClick={() => {
                          onCreateInquiryForClient({
                            clientId: snapshot.client?.id,
                            fullName: snapshot.profile.fullName,
                            phone: snapshot.profile.whatsapp || snapshot.profile.phone,
                            email: snapshot.profile.email,
                            cpf: snapshot.profile.cpf,
                          });
                          onClose();
                        }}
                        className="odyssey-btn-primary h-9 px-3.5 text-xs"
                      >
                        <MessageSquarePlus className="w-3.5 h-3.5" />
                        + Novo atendimento
                      </button>
                    )}
                    {onCreateQuoteForClient && (
                      <button
                        type="button"
                        onClick={() => {
                          onCreateQuoteForClient({
                            clientId: snapshot.client?.id,
                            fullName: snapshot.profile.fullName,
                            phone: snapshot.profile.whatsapp || snapshot.profile.phone,
                            cpf: snapshot.profile.cpf,
                          });
                          onClose();
                        }}
                        className="odyssey-btn-outline h-9 px-3 text-xs"
                      >
                        <Plus className="w-3.5 h-3.5 text-sky-400" />
                        + Nova cotação
                      </button>
                    )}
                  </div>
                </div>

                {/* Preferências e observações comerciais */}
                {(snapshot.profile.interestedDestinations ||
                  snapshot.profile.travelPreferences ||
                  snapshot.profile.interestedProducts.length > 0 ||
                  snapshot.profile.commercialNotes ||
                  snapshot.profile.notes) && (
                  <div className="pt-3 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    {snapshot.profile.interestedDestinations && (
                      <div>
                        <span className="text-[11px] text-slate-400 block">
                          Destinos de interesse
                        </span>
                        <span className="text-slate-100">
                          {snapshot.profile.interestedDestinations}
                        </span>
                      </div>
                    )}
                    {snapshot.profile.interestedProducts.length > 0 && (
                      <div>
                        <span className="text-[11px] text-slate-400 block">
                          Produtos de interesse
                        </span>
                        <span className="text-slate-100">
                          {snapshot.profile.interestedProducts
                            .map((p) => AGENCY_PRODUCT_MAP[p]?.shortLabel || p)
                            .join(', ')}
                        </span>
                      </div>
                    )}
                    {snapshot.profile.travelPreferences && (
                      <div className="sm:col-span-2">
                        <span className="text-[11px] text-slate-400 block">
                          Preferências de viagem
                        </span>
                        <span className="text-slate-200">
                          {snapshot.profile.travelPreferences}
                        </span>
                      </div>
                    )}
                    {(snapshot.profile.commercialNotes || snapshot.profile.notes) && (
                      <div className="sm:col-span-2">
                        <span className="text-[11px] text-slate-400 block">
                          Observações comerciais / relacionamento
                        </span>
                        <span className="text-slate-200">
                          {snapshot.profile.commercialNotes || snapshot.profile.notes}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* Resumo financeiro do cliente na Agência */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3 border-t border-white/10">
                  <div className="rounded-lg bg-white/[0.03] border border-white/10 p-2.5">
                    <span className="text-[10.5px] text-slate-400 block">
                      Total vendido (Agência)
                    </span>
                    <span className="font-mono text-sm font-semibold text-white tabular-nums">
                      {formatBRL(snapshot.totals.totalSoldCents)}
                    </span>
                  </div>
                  <div className="rounded-lg bg-white/[0.03] border border-white/10 p-2.5">
                    <span className="text-[10.5px] text-slate-400 block">
                      Total recebido
                    </span>
                    <span className="font-mono text-sm font-semibold text-emerald-400 tabular-nums">
                      {formatBRL(snapshot.totals.totalReceivedCents)}
                    </span>
                  </div>
                  <div className="rounded-lg bg-white/[0.03] border border-white/10 p-2.5">
                    <span className="text-[10.5px] text-slate-400 block">
                      Saldo pendente
                    </span>
                    <span className="font-mono text-sm font-semibold text-amber-300 tabular-nums">
                      {formatBRL(snapshot.totals.totalPendingCents)}
                    </span>
                  </div>
                  <div className="rounded-lg bg-white/[0.03] border border-white/10 p-2.5">
                    <span className="text-[10.5px] text-slate-400 block">
                      Em aberto
                    </span>
                    <span className="font-mono text-sm font-semibold text-sky-300 tabular-nums">
                      {snapshot.totals.openInquiriesCount} atend. ·{' '}
                      {snapshot.totals.activeQuotesCount} cot.
                    </span>
                  </div>
                </div>
              </div>

              {/* Atendimentos & Oportunidades */}
              <div className="space-y-2">
                <h4 className="font-display text-xs uppercase tracking-wider text-sky-300 font-semibold flex items-center gap-1.5">
                  <MessageSquarePlus className="w-3.5 h-3.5" />
                  Atendimentos e oportunidades ({snapshot.inquiries.length})
                </h4>
                {snapshot.inquiries.length === 0 ? (
                  <p className="text-xs text-slate-400 rounded-lg border border-white/10 bg-white/[0.02] p-3">
                    Nenhum atendimento registrado para este cliente.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {snapshot.inquiries.map((inq) => (
                      <div
                        key={inq.id}
                        className="rounded-xl border border-white/10 bg-white/[0.03] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-[11px] text-sky-300 font-semibold">
                              {inq.code}
                            </span>
                            <span className="text-xs font-medium text-white truncate">
                              {inq.description || inq.destination || AGENCY_PRODUCT_MAP[inq.productType].label}
                            </span>
                            <AgencyFunnelStageLabel stage={inq.stage} />
                          </div>
                          <p className="text-[11px] text-slate-400">
                            {AGENCY_LEAD_ORIGIN_LABELS[inq.channel]}
                            {inq.destination ? ` · ${inq.destination}` : ''}
                            {inq.contactDate ? ` · Contato ${formatDateBR(inq.contactDate)}` : ''}
                            {inq.nextFollowUp && inq.nextFollowUp.status === 'pendente'
                              ? ` · Retorno ${formatDateBR(inq.nextFollowUp.date)}`
                              : ''}
                          </p>
                        </div>
                        {onEditInquiry && (
                          <button
                            type="button"
                            onClick={() => {
                              onEditInquiry(inq);
                              onClose();
                            }}
                            className="odyssey-btn-outline h-8 px-2.5 text-[11px] shrink-0"
                          >
                            Abrir atendimento
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Cotações */}
              <div className="space-y-2">
                <h4 className="font-display text-xs uppercase tracking-wider text-sky-300 font-semibold flex items-center gap-1.5">
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Cotações e propostas ({snapshot.quotes.length})
                </h4>
                {snapshot.quotes.length === 0 ? (
                  <p className="text-xs text-slate-400 rounded-lg border border-white/10 bg-white/[0.02] p-3">
                    Nenhuma cotação criada para este cliente.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {snapshot.quotes.map((q) => (
                      <div
                        key={q.id}
                        className="rounded-xl border border-white/10 bg-white/[0.03] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-[11px] text-sky-300 font-semibold">
                              {q.code}
                            </span>
                            <span className="text-xs font-medium text-white truncate">
                              {q.description || q.destination || AGENCY_PRODUCT_MAP[q.productType].label}
                            </span>
                            <AgencyQuoteStatusLabel status={q.status} />
                          </div>
                          <p className="text-[11px] text-slate-400">
                            {AGENCY_PRODUCT_MAP[q.productType].shortLabel}
                            {q.supplierName ? ` · ${q.supplierName}` : ''}
                            {q.validUntil ? ` · Válida até ${formatDateBR(q.validUntil)}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="font-mono text-xs font-semibold text-white">
                            {formatBRL(q.proposedPriceCents)}
                          </span>
                          {onEditQuote && (
                            <button
                              type="button"
                              onClick={() => {
                                onEditQuote(q);
                                onClose();
                              }}
                              className="odyssey-btn-outline h-8 px-2.5 text-[11px]"
                            >
                              Ver cotação
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Vendas e Operações na Agência */}
              <div className="space-y-2">
                <h4 className="font-display text-xs uppercase tracking-wider text-sky-300 font-semibold flex items-center gap-1.5">
                  <Plane className="w-3.5 h-3.5" />
                  Vendas e operações na Agência ({snapshot.agencyOperations.length})
                </h4>
                {snapshot.agencyOperations.length === 0 ? (
                  <p className="text-xs text-slate-400 rounded-lg border border-white/10 bg-white/[0.02] p-3">
                    Nenhuma venda ou operação registrada na Agência para este cliente.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {snapshot.agencyOperations.map((s) => (
                      <div
                        key={s.operation.id}
                        className="rounded-xl border border-white/10 bg-white/[0.03] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-[11px] text-sky-300 font-semibold">
                              {s.operation.code}
                            </span>
                            <span className="text-xs font-medium text-white truncate">
                              {s.operation.description ||
                                AGENCY_PRODUCT_MAP[s.operation.productType].label}
                            </span>
                            <AgencyOperationStatusLabel
                              status={s.operation.status}
                              productType={s.operation.productType}
                            />
                          </div>
                          <p className="text-[11px] text-slate-400">
                            {AGENCY_PRODUCT_MAP[s.operation.productType].shortLabel}
                            {s.operation.destination ? ` · ${s.operation.destination}` : ''}
                            {s.operation.travelStartDate
                              ? ` · ${formatDateBR(s.operation.travelStartDate)}`
                              : ''}
                          </p>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                          <div className="text-right text-xs font-mono tabular-nums">
                            <div className="text-white font-semibold">
                              {formatBRL(s.effectiveSaleValueCents)}
                            </div>
                            {s.isActiveSale && (
                              <div className="text-[10.5px] text-slate-400">
                                Pago {formatBRL(s.clientNetReceivedCents)} · Pend.{' '}
                                {formatBRL(s.clientPendingBalanceCents)}
                              </div>
                            )}
                          </div>

                          {onSelectOperation && (
                            <button
                              type="button"
                              onClick={() => {
                                onSelectOperation(s.operation.id);
                                onClose();
                              }}
                              className="odyssey-btn-outline h-8 px-2.5 text-[11px]"
                            >
                              Abrir
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Participações em Excursões (somente leitura) */}
              <div className="space-y-2">
                <h4 className="font-display text-xs uppercase tracking-wider text-sky-300 font-semibold flex items-center gap-1.5">
                  <Bus className="w-3.5 h-3.5" />
                  Participações em Excursões — somente leitura ({snapshot.excursionRecords.length})
                </h4>
                {snapshot.excursionRecords.length === 0 ? (
                  <p className="text-xs text-slate-400 rounded-lg border border-white/10 bg-white/[0.02] p-3">
                    Nenhuma participação encontrada nas excursões.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {snapshot.excursionRecords.map((rec, idx) => (
                      <div
                        key={`${rec.excursionId}_${idx}`}
                        className="rounded-xl border border-white/10 bg-white/[0.03] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-white truncate">
                            {rec.excursionName}
                          </div>
                          <p className="text-[11px] text-slate-400">
                            {rec.source === 'passageiro_direto'
                              ? 'Passageiro direto'
                              : 'Reserva'}
                            {rec.departureDate
                              ? ` · Saída ${formatDateBR(rec.departureDate)}`
                              : ''}
                            {rec.seatNumber ? ` · Poltrona ${rec.seatNumber}` : ''}
                            {` · ${rec.statusLabel}`}
                          </p>
                        </div>
                        <div className="text-right text-xs font-mono tabular-nums shrink-0">
                          <div className="text-slate-200">
                            Cobrado: {formatBRL(rec.chargedCents)}
                          </div>
                          <div className="text-[10.5px] text-emerald-400">
                            Pago: {formatBRL(rec.paidCents)}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* Formulário Rápido / Completo de Cadastro ou Edição CRM */
            <form id="agency-crm-client-form" onSubmit={(e) => handleSave(e, false)} className="space-y-4">
              {duplicateCandidates.length > 0 && (
                <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-3.5 space-y-2.5">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <div className="text-xs text-amber-100 space-y-1">
                      <div className="font-semibold">
                        Possível cliente já cadastrado localizado
                      </div>
                      <p className="text-amber-200/90">
                        Para evitar duplicidade, utilize o cadastro existente abaixo ou confirme se realmente deseja criar um novo registro separado.
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    {duplicateCandidates.map((cand) => (
                      <div
                        key={cand.key}
                        className="rounded-lg border border-amber-400/25 bg-slate-950/50 px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-white truncate">
                            {cand.fullName}{' '}
                            <span className="text-[10.5px] font-normal text-amber-300">
                              (correspondência por {cand.matchedBy.join(', ')})
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-300 font-mono truncate">
                            {cand.whatsapp || cand.phone || 'Sem telefone'}
                            {cand.cpf ? ` · CPF ${formatCPF(cand.cpf)}` : ''}
                            {cand.email ? ` · ${cand.email}` : ''}
                            {cand.excursionOriginName ? ` · Excursão: ${cand.excursionOriginName}` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleUseExistingCandidate(cand)}
                          className="odyssey-btn-primary h-8 px-3 text-[11px] shrink-0"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Usar este cadastro
                        </button>
                      </div>
                    ))}
                  </div>

                  {!errors.cpf && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={(e) => handleSave(e, true)}
                        className="odyssey-btn-outline h-8 px-3 text-[11px]"
                      >
                        Ignorar aviso e cadastrar novo mesmo assim
                      </button>
                    </div>
                  )}
                </div>
              )}

              <fieldset className="fieldset-card space-y-3">
                <legend>1. Contato rápido (mínimo para salvar)</legend>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">
                      Nome completo <span className="text-red-400">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Nome do cliente"
                      className="odyssey-input text-xs"
                    />
                    {errors.fullName && (
                      <p className="text-[11px] text-red-400 mt-1">{errors.fullName}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">
                      WhatsApp <span className="text-red-400">*</span>
                    </label>
                    <input
                      type="text"
                      value={whatsapp}
                      onChange={(e) => setWhatsapp(e.target.value)}
                      placeholder="(18) 99999-0000"
                      className="odyssey-input text-xs font-mono"
                    />
                    {errors.phone && (
                      <p className="text-[11px] text-red-400 mt-1">{errors.phone}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">
                      Origem do contato
                    </label>
                    <select
                      value={origin}
                      onChange={(e) => setOrigin(e.target.value as AgencyLeadOrigin)}
                      className="odyssey-select text-xs"
                    >
                      {Object.entries(AGENCY_LEAD_ORIGIN_LABELS).map(([k, lbl]) => (
                        <option key={k} value={k}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </fieldset>

              <div>
                <button
                  type="button"
                  onClick={() => setShowExtendedFields((v) => !v)}
                  className="text-xs font-medium text-sky-300 hover:text-sky-200 transition-colors"
                >
                  {showExtendedFields
                    ? '− Ocultar dados pessoais e comerciais completos'
                    : '+ Completar dados pessoais, preferências e CRM (opcional)'}
                </button>
              </div>

              {showExtendedFields && (
                <>
                  <fieldset className="fieldset-card space-y-3">
                    <legend>2. Dados pessoais complementares</legend>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-300 mb-1">
                          CPF
                        </label>
                        <input
                          type="text"
                          value={cpf}
                          onChange={(e) => setCpf(e.target.value)}
                          placeholder="000.000.000-00"
                          className="odyssey-input text-xs font-mono"
                        />
                        {errors.cpf && (
                          <p className="text-[11px] text-red-400 mt-1">{errors.cpf}</p>
                        )}
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-300 mb-1">
                          E-mail
                        </label>
                        <input
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="cliente@email.com"
                          className="odyssey-input text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-300 mb-1">
                          Telefone secundário
                        </label>
                        <input
                          type="text"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="(18) 3333-0000"
                          className="odyssey-input text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-300 mb-1">
                          Data de nascimento
                        </label>
                        <input
                          type="date"
                          value={birthDate}
                          onChange={(e) => setBirthDate(e.target.value)}
                          className="odyssey-input text-xs font-mono"
                        />
                        {errors.birthDate && (
                          <p className="text-[11px] text-red-400 mt-1">{errors.birthDate}</p>
                        )}
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-300 mb-1">
                          Cidade
                        </label>
                        <input
                          type="text"
                          value={city}
                          onChange={(e) => setCity(e.target.value)}
                          placeholder="Presidente Prudente"
                          className="odyssey-input text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-300 mb-1">
                          Estado (UF)
                        </label>
                        <input
                          type="text"
                          maxLength={2}
                          value={stateUf}
                          onChange={(e) => setStateUf(e.target.value.toUpperCase())}
                          placeholder="SP"
                          className="odyssey-input text-xs font-mono uppercase"
                        />
                      </div>
                    </div>
                  </fieldset>

                  <fieldset className="fieldset-card space-y-3">
                    <legend>3. Dados comerciais e CRM</legend>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-300 mb-1">
                          Responsável pelo atendimento
                        </label>
                        <input
                          type="text"
                          value={assignedTo}
                          onChange={(e) => setAssignedTo(e.target.value)}
                          placeholder="Ex: Camila, João..."
                          className="odyssey-input text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-300 mb-1">
                          Primeiro contato
                        </label>
                        <input
                          type="date"
                          value={firstContactDate}
                          onChange={(e) => setFirstContactDate(e.target.value)}
                          className="odyssey-input text-xs font-mono"
                        />
                        {errors.firstContactDate && (
                          <p className="text-[11px] text-red-400 mt-1">
                            {errors.firstContactDate}
                          </p>
                        )}
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-300 mb-1">
                          Destinos de interesse
                        </label>
                        <input
                          type="text"
                          value={interestedDestinations}
                          onChange={(e) => setInterestedDestinations(e.target.value)}
                          placeholder="Orlando, Maceió, Europa..."
                          className="odyssey-input text-xs"
                        />
                      </div>
                    </div>

                    <div>
                      <span className="block text-[11px] font-medium text-slate-300 mb-1.5">
                        Produtos de interesse
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {AGENCY_PRODUCTS.map((p) => {
                          const selected = interestedProducts.includes(p.id);
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => toggleProductInterest(p.id)}
                              className={`px-2.5 py-1 rounded-md border text-[11px] transition-colors ${
                                selected
                                  ? 'bg-sky-500/20 border-sky-400/50 text-sky-200 font-medium'
                                  : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/[0.07]'
                              }`}
                            >
                              {p.shortLabel}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-300 mb-1">
                          Preferências de viagem
                        </label>
                        <textarea
                          rows={2}
                          value={travelPreferences}
                          onChange={(e) => setTravelPreferences(e.target.value)}
                          placeholder="All inclusive, voos diretos, quarto família..."
                          className="odyssey-textarea text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-300 mb-1">
                          Observações comerciais e histórico
                        </label>
                        <textarea
                          rows={2}
                          value={commercialNotes}
                          onChange={(e) => setCommercialNotes(e.target.value)}
                          placeholder="Contexto do cliente, faixa de investimento, datas..."
                          className="odyssey-textarea text-xs"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-300 mb-1">
                        Observações gerais do cadastro
                      </label>
                      <input
                        type="text"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Anotações gerais compartilhadas com Excursões"
                        className="odyssey-input text-xs"
                      />
                    </div>
                  </fieldset>
                </>
              )}
            </form>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 px-4 py-3.5 sm:px-6 border-t border-white/10 bg-slate-950/60 shrink-0 pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))] sm:pb-3.5">
          {mode === 'profile' ? (
            <button
              type="button"
              onClick={onClose}
              className="odyssey-btn-outline w-full sm:w-auto h-10 sm:h-9 px-4 text-xs"
            >
              Fechar
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  if (mode === 'edit' && snapshot) {
                    setMode('profile');
                  } else {
                    onClose();
                  }
                }}
                className="odyssey-btn-outline w-full sm:w-auto h-10 sm:h-9 px-4 text-xs"
              >
                Cancelar
              </button>
              <button
                type="submit"
                form="agency-crm-client-form"
                disabled={saving}
                className="odyssey-btn-primary w-full sm:w-auto h-10 sm:h-9 px-5 text-xs"
              >
                {saving
                  ? 'Salvando...'
                  : editingClientId
                    ? 'Salvar alterações'
                    : 'Salvar cliente'}
              </button>
            </>
          )}
        </div>
      </div>

      <DeleteClientModal
        open={deleteModalOpen}
        clientId={snapshot?.client?.id ?? null}
        onClose={() => setDeleteModalOpen(false)}
        onDeleted={() => {
          onSaved?.();
          onClose();
        }}
      />
    </div>
  );
};
