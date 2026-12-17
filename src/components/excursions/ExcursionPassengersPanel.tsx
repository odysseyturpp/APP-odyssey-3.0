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
  const [reversedTxId, setReversedTxId] = useState<string>('');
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

  const availableRefundOptions = useMemo(
    () =>
      selectedSummary
        ? selectedSummary.refundablePayments.filter((p) => p.availableToRefundCents > 0)
        : [],
    [selectedSummary]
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
          (c.email && c.email.toLowerCase().includes(q)) ||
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

    if (payType === 'estorno' && !payDesc.trim()) {
      setPayError('Informe a descrição/motivo do estorno para prosseguir.');
      return;
    }

    const res = await defaultReservationService.addPaymentOrRefund({
      participantId: selectedSummary.participant.id,
      type: payType,
      amountCents: payAmountCents,
      date: payDate,
      method: payMethod,
      description: payDesc,
      reversedTransactionId: payType === 'estorno' ? reversedTxId : undefined,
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
    setReversedTxId('');
    setPayType('pagamento');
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

  const filterCounts = useMemo(() => {
    const counts: Record<PassengerFilterType, number> = {
      todos: summaries.length,
      pago_integralmente: 0,
      parcialmente_pago: 0,
      pendente: 0,
      cancelado: 0,
      lista_espera: 0,
    };
    for (const s of summaries) {
      if (s.reservation.status === 'lista_espera') {
        counts.lista_espera++;
      } else if (
        s.reservation.status === 'cancelada' ||
        s.paymentStatus === 'cancelado' ||
        s.paymentStatus === 'devolucao_pendente'
      ) {
        counts.cancelado++;
      } else if (s.paymentStatus in counts) {
        counts[s.paymentStatus as PassengerFilterType]++;
      }
    }
    return counts;
  }, [summaries]);

  const allocatedSeats = occupancy.confirmedSeatsCount + occupancy.pendingSeatsCount;
  const occupancyPct =
    occupancy.operationalCapacity > 0
      ? Math.min(100, Math.round((allocatedSeats / occupancy.operationalCapacity) * 100))
      : 0;

  return (
    <div className="space-y-6">
      {/* Resumo de Capacidade e Acao */}
      <section className="content-band flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-6 text-xs">
          <div className="min-w-[170px]">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="text-slate-400">Ocupação operacional</span>
              <span className="font-mono font-semibold text-sky-300 tabular-nums">
                {occupancyPct}%
              </span>
            </div>
            <progress
              className={occupancyPct >= 90 ? 'progress-confirmed' : ''}
              value={occupancyPct}
              max={100}
            />
            <span className="mt-1.5 block font-mono text-xs font-semibold text-white tabular-nums">
              {allocatedSeats} / {occupancy.operationalCapacity} assentos
            </span>
          </div>
          <div>
            <span className="text-slate-400 block">Confirmados / Pendentes</span>
            <span className="font-mono text-base font-bold text-sky-300 tabular-nums">
              {occupancy.confirmedSeatsCount} / {occupancy.pendingSeatsCount}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block">Vagas disponíveis</span>
            <span
              className={`font-mono text-base font-bold tabular-nums ${
                occupancy.availableSeatsCount === 0 ? 'text-red-400' : 'text-emerald-400'
              }`}
            >
              {occupancy.availableSeatsCount}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block">Lista de espera</span>
            <span className="font-mono text-base font-bold text-slate-200 tabular-nums">
              {occupancy.waitlistCount}
            </span>
          </div>
        </div>

        <button
          type="button"
          disabled={excursion.status === 'cancelada'}
          onClick={openNewBooking}
          className="odyssey-btn-primary px-4 py-2.5 text-xs self-start lg:self-auto"
        >
          <Plus className="w-4 h-4" />
          Nova reserva
        </button>
      </section>

      {/* Formulario de Nova Reserva */}
      {newBookingOpen && (
        <form
          onSubmit={handleSubmitBooking}
          className="content-band border-sky-400/35! space-y-5"
        >
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div>
              <h3 className="font-display text-base font-semibold text-white">
                Nova reserva e participantes
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Selecione um cliente existente ou cadastre sem sair da excursão
              </p>
            </div>
            <button
              type="button"
              onClick={() => setNewBookingOpen(false)}
              className="text-xs text-slate-400 hover:text-white transition-colors"
            >
              Cancelar
            </button>
          </div>

          {bookingError && (
            <div className="p-3 rounded-lg bg-red-500/15 border border-red-400/30 text-xs text-red-200">
              {bookingError}
            </div>
          )}

          {/* Selecao de cliente responsavel */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-slate-300">
                  Cliente responsável pela reserva <span className="text-red-400">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => setQuickClientOpen((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-sky-300 hover:text-sky-200 hover:underline"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Cadastro rápido de cliente
                </button>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={clientSearch}
                  onChange={(e) => {
                    setClientSearch(e.target.value);
                    if (selectedClient && e.target.value !== selectedClient.fullName) {
                      setSelectedClient(null);
                    }
                  }}
                  placeholder="Buscar cliente por nome, CPF ou e-mail..."
                  className="odyssey-input pl-10"
                />
              </div>

              {!selectedClient && filteredClients.length > 0 && (
                <div className="bg-slate-950/90 border border-white/15 rounded-xl divide-y divide-white/10 max-h-40 overflow-y-auto">
                  {filteredClients.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => handleSelectResponsible(c)}
                      className="w-full text-left px-3 py-2 hover:bg-white/[0.06] flex items-center justify-between text-xs transition-colors"
                    >
                      <span className="font-medium text-white">{c.fullName}</span>
                      <span className="font-mono text-slate-400">
                        {c.cpf ? formatCPF(c.cpf) : c.whatsapp || c.phone || 'Sem CPF'}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {selectedClient && (
                <p className="text-xs text-emerald-400 font-medium">
                  Responsável selecionado: {selectedClient.fullName}
                  {selectedClient.cpf ? ` (${formatCPF(selectedClient.cpf)})` : ''}
                </p>
              )}
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Situação da reserva
                </label>
                <select
                  value={resStatus}
                  onChange={(e) => setResStatus(e.target.value as ReservationStatus)}
                  className="odyssey-select"
                >
                  <option value="confirmada">Confirmada</option>
                  <option value="pendente">Pendente</option>
                  <option value="lista_espera">Lista de espera</option>
                </select>
              </div>
              {excursion.boardingPoints.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Local de embarque
                  </label>
                  <select
                    value={boardingPointId}
                    onChange={(e) => setBoardingPointId(e.target.value)}
                    className="odyssey-select"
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
            <div className="p-4 bg-white/[0.03] border border-white/10 rounded-xl space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-white">
                  Novo cliente na base centralizada
                </p>
                <button
                  type="button"
                  onClick={() => setQuickClientOpen(false)}
                  className="text-xs text-slate-400 hover:text-white"
                >
                  Fechar
                </button>
              </div>
              {qcError && <p className="text-xs text-red-400">{qcError}</p>}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  value={qcName}
                  onChange={(e) => setQcName(e.target.value)}
                  placeholder="Nome completo *"
                  className="odyssey-input text-xs!"
                />
                <input
                  type="text"
                  value={qcCpf}
                  onChange={(e) => setQcCpf(e.target.value)}
                  placeholder="CPF (verifica duplicidade)"
                  className="odyssey-input text-xs! font-mono"
                />
                <input
                  type="date"
                  value={qcBirth}
                  onChange={(e) => setQcBirth(e.target.value)}
                  className="odyssey-input text-xs!"
                />
                <input
                  type="text"
                  value={qcWhatsapp}
                  onChange={(e) => setQcWhatsapp(e.target.value)}
                  placeholder="WhatsApp"
                  className="odyssey-input text-xs!"
                />
                <input
                  type="text"
                  value={qcPhone}
                  onChange={(e) => setQcPhone(e.target.value)}
                  placeholder="Telefone"
                  className="odyssey-input text-xs!"
                />
                <input
                  type="email"
                  value={qcEmail}
                  onChange={(e) => setQcEmail(e.target.value)}
                  placeholder="E-mail"
                  className="odyssey-input text-xs!"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleQuickClientSave}
                  className="odyssey-btn-primary px-3.5 py-1.5 text-xs"
                >
                  Salvar e selecionar cliente
                </button>
              </div>
            </div>
          )}

          {/* Lista de participantes da reserva */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-semibold text-white">
                Participantes desta reserva ({participantsDraft.length})
              </h4>
              <button
                type="button"
                onClick={addDependentDraft}
                className="odyssey-btn-outline px-3 py-1.5 text-xs text-sky-300!"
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
                  className="p-4 border border-white/10 rounded-xl bg-white/[0.03] space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-sky-300">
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
                        className="text-slate-400 hover:text-red-400 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-300 mb-1">
                        Nome completo *
                      </label>
                      <input
                        type="text"
                        value={p.fullName}
                        onChange={(e) =>
                          updateParticipantDraft(idx, { fullName: e.target.value })
                        }
                        className="odyssey-input text-xs!"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-300 mb-1">
                        Parentesco / Vínculo
                      </label>
                      <input
                        type="text"
                        value={p.relationship}
                        onChange={(e) =>
                          updateParticipantDraft(idx, { relationship: e.target.value })
                        }
                        placeholder="Titular, Cônjuge, Filho(a)..."
                        className="odyssey-input text-xs!"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-300 mb-1">
                        Data de nascimento
                      </label>
                      <input
                        type="date"
                        value={p.birthDate}
                        onChange={(e) =>
                          updateParticipantDraft(idx, { birthDate: e.target.value })
                        }
                        className="odyssey-input text-xs!"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-300 mb-1">
                        Categoria
                      </label>
                      <select
                        value={p.category}
                        onChange={(e) =>
                          updateParticipantDraft(idx, {
                            category: e.target.value as PassengerCategory,
                          })
                        }
                        className="odyssey-select text-xs!"
                      >
                        <option value="adulto">Adulto</option>
                        <option value="crianca">Criança</option>
                        <option value="bebe">Bebê</option>
                        <option value="cortesia">Cortesia</option>
                        <option value="gratuito">Gratuito</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-300 mb-1">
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
                      <label className="block text-[11px] font-medium text-slate-300 mb-1">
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
                      <span className="text-[11px] text-slate-400">Valor líquido:</span>
                      <span className="font-mono text-sm font-semibold text-white tabular-nums">
                        {formatBRL(contracted)}
                      </span>
                    </div>
                    <div className="flex flex-col justify-end gap-1.5">
                      <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={p.occupiesSeat}
                          onChange={(e) =>
                            updateParticipantDraft(idx, {
                              occupiesSeat: e.target.checked,
                            })
                          }
                          className="rounded border-white/25 bg-black/30 text-sky-500"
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
                          className="text-left text-xs font-medium text-sky-300 hover:text-sky-200 hover:underline font-mono"
                        >
                          {p.seatNumber
                            ? `Poltrona #${p.seatNumber} (alterar)`
                            : 'Selecionar poltrona'}
                        </button>
                      )}
                    </div>
                  </div>

                  {activeSeatPickerIdx === idx && p.occupiesSeat && (
                    <div className="pt-3 border-t border-white/10">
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

          <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
            <button
              type="button"
              onClick={() => setNewBookingOpen(false)}
              className="odyssey-btn-outline px-4 py-2 text-xs"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submittingBooking}
              className="odyssey-btn-primary px-4 py-2 text-xs"
            >
              {submittingBooking ? 'Salvando...' : 'Confirmar reserva'}
            </button>
          </div>
        </form>
      )}

      {/* Pesquisa, Filtros e Tabela de Passageiros (11.7) */}
      <section className="content-band space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-2 border-b border-white/10">
          <div className="relative max-w-sm w-full">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar passageiro, CPF ou responsável..."
              className="odyssey-input pl-10"
            />
          </div>

          <div className="view-tabs overflow-x-auto max-w-full" role="group" aria-label="Filtrar passageiros">
            {(
              [
                ['todos', 'Todos'],
                ['pago_integralmente', 'Pagos'],
                ['parcialmente_pago', 'Parcial'],
                ['pendente', 'Pendentes'],
                ['cancelado', 'Cancelados'],
                ['lista_espera', 'Lista de espera'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
              >
                {label} ({filterCounts[key]})
              </button>
            ))}
          </div>
        </div>

        {filteredSummaries.length === 0 ? (
          <div className="empty-state">
            <Users className="w-8 h-8" />
            <h3>Nenhum passageiro encontrado neste filtro</h3>
            <p>
              Adicione reservas para gerenciar assentos, categorias e recebimentos.
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="occupancy-table mt-0!">
                <thead>
                  <tr>
                    <th>Participante</th>
                    <th>Contato</th>
                    <th>Categoria</th>
                    <th className="text-center!">Assento</th>
                    <th className="text-right!">Contratado</th>
                    <th className="text-right!">Pago</th>
                    <th className="text-right!">Saldo</th>
                    <th className="pl-4!">Reserva</th>
                    <th className="pr-0!">Financeiro</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSummaries.map((s) => (
                    <tr
                      key={s.participant.id}
                      onClick={() => {
                        setSelectedSummaryId(s.participant.id);
                        setEditSeatValue(s.participant.seatNumber);
                        setEditSeatOpen(false);
                        const firstRefundable = s.refundablePayments.find(
                          (p) => p.availableToRefundCents > 0
                        );
                        const paymentBlocked =
                          s.reservation.status === 'cancelada' ||
                          s.reservation.status === 'lista_espera';
                        if (paymentBlocked && firstRefundable) {
                          setPayType('estorno');
                          setPayAmountCents(firstRefundable.availableToRefundCents);
                        } else {
                          setPayType('pagamento');
                          setPayAmountCents(s.remainingBalanceCents);
                        }
                        setReversedTxId(firstRefundable?.transactionId || '');
                        setPayError('');
                      }}
                      className="cursor-pointer"
                    >
                      <td>
                        <p className="font-medium text-white">
                          {s.participant.fullName}
                        </p>
                        <small>
                          {s.participant.relationship}
                          {s.responsibleClient &&
                            s.responsibleClient.fullName !== s.participant.fullName &&
                            ` · Resp.: ${s.responsibleClient.fullName}`}
                        </small>
                      </td>
                      <td className="text-xs text-slate-300">
                        {s.participant.phone || s.responsibleClient?.whatsapp || '—'}
                      </td>
                      <td className="text-xs text-slate-300 capitalize">
                        {s.participant.category}
                        {!s.participant.isPaying && ' (Não pagante)'}
                      </td>
                      <td className="text-center font-mono text-xs font-semibold tabular-nums text-sky-300">
                        {s.participant.occupiesSeat
                          ? s.participant.seatNumber
                            ? `#${s.participant.seatNumber}`
                            : 'S/ assento'
                          : 'Colo'}
                      </td>
                      <td className="text-right font-mono text-xs tabular-nums text-slate-300">
                        {formatBRL(s.contractedCents)}
                      </td>
                      <td className="text-right font-mono text-xs tabular-nums text-emerald-400">
                        {formatBRL(s.netReceivedCents)}
                      </td>
                      <td className="text-right font-mono text-xs tabular-nums font-semibold text-amber-300">
                        {formatBRL(s.remainingBalanceCents)}
                      </td>
                      <td className="pl-4!">
                        <ReservationStatusLabel status={s.reservation.status} />
                      </td>
                      <td className="pr-0!">
                        <PaymentStatusLabel status={s.paymentStatus} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="occupancy-mobile-list">
              {filteredSummaries.map((s) => (
                <button
                  key={s.participant.id}
                  type="button"
                  onClick={() => {
                    setSelectedSummaryId(s.participant.id);
                    setEditSeatValue(s.participant.seatNumber);
                    setEditSeatOpen(false);
                    const firstRefundable = s.refundablePayments.find(
                      (p) => p.availableToRefundCents > 0
                    );
                    const paymentBlocked =
                      s.reservation.status === 'cancelada' ||
                      s.reservation.status === 'lista_espera';
                    if (paymentBlocked && firstRefundable) {
                      setPayType('estorno');
                      setPayAmountCents(firstRefundable.availableToRefundCents);
                    } else {
                      setPayType('pagamento');
                      setPayAmountCents(s.remainingBalanceCents);
                    }
                    setReversedTxId(firstRefundable?.transactionId || '');
                    setPayError('');
                  }}
                  className="occupancy-mobile-card"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-semibold text-sm text-white block truncate">
                        {s.participant.fullName}
                      </span>
                      <span className="text-[11px] text-slate-400 block capitalize truncate">
                        {s.participant.relationship} · {s.participant.category} ·{' '}
                        {s.participant.occupiesSeat
                          ? s.participant.seatNumber
                            ? `Poltrona #${s.participant.seatNumber}`
                            : 'S/ assento'
                          : 'Colo'}
                      </span>
                    </div>
                    <ReservationStatusLabel status={s.reservation.status} />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <PaymentStatusLabel status={s.paymentStatus} />
                    <span className="font-mono text-slate-300 text-[11px]">
                      {s.participant.phone || s.responsibleClient?.whatsapp || ''}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono pt-1.5 border-t border-white/10 tabular-nums">
                    <span className="text-slate-300">
                      Contr. {formatBRL(s.contractedCents)}
                    </span>
                    <span className="text-emerald-400">
                      Pago {formatBRL(s.netReceivedCents)}
                    </span>
                    <span className="text-amber-300 font-semibold">
                      Saldo {formatBRL(s.remainingBalanceCents)}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </>
        )}
      </section>

      {/* Modal/Drawer de Detalhe do Participante + Pagamentos/Estornos */}
      {selectedSummary && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/70 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#090f20]/95 backdrop-blur-2xl border-l border-white/15 text-slate-100 w-full max-w-xl h-full overflow-y-auto p-4 sm:p-6 shadow-2xl space-y-6">
            <div className="flex items-start justify-between border-b border-white/10 pb-4">
              <div>
                <h3 className="font-display text-lg font-semibold text-white">
                  {selectedSummary.participant.fullName}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5 capitalize">
                  {selectedSummary.participant.relationship} ·{' '}
                  {selectedSummary.participant.category}
                  {selectedSummary.participant.birthDate &&
                    ` · Nasc.: ${formatDateBR(selectedSummary.participant.birthDate)}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSummaryId(null)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-white/10 transition-colors"
                aria-label="Fechar detalhes"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Situacao da reserva vs financeira */}
            <div className="grid grid-cols-2 gap-4 bg-white/[0.04] border border-white/10 rounded-xl p-4 text-xs">
              <div>
                <span className="text-slate-400 block mb-1.5">Situação da reserva</span>
                <select
                  value={selectedSummary.reservation.status}
                  onChange={(e) =>
                    handleChangeReservationStatus(
                      selectedSummary.reservation.id,
                      e.target.value as ReservationStatus
                    )
                  }
                  className="odyssey-select text-xs! font-medium"
                >
                  <option value="confirmada">Confirmada</option>
                  <option value="pendente">Pendente</option>
                  <option value="lista_espera">Lista de espera</option>
                  <option value="cancelada">Cancelada</option>
                </select>
              </div>
              <div>
                <span className="text-slate-400 block mb-1.5">Situação financeira</span>
                <div className="pt-1.5">
                  <PaymentStatusLabel status={selectedSummary.paymentStatus} />
                </div>
              </div>
            </div>

            {/* Assento */}
            <div className="bg-white/[0.04] border border-white/10 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-xs font-medium text-slate-400">
                    Alocação de assento
                  </span>
                  <p className="text-sm font-mono font-semibold text-white mt-0.5">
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
                      className="text-xs font-medium text-sky-300 hover:text-sky-200 hover:underline"
                    >
                      {editSeatOpen ? 'Fechar mapa' : 'Alterar assento'}
                    </button>
                  )}
              </div>

              {editSeatOpen && (
                <div className="space-y-3 pt-3 border-t border-white/10">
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
                      className="odyssey-btn-primary px-3.5 py-1.5 text-xs"
                    >
                      Salvar poltrona
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Resumo Financeiro Individual */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 bg-white/[0.04] border border-white/10 rounded-xl">
                <span className="text-slate-400 block mb-1">Contratado</span>
                <span className="font-mono text-sm font-bold text-white tabular-nums">
                  {formatBRL(selectedSummary.contractedCents)}
                </span>
              </div>
              <div className="p-3 bg-white/[0.04] border border-white/10 rounded-xl">
                <span className="text-slate-400 block mb-1">Recebido líquido</span>
                <span className="font-mono text-sm font-bold text-emerald-400 tabular-nums">
                  {formatBRL(selectedSummary.netReceivedCents)}
                </span>
              </div>
              <div className="col-span-2 sm:col-span-1 p-3 bg-white/[0.04] border border-white/10 rounded-xl">
                <span className="text-slate-400 block mb-1">
                  {selectedSummary.pendingRefundCents > 0
                    ? 'A devolver'
                    : 'Saldo restante'}
                </span>
                <span className="font-mono text-sm font-bold text-amber-300 tabular-nums">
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
              className="bg-white/[0.04] border border-white/10 rounded-xl p-4 space-y-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-semibold text-white">
                  Registrar movimentação financeira
                </h4>
                <div className="view-tabs" role="group" aria-label="Tipo de movimentação">
                  <button
                    type="button"
                    aria-pressed={payType === 'pagamento'}
                    disabled={
                      selectedSummary.reservation.status === 'cancelada' ||
                      selectedSummary.reservation.status === 'lista_espera'
                    }
                    onClick={() => {
                      setPayType('pagamento');
                      setPayAmountCents(selectedSummary.remainingBalanceCents);
                      setPayError('');
                    }}
                  >
                    Pagamento
                  </button>
                  <button
                    type="button"
                    aria-pressed={payType === 'estorno'}
                    onClick={() => {
                      setPayType('estorno');
                      const firstRefundable = availableRefundOptions[0];
                      setReversedTxId(firstRefundable?.transactionId || '');
                      setPayAmountCents(firstRefundable?.availableToRefundCents || 0);
                      setPayError('');
                    }}
                  >
                    Estorno
                  </button>
                </div>
              </div>

              {(selectedSummary.reservation.status === 'cancelada' ||
                selectedSummary.reservation.status === 'lista_espera') &&
                payType === 'pagamento' && (
                  <p className="text-xs text-amber-200 bg-amber-500/10 border border-amber-400/25 rounded-lg p-2.5">
                    {selectedSummary.reservation.status === 'lista_espera'
                      ? 'Reserva em lista de espera não aceita novo recebimento. Altere a situação para pendente ou confirmada antes de registrar pagamento.'
                      : 'Reserva cancelada não aceita novo recebimento. Utilize a aba Estorno caso haja saldo líquido a devolver.'}
                  </p>
                )}

              {payError && (
                <p className="text-xs text-red-200 bg-red-500/15 border border-red-400/30 rounded-lg p-2.5">
                  {payError}
                </p>
              )}

              {payType === 'estorno' && (
                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    Pagamento de origem a estornar *
                  </label>
                  {availableRefundOptions.length === 0 ? (
                    <p className="text-xs text-slate-400 bg-white/[0.03] border border-white/10 rounded-lg p-2.5">
                      Nenhum pagamento com saldo disponível para estorno.
                    </p>
                  ) : (
                    <select
                      value={reversedTxId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setReversedTxId(nextId);
                        const opt = availableRefundOptions.find(
                          (o) => o.transactionId === nextId
                        );
                        if (opt) setPayAmountCents(opt.availableToRefundCents);
                      }}
                      className="odyssey-select text-xs!"
                    >
                      {availableRefundOptions.map((opt) => (
                        <option key={opt.transactionId} value={opt.transactionId}>
                          {formatDateBR(opt.date)} · {opt.description || 'Pagamento'} · Disponível:{' '}
                          {formatBRL(opt.availableToRefundCents)}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    Valor
                  </label>
                  <MoneyInput
                    valueCents={payAmountCents}
                    onChangeCents={setPayAmountCents}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    Data
                  </label>
                  <input
                    type="date"
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="odyssey-input text-xs! font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    Forma
                  </label>
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                    className="odyssey-select text-xs!"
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
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  {payType === 'estorno' ? (
                    <>
                      Motivo do estorno <span className="text-red-400">*</span>
                    </>
                  ) : (
                    'Descrição / Motivo'
                  )}
                </label>
                <input
                  type="text"
                  value={payDesc}
                  onChange={(e) => setPayDesc(e.target.value)}
                  required={payType === 'estorno'}
                  placeholder={
                    payType === 'pagamento'
                      ? 'Ex: Entrada 50%, Quitação via PIX...'
                      : 'Ex: Estorno por cancelamento / ajuste...'
                  }
                  className="odyssey-input text-xs!"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={
                    (payType === 'estorno' && availableRefundOptions.length === 0) ||
                    (payType === 'pagamento' &&
                      (selectedSummary.reservation.status === 'cancelada' ||
                        selectedSummary.reservation.status === 'lista_espera'))
                  }
                  className={`px-4 py-2 text-xs ${
                    payType === 'estorno' ? 'odyssey-btn-danger' : 'odyssey-btn-primary'
                  }`}
                >
                  {payType === 'pagamento' ? 'Registrar pagamento' : 'Confirmar estorno'}
                </button>
              </div>
            </form>

            {/* Historico imutavel */}
            <div className="space-y-2.5">
              <h4 className="text-xs font-semibold text-white">
                Histórico de movimentações (auditável)
              </h4>
              {selectedSummary.transactions.length === 0 ? (
                <p className="text-xs text-slate-400">
                  Nenhuma movimentação registrada ainda.
                </p>
              ) : (
                <div className="bg-white/[0.03] border border-white/10 rounded-xl divide-y divide-white/10">
                  {selectedSummary.transactions.map((tx) => (
                    <div
                      key={tx.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <p className="font-medium text-white">
                          {tx.type === 'estorno' ? 'Estorno: ' : ''}
                          {tx.description}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {formatDateBR(tx.date)} · {PAYMENT_METHOD_LABELS[tx.method]}
                        </p>
                      </div>
                      <span
                        className={`font-mono font-semibold tabular-nums ${
                          tx.type === 'estorno' ? 'text-red-400' : 'text-emerald-400'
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
