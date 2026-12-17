import {
  CaravanasTransfer,
  CostItem,
  DirectPassengerSummary,
  Excursion,
  ExcursionClosingSummary,
  ExcursionComputedStatus,
  ExcursionFinancialRollup,
  ExcursionLifecycleStatus,
  ExcursionOccupancySummary,
  ExcursionRecordStatus,
  OperationalAlert,
  ParticipantFinancialSummary,
  SupplierExpenseSummary,
} from '../types/domain';
import { RepositoryContainer } from '../repositories/interfaces';
import { defaultRepositories } from '../repositories/localRepositories';
import { generateId } from '../repositories/localStorageDb';
import {
  calculateNights,
  computeExcursionStatus,
  daysUntilDate,
  getExcursionLifecycleStatus,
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
import {
  computeDirectPassengerSummary,
  computeExcursionClosing,
  computeSupplierExpenseSummary,
  isSafeHttpUrl,
} from '../domain/closingEngine';

export interface ExcursionOverviewItem {
  excursion: Excursion;
  computedStatus: ExcursionComputedStatus;
  lifecycleStatus: ExcursionLifecycleStatus;
  occupancy: ExcursionOccupancySummary;
  financial: ExcursionFinancialRollup;
  closing: ExcursionClosingSummary;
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
  /** Indicadores consolidados do módulo reformulado */
  directPassengersTotal: number;
  directReceivedTotalCents: number;
  directPendingTotalCents: number;
  caravanasNetTotalCents: number;
  supplierExpensesPendingTotalCents: number;
  upcomingExcursions: ExcursionOverviewItem[];
  calendarExcursions: ExcursionOverviewItem[];
  alerts: OperationalAlert[];
}

export interface ExcursionDetailBundle {
  excursion: Excursion;
  computedStatus: ExcursionComputedStatus;
  lifecycleStatus: ExcursionLifecycleStatus;
  costs: CostItem[];
  pricing: PricingEngineResult;
  occupancy: ExcursionOccupancySummary;
  financial: ExcursionFinancialRollup;
  participantSummaries: ParticipantFinancialSummary[];
  directSummaries: DirectPassengerSummary[];
  archivedDirectSummaries?: DirectPassengerSummary[];
  caravanasTransfers: CaravanasTransfer[];
  supplierSummaries: SupplierExpenseSummary[];
  closing: ExcursionClosingSummary;
}

export function createEmptyExcursionDraft(
  prefilledDate?: string
): Omit<Excursion, 'id' | 'createdAt' | 'updatedAt'> {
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
    status: 'planejamento',
    caravanasRegistered: false,
    caravanasUrl: '',
    closingNotes: '',
  };
}

export class ExcursionService {
  private repos: RepositoryContainer;

  constructor(repos: RepositoryContainer = defaultRepositories) {
    this.repos = repos;
  }

