import {
  CostItem,
  Excursion,
  ExcursionComputedStatus,
  ExcursionFinancialRollup,
  ExcursionOccupancySummary,
  OperationalAlert,
  ParticipantFinancialSummary,
} from '../types/domain';
import { RepositoryContainer } from '../repositories/interfaces';
import { defaultRepositories } from '../repositories/localRepositories';
import { generateId } from '../repositories/localStorageDb';
import {
  calculateNights,
  computeExcursionStatus,
  daysUntilDate,
  todayISO,
  validateExcursionDates,
} from '../domain/dates';
import {
  DEFAULT_PRICING_CONFIG,
  derivePassengerMixFromBookings,
  evaluateExcursionPricing,
  PricingEngineResult,
} from '../domain/pricingEngine';
import {
  canPhysicallyDeleteExcursion,
  computeExcursionFinancialRollup,
  computeExcursionOccupancy,
  computeParticipantFinancialSummary,
} from '../domain/rules';

export interface ExcursionOverviewItem {
  excursion: Excursion;
  computedStatus: ExcursionComputedStatus;
  occupancy: ExcursionOccupancySummary;
  financial: ExcursionFinancialRollup;
  costsCount: number;
  totalCostsCents: number;
}

export interface DashboardSnapshot {
  totalExcursions: number;
  upcomingCount: number;
  inProgressOrCompletedCount: number;
  cancelledCount: number;
  draftCount: number;
  confirmedPassengersTotal: number;
  availableSeatsUpcomingTotal: number;
  contractedSalesTotalCents: number;
  receivedTotalCents: number;
  pendingReceivablesTotalCents: number;
  pendingRefundsTotalCents: number;
  upcomingExcursions: ExcursionOverviewItem[];
  calendarExcursions: ExcursionOverviewItem[];
  alerts: OperationalAlert[];
}

export interface ExcursionDetailBundle {
  excursion: Excursion;
  computedStatus: ExcursionComputedStatus;
  costs: CostItem[];
  pricing: PricingEngineResult;
  occupancy: ExcursionOccupancySummary;
  financial: ExcursionFinancialRollup;
  participantSummaries: ParticipantFinancialSummary[];
}

export function createEmptyExcursionDraft(prefilledDate?: string): Omit<Excursion, 'id' | 'createdAt' | 'updatedAt'> {
  const baseDate = prefilledDate || todayISO();
  return {
    name: '',
    primaryDestination: null,
    additionalDestinations: [],
    description: '',
    notes: '',
    modality: 'bate_e_volta',
    departureDate: baseDate,
    departureTime: '06:00',
    returnDate: baseDate,
    returnTime: '20:00',
    nightsCount: 0,
    lodging: {
      passengerLodging: '',
      teamLodging: '',
      lodgingNotes: '',
    },
    boardingPoints: [],
    transport: {
      type: 'onibus',
      supplier: '',
      vehicleId: '',
      totalCapacity: 44,
      blockedSeats: [],
      notes: '',
    },
    originCity: '',
    itineraryStops: [],
    pricingConfig: { ...DEFAULT_PRICING_CONFIG },
    status: 'rascunho',
  };
}

export class ExcursionService {
  private repos: RepositoryContainer;

  constructor(repos: RepositoryContainer = defaultRepositories) {
    this.repos = repos;
  }

  async listOverviews(referenceNow: Date = new Date()): Promise<ExcursionOverviewItem[]> {
    const [excursions, allCosts, allReservations, allParticipants, allPayments, allClients] =
      await Promise.all([
        this.repos.excursions.getAll(),
        this.repos.costs.getAll(),
        this.repos.reservations.getAllReservations(),
        this.repos.reservations.getAllParticipants(),
        this.repos.payments.getAll(),
        this.repos.clients.getAll(),
      ]);

    const clientMap = new Map(allClients.map((c) => [c.id, c]));

    return excursions
      .map((excursion) => {
        const computedStatus = computeExcursionStatus(excursion, referenceNow);
        const exCosts = allCosts.filter((c) => c.excursionId === excursion.id);
        const exRes = allReservations.filter((r) => r.excursionId === excursion.id);
        const exPart = allParticipants.filter((p) => p.excursionId === excursion.id);
        const exPay = allPayments.filter((p) => p.excursionId === excursion.id);

        const occupancy = computeExcursionOccupancy(excursion, exRes, exPart);
        const resMap = new Map(exRes.map((r) => [r.id, r]));

        const summaries: ParticipantFinancialSummary[] = [];
        for (const p of exPart) {
          const r = resMap.get(p.reservationId);
          if (!r) continue;
          summaries.push(
            computeParticipantFinancialSummary(
              p,
              r,
              exPay,
              clientMap.get(r.responsibleClientId)
            )
          );
        }

        const financial = computeExcursionFinancialRollup(summaries);
        const mix = derivePassengerMixFromBookings(exRes, exPart);
        const pricing = evaluateExcursionPricing({
          excursion,
          costs: exCosts,
          passengerMix: mix,
        });

        return {
          excursion,
          computedStatus,
          occupancy,
          financial,
          costsCount: exCosts.length,
          totalCostsCents: pricing.totalCostsCents,
        };
      })
      .sort((a, b) =>
        `${a.excursion.departureDate}_${a.excursion.departureTime}`.localeCompare(
          `${b.excursion.departureDate}_${b.excursion.departureTime}`
        )
      );
  }

