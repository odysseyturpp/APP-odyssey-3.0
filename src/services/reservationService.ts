import {
  Participant,
  ParticipantFinancialSummary,
  PaymentMethod,
  PaymentTransaction,
  Reservation,
  ReservationStatus,
} from '../types/domain';
import { RepositoryContainer } from '../repositories/interfaces';
import { defaultRepositories } from '../repositories/localRepositories';
import { generateId } from '../repositories/localStorageDb';
import {
  computeContractedValueCents,
  computeParticipantFinancialSummary,
  normalizeCPF,
  normalizeSeatNumber,
  validatePaymentTransaction,
  validateSeatAllocation,
} from '../domain/rules';
import { findActiveCpfConflictInExcursion } from '../domain/closingEngine';
import { todayISO } from '../domain/dates';

export interface ParticipantDraftInput {
  id?: string;
  clientId?: string;
  fullName: string;
  cpf: string;
  birthDate: string;
  phone: string;
  relationship: string;
  category: Participant['category'];
  occupiesSeat: boolean;
  isPaying: boolean;
  seatNumber: string | null;
  individualTariffCents: number;
  discountCents: number;
  notes: string;
}

export interface CreateReservationInput {
  excursionId: string;
  responsibleClientId: string;
  status: ReservationStatus;
  boardingPointId?: string;
  notes: string;
  participants: ParticipantDraftInput[];
}

export class ReservationService {
  private repos: RepositoryContainer;

  constructor(repos: RepositoryContainer = defaultRepositories) {
    this.repos = repos;
  }

  private async executeAtomic<T>(
    operation: (repos: RepositoryContainer) => Promise<T>
  ): Promise<T> {
    if (this.repos.runAtomic) {
      return this.repos.runAtomic(operation);
    }
    return operation(this.repos);
  }