  async listOverviews(referenceNow: Date = new Date()): Promise<ExcursionOverviewItem[]> {
    const [
      excursions,
      allCosts,
      allReservations,
      allParticipants,
      allPayments,
      allClients,
      allDirectPassengers,
      allDirectPayments,
      allCaravanasTransfers,
      allSupplierExpenses,
      allSupplierPayments,
    ] = await Promise.all([
      this.repos.excursions.getAll(),
      this.repos.costs.getAll(),
      this.repos.reservations.getAllReservations(),
      this.repos.reservations.getAllParticipants(),
      this.repos.payments.getAll(),
      this.repos.clients.getAll(),
      this.repos.directPassengers.getAllPassengers(),
      this.repos.directPassengers.getAllPayments(),
      this.repos.caravanasTransfers.getAll(),
      this.repos.supplierExpenses.getAllExpenses(),
      this.repos.supplierExpenses.getAllPayments(),
    ]);

    const clientMap = new Map(allClients.map((c) => [c.id, c]));
    const todayStr = todayISO();

    return excursions
      .map((excursion) => {
        const computedStatus = computeExcursionStatus(excursion, referenceNow);
        const lifecycleStatus = getExcursionLifecycleStatus(excursion, referenceNow);
        const exCosts = allCosts.filter((c) => c.excursionId === excursion.id);
        const exRes = allReservations.filter((r) => r.excursionId === excursion.id);
        const exPart = allParticipants.filter((p) => p.excursionId === excursion.id);
        const exPay = allPayments.filter((p) => p.excursionId === excursion.id);

        const exDirectPax = allDirectPassengers.filter(
          (p) => p.excursionId === excursion.id && !p.deletedAt
        );
        const exArchivedDirectPax = allDirectPassengers.filter(
          (p) => p.excursionId === excursion.id && Boolean(p.deletedAt)
        );
        const exDirectPay = allDirectPayments.filter(
          (p) => p.excursionId === excursion.id
        );
        const exTransfers = allCaravanasTransfers.filter(
          (t) => t.excursionId === excursion.id
        );
        const exExpenses = allSupplierExpenses.filter(
          (e) => e.excursionId === excursion.id
        );
        const exExpensePayments = allSupplierPayments.filter(
          (p) => p.excursionId === excursion.id
        );

        const directSummaries = exDirectPax.map((p) =>
          computeDirectPassengerSummary(p, exDirectPay)
        );
        const archivedDirectSummaries = exArchivedDirectPax.map((p) =>
          computeDirectPassengerSummary(p, exDirectPay)
        );
        const supplierSummaries = exExpenses.map((e) =>
          computeSupplierExpenseSummary(e, exExpensePayments, todayStr)
        );
        const baseClosing = computeExcursionClosing({
          directSummaries,
          caravanasTransfers: exTransfers,
          supplierSummaries,
        });
        const closing: ExcursionClosingSummary = {
          ...baseClosing,
          archivedDirectPassengersCount: archivedDirectSummaries.length,
          archivedDirectPaymentsCents: archivedDirectSummaries.reduce(
            (sum, s) => sum + s.netReceivedCents,
            0
          ),
        };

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
          lifecycleStatus,
          occupancy,
          financial,
          closing,
          costsCount: exCosts.length + exExpenses.length,
          totalCostsCents:
            exExpenses.length > 0
              ? closing.expensesContractedCents
              : pricing.totalCostsCents,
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

    let directPassengersTotal = 0;
    let directReceivedTotalCents = 0;
    let directPendingTotalCents = 0;
    let caravanasNetTotalCents = 0;
    let supplierExpensesPendingTotalCents = 0;

    const upcomingExcursions: ExcursionOverviewItem[] = [];
    const calendarExcursions: ExcursionOverviewItem[] = [];
    const alerts: OperationalAlert[] = [];

    for (const item of overviews) {
      const { excursion, computedStatus, occupancy, financial, closing } = item;

      if (computedStatus === 'cancelada') {
        cancelledCount++;
        receivedTotalCents += financial.receivedCents + closing.cashReceivedCents;
        pendingRefundsTotalCents +=
          financial.pendingRefundsCents + closing.directPendingRefundsCents;
        continue;
      }

      if (computedStatus === 'rascunho') {
        draftCount++;
      } else if (computedStatus === 'proxima') {
        upcomingCount++;
        upcomingExcursions.push(item);
        availableSeatsUpcomingTotal += Math.max(
          0,
          occupancy.availableSeatsCount - closing.activeDirectPassengersCount
        );
      } else if (
        computedStatus === 'em_andamento' ||
        computedStatus === 'realizada'
      ) {
        inProgressOrCompletedCount++;
      }

      calendarExcursions.push(item);

      confirmedPassengersTotal +=
        occupancy.confirmedPassengersCount + closing.activeDirectPassengersCount;
      contractedSalesTotalCents +=
        financial.contractedRevenueCents + closing.consolidatedRevenueCents;
      receivedTotalCents +=
        financial.receivedCents + closing.cashReceivedCents;
      pendingReceivablesTotalCents +=
        financial.pendingCents + closing.directPendingCents;
      pendingRefundsTotalCents +=
        financial.pendingRefundsCents + closing.directPendingRefundsCents;

      directPassengersTotal += closing.activeDirectPassengersCount;
      directReceivedTotalCents += closing.directReceivedCents;
      directPendingTotalCents += closing.directPendingCents;
      caravanasNetTotalCents += closing.caravanasNetTotalCents;
      supplierExpensesPendingTotalCents += closing.expensesPendingCents;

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
            description: `${excursion.departureTime} · ${
              occupancy.confirmedPassengersCount + closing.activeDirectPassengersCount
            } passageiros diretos/confirmados`,
          });
        }
      }