  async getDashboardSnapshot(referenceNow: Date = new Date()): Promise<DashboardSnapshot> {
    const overviews = await this.listOverviews(referenceNow);

    let upcomingCount = 0;
    let inProgressOrCompletedCount = 0;
    let cancelledCount = 0;
    let draftCount = 0;
    let confirmedPassengersTotal = 0;
    let availableSeatsUpcomingTotal = 0;
    let contractedSalesTotalCents = 0;
    let receivedTotalCents = 0;
    let pendingReceivablesTotalCents = 0;
    let pendingRefundsTotalCents = 0;

    const upcomingExcursions: ExcursionOverviewItem[] = [];
    const calendarExcursions: ExcursionOverviewItem[] = [];
    const alerts: OperationalAlert[] = [];

    for (const item of overviews) {
      const { excursion, computedStatus, occupancy, financial } = item;

      if (computedStatus === 'cancelada') {
        cancelledCount++;
        receivedTotalCents += financial.receivedCents;
        pendingRefundsTotalCents += financial.pendingRefundsCents;
        continue;
      }

      if (computedStatus === 'rascunho') {
        draftCount++;
      } else if (computedStatus === 'proxima') {
        upcomingCount++;
        upcomingExcursions.push(item);
        availableSeatsUpcomingTotal += occupancy.availableSeatsCount;
      } else if (
        computedStatus === 'em_andamento' ||
        computedStatus === 'realizada'
      ) {
        inProgressOrCompletedCount++;
      }

      calendarExcursions.push(item);

      confirmedPassengersTotal += occupancy.confirmedPassengersCount;
      contractedSalesTotalCents += financial.contractedRevenueCents;
      receivedTotalCents += financial.receivedCents;
      pendingReceivablesTotalCents += financial.pendingCents;
      pendingRefundsTotalCents += financial.pendingRefundsCents;

      // Geracao de alertas operacionais reais
      const displayName =
        excursion.name || excursion.primaryDestination?.name || 'Excursão sem nome';

      if (computedStatus === 'proxima') {
        const daysLeft = daysUntilDate(excursion.departureDate, referenceNow);
        if (daysLeft !== null && daysLeft >= 0 && daysLeft <= 7) {
          alerts.push({
            id: `alert_soon_${excursion.id}`,
            severity: daysLeft <= 2 ? 'warning' : 'info',
            type: 'proxima',
            excursionId: excursion.id,
            excursionName: displayName,
            title:
              daysLeft === 0
                ? 'Saída hoje'
                : daysLeft === 1
                  ? 'Saída amanhã'
                  : `Saída em ${daysLeft} dias`,
            description: `${excursion.departureTime} · ${occupancy.confirmedPassengersCount} confirmados`,
          });
        }

        if (
          occupancy.operationalCapacity > 0 &&
          occupancy.availableSeatsCount > 0 &&
          (occupancy.availableSeatsCount <= 3 ||
            occupancy.availableSeatsCount / occupancy.operationalCapacity <= 0.15)
        ) {
          alerts.push({
            id: `alert_seats_${excursion.id}`,
            severity: 'warning',
            type: 'poucas_vagas',
            excursionId: excursion.id,
            excursionName: displayName,
            title: `Poucas vagas (${occupancy.availableSeatsCount} restantes)`,
            description: `${occupancy.confirmedSeatsCount + occupancy.pendingSeatsCount} de ${occupancy.operationalCapacity} assentos alocados.`,
          });
        }
      }

      if (financial.pendingCents > 0 && computedStatus !== 'rascunho') {
        alerts.push({
          id: `alert_pay_${excursion.id}`,
          severity: 'warning',
          type: 'pagamento_pendente',
          excursionId: excursion.id,
          excursionName: displayName,
          title: 'Pagamentos de passageiros pendentes',
          description: `Saldo pendente de recebimento nesta excursão.`,
        });
      }

      const missingReasons: string[] = [];
      if (!excursion.primaryDestination) missingReasons.push('destino');
      if (excursion.boardingPoints.length === 0) missingReasons.push('locais de embarque');
      if (excursion.transport.totalCapacity <= 0) missingReasons.push('capacidade do veículo');
      if (computedStatus === 'rascunho' || missingReasons.length > 0) {
        alerts.push({
          id: `alert_info_${excursion.id}`,
          severity: computedStatus === 'rascunho' ? 'info' : 'danger',
          type: 'info_incompleta',
          excursionId: excursion.id,
          excursionName: displayName,
          title:
            computedStatus === 'rascunho'
              ? 'Excursão salva como rascunho'
              : 'Informações essenciais pendentes',
          description:
            missingReasons.length > 0
              ? `Pendente: ${missingReasons.join(', ')}.`
              : 'Finalize os dados e publique como ativa.',
        });
      }
    }

    return {
      totalExcursions: overviews.length,
      upcomingCount,
      inProgressOrCompletedCount,
      cancelledCount,
      draftCount,
      confirmedPassengersTotal,
      availableSeatsUpcomingTotal,
      contractedSalesTotalCents,
      receivedTotalCents,
      pendingReceivablesTotalCents,
      pendingRefundsTotalCents,
      upcomingExcursions,
      calendarExcursions,
      alerts,
    };
  }