  async createReservation(
    input: CreateReservationInput
  ): Promise<{ reservation?: Reservation; participants?: Participant[]; error?: string }> {
    return this.executeAtomic(async (repos) => {
      const excursion = await repos.excursions.getById(input.excursionId);
      if (!excursion) {
        return { error: 'Excursão não encontrada.' };
      }
      if (excursion.status === 'cancelada') {
        return { error: 'Não é possível criar reservas em uma excursão cancelada.' };
      }
      if (!input.responsibleClientId) {
        return { error: 'Selecione o cliente responsável pela reserva.' };
      }
      if (!input.participants.length) {
        return { error: 'Adicione pelo menos um participante à reserva.' };
      }

      const [existingReservations, existingParticipants, existingDirectPassengers] = await Promise.all([
        repos.reservations.getReservationsByExcursion(input.excursionId),
        repos.reservations.getParticipantsByExcursion(input.excursionId),
        repos.directPassengers.getByExcursionId(input.excursionId),
      ]);

      const now = new Date().toISOString();
      const reservationId = generateId('res');
      const reservation: Reservation = {
        id: reservationId,
        excursionId: input.excursionId,
        responsibleClientId: input.responsibleClientId,
        status: input.status,
        boardingPointId: input.boardingPointId,
        notes: input.notes.trim(),
        createdAt: now,
        updatedAt: now,
      };

      const newParticipants: Participant[] = [];
      const seenSeatsInBatch = new Set<string>();
      const seenCpfsInBatch = new Set<string>();
      const simulatedReservations = [...existingReservations, reservation];
      const simulatedParticipants = [...existingParticipants];

      for (const pInput of input.participants) {
        if (!pInput.fullName.trim()) {
          return { error: 'Todos os participantes devem ter nome informado.' };
        }

        const pCpfDigits = normalizeCPF(pInput.cpf);
        if (pCpfDigits && input.status !== 'cancelada') {
          if (seenCpfsInBatch.has(pCpfDigits)) {
            return {
              error: `O CPF de ${pInput.fullName} foi informado para mais de um participante nesta reserva.`,
            };
          }
          seenCpfsInBatch.add(pCpfDigits);
          const conflict = findActiveCpfConflictInExcursion({
            cpf: pCpfDigits,
            directPassengers: existingDirectPassengers,
            reservations: existingReservations,
            participants: existingParticipants,
          });
          if (conflict) {
            return {
              error: `Este CPF já está cadastrado nesta excursão para ${conflict.conflictName}.`,
            };
          }
        }

        const normalizedSeat =
          input.status === 'cancelada' || input.status === 'lista_espera'
            ? null
            : pInput.occupiesSeat
              ? normalizeSeatNumber(pInput.seatNumber)
              : null;

        if (normalizedSeat) {
          if (seenSeatsInBatch.has(normalizedSeat)) {
            return {
              error: `O assento ${normalizedSeat} foi selecionado para mais de um participante nesta reserva.`,
            };
          }
          seenSeatsInBatch.add(normalizedSeat);
        }

        const seatCheck = validateSeatAllocation({
          excursion,
          reservations: simulatedReservations,
          participants: simulatedParticipants,
          targetReservationStatus: input.status,
          targetSeatNumber: normalizedSeat,
          occupiesSeat: pInput.occupiesSeat,
        });

        if (!seatCheck.valid) {
          return { error: seatCheck.error };
        }

        const isPayingEffective =
          pInput.isPaying &&
          pInput.category !== 'cortesia' &&
          pInput.category !== 'gratuito';

        const participant: Participant = {
          id: generateId('part'),
          reservationId,
          excursionId: input.excursionId,
          clientId: pInput.clientId,
          fullName: pInput.fullName.trim(),
          cpf: pInput.cpf.trim(),
          birthDate: pInput.birthDate,
          phone: pInput.phone.trim(),
          relationship: pInput.relationship || 'Titular',
          category: pInput.category,
          occupiesSeat: pInput.occupiesSeat,
          isPaying: isPayingEffective,
          seatNumber: normalizedSeat,
          individualTariffCents: isPayingEffective ? Math.max(0, pInput.individualTariffCents) : 0,
          discountCents: isPayingEffective ? Math.max(0, pInput.discountCents) : 0,
          contractedValueCents: computeContractedValueCents(
            isPayingEffective,
            pInput.individualTariffCents,
            pInput.discountCents
          ),
          notes: pInput.notes.trim(),
          createdAt: now,
          updatedAt: now,
        };

        newParticipants.push(participant);
        simulatedParticipants.push(participant);
      }

      let reservationSaved = false;
      const savedParticipantIds: string[] = [];

      try {
        await repos.reservations.saveReservation(reservation);
        reservationSaved = true;
        for (const part of newParticipants) {
          await repos.reservations.saveParticipant(part);
          savedParticipantIds.push(part.id);
        }
      } catch (err) {
        // Compensacao explicita caso o repositorio subjacente nao possua transacao atomica
        for (const savedPartId of savedParticipantIds.reverse()) {
          try {
            await repos.reservations.deleteParticipant(savedPartId);
          } catch {
            // Ignora falha secundaria na compensacao para preservar erro original
          }
        }
        if (reservationSaved) {
          try {
            await repos.reservations.deleteReservation(reservation.id);
          } catch {
            // Ignora falha secundaria na compensacao para preservar erro original
          }
        }
        throw err;
      }

      return { reservation, participants: newParticipants };
    });
  }

