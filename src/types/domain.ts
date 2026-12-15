export type AppRoute =
  | 'dashboard'
  | 'excursoes'
  | 'excursao-detalhe'
  | 'pacotes'
  | 'clientes'
  | 'financeiro';

export type ExcursionModality = 'bate_e_volta' | 'pernoite';

export type ExcursionRecordStatus =
  | 'planejamento'
  | 'vendas_abertas'
  | 'confirmada'
  | 'em_andamento'
  | 'realizada'
  | 'cancelada'
  | 'rascunho'
  | 'ativa';

export type ExcursionLifecycleStatus =
  | 'planejamento'
  | 'vendas_abertas'
  | 'confirmada'
  | 'em_andamento'
  | 'realizada'
  | 'cancelada';

export type ExcursionComputedStatus =
  | 'rascunho'
  | 'proxima'
  | 'em_andamento'
  | 'realizada'
  | 'cancelada';

export type TransportType = 'onibus' | 'micro_onibus' | 'van' | 'outro';

export interface DestinationLocation {
  id: string;
  name: string;
  city: string;
  state: string;
  stateCode?: string;
  country: string;
  countryCode?: string;
  displayName: string;
  lat?: number;
  lon?: number;
  isManual?: boolean;
}

export interface BoardingPoint {
  id: string;
  name: string;
  address: string;
  city: string;
  reference: string;
  boardingTime: string;
  order: number;
  notes: string;
}

export interface ItineraryStop {
  id: string;
  name: string;
  location: string;
  arrivalTime: string;
  departureTime: string;
  notes: string;
  order: number;
}

export interface LodgingInfo {
  passengerLodging: string;
  teamLodging: string;
  lodgingNotes: string;
}

export interface TransportInfo {
  type: TransportType;
  supplier: string;
  vehicleId: string;
  totalCapacity: number;
  blockedSeats: string[];
  notes: string;
}

export interface PassengerCategoryMix {
  payingAdults: number;
  payingChildren: number;
  /** Bebes sem assento (colo) */
  babies: number;
  /** Bebes que ocupam assento */
  babiesWithSeat?: number;
  freePassengers: number;
  complimentary: number;
}

export interface PricingConfig {
  minTargetPassengers: number;
  currentSalePriceCents: number;
  childSalePriceCents: number;
  pricingGoalMode: 'margin' | 'profit';
  desiredMarginPercent: number;
  desiredProfitCents: number;
  salesTaxPercent: number;
  cardFeePercent: number;
  commissionPercent: number;
  fuelIncludedInCharter: boolean;
  /** Quantidade simulada por categoria caso deseje simular manualmente; se nulo, usa ocupacao */
  simulatedMix?: PassengerCategoryMix | null;
}