  async getExcursionDetail(
    excursionId: string,
    referenceNow: Date = new Date()
  ): Promise<ExcursionDetailBundle | null> {
    const excursion = await this.repos.excursions.getById(excursionId);
    if (!excursion) return null;

    const [costs, reservations, participants, payments, clients] = await Promise.all([
      this.repos.costs.getByExcursionId(excursionId),
      this.repos.reservations.getReservationsByExcursion(excursionId),
      this.repos.reservations.getParticipantsByExcursion(excursionId),
      this.repos.payments.getByExcursionId(excursionId),
      this.repos.clients.getAll(),
    ]);

    const clientMap = new Map(clients.map((c) => [c.id, c]));
    const resMap = new Map(reservations.map((r) => [r.id, r]));

    const participantSummaries: ParticipantFinancialSummary[] = [];
    for (const p of participants) {
      const r = resMap.get(p.reservationId);
      if (!r) continue;
      participantSummaries.push(
        computeParticipantFinancialSummary(
          p,
          r,
          payments,
          clientMap.get(r.responsibleClientId)
        )
      );
    }

    const mix =
      excursion.pricingConfig.simulatedMix ??
      derivePassengerMixFromBookings(reservations, participants);

    const pricing = evaluateExcursionPricing({
      excursion,
      costs,
      passengerMix: mix,
    });

    const occupancy = computeExcursionOccupancy(excursion, reservations, participants);
    const financial = computeExcursionFinancialRollup(participantSummaries);
    const computedStatus = computeExcursionStatus(excursion, referenceNow);

    return {
      excursion,
      computedStatus,
      costs,
      pricing,
      occupancy,
      financial,
      participantSummaries,
    };
  }