  async updateReservationStatus(
    reservationId: string,
    newStatus: ReservationStatus
  ): Promise<{ reservation?: Reservation; error?: string }> {
    return this.executeAtomic(async (repos) => {
      const reservation = await repos.reservations.getReservationById(reservationId);
      if (!reservation) return { error: 'Reserva não encontrada.' };

      const excursion = await repos.excursions.getById(reservation.excursionId);
      if (!excursion) return { error: 'Excursão não encontrada.' };

      const [allRes, allPart, allDirect] = await Promise.all([
        repos.reservations.getReservationsByExcursion(reservation.excursionId),
        repos.reservations.getParticipantsByExcursion(reservation.excursionId),
        repos.directPassengers.getByExcursionId(reservation.excursionId),
      ]);

      const resParticipants = allPart.filter((p) => p.reservationId === reservationId);

      // Se reativar de cancelada/lista de espera para pendente/confirmada, validar capacidade e CPF ativo
      if (newStatus !== 'cancelada' && reservation.status === 'cancelada') {
        for (const p of resParticipants) {
          if (normalizeCPF(p.cpf)) {
            const cpfConflict = findActiveCpfConflictInExcursion({
              cpf: p.cpf,
              directPassengers: allDirect,
              reservations: allRes,
              participants: allPart,
              ignoreReservationId: reservationId,
            });
            if (cpfConflict) {
              return {
                error: `Não é possível reativar a reserva: o CPF de ${p.fullName} já está ativo nesta excursão para ${cpfConflict.conflictName}.`,
              };
            }
          }
        }
      }

      if (
        (newStatus === 'confirmada' || newStatus === 'pendente') &&
        (reservation.status === 'cancelada' || reservation.status === 'lista_espera')
      ) {
        const simulatedParticipants = [...allPart];
        const simulatedRes = allRes.map((r) =>
          r.id === reservationId ? { ...r, status: newStatus } : r
        );
        for (const p of resParticipants) {
          const check = validateSeatAllocation({
            excursion,
            reservations: simulatedRes,
            participants: simulatedParticipants,
            targetReservationStatus: newStatus,
            targetParticipantId: p.id,
            targetSeatNumber: p.seatNumber,
            occupiesSeat: p.occupiesSeat,
          });
          if (!check.valid) {
            return { error: check.error };
          }
        }
      }

      const now = new Date().toISOString();
      const updated: Reservation = {
        ...reservation,
        status: newStatus,
        updatedAt: now,
      };

      const participantsToClear =
        newStatus === 'cancelada' || newStatus === 'lista_espera'
          ? resParticipants.filter((p) => Boolean(p.seatNumber))
          : [];

      let reservationUpdated = false;
      const modifiedOriginals: Participant[] = [];

      try {
        await repos.reservations.saveReservation(updated);
        reservationUpdated = true;

        // Se cancelar ou mover para lista de espera, libera assentos ocupados preservando dados financeiros
        for (const p of participantsToClear) {
          await repos.reservations.saveParticipant({
            ...p,
            seatNumber: null,
            updatedAt: now,
          });
          modifiedOriginals.push(p);
        }
      } catch (err) {
        for (const originalPart of modifiedOriginals.reverse()) {
          try {
            await repos.reservations.saveParticipant(originalPart);
          } catch {
            // Ignora falha secundaria na compensacao
          }
        }
        if (reservationUpdated) {
          try {
            await repos.reservations.saveReservation(reservation);
          } catch {
            // Ignora falha secundaria na compensacao
          }
        }
        throw err;
      }

      return { reservation: updated };
    });
  }

  async updateParticipant(
    participantId: string,
    updates: Partial<
      Pick<
        Participant,
        | 'fullName'
        | 'cpf'
        | 'birthDate'
        | 'phone'
        | 'relationship'
        | 'category'
        | 'occupiesSeat'
        | 'isPaying'
        | 'seatNumber'
        | 'individualTariffCents'
        | 'discountCents'
        | 'notes'
      >
    >
  ): Promise<{ participant?: Participant; error?: string }> {
    const existing = await this.repos.reservations.getParticipantById(participantId);
    if (!existing) return { error: 'Participante não encontrado.' };

    const reservation = await this.repos.reservations.getReservationById(existing.reservationId);
    const excursion = await this.repos.excursions.getById(existing.excursionId);
    if (!reservation || !excursion) {
      return { error: 'Reserva ou excursão associada não encontrada.' };
    }

    const [allRes, allPart, allDirect] = await Promise.all([
      this.repos.reservations.getReservationsByExcursion(existing.excursionId),
      this.repos.reservations.getParticipantsByExcursion(existing.excursionId),
      this.repos.directPassengers.getByExcursionId(existing.excursionId),
    ]);

    const nextCpf = normalizeCPF(updates.cpf ?? existing.cpf);
    if (nextCpf && reservation.status !== 'cancelada') {
      const cpfConflict = findActiveCpfConflictInExcursion({
        cpf: nextCpf,
        directPassengers: allDirect,
        reservations: allRes,
        participants: allPart,
        ignoreParticipantId: existing.id,
      });
      if (cpfConflict) {
        return {
          error: `Este CPF já está cadastrado nesta excursão para ${cpfConflict.conflictName}.`,
        };
      }
    }

    const nextOccupiesSeat = updates.occupiesSeat ?? existing.occupiesSeat;
    const nextSeatNumber =
      updates.seatNumber !== undefined
        ? normalizeSeatNumber(updates.seatNumber)
        : nextOccupiesSeat
          ? normalizeSeatNumber(existing.seatNumber)
          : null;

    const seatCheck = validateSeatAllocation({
      excursion,
      reservations: allRes,
      participants: allPart,
      targetReservationStatus: reservation.status,
      targetParticipantId: existing.id,
      targetSeatNumber: nextSeatNumber,
      occupiesSeat: nextOccupiesSeat,
    });

    if (!seatCheck.valid) {
      return { error: seatCheck.error };
    }

    const nextCategory = updates.category ?? existing.category;
    const rawIsPaying = updates.isPaying ?? existing.isPaying;
    const nextIsPaying =
      rawIsPaying && nextCategory !== 'cortesia' && nextCategory !== 'gratuito';

    const nextTariff = nextIsPaying
      ? Math.max(0, updates.individualTariffCents ?? existing.individualTariffCents)
      : 0;
    const nextDiscount = nextIsPaying
      ? Math.max(0, updates.discountCents ?? existing.discountCents)
      : 0;

    const nextContracted = computeContractedValueCents(
      nextIsPaying,
      nextTariff,
      nextDiscount
    );

    // Verifica se novo valor contratado ficaria menor que total liquido ja pago
    const partPayments = await this.repos.payments.getByParticipantId(existing.id);
    const currentSummary = computeParticipantFinancialSummary(
      existing,
      reservation,
      partPayments
    );
    if (nextContracted < currentSummary.netReceivedCents && reservation.status !== 'cancelada') {
      return {
        error:
          'O novo valor contratado é inferior ao valor já recebido. Registre um estorno antes de reduzir a tarifa.',
      };
    }

    const saved: Participant = {
      ...existing,
      ...updates,
      fullName: (updates.fullName ?? existing.fullName).trim(),
      cpf: (updates.cpf ?? existing.cpf).trim(),
      phone: (updates.phone ?? existing.phone).trim(),
      notes: (updates.notes ?? existing.notes).trim(),
      category: nextCategory,
      occupiesSeat: nextOccupiesSeat,
      seatNumber: nextSeatNumber,
      isPaying: nextIsPaying,
      individualTariffCents: nextTariff,
      discountCents: nextDiscount,
      contractedValueCents: nextContracted,
      updatedAt: new Date().toISOString(),
    };

    await this.repos.reservations.saveParticipant(saved);
    return { participant: saved };
  }