export interface Excursion {
  id: string;
  name: string;
  primaryDestination: DestinationLocation | null;
  additionalDestinations: DestinationLocation[];
  description: string;
  notes: string;
  modality: ExcursionModality;
  departureDate: string;
  departureTime: string;
  returnDate: string;
  returnTime: string;
  nightsCount: number;
  lodging: LodgingInfo;
  boardingPoints: BoardingPoint[];
  transport: TransportInfo;
  originCity: string;
  itineraryStops: ItineraryStop[];
  pricingConfig: PricingConfig;
  status: ExcursionRecordStatus;
  /** Registro obrigatório sobre cadastro na plataforma Caravanas */
  caravanasRegistered?: boolean | null;
  caravanasUrl?: string;
  /** Observações e data do fechamento operacional/financeiro */
  closingNotes?: string;
  closedAt?: string;
  cancellationReason?: string;
  cancelledAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type CostCategory =
  | 'transporte'
  | 'motoristas'
  | 'equipe'
  | 'hospedagem_alimentacao'
  | 'ingressos_passeios'
  | 'administrativo_comercial';

export type CostUnitType =
  | 'fixo'
  | 'variavel_passageiro'
  | 'por_motorista'
  | 'por_funcionario'
  | 'por_diaria'
  | 'por_noite'
  | 'por_unidade'
  | 'percentual_venda'
  | 'outro';

export type CostStatus = 'previsto' | 'contratado' | 'incorrido' | 'pago';

export type StaffRole = 'guia' | 'coordenador' | 'monitor' | 'auxiliar' | 'outro';

export interface DriverCostDetails {
  driverName: string;
  driverCount: number;
  chargeBasis?: 'diaria' | 'fixo_viagem';
  dailyRateCents: number;
  days: number;
  overtimeCents: number;
  mealsCents: number;
  lodgingCents: number;
  travelCents: number;
  extrasCents: number;
}

export interface StaffCostDetails {
  staffName: string;
  role: StaffRole;
  staffCount: number;
  chargeBasis?: 'diaria' | 'fixo_viagem';
  dailyRateCents: number;
  days: number;
  mealsCents: number;
  lodgingCents: number;
  transportCents: number;
  extrasCents: number;
}

export interface LodgingMealDetails {
  target: 'passageiros' | 'motoristas' | 'equipe';
  itemType: 'hospedagem' | 'cafe_manha' | 'almoco' | 'jantar' | 'refeicao_adicional';
  unitBasis: 'pessoa' | 'quarto' | 'diaria' | 'refeicao' | 'noite';
  nightsOrUnits: number;
}

export interface TicketDetails {
  targetCategory: 'adulto' | 'crianca' | 'cortesia' | 'todos';
  ticketType: 'ingresso' | 'passeio_opcional' | 'guia_local' | 'taxa_visitacao' | 'cortesia';
}

export interface CostItem {
  id: string;
  excursionId: string;
  category: CostCategory;
  subcategory: string;
  description: string;
  quantity: number;
  unitValueCents: number;
  unitType: CostUnitType;
  percentageRate?: number;
  status: CostStatus;
  appliesToComplimentary?: boolean;
  isFuelCost?: boolean;
  driverDetails?: DriverCostDetails;
  staffDetails?: StaffCostDetails;
  lodgingMealDetails?: LodgingMealDetails;
  ticketDetails?: TicketDetails;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Client {
  id: string;
  fullName: string;
  cpf: string;
  birthDate: string;
  phone: string;
  whatsapp: string;
  email: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export type ReservationStatus = 'pendente' | 'confirmada' | 'cancelada' | 'lista_espera';

export interface Reservation {
  id: string;
  excursionId: string;
  responsibleClientId: string;
  status: ReservationStatus;
  boardingPointId?: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export type PassengerCategory = 'adulto' | 'crianca' | 'bebe' | 'cortesia' | 'gratuito';

export interface Participant {
  id: string;
  reservationId: string;
  excursionId: string;
  clientId?: string;
  fullName: string;
  cpf: string;
  birthDate: string;
  phone: string;
  relationship: string;
  category: PassengerCategory;
  occupiesSeat: boolean;
  isPaying: boolean;
  seatNumber: string | null;
  individualTariffCents: number;
  discountCents: number;
  contractedValueCents: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export type PaymentTransactionType = 'pagamento' | 'estorno';

export type PaymentMethod =
  | 'pix'
  | 'cartao_credito'
  | 'cartao_debito'
  | 'dinheiro'
  | 'transferencia'
  | 'boleto'
  | 'outro';

export type PaymentObligationStatus =
  | 'pendente'
  | 'parcialmente_pago'
  | 'pago_integralmente'
  | 'cancelado'
  | 'devolucao_pendente';

export interface PaymentTransaction {
  id: string;
  excursionId: string;
  reservationId: string;
  participantId: string;
  type: PaymentTransactionType;
  amountCents: number;
  date: string;
  method: PaymentMethod;
  description: string;
  notes: string;
  reversedTransactionId?: string;
  createdAt: string;
}

export interface RefundablePaymentOption {
  transactionId: string;
  date: string;
  method: PaymentMethod;
  description: string;
  originalAmountCents: number;
  refundedAmountCents: number;
  availableToRefundCents: number;
}

export interface ParticipantFinancialSummary {
  participant: Participant;
  reservation: Reservation;
  responsibleClient?: Client;
  contractedCents: number;
  totalPaidCents: number;
  totalRefundedCents: number;
  netReceivedCents: number;
  remainingBalanceCents: number;
  pendingRefundCents: number;
  paymentStatus: PaymentObligationStatus;
  transactions: PaymentTransaction[];
  refundablePayments: RefundablePaymentOption[];
}

export interface ExcursionOccupancySummary {
  totalCapacity: number;
  blockedSeatsCount: number;
  operationalCapacity: number;
  confirmedSeatsCount: number;
  pendingSeatsCount: number;
  waitlistCount: number;
  confirmedPassengersCount: number;
  payingPassengersCount: number;
  complimentaryPassengersCount: number;
  availableSeatsCount: number;
  occupiedSeatNumbers: string[];
}

export interface ExcursionFinancialRollup {
  contractedRevenueCents: number;
  receivedCents: number;
  pendingCents: number;
  pendingRefundsCents: number;
}

export interface OperationalAlert {
  id: string;
  severity: 'info' | 'warning' | 'danger';
  type:
    | 'proxima'
    | 'poucas_vagas'
    | 'pagamento_pendente'
    | 'info_incompleta'
    | 'fornecedor_vencido'
    | 'fornecedor_proximo_vencimento';
  excursionId: string;
  excursionName: string;
  title: string;
  description: string;
}

/* ==========================================================================
   Módulo de Excursões Reformulado — Vendas Diretas, Caravanas e Fornecedores
   ========================================================================== */

export type DirectPassengerBlockStatus = 'ativo' | 'liberado' | 'cancelado';

export type DirectPaymentStatus =
  | 'nao_pagou'
  | 'pagamento_parcial'
  | 'pagamento_completo'
  | 'bloqueio_liberado'
  | 'cancelado'
  | 'devolucao_pendente';

export type DirectPaymentMethod =
  | 'pix'
  | 'dinheiro'
  | 'transferencia'
  | 'cartao'
  | 'outro';

export interface DirectPassenger {
  id: string;
  excursionId: string;
  fullName: string;
  cpf: string;
  whatsapp: string;
  /** Número da poltrona bloqueada manualmente na Caravanas */
  seatNumber: string;
  chargedValueCents: number;
  hasLapChild: boolean;
  lapChildName: string;
  lapChildNotes: string;
  blockStatus: DirectPassengerBlockStatus;
  notes: string;
  /** Preenchido apenas quando houve exclusão lógica preservando histórico financeiro */
  deletedAt?: string;
  deletionReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DirectPassengerPayment {
  id: string;
  excursionId: string;
  passengerId: string;
  type: 'pagamento' | 'estorno';
  amountCents: number;
  date: string;
  method: DirectPaymentMethod;
  notes: string;
  reversedPaymentId?: string;
  createdAt: string;
}

export interface DirectRefundablePayment {
  paymentId: string;
  date: string;
  method: DirectPaymentMethod;
  notes: string;
  originalAmountCents: number;
  refundedAmountCents: number;
  availableToRefundCents: number;
}

export interface DirectPassengerSummary {
  passenger: DirectPassenger;
  chargedCents: number;
  totalPaidCents: number;
  totalRefundedCents: number;
  netReceivedCents: number;
  pendingBalanceCents: number;
  pendingRefundCents: number;
  paymentStatus: DirectPaymentStatus;
  payments: DirectPassengerPayment[];
  refundablePayments: DirectRefundablePayment[];
}

export interface CaravanasTransfer {
  id: string;
  excursionId: string;
  description: string;
  netAmountCents: number;
  receivedDate: string;
  notes: string;
  receiptReference?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierExpenseInstallment {
  id: string;
  label: string;
  dueDate: string;
  amountCents: number;
}

export type SupplierExpenseStatus =
  | 'pendente'
  | 'parcialmente_pago'
  | 'pago'
  | 'vencido';

export type SupplierPaymentMethod =
  | 'pix'
  | 'dinheiro'
  | 'transferencia'
  | 'cartao'
  | 'boleto'
  | 'outro';

export interface SupplierExpense {
  id: string;
  excursionId: string;
  supplierName: string;
  description: string;
  category: string;
  contractedAmountCents: number;
  contractedDate: string;
  dueDate: string;
  installments?: SupplierExpenseInstallment[];
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierPayment {
  id: string;
  excursionId: string;
  expenseId: string;
  amountCents: number;
  paidDate: string;
  method: SupplierPaymentMethod;
  notes: string;
  createdAt: string;
}

export interface SupplierExpenseSummary {
  expense: SupplierExpense;
  contractedAmountCents: number;
  totalPaidCents: number;
  remainingBalanceCents: number;
  nextDueDate: string;
  status: SupplierExpenseStatus;
  isOverdue: boolean;
  isDueSoon: boolean;
  payments: SupplierPayment[];
}

export interface ExcursionClosingSummary {
  /** Passageiros diretos com bloqueio ativo */
  activeDirectPassengersCount: number;
  /** Total de poltronas bloqueadas ativas nas vendas diretas */
  activeBlockedSeats: string[];
  /** Crianças de colo vinculadas a passageiros diretos ativos */
  activeLapChildrenCount: number;
  /** Contagem por status de pagamento (bloqueios ativos) */
  paidCompleteCount: number;
  paidPartialCount: number;
  unpaidCount: number;
  releasedBlocksCount: number;
  cancelledPassengersCount: number;

  /** Vendas diretas (somente bloqueios ativos no contratado/pendente) */
  directContractedCents: number;
  directReceivedCents: number;
  directPendingCents: number;
  directPendingRefundsCents: number;

  /** Repasses líquidos recebidos da plataforma Caravanas (contados uma única vez) */
  caravanasTransferCount: number;
  caravanasNetTotalCents: number;

  /** Despesas e fornecedores */
  expensesCount: number;
  expensesContractedCents: number;
  expensesPaidCents: number;
  expensesPendingCents: number;
  overdueExpensesCount: number;
  dueSoonExpensesCount: number;

  /** Resultado financeiro estimado: (Vendas diretas contratadas + Repasses líquidos Caravanas) - Custos contratados */
  consolidatedRevenueCents: number;
  estimatedResultCents: number;

  /** Fluxo de caixa real (separado do lucro estimado) */
  cashReceivedCents: number;
  cashPaidCents: number;
  cashBalanceCents: number;

  /** Auditoria de passageiros diretos removidos com histórico preservado */
  archivedDirectPassengersCount?: number;
  archivedDirectPaymentsCents?: number;
}