  async saveExcursion(
    data: Omit<Excursion, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
    options: { allowDraft?: boolean } = {}
  ): Promise<{ excursion?: Excursion; errors?: Record<string, string> }> {
    const errors: Record<string, string> = {};
    const isDraft = options.allowDraft || data.status === 'rascunho';

    const dateCheck = validateExcursionDates(
      data.departureDate,
      data.departureTime,
      data.returnDate,
      data.returnTime,
      data.modality
    );

    if (!dateCheck.valid) {
      Object.assign(errors, dateCheck.errors);
    }

    if (!isDraft) {
      if (!data.name.trim() && !data.primaryDestination?.name) {
        errors.name = 'Informe o nome da excursão ou o destino principal.';
      }
      if (!data.primaryDestination) {
        errors.primaryDestination = 'Selecione ou cadastre o destino principal.';
      }
      if (data.transport.totalCapacity <= 0) {
        errors.totalCapacity = 'A capacidade do transporte deve ser maior que zero.';
      }
    }

    if (Object.keys(errors).length > 0) {
      return { errors };
    }

    const existing = data.id ? await this.repos.excursions.getById(data.id) : null;
    const now = new Date().toISOString();

    const nightsCount =
      data.modality === 'pernoite'
        ? Math.max(
            data.nightsCount || 0,
            calculateNights(data.departureDate, data.returnDate, data.modality)
          )
        : calculateNights(data.departureDate, data.returnDate, data.modality);

    const normalizedName =
      data.name.trim() || data.primaryDestination?.name || 'Nova Excursão';

    const excursion: Excursion = {
      ...data,
      id: existing?.id ?? data.id ?? generateId('exc'),
      name: normalizedName,
      nightsCount,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    await this.repos.excursions.save(excursion);
    return { excursion };
  }

  async cancelExcursion(
    excursionId: string,
    reason: string
  ): Promise<{ excursion?: Excursion; error?: string }> {
    const existing = await this.repos.excursions.getById(excursionId);
    if (!existing) {
      return { error: 'Excursão não encontrada.' };
    }

    const now = new Date().toISOString();
    const updated: Excursion = {
      ...existing,
      status: 'cancelada',
      cancellationReason: reason.trim() || 'Cancelada operacionalmente',
      cancelledAt: now,
      updatedAt: now,
    };

    await this.repos.excursions.save(updated);
    return { excursion: updated };
  }

  async reactivateExcursion(
    excursionId: string
  ): Promise<{ excursion?: Excursion; error?: string }> {
    const existing = await this.repos.excursions.getById(excursionId);
    if (!existing) return { error: 'Excursão não encontrada.' };

    const updated: Excursion = {
      ...existing,
      status: 'ativa',
      cancellationReason: undefined,
      cancelledAt: undefined,
      updatedAt: new Date().toISOString(),
    };
    await this.repos.excursions.save(updated);
    return { excursion: updated };
  }

  async deleteExcursion(excursionId: string): Promise<{ deleted: boolean; error?: string }> {
    const [reservations, payments, costs] = await Promise.all([
      this.repos.reservations.getReservationsByExcursion(excursionId),
      this.repos.payments.getByExcursionId(excursionId),
      this.repos.costs.getByExcursionId(excursionId),
    ]);

    const effectiveCostsCount = costs.filter((c) => c.status !== 'previsto').length;
    const guard = canPhysicallyDeleteExcursion({
      reservationsCount: reservations.length,
      paymentsCount: payments.length,
      costsWithEffectiveHistoryCount: effectiveCostsCount,
    });

    if (!guard.allowed) {
      return { deleted: false, error: guard.reason };
    }

    if (this.repos.runAtomic) {
      await this.repos.runAtomic(async (repos) => {
        await repos.costs.deleteByExcursionId(excursionId);
        await repos.excursions.delete(excursionId);
      });
    } else {
      await this.repos.costs.deleteByExcursionId(excursionId);
      await this.repos.excursions.delete(excursionId);
    }
    return { deleted: true };
  }

  async saveCostItem(
    item: Omit<CostItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): Promise<CostItem> {
    const existing = item.id
      ? (await this.repos.costs.getByExcursionId(item.excursionId)).find(
          (c) => c.id === item.id
        )
      : undefined;
    const now = new Date().toISOString();

    const saved: CostItem = {
      ...item,
      id: existing?.id ?? item.id ?? generateId('cost'),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    return this.repos.costs.save(saved);
  }

  async deleteCostItem(
    excursionId: string,
    costId: string
  ): Promise<{ deleted: boolean; error?: string }> {
    const items = await this.repos.costs.getByExcursionId(excursionId);
    const target = items.find((c) => c.id === costId);
    if (!target) {
      return { deleted: false, error: 'Custo não encontrado.' };
    }
    if (target.status === 'pago' || target.status === 'incorrido') {
      return {
        deleted: false,
        error:
          'Custos já incorridos ou pagos devem preservar histórico. Edite a situação se necessário antes de remover.',
      };
    }
    await this.repos.costs.delete(costId);
    return { deleted: true };
  }
}

export const defaultExcursionService = new ExcursionService();