  async addPaymentOrRefund(params: {
    participantId: string;
    type: 'pagamento' | 'estorno';
    amountCents: number;
    date?: string;
    method: PaymentMethod;
    description: string;
    notes?: string;
    reversedTransactionId?: string;
  }): Promise<{
    transaction?: PaymentTransaction;
    summary?: ParticipantFinancialSummary;
    error?: string;
  }> {
    const participant = await this.repos.reservations.getParticipantById(params.participantId);
    if (!participant) return { error: 'Participante não encontrado.' };

    const reservation = await this.repos.reservations.getReservationById(participant.reservationId);
    if (!reservation) return { error: 'Reserva não encontrada.' };
    if (reservation.excursionId !== participant.excursionId) {
      return { error: 'Inconsistência entre participante e excursão da reserva.' };
    }

    const excursion = await this.repos.excursions.getById(participant.excursionId);
    if (!excursion) return { error: 'Excursão associada não encontrada.' };

    const existingPayments = await this.repos.payments.getByParticipantId(participant.id);
    const summary = computeParticipantFinancialSummary(
      participant,
      reservation,
      existingPayments
    );

    const validation = validatePaymentTransaction({
      summary,
      type: params.type,
      amountCents: params.amountCents,
      reversedTransactionId: params.reversedTransactionId,
      description: params.description,
      notes: params.notes,
    });

    if (!validation.valid) {
      return { error: validation.error };
    }

    const tx: PaymentTransaction = {
      id: generateId('pay'),
      excursionId: participant.excursionId,
      reservationId: participant.reservationId,
      participantId: participant.id,
      type: params.type,
      amountCents: params.amountCents,
      date: params.date || todayISO(),
      method: params.method,
      description:
        params.description.trim() ||
        (params.type === 'pagamento' ? 'Recebimento de parcela' : params.notes?.trim() || ''),
      notes: (params.notes || '').trim(),
      reversedTransactionId: params.reversedTransactionId,
      createdAt: new Date().toISOString(),
    };

    await this.repos.payments.append(tx);

    const updatedSummary = computeParticipantFinancialSummary(
      participant,
      reservation,
      [...existingPayments, tx]
    );

    return { transaction: tx, summary: updatedSummary };
  }
}

export const defaultReservationService = new ReservationService();
