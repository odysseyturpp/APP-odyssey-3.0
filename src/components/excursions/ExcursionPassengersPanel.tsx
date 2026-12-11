import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  Client,
  Excursion,
  ExcursionOccupancySummary,
  ParticipantFinancialSummary,
  PassengerCategory,
  PaymentMethod,
  ReservationStatus,
} from '../../types/domain';
import { defaultClientService } from '../../services/clientService';
import {
  defaultReservationService,
  ParticipantDraftInput,
} from '../../services/reservationService';
import { calculateAgeFromBirthDate, formatDateBR, todayISO } from '../../domain/dates';
import { formatBRL } from '../../domain/money';
import { computeContractedValueCents, formatCPF } from '../../domain/rules';
import { MoneyInput } from '../ui/MoneyInput';
import { SeatSelector } from './SeatSelector';
import {
  PaymentStatusLabel,
  ReservationStatusLabel,
  useToast,
} from '../ui/Feedback';

interface ExcursionPassengersPanelProps {
  excursion: Excursion;
  occupancy: ExcursionOccupancySummary;
  summaries: ParticipantFinancialSummary[];
  onRefresh: () => Promise<void>;
}

type PassengerFilterType =
  | 'todos'
  | 'pago_integralmente'
  | 'parcialmente_pago'
  | 'pendente'
  | 'cancelado'
  | 'lista_espera';

const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  pix: 'PIX',
  cartao_credito: 'Cartão de crédito',
  cartao_debito: 'Cartão de débito',
  dinheiro: 'Dinheiro',
  transferencia: 'Transferência',
  boleto: 'Boleto',
  outro: 'Outro',
};