      if (
        (financial.pendingCents > 0 || closing.directPendingCents > 0) &&
        computedStatus !== 'rascunho'
      ) {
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

      if (closing.overdueExpensesCount > 0) {
        alerts.push({
          id: `alert_exp_over_${excursion.id}`,
          severity: 'danger',
          type: 'fornecedor_vencido',
          excursionId: excursion.id,
          excursionName: displayName,
          title: `${closing.overdueExpensesCount} despesa(s) vencida(s) de fornecedor`,
          description: `Verifique a aba Custos e fornecedores para regularizar o pagamento.`,
        });
      } else if (closing.dueSoonExpensesCount > 0) {
        alerts.push({
          id: `alert_exp_soon_${excursion.id}`,
          severity: 'warning',
          type: 'fornecedor_proximo_vencimento',
          excursionId: excursion.id,
          excursionName: displayName,
          title: `${closing.dueSoonExpensesCount} despesa(s) com vencimento próximo`,
          description: `Vencimento nos próximos 7 dias.`,
        });
      }

      const missingReasons: string[] = [];
      if (!excursion.primaryDestination) missingReasons.push('destino');
      if (excursion.transport.totalCapacity <= 0) missingReasons.push('capacidade do veículo');
      if (excursion.caravanasRegistered === undefined || excursion.caravanasRegistered === null) {
        missingReasons.push('situação na Caravanas');
      }
      if (computedStatus === 'rascunho' || missingReasons.length > 0) {
        alerts.push({
          id: `alert_info_${excursion.id}`,
          severity: computedStatus === 'rascunho' ? 'info' : 'warning',
          type: 'info_incompleta',
          excursionId: excursion.id,
          excursionName: displayName,
          title:
            computedStatus === 'rascunho'
              ? 'Excursão em planejamento'
              : 'Informações essenciais pendentes',
          description:
            missingReasons.length > 0
              ? `Pendente: ${missingReasons.join(', ')}.`
              : 'Defina quando as vendas estiverem abertas ou confirmadas.',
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
      directPassengersTotal,
      directReceivedTotalCents,
      directPendingTotalCents,
      caravanasNetTotalCents,
      supplierExpensesPendingTotalCents,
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

    const [
      costs,
      reservations,
      participants,
      payments,
      clients,
      directPax,
      directPayments,
      caravanasTransfers,
      supplierExpenses,
      supplierPayments,
    ] = await Promise.all([
      this.repos.costs.getByExcursionId(excursionId),
      this.repos.reservations.getReservationsByExcursion(excursionId),
      this.repos.reservations.getParticipantsByExcursion(excursionId),
      this.repos.payments.getByExcursionId(excursionId),
      this.repos.clients.getAll(),
      this.repos.directPassengers.getByExcursionId(excursionId),
      this.repos.directPassengers.getPaymentsByExcursionId(excursionId),
      this.repos.caravanasTransfers.getByExcursionId(excursionId),
      this.repos.supplierExpenses.getExpensesByExcursionId(excursionId),
      this.repos.supplierExpenses.getPaymentsByExcursionId(excursionId),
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

    const todayStr = todayISO();
    const directSummaries = directPax
      .filter((p) => !p.deletedAt)
      .map((p) => computeDirectPassengerSummary(p, directPayments))
      .sort((a, b) => a.passenger.seatNumber.localeCompare(b.passenger.seatNumber));

    const archivedDirectSummaries = directPax
      .filter((p) => Boolean(p.deletedAt))
      .map((p) => computeDirectPassengerSummary(p, directPayments))
      .sort((a, b) =>
        (b.passenger.deletedAt || '').localeCompare(a.passenger.deletedAt || '')
      );

    const sortedTransfers = [...caravanasTransfers].sort((a, b) =>
      `${b.receivedDate}_${b.createdAt}`.localeCompare(`${a.receivedDate}_${a.createdAt}`)
    );

    const supplierSummaries = supplierExpenses
      .map((e) => computeSupplierExpenseSummary(e, supplierPayments, todayStr))
      .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));

    const baseClosing = computeExcursionClosing({
      directSummaries,
      caravanasTransfers: sortedTransfers,
      supplierSummaries,
    });
    const closing: ExcursionClosingSummary = {
      ...baseClosing,
      archivedDirectPassengersCount: archivedDirectSummaries.length,
      archivedDirectPaymentsCents: archivedDirectSummaries.reduce(
        (sum, s) => sum + s.netReceivedCents,
        0
      ),
    };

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
    const lifecycleStatus = getExcursionLifecycleStatus(excursion, referenceNow);

    return {
      excursion,
      computedStatus,
      lifecycleStatus,
      costs,
      pricing,
      occupancy,
      financial,
      participantSummaries,
      directSummaries,
      archivedDirectSummaries,
      caravanasTransfers: sortedTransfers,
      supplierSummaries,
      closing,
    };
  }

  async saveExcursion(
    data: Omit<Excursion, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
    options: { allowDraft?: boolean } = {}
  ): Promise<{ excursion?: Excursion; errors?: Record<string, string> }> {
    const errors: Record<string, string> = {};
    const isDraft =
      options.allowDraft ||
      data.status === 'rascunho' ||
      data.status === 'planejamento';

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

    if (data.caravanasUrl && data.caravanasUrl.trim() && !isSafeHttpUrl(data.caravanasUrl)) {
      errors.caravanasUrl =
        'Informe um link válido iniciado com http:// ou https://.';
    }

    if (data.pricingConfig.currentSalePriceCents < 0) {
      errors.salePrice = 'O valor cobrado por passageiro não pode ser negativo.';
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
      if (
        data.caravanasRegistered !== true &&
        data.caravanasRegistered !== false
      ) {
        errors.caravanasRegistered =
          'Informe se a excursão já foi cadastrada na plataforma Caravanas.';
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
      caravanasRegistered:
        data.caravanasRegistered === undefined
          ? existing?.caravanasRegistered ?? false
          : data.caravanasRegistered,
      caravanasUrl: data.caravanasRegistered
        ? (data.caravanasUrl || '').trim()
        : '',
      closedAt:
        data.status === 'realizada'
          ? existing?.closedAt ?? data.closedAt ?? now
          : existing?.closedAt,
      supplierRefundStatus: data.supplierRefundStatus ?? existing?.supplierRefundStatus,
      supplierCreditCents: data.supplierCreditCents ?? existing?.supplierCreditCents,
      supplierRefundNotes: data.supplierRefundNotes ?? existing?.supplierRefundNotes,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    await this.repos.excursions.save(excursion);
    return { excursion };
  }

  async updateExcursionClosing(params: {
    excursionId: string;
    status: ExcursionRecordStatus;
    closingNotes: string;
  }): Promise<{ excursion?: Excursion; error?: string }> {
    const existing = await this.repos.excursions.getById(params.excursionId);
    if (!existing) return { error: 'Excursão não encontrada.' };

    const now = new Date().toISOString();
    const updated: Excursion = {
      ...existing,
      status: params.status,
      closingNotes: params.closingNotes.trim(),
      closedAt:
        params.status === 'realizada' ? existing.closedAt ?? now : existing.closedAt,
      updatedAt: now,
    };
    await this.repos.excursions.save(updated);
    return { excursion: updated };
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

  async updateCancelledExcursionRecovery(
    excursionId: string,
    params: {
      supplierRefundStatus: import('../types/domain').SupplierRecoveryStatus;
      supplierCreditCents: number;
      supplierRefundNotes?: string;
    }
  ): Promise<{ excursion?: Excursion; error?: string }> {
    const existing = await this.repos.excursions.getById(excursionId);
    if (!existing) return { error: 'Excursão não encontrada.' };
    const updated: Excursion = {
      ...existing,
      supplierRefundStatus: params.supplierRefundStatus,
      supplierCreditCents: Math.max(0, Math.round(params.supplierCreditCents || 0)),
      supplierRefundNotes: (params.supplierRefundNotes || '').trim(),
      updatedAt: new Date().toISOString(),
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
      status: 'vendas_abertas',
      cancellationReason: undefined,
      cancelledAt: undefined,
      updatedAt: new Date().toISOString(),
    };
    await this.repos.excursions.save(updated);
    return { excursion: updated };
  }

  async duplicateExcursion(
    excursionId: string
  ): Promise<{ excursion?: Excursion; error?: string }> {
    const existing = await this.repos.excursions.getById(excursionId);
    if (!existing) {
      return { error: 'Excursão não encontrada.' };
    }

    const existingCosts = await this.repos.costs.getByExcursionId(excursionId);
    const now = new Date().toISOString();
    const newId = generateId('exc');

    const cloned: Excursion = {
      ...structuredClone(existing),
      id: newId,
      name: `${existing.name} (Cópia)`,
      status: 'planejamento',
      caravanasRegistered: false,
      caravanasUrl: '',
      cancellationReason: undefined,
      cancelledAt: undefined,
      additionalDestinations: existing.additionalDestinations.map((stop) => ({
        ...stop,
        id: generateId('stop'),
      })),
      boardingPoints: existing.boardingPoints.map((bp) => ({
        ...bp,
        id: generateId('bp'),
      })),
      transport: {
        ...existing.transport,
        blockedSeats: [],
      },
      createdAt: now,
      updatedAt: now,
    };

    const clonedCosts: CostItem[] = existingCosts.map((c) => ({
      ...structuredClone(c),
      id: generateId('cost'),
      excursionId: newId,
      status: 'previsto',
      createdAt: now,
      updatedAt: now,
    }));

    const persistClone = async (repos: RepositoryContainer) => {
      await repos.excursions.save(cloned);
      for (const cost of clonedCosts) {
        await repos.costs.save(cost);
      }
    };

    if (this.repos.runAtomic) {
      await this.repos.runAtomic(persistClone);
    } else {
      await persistClone(this.repos);
    }

    return { excursion: cloned };
  }

  async deleteExcursion(
    excursionId: string,
    options?: { force?: boolean }
  ): Promise<{
    deleted: boolean;
    requiresForceConfirmation?: boolean;
    counts?: {
      directPassengersCount: number;
      directPaymentsCount: number;
      transfersCount: number;
      expensesCount: number;
      reservationsCount: number;
      paymentsCount: number;
    };
    error?: string;
  }> {
    const [
      reservations,
      payments,
      costs,
      directPax,
      directPays,
      transfers,
      expenses,
    ] = await Promise.all([
      this.repos.reservations.getReservationsByExcursion(excursionId),
      this.repos.payments.getByExcursionId(excursionId),
      this.repos.costs.getByExcursionId(excursionId),
      this.repos.directPassengers.getByExcursionId(excursionId),
      this.repos.directPassengers.getPaymentsByExcursionId(excursionId),
      this.repos.caravanasTransfers.getByExcursionId(excursionId),
      this.repos.supplierExpenses.getExpensesByExcursionId(excursionId),
    ]);

    const counts = {
      directPassengersCount: directPax.length,
      directPaymentsCount: directPays.length,
      transfersCount: transfers.length,
      expensesCount: expenses.length,
      reservationsCount: reservations.length,
      paymentsCount: payments.length,
    };

    if (!options?.force) {
      if (
        directPax.length > 0 ||
        directPays.length > 0 ||
        transfers.length > 0 ||
        expenses.length > 0
      ) {
        return {
          deleted: false,
          requiresForceConfirmation: true,
          counts,
          error:
            'Esta excursão já possui passageiros diretos, repasses da Caravanas ou despesas cadastradas. Utilize o cancelamento para preservar o histórico ou confirme a exclusão definitiva.',
        };
      }

      const effectiveCostsCount = costs.filter((c) => c.status !== 'previsto').length;
      const guard = canPhysicallyDeleteExcursion({
        reservationsCount: reservations.length,
        paymentsCount: payments.length,
        costsWithEffectiveHistoryCount: effectiveCostsCount,
      });

      if (!guard.allowed) {
        return {
          deleted: false,
          requiresForceConfirmation: true,
          counts,
          error: guard.reason,
        };
      }
    }

    if (this.repos.excursions.deleteCascade) {
      await this.repos.excursions.deleteCascade(excursionId);
    } else if (this.repos.runAtomic) {
      await this.repos.runAtomic(async (repos) => {
        await repos.costs.deleteByExcursionId(excursionId);
        await repos.excursions.delete(excursionId);
      });
    } else {
      await this.repos.costs.deleteByExcursionId(excursionId);
      await this.repos.excursions.delete(excursionId);
    }
    return { deleted: true, counts };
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