export const ExcursionPassengersPanel: React.FC<ExcursionPassengersPanelProps> = ({
  excursion,
  occupancy,
  summaries,
  onRefresh,
}) => {
  const { showToast } = useToast();

  const [clients, setClients] = useState<Client[]>([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<PassengerFilterType>('todos');

  // Nova reserva
  const [newBookingOpen, setNewBookingOpen] = useState(false);
  const [clientSearch, setClientSearch] = useState('');
  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [quickClientOpen, setQuickClientOpen] = useState(false);
  const [qcName, setQcName] = useState('');
  const [qcCpf, setQcCpf] = useState('');
  const [qcBirth, setQcBirth] = useState('');
  const [qcPhone, setQcPhone] = useState('');
  const [qcWhatsapp, setQcWhatsapp] = useState('');
  const [qcEmail, setQcEmail] = useState('');
  const [qcError, setQcError] = useState('');

  const [resStatus, setResStatus] = useState<ReservationStatus>('confirmada');
  const [boardingPointId, setBoardingPointId] = useState<string>(
    excursion.boardingPoints[0]?.id || ''
  );
  const [resNotes, setResNotes] = useState('');
  const [participantsDraft, setParticipantsDraft] = useState<ParticipantDraftInput[]>([]);
  const [activeSeatPickerIdx, setActiveSeatPickerIdx] = useState<number | null>(null);
  const [bookingError, setBookingError] = useState('');
  const [submittingBooking, setSubmittingBooking] = useState(false);

  // Detalhe individual do passageiro
  const [selectedSummaryId, setSelectedSummaryId] = useState<string | null>(null);
  const [payAmountCents, setPayAmountCents] = useState(0);
  const [payDate, setPayDate] = useState(todayISO());
  const [payMethod, setPayMethod] = useState<PaymentMethod>('pix');
  const [payDesc, setPayDesc] = useState('');
  const [payType, setPayType] = useState<'pagamento' | 'estorno'>('pagamento');
  const [payError, setPayError] = useState('');

  const [editSeatOpen, setEditSeatOpen] = useState(false);
  const [editSeatValue, setEditSeatValue] = useState<string | null>(null);

  useEffect(() => {
    defaultClientService.listAll().then(setClients);
  }, []);

  const selectedSummary = useMemo(
    () => summaries.find((s) => s.participant.id === selectedSummaryId) ?? null,
    [summaries, selectedSummaryId]
  );

  // Mapa de assentos ocupados atualmente (exceto o participante sendo editado)
  const buildOccupiedSeatsMap = (ignoreParticipantId?: string, extraDraftSeats?: string[]) => {
    const map = new Map<string, string>();
    for (const s of summaries) {
      if (s.participant.id === ignoreParticipantId) continue;
      if (
        (s.reservation.status === 'confirmada' || s.reservation.status === 'pendente') &&
        s.participant.occupiesSeat &&
        s.participant.seatNumber
      ) {
        map.set(s.participant.seatNumber, s.participant.fullName);
      }
    }
    if (extraDraftSeats) {
      for (const seat of extraDraftSeats) {
        if (seat) map.set(seat, 'Outro participante da reserva');
      }
    }
    return map;
  };

  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return clients.slice(0, 8);
    const digits = q.replace(/\D/g, '');
    return clients
      .filter(
        (c) =>
          c.fullName.toLowerCase().includes(q) ||
          (digits && c.cpf.includes(digits))
      )
      .slice(0, 8);
  }, [clients, clientSearch]);

  const filteredSummaries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return summaries.filter((s) => {
      if (filter === 'lista_espera') {
        if (s.reservation.status !== 'lista_espera') return false;
      } else if (filter === 'cancelado') {
        if (
          s.reservation.status !== 'cancelada' &&
          s.paymentStatus !== 'cancelado' &&
          s.paymentStatus !== 'devolucao_pendente'
        ) {
          return false;
        }
      } else if (filter !== 'todos') {
        if (s.reservation.status === 'cancelada' || s.reservation.status === 'lista_espera') {
          return false;
        }
        if (s.paymentStatus !== filter) return false;
      }

      if (q) {
        const hay = `${s.participant.fullName} ${s.participant.cpf} ${s.participant.phone} ${
          s.responsibleClient?.fullName || ''
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [summaries, search, filter]);

  const defaultTariffForCategory = (cat: PassengerCategory): number => {
    if (cat === 'cortesia' || cat === 'gratuito' || cat === 'bebe') return 0;
    if (cat === 'crianca' && excursion.pricingConfig.childSalePriceCents > 0) {
      return excursion.pricingConfig.childSalePriceCents;
    }
    return excursion.pricingConfig.currentSalePriceCents;
  };

  const openNewBooking = () => {
    setSelectedClient(null);
    setClientSearch('');
    setQuickClientOpen(false);
    setResStatus(occupancy.availableSeatsCount > 0 ? 'confirmada' : 'lista_espera');
    setBoardingPointId(excursion.boardingPoints[0]?.id || '');
    setResNotes('');
    setParticipantsDraft([]);
    setActiveSeatPickerIdx(null);
    setBookingError('');
    setNewBookingOpen(true);
  };

  const handleSelectResponsible = (client: Client) => {
    setSelectedClient(client);
    setClientSearch(client.fullName);
    if (participantsDraft.length === 0) {
      setParticipantsDraft([
        {
          clientId: client.id,
          fullName: client.fullName,
          cpf: client.cpf,
          birthDate: client.birthDate,
          phone: client.whatsapp || client.phone,
          relationship: 'Titular',
          category: 'adulto',
          occupiesSeat: true,
          isPaying: true,
          seatNumber: null,
          individualTariffCents: excursion.pricingConfig.currentSalePriceCents,
          discountCents: 0,
          notes: '',
        },
      ]);
    }
  };

  const handleQuickClientSave = async () => {
    setQcError('');
    const res = await defaultClientService.saveClient({
      fullName: qcName,
      cpf: qcCpf,
      birthDate: qcBirth,
      phone: qcPhone,
      whatsapp: qcWhatsapp || qcPhone,
      email: qcEmail,
      notes: '',
    });
    if (res.error || !res.client) {
      setQcError(res.error || 'Erro ao salvar cliente.');
      return;
    }
    const updatedList = await defaultClientService.listAll();
    setClients(updatedList);
    handleSelectResponsible(res.client);
    setQuickClientOpen(false);
    setQcName('');
    setQcCpf('');
    setQcBirth('');
    setQcPhone('');
    setQcWhatsapp('');
    setQcEmail('');
    showToast('success', 'Cliente cadastrado', `${res.client.fullName} adicionado à base.`);
  };

  const addDependentDraft = () => {
    setParticipantsDraft((prev) => [
      ...prev,
      {
        fullName: '',
        cpf: '',
        birthDate: '',
        phone: selectedClient?.whatsapp || selectedClient?.phone || '',
        relationship: 'Familiar',
        category: 'adulto',
        occupiesSeat: true,
        isPaying: true,
        seatNumber: null,
        individualTariffCents: excursion.pricingConfig.currentSalePriceCents,
        discountCents: 0,
        notes: '',
      },
    ]);
  };

  const updateParticipantDraft = (
    idx: number,
    patch: Partial<ParticipantDraftInput>
  ) => {
    setParticipantsDraft((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const next = { ...item, ...patch };
        if (patch.category) {
          if (patch.category === 'cortesia' || patch.category === 'gratuito') {
            next.isPaying = false;
            next.individualTariffCents = 0;
            next.discountCents = 0;
            next.occupiesSeat = true;
          } else if (patch.category === 'bebe') {
            next.isPaying = false;
            next.occupiesSeat = false;
            next.seatNumber = null;
            next.individualTariffCents = 0;
            next.discountCents = 0;
          } else {
            next.isPaying = true;
            next.occupiesSeat = true;
            if (item.individualTariffCents === 0) {
              next.individualTariffCents = defaultTariffForCategory(patch.category);
            }
          }
        }
        if (patch.occupiesSeat === false) {
          next.seatNumber = null;
        }
        return next;
      })
    );
  };

  const handleSubmitBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    setBookingError('');
    if (!selectedClient) {
      setBookingError('Selecione ou cadastre um cliente responsável pela reserva.');
      return;
    }

    setSubmittingBooking(true);
    const result = await defaultReservationService.createReservation({
      excursionId: excursion.id,
      responsibleClientId: selectedClient.id,
      status: resStatus,
      boardingPointId: boardingPointId || undefined,
      notes: resNotes,
      participants: participantsDraft,
    });
    setSubmittingBooking(false);

    if (result.error) {
      setBookingError(result.error);
      return;
    }

    showToast(
      'success',
      'Reserva criada',
      `${result.participants?.length ?? 0} participante(s) registrado(s).`
    );
    setNewBookingOpen(false);
    await onRefresh();
  };

  const handlePaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSummary) return;
    setPayError('');

    const res = await defaultReservationService.addPaymentOrRefund({
      participantId: selectedSummary.participant.id,
      type: payType,
      amountCents: payAmountCents,
      date: payDate,
      method: payMethod,
      description: payDesc,
    });

    if (res.error) {
      setPayError(res.error);
      return;
    }

    showToast(
      'success',
      payType === 'pagamento' ? 'Pagamento registrado' : 'Estorno registrado',
      `${formatBRL(payAmountCents)} lançado no histórico de ${selectedSummary.participant.fullName}.`
    );
    setPayAmountCents(0);
    setPayDesc('');
    await onRefresh();
  };

  const handleChangeReservationStatus = async (
    reservationId: string,
    nextStatus: ReservationStatus
  ) => {
    const res = await defaultReservationService.updateReservationStatus(
      reservationId,
      nextStatus
    );
    if (res.error) {
      showToast('error', 'Não foi possível alterar situação', res.error);
      return;
    }
    showToast('success', 'Situação da reserva atualizada');
    await onRefresh();
  };

  const handleSaveSeatUpdate = async () => {
    if (!selectedSummary) return;
    const res = await defaultReservationService.updateParticipant(
      selectedSummary.participant.id,
      { seatNumber: editSeatValue }
    );
    if (res.error) {
      showToast('error', 'Assento inválido', res.error);
      return;
    }
    showToast('success', 'Assento atualizado');
    setEditSeatOpen(false);
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      {/* Resumo de Capacidade e Acao */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-6 text-xs">
          <div>
            <span className="text-slate-500 block">Capacidade operacional</span>
            <span className="font-mono text-base font-bold text-slate-900 tabular-nums">
              {occupancy.operationalCapacity} assentos
            </span>
          </div>
          <div>
            <span className="text-slate-500 block">Confirmados / Pendentes</span>
            <span className="font-mono text-base font-bold text-[#0B3B60] tabular-nums">
              {occupancy.confirmedSeatsCount} / {occupancy.pendingSeatsCount}
            </span>
          </div>
          <div>
            <span className="text-slate-500 block">Vagas disponíveis</span>
            <span
              className={`font-mono text-base font-bold tabular-nums ${
                occupancy.availableSeatsCount === 0 ? 'text-red-700' : 'text-emerald-700'
              }`}
            >
              {occupancy.availableSeatsCount}
            </span>
          </div>
          <div>
            <span className="text-slate-500 block">Lista de espera</span>
            <span className="font-mono text-base font-bold text-slate-700 tabular-nums">
              {occupancy.waitlistCount}
            </span>
          </div>
        </div>

        <button
          type="button"
          disabled={excursion.status === 'cancelada'}
          onClick={openNewBooking}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B3B60] hover:bg-[#082F4F] disabled:opacity-50 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          Nova reserva
        </button>
      </div>

      {/* Formulario de Nova Reserva */}
      {newBookingOpen && (
        <form
          onSubmit={handleSubmitBooking}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-5"
        >
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Nova reserva e participantes
              </h3>
              <p className="text-xs text-slate-500">
                Selecione um cliente existente ou cadastre sem sair da excursão
              </p>
            </div>
            <button
              type="button"
              onClick={() => setNewBookingOpen(false)}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              Cancelar
            </button>
          </div>

          {bookingError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {bookingError}
            </div>
          )}

          {/* Selecao de cliente responsavel */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-slate-700">
                  Cliente responsável pela reserva <span className="text-red-600">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => setQuickClientOpen((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#0B3B60] hover:underline"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Cadastro rápido de cliente
                </button>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={clientSearch}
                  onChange={(e) => {
                    setClientSearch(e.target.value);
                    if (selectedClient && e.target.value !== selectedClient.fullName) {
                      setSelectedClient(null);
                    }
                  }}
                  placeholder="Buscar cliente por nome ou CPF..."
                  className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm"
                />
              </div>

              {!selectedClient && filteredClients.length > 0 && (
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-40 overflow-y-auto">
                  {filteredClients.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => handleSelectResponsible(c)}
                      className="w-full text-left px-3 py-2 hover:bg-[#F2F7FB] flex items-center justify-between text-xs"
                    >
                      <span className="font-medium text-slate-900">{c.fullName}</span>
                      <span className="font-mono text-slate-500">
                        {c.cpf ? formatCPF(c.cpf) : c.whatsapp || c.phone || 'Sem CPF'}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {selectedClient && (
                <p className="text-xs text-emerald-700 font-medium">
                  Responsável selecionado: {selectedClient.fullName}
                  {selectedClient.cpf ? ` (${formatCPF(selectedClient.cpf)})` : ''}
                </p>
              )}
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Situação da reserva
                </label>
                <select
                  value={resStatus}
                  onChange={(e) => setResStatus(e.target.value as ReservationStatus)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="confirmada">Confirmada</option>
                  <option value="pendente">Pendente</option>
                  <option value="lista_espera">Lista de espera</option>
                </select>
              </div>
              {excursion.boardingPoints.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Local de embarque
                  </label>
                  <select
                    value={boardingPointId}
                    onChange={(e) => setBoardingPointId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">A definir</option>
                    {excursion.boardingPoints.map((bp) => (
                      <option key={bp.id} value={bp.id}>
                        {bp.name || bp.city} ({bp.boardingTime})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>

          {/* Cadastro rapido de cliente */}
          {quickClientOpen && (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-slate-800">
                  Novo cliente na base centralizada
                </p>
                <button
                  type="button"
                  onClick={() => setQuickClientOpen(false)}
                  className="text-xs text-slate-500"
                >
                  Fechar
                </button>
              </div>
              {qcError && <p className="text-xs text-red-600">{qcError}</p>}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  value={qcName}
                  onChange={(e) => setQcName(e.target.value)}
                  placeholder="Nome completo *"
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  value={qcCpf}
                  onChange={(e) => setQcCpf(e.target.value)}
                  placeholder="CPF (verifica duplicidade)"
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono"
                />
                <input
                  type="date"
                  value={qcBirth}
                  onChange={(e) => setQcBirth(e.target.value)}
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  value={qcWhatsapp}
                  onChange={(e) => setQcWhatsapp(e.target.value)}
                  placeholder="WhatsApp"
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  value={qcPhone}
                  onChange={(e) => setQcPhone(e.target.value)}
                  placeholder="Telefone"
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
                <input
                  type="email"
                  value={qcEmail}
                  onChange={(e) => setQcEmail(e.target.value)}
                  placeholder="E-mail"
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleQuickClientSave}
                  className="px-3 py-1.5 bg-[#0B3B60] text-white text-xs font-medium rounded-md hover:bg-[#082F4F]"
                >
                  Salvar e selecionar cliente
                </button>
              </div>
            </div>
          )}

          {/* Lista de participantes da reserva */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold text-slate-800">
                Participantes desta reserva ({participantsDraft.length})
              </h4>
              <button
                type="button"
                onClick={addDependentDraft}
                className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#E6F0F8] text-[#0B3B60] text-xs font-medium rounded-lg hover:bg-[#d7e8f5]"
              >
                <Plus className="w-3.5 h-3.5" />
                Adicionar participante / parente
              </button>
            </div>

            {participantsDraft.map((p, idx) => {
              const age = p.birthDate ? calculateAgeFromBirthDate(p.birthDate) : null;
              const contracted = computeContractedValueCents(
                p.isPaying,
                p.individualTariffCents,
                p.discountCents
              );
              const otherDraftSeats = participantsDraft
                .filter((_, i) => i !== idx)
                .map((other) => other.seatNumber || '');

              return (
                <div
                  key={idx}
                  className="p-4 border border-slate-200 rounded-lg bg-slate-50/50 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700">
                      Participante #{idx + 1}
                      {age !== null && ` · ${age} anos`}
                    </span>
                    {participantsDraft.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setParticipantsDraft((prev) =>
                            prev.filter((_, i) => i !== idx)
                          )
                        }
                        className="text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Nome completo *
                      </label>
                      <input
                        type="text"
                        value={p.fullName}
                        onChange={(e) =>
                          updateParticipantDraft(idx, { fullName: e.target.value })
                        }
                        className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Parentesco / Vínculo
                      </label>
                      <input
                        type="text"
                        value={p.relationship}
                        onChange={(e) =>
                          updateParticipantDraft(idx, { relationship: e.target.value })
                        }
                        placeholder="Titular, Cônjuge, Filho(a)..."
                        className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Data de nascimento
                      </label>
                      <input
                        type="date"
                        value={p.birthDate}
                        onChange={(e) =>
                          updateParticipantDraft(idx, { birthDate: e.target.value })
                        }
                        className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Categoria
                      </label>
                      <select
                        value={p.category}
                        onChange={(e) =>
                          updateParticipantDraft(idx, {
                            category: e.target.value as PassengerCategory,
                          })
                        }
                        className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      >
                        <option value="adulto">Adulto</option>
                        <option value="crianca">Criança</option>
                        <option value="bebe">Bebê (colo)</option>
                        <option value="cortesia">Cortesia</option>
                        <option value="gratuito">Gratuito</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Tarifa individual
                      </label>
                      <MoneyInput
                        disabled={!p.isPaying}
                        valueCents={p.individualTariffCents}
                        onChangeCents={(cents) =>
                          updateParticipantDraft(idx, { individualTariffCents: cents })
                        }
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Desconto
                      </label>
                      <MoneyInput
                        disabled={!p.isPaying}
                        valueCents={p.discountCents}
                        onChangeCents={(cents) =>
                          updateParticipantDraft(idx, { discountCents: cents })
                        }
                      />
                    </div>
                    <div className="flex flex-col justify-end pb-1">
                      <span className="text-[11px] text-slate-500">Valor líquido:</span>
                      <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                        {formatBRL(contracted)}
                      </span>
                    </div>
                    <div className="flex flex-col justify-end gap-1.5">
                      <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                        <input
                          type="checkbox"
                          checked={p.occupiesSeat}
                          onChange={(e) =>
                            updateParticipantDraft(idx, {
                              occupiesSeat: e.target.checked,
                            })
                          }
                        />
                        Ocupa assento
                      </label>
                      {p.occupiesSeat && resStatus !== 'lista_espera' && (
                        <button
                          type="button"
                          onClick={() =>
                            setActiveSeatPickerIdx(
                              activeSeatPickerIdx === idx ? null : idx
                            )
                          }
                          className="text-left text-xs font-medium text-[#0B3B60] hover:underline font-mono"
                        >
                          {p.seatNumber
                            ? `Poltrona #${p.seatNumber} (alterar)`
                            : 'Selecionar poltrona'}
                        </button>
                      )}
                    </div>
                  </div>

                  {activeSeatPickerIdx === idx && p.occupiesSeat && (
                    <div className="pt-2 border-t border-slate-200">
                      <SeatSelector
                        totalCapacity={excursion.transport.totalCapacity}
                        blockedSeats={excursion.transport.blockedSeats}
                        occupiedSeats={buildOccupiedSeatsMap(undefined, otherDraftSeats)}
                        selectedSeat={p.seatNumber}
                        onSelectSeat={(seat) => {
                          updateParticipantDraft(idx, { seatNumber: seat });
                          setActiveSeatPickerIdx(null);
                        }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setNewBookingOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submittingBooking}
              className="px-4 py-2 text-xs font-medium text-white bg-[#0B3B60] hover:bg-[#082F4F] rounded-lg"
            >
              {submittingBooking ? 'Salvando...' : 'Confirmar reserva'}
            </button>
          </div>
        </form>
      )}

      {/* Pesquisa, Filtros e Tabela de Passageiros (11.7) */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative max-w-sm w-full">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar passageiro, CPF ou responsável..."
              className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
            {(
              [
                ['todos', 'Todos'],
                ['pago_integralmente', 'Pagos integralmente'],
                ['parcialmente_pago', 'Pagamento parcial'],
                ['pendente', 'Pendentes'],
                ['cancelado', 'Cancelados'],
                ['lista_espera', 'Lista de espera'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-2.5 py-1.5 rounded-md font-medium transition-colors whitespace-nowrap ${
                  filter === key
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filteredSummaries.length === 0 ? (
          <div className="p-10 text-center">
            <Users className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="mt-2 text-sm font-medium text-slate-800">
              Nenhum passageiro encontrado neste filtro
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Adicione reservas para gerenciar assentos, categorias e recebimentos.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Participante</th>
                  <th className="py-2.5 px-4">Contato</th>
                  <th className="py-2.5 px-4">Categoria</th>
                  <th className="py-2.5 px-4 text-center">Assento</th>
                  <th className="py-2.5 px-4 text-right">Contratado</th>
                  <th className="py-2.5 px-4 text-right">Pago</th>
                  <th className="py-2.5 px-4 text-right">Saldo</th>
                  <th className="py-2.5 px-4">Reserva</th>
                  <th className="py-2.5 px-4">Financeiro</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredSummaries.map((s) => (
                  <tr
                    key={s.participant.id}
                    onClick={() => {
                      setSelectedSummaryId(s.participant.id);
                      setEditSeatValue(s.participant.seatNumber);
                      setEditSeatOpen(false);
                      setPayType('pagamento');
                      setPayAmountCents(s.remainingBalanceCents);
                      setPayError('');
                    }}
                    className="hover:bg-[#F2F7FB] cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 px-4">
                      <p className="font-medium text-slate-900">
                        {s.participant.fullName}
                      </p>
                      <p className="text-xs text-slate-500">
                        {s.participant.relationship}
                        {s.responsibleClient &&
                          s.responsibleClient.fullName !== s.participant.fullName &&
                          ` · Resp.: ${s.responsibleClient.fullName}`}
                      </p>
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600">
                      {s.participant.phone || s.responsibleClient?.whatsapp || '—'}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-700 capitalize">
                      {s.participant.category}
                      {!s.participant.isPaying && ' (Não pagante)'}
                    </td>
                    <td className="py-2.5 px-4 text-center font-mono text-xs font-semibold tabular-nums">
                      {s.participant.occupiesSeat
                        ? s.participant.seatNumber
                          ? `#${s.participant.seatNumber}`
                          : 'S/ assento'
                        : 'Colo'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">
                      {formatBRL(s.contractedCents)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-emerald-700">
                      {formatBRL(s.netReceivedCents)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums font-semibold text-amber-700">
                      {formatBRL(s.remainingBalanceCents)}
                    </td>
                    <td className="py-2.5 px-4">
                      <ReservationStatusLabel status={s.reservation.status} />
                    </td>
                    <td className="py-2.5 px-4">
                      <PaymentStatusLabel status={s.paymentStatus} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal/Drawer de Detalhe do Participante + Pagamentos/Estornos */}
      {selectedSummary && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/40"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white w-full max-w-xl h-full overflow-y-auto p-6 shadow-2xl space-y-6">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  {selectedSummary.participant.fullName}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {selectedSummary.participant.relationship} ·{' '}
                  {selectedSummary.participant.category}
                  {selectedSummary.participant.birthDate &&
                    ` · Nasc.: ${formatDateBR(selectedSummary.participant.birthDate)}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSummaryId(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
                aria-label="Fechar detalhes"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Situacao da reserva vs financeira */}
            <div className="grid grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-lg p-4 text-xs">
              <div>
                <span className="text-slate-500 block mb-1">Situação da reserva</span>
                <select
                  value={selectedSummary.reservation.status}
                  onChange={(e) =>
                    handleChangeReservationStatus(
                      selectedSummary.reservation.id,
                      e.target.value as ReservationStatus
                    )
                  }
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium"
                >
                  <option value="confirmada">Confirmada</option>
                  <option value="pendente">Pendente</option>
                  <option value="lista_espera">Lista de espera</option>
                  <option value="cancelada">Cancelada</option>
                </select>
              </div>
              <div>
                <span className="text-slate-500 block mb-1">Situação financeira</span>
                <div className="pt-1.5">
                  <PaymentStatusLabel status={selectedSummary.paymentStatus} />
                </div>
              </div>
            </div>

            {/* Assento */}
            <div className="border border-slate-200 rounded-lg p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-xs font-medium text-slate-700">
                    Alocação de assento
                  </span>
                  <p className="text-sm font-mono font-semibold text-slate-900 mt-0.5">
                    {selectedSummary.participant.occupiesSeat
                      ? selectedSummary.participant.seatNumber
                        ? `Poltrona #${selectedSummary.participant.seatNumber}`
                        : 'Sem poltrona definida'
                      : 'Não ocupa assento (colo)'}
                  </p>
                </div>
                {selectedSummary.participant.occupiesSeat &&
                  selectedSummary.reservation.status !== 'cancelada' &&
                  selectedSummary.reservation.status !== 'lista_espera' && (
                    <button
                      type="button"
                      onClick={() => setEditSeatOpen((v) => !v)}
                      className="text-xs font-medium text-[#0B3B60] hover:underline"
                    >
                      {editSeatOpen ? 'Fechar mapa' : 'Alterar assento'}
                    </button>
                  )}
              </div>

              {editSeatOpen && (
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <SeatSelector
                    totalCapacity={excursion.transport.totalCapacity}
                    blockedSeats={excursion.transport.blockedSeats}
                    occupiedSeats={buildOccupiedSeatsMap(selectedSummary.participant.id)}
                    selectedSeat={editSeatValue}
                    onSelectSeat={setEditSeatValue}
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleSaveSeatUpdate}
                      className="px-3 py-1.5 bg-[#0B3B60] text-white text-xs font-medium rounded-md"
                    >
                      Salvar poltrona
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Resumo Financeiro Individual */}
            <div className="grid grid-cols-3 gap-3 text-xs">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <span className="text-slate-500 block">Contratado</span>
                <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                  {formatBRL(selectedSummary.contractedCents)}
                </span>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <span className="text-slate-500 block">Recebido líquido</span>
                <span className="font-mono text-sm font-bold text-emerald-700 tabular-nums">
                  {formatBRL(selectedSummary.netReceivedCents)}
                </span>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <span className="text-slate-500 block">
                  {selectedSummary.pendingRefundCents > 0
                    ? 'A devolver'
                    : 'Saldo restante'}
                </span>
                <span className="font-mono text-sm font-bold text-amber-700 tabular-nums">
                  {formatBRL(
                    selectedSummary.pendingRefundCents > 0
                      ? selectedSummary.pendingRefundCents
                      : selectedSummary.remainingBalanceCents
                  )}
                </span>
              </div>
            </div>

            {/* Lancar pagamento ou estorno */}
            <form
              onSubmit={handlePaymentSubmit}
              className="border border-slate-200 rounded-lg p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-slate-900">
                  Registrar movimentação financeira
                </h4>
                <div className="flex gap-1 p-0.5 bg-slate-100 rounded-md text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      setPayType('pagamento');
                      setPayAmountCents(selectedSummary.remainingBalanceCents);
                      setPayError('');
                    }}
                    className={`px-2 py-1 rounded font-medium ${
                      payType === 'pagamento'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600'
                    }`}
                  >
                    Pagamento
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPayType('estorno');
                      setPayAmountCents(selectedSummary.netReceivedCents);
                      setPayError('');
                    }}
                    className={`px-2 py-1 rounded font-medium ${
                      payType === 'estorno'
                        ? 'bg-white text-red-700 shadow-sm'
                        : 'text-slate-600'
                    }`}
                  >
                    Estorno
                  </button>
                </div>
              </div>

              {payError && (
                <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded p-2">
                  {payError}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Valor
                  </label>
                  <MoneyInput
                    valueCents={payAmountCents}
                    onChangeCents={setPayAmountCents}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Data
                  </label>
                  <input
                    type="date"
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Forma
                  </label>
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                  >
                    {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map(
                      (m) => (
                        <option key={m} value={m}>
                          {PAYMENT_METHOD_LABELS[m]}
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Descrição / Motivo
                </label>
                <input
                  type="text"
                  value={payDesc}
                  onChange={(e) => setPayDesc(e.target.value)}
                  placeholder={
                    payType === 'pagamento'
                      ? 'Ex: Entrada 50%, Quitação via PIX...'
                      : 'Ex: Estorno por cancelamento / ajuste...'
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  className={`px-4 py-2 text-xs font-medium text-white rounded-lg ${
                    payType === 'estorno'
                      ? 'bg-red-600 hover:bg-red-700'
                      : 'bg-[#0B3B60] hover:bg-[#082F4F]'
                  }`}
                >
                  {payType === 'pagamento' ? 'Registrar pagamento' : 'Confirmar estorno'}
                </button>
              </div>
            </form>

            {/* Historico imutavel */}
            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-slate-900">
                Histórico de movimentações (auditável)
              </h4>
              {selectedSummary.transactions.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Nenhuma movimentação registrada ainda.
                </p>
              ) : (
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {selectedSummary.transactions.map((tx) => (
                    <div
                      key={tx.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <p className="font-medium text-slate-900">
                          {tx.type === 'estorno' ? 'Estorno: ' : ''}
                          {tx.description}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {formatDateBR(tx.date)} · {PAYMENT_METHOD_LABELS[tx.method]}
                        </p>
                      </div>
                      <span
                        className={`font-mono font-semibold tabular-nums ${
                          tx.type === 'estorno' ? 'text-red-700' : 'text-emerald-700'
                        }`}
                      >
                        {tx.type === 'estorno' ? '-' : '+'}
                        {formatBRL(tx.amountCents)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
