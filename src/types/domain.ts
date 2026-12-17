export type AppRoute =
  | 'excursoes'
  | 'excursao-detalhe'
  | 'agencia'
  | 'pacotes'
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
  supplierId?: string;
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

export type SupplierRecoveryStatus =
  | 'nenhum'
  | 'solicitado'
  | 'parcial'
  | 'integral';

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
  supplierRefundStatus?: SupplierRecoveryStatus;
  supplierCreditCents?: number;
  supplierRefundNotes?: string;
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

export type AgencyLeadOrigin =
  | 'whatsapp'
  | 'instagram'
  | 'facebook'
  | 'site'
  | 'indicacao'
  | 'presencial'
  | 'outros';

export interface Client {
  id: string;
  fullName: string;
  cpf: string;
  birthDate: string;
  phone: string;
  whatsapp: string;
  email: string;
  city?: string;
  state?: string;
  notes: string;
  /** Campos comerciais de CRM (opcionais para total retrocompatibilidade com Excursões) */
  origin?: AgencyLeadOrigin;
  assignedTo?: string;
  travelPreferences?: string;
  interestedDestinations?: string;
  interestedProducts?: AgencyProductType[];
  firstContactDate?: string;
  commercialNotes?: string;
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
  | 'vencido'
  | 'cancelado';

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
  supplierId?: string;
  supplierName: string;
  description: string;
  category: string;
  contractedAmountCents: number;
  contractedDate: string;
  dueDate: string;
  installments?: SupplierExpenseInstallment[];
  notes: string;
  cancelledAt?: string;
  cancellationReason?: string;
  supplierRefundStatus?: SupplierRecoveryStatus;
  supplierCreditCents?: number;
  supplierRefundNotes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierPayment {
  id: string;
  excursionId: string;
  expenseId: string;
  type?: 'pagamento' | 'estorno';
  amountCents: number;
  paidDate: string;
  method: SupplierPaymentMethod;
  notes: string;
  reversedPaymentId?: string;
  reason?: string;
  createdAt: string;
}

export interface RefundableSupplierPayment {
  paymentId: string;
  paidDate: string;
  method: SupplierPaymentMethod;
  notes: string;
  originalAmountCents: number;
  refundedAmountCents: number;
  availableToRefundCents: number;
}

export interface SupplierExpenseSummary {
  expense: SupplierExpense;
  contractedAmountCents: number;
  totalPaidCents: number;
  grossPaidCents?: number;
  totalRefundedCents?: number;
  remainingBalanceCents: number;
  nextDueDate: string;
  status: SupplierExpenseStatus;
  isOverdue: boolean;
  isDueSoon: boolean;
  payments: SupplierPayment[];
  refundablePayments?: RefundableSupplierPayment[];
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

/* ==========================================================================
   Módulo Agência — Gestão Comercial Completa em Uma Única Aba
   ========================================================================== */

export type AgencyProductType =
  | 'aereo'
  | 'hospedagem'
  | 'pacote'
  | 'ingresso'
  | 'transfer'
  | 'seguro'
  | 'chip'
  | 'cruzeiro'
  | 'outro';

export type AgencyOperationStatus =
  | 'nova_solicitacao'
  | 'em_cotacao'
  | 'cotacao_enviada'
  | 'aguardando_cliente'
  | 'aprovada'
  | 'venda_aprovada'
  | 'reserva_solicitada'
  | 'aguardando_confirmacao'
  | 'confirmada'
  | 'confirmada_emitida'
  | 'emitida'
  | 'finalizada'
  | 'perdida'
  | 'cancelada';

export type AgencyFunnelStage =
  | 'novo_contato'
  | 'em_atendimento'
  | 'levantamento'
  | 'em_cotacao'
  | 'cotacao_enviada'
  | 'aguardando_cliente'
  | 'negociacao'
  | 'venda_aprovada'
  | 'perdida';

export type AgencyFollowUpStatus = 'pendente' | 'concluido';

export interface AgencyFollowUp {
  id: string;
  date: string;
  time?: string;
  reason: string;
  assignedTo?: string;
  notes?: string;
  status: AgencyFollowUpStatus;
  createdAt: string;
  completedAt?: string;
}

export type AgencyQuoteStatus =
  | 'em_elaboracao'
  | 'enviada'
  | 'aguardando_resposta'
  | 'em_negociacao'
  | 'aprovada'
  | 'recusada'
  | 'expirada';

export interface AgencyInquiry {
  id: string;
  code: string;
  clientId?: string;
  clientName: string;
  clientPhone: string;
  clientEmail?: string;
  clientCpf?: string;
  contactDate: string;
  channel: AgencyLeadOrigin;
  productType: AgencyProductType;
  destination: string;
  desiredTravelDate: string;
  travelersCount: number;
  assignedTo: string;
  description: string;
  stage: AgencyFunnelStage;
  nextFollowUp?: AgencyFollowUp | null;
  followUpHistory: AgencyFollowUp[];
  linkedQuoteIds: string[];
  linkedOperationId?: string;
  lossReason?: string;
  lossNotes?: string;
  archivedAt?: string;
  archiveReason?: string;
  history: AgencyHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface AgencyQuote {
  id: string;
  code: string;
  inquiryId?: string;
  clientId?: string;
  clientName: string;
  clientPhone: string;
  clientCpf?: string;
  productType: AgencyProductType;
  destination: string;
  travelStartDate: string;
  travelEndDate: string;
  travelersCount: number;
  supplierId?: string;
  supplierName: string;
  appliedCommercialTerms?: SupplierAppliedTermsSnapshot;
  assignedTo: string;
  description: string;
  estimatedCostCents: number;
  proposedPriceCents: number;
  validUntil: string;
  productDetails: AgencyProductDetails;
  status: AgencyQuoteStatus;
  notes: string;
  convertedOperationId?: string;
  duplicatedFromQuoteId?: string;
  history: AgencyHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export type AgencyPaymentMethod =
  | 'pix'
  | 'cartao'
  | 'cartao_credito'
  | 'cartao_debito'
  | 'dinheiro'
  | 'transferencia'
  | 'boleto'
  | 'outro';

export interface AgencyProductDetails {
  /** Passagens aéreas */
  originCityOrAirport?: string;
  airline?: string;
  flightNumber?: string;
  tripType?: 'ida_volta' | 'somente_ida';
  cabinOrBaggage?: string;

  /** Hospedagens e resorts */
  hotelName?: string;
  roomType?: string;
  boardBasis?:
    | 'sem_cafe'
    | 'cafe_manha'
    | 'meia_pensao'
    | 'pensao_completa'
    | 'all_inclusive';
  roomsCount?: number;

  /** Pacotes e Cruzeiros */
  cruiseLineOrShip?: string;
  embarkationPort?: string;
  cabinCategory?: string;
  includesFlight?: boolean;
  includesHotel?: boolean;
  includesTransfer?: boolean;

  /** Ingressos */
  parkOrAttraction?: string;
  ticketCategory?: string;

  /** Transfers */
  pickupLocation?: string;
  dropoffLocation?: string;
  vehicleOrServiceType?: string;

  /** Seguro viagem */
  insurerOrPlan?: string;
  coverageRegion?: string;

  /** Chips internacionais */
  carrierOrPlan?: string;
  dataPackage?: string;

  /** Quantidades / passageiros */
  passengersCount?: number;
  quantity?: number;
  serviceScope?: string;
}

export type AgencyDocumentKind =
  | 'voucher'
  | 'bilhete'
  | 'comprovante'
  | 'cotacao'
  | 'apolice'
  | 'outro';

export interface AgencyDocumentAttachment {
  id: string;
  title: string;
  kind: AgencyDocumentKind;
  url?: string;
  fileName?: string;
  mimeType?: string;
  dataUrl?: string;
  notes?: string;
  createdAt: string;
}

export interface AgencyBookingInfo {
  supplierId?: string;
  supplierName: string;
  locator: string;
  confirmationCode: string;
  ticketNumber: string;
  issueDate: string;
  deadlineDate: string;
  issuanceNotes: string;
  documents: AgencyDocumentAttachment[];
}

export type AgencyHistoryEventType =
  | 'criacao'
  | 'status'
  | 'etapa'
  | 'followup'
  | 'conversao_venda'
  | 'edicao'
  | 'pagamento_cliente'
  | 'estorno_cliente'
  | 'pagamento_fornecedor'
  | 'estorno_fornecedor'
  | 'documento'
  | 'cancelamento';

export interface AgencyHistoryEntry {
  id: string;
  timestamp: string;
  type: AgencyHistoryEventType;
  title: string;
  details?: string;
}

export interface AgencySupplierAllocation {
  id: string;
  componentId?: string;
  componentType?: PackageComponentType;
  title: string;
  supplierId?: string;
  supplierName: string;
  appliedCommercialTerms?: SupplierAppliedTermsSnapshot;
  contractedCostCents: number;
  dueDate: string;
  notes?: string;
}

export interface AgencyOperation {
  id: string;
  code: string;
  inquiryId?: string;
  quoteId?: string;
  clientId?: string;
  /** Snapshot para exibição rápida mesmo se cliente ainda for simplificado */
  clientName: string;
  clientPhone: string;
  clientCpf: string;
  productType: AgencyProductType;
  description: string;
  destination: string;
  travelStartDate: string;
  travelEndDate: string;
  clientDueDate?: string;
  travelersCount?: number;
  supplierId?: string;
  supplierName: string;
  appliedCommercialTerms?: SupplierAppliedTermsSnapshot;
  supplierAllocations?: AgencySupplierAllocation[];
  assignedTo?: string;
  status: AgencyOperationStatus;
  /** False = cotação/negociação; True = venda confirmada/convertida */
  isSale: boolean;
  /** Valores da fase de cotação (preservados para histórico e comparação) */
  quotedSalePriceCents: number;
  quotedSupplierCostCents: number;
  /** Valores efetivos de venda/contrato (usados no financeiro após conversão/venda) */
  salePriceCents: number;
  supplierCostCents: number;
  supplierDueDate: string;
  productDetails: AgencyProductDetails;
  booking: AgencyBookingInfo;
  notes: string;
  history: AgencyHistoryEntry[];
  convertedToSaleAt?: string;
  cancelledAt?: string;
  cancellationReason?: string;
  supplierRefundStatus?: SupplierRecoveryStatus;
  supplierCreditCents?: number;
  supplierRefundNotes?: string;
  packageId?: string;
  packageCode?: string;
  appliedPackageSnapshot?: TravelPackageAppliedSnapshot;
  createdAt: string;
  updatedAt: string;
}

export interface AgencyClientPayment {
  id: string;
  operationId: string;
  type: 'pagamento' | 'estorno';
  amountCents: number;
  date: string;
  method: AgencyPaymentMethod;
  notes: string;
  reversedPaymentId?: string;
  createdAt: string;
}

export interface AgencySupplierPayment {
  id: string;
  operationId: string;
  type?: 'pagamento' | 'estorno';
  amountCents: number;
  paidDate: string;
  method: AgencyPaymentMethod;
  notes: string;
  reversedPaymentId?: string;
  reason?: string;
  allocationId?: string;
  createdAt: string;
}

export type AgencyClientPaymentStatus =
  | 'cotacao'
  | 'nao_pagou'
  | 'parcialmente_pago'
  | 'pago_integralmente'
  | 'cancelado'
  | 'devolucao_pendente';

export type AgencySupplierPaymentStatus =
  | 'cotacao'
  | 'sem_custo'
  | 'pendente'
  | 'parcialmente_pago'
  | 'pago'
  | 'vencido';

export interface AgencyRefundableClientPayment {
  paymentId: string;
  date: string;
  method: AgencyPaymentMethod;
  notes: string;
  originalAmountCents: number;
  refundedAmountCents: number;
  availableToRefundCents: number;
}

export interface AgencyRefundableSupplierPayment {
  paymentId: string;
  paidDate: string;
  method: AgencyPaymentMethod;
  notes: string;
  allocationId?: string;
  originalAmountCents: number;
  refundedAmountCents: number;
  availableToRefundCents: number;
}

export interface AgencySupplierAllocationSummary {
  allocation: AgencySupplierAllocation;
  grossPaidCents: number;
  refundedCents: number;
  netPaidCents: number;
  pendingBalanceCents: number;
  status: AgencySupplierPaymentStatus;
  isOverdue: boolean;
  payments: AgencySupplierPayment[];
}

export interface AgencyOperationFinancialSummary {
  operation: AgencyOperation;
  isActiveSale: boolean;
  isActiveQuote: boolean;
  /** Valores exibidos para referência (confirmados quando venda, cotados quando cotação) */
  effectiveSaleValueCents: number;
  effectiveCostValueCents: number;
  estimatedProfitCents: number;
  marginPercent: number;

  /** Financeiro do cliente */
  clientChargedCents: number;
  clientTotalPaidCents: number;
  clientTotalRefundedCents: number;
  clientNetReceivedCents: number;
  clientPendingBalanceCents: number;
  clientPendingRefundCents: number;
  clientPaymentStatus: AgencyClientPaymentStatus;
  clientPayments: AgencyClientPayment[];
  refundableClientPayments: AgencyRefundableClientPayment[];

  /** Financeiro do fornecedor */
  supplierContractedCents: number;
  supplierPaidCents: number;
  supplierGrossPaidCents?: number;
  supplierTotalRefundedCents?: number;
  supplierPendingBalanceCents: number;
  supplierPaymentStatus: AgencySupplierPaymentStatus;
  isSupplierOverdue: boolean;
  supplierPayments: AgencySupplierPayment[];
  refundableSupplierPayments?: AgencyRefundableSupplierPayment[];
  supplierAllocationSummaries?: AgencySupplierAllocationSummary[];
  cancelledImpactCents?: number;
}

export interface AgencyDashboardSummary {
  totalOperationsCount: number;
  activeQuotesCount: number;
  quotesInNegotiationValueCents: number;
  approvedQuotesCount: number;
  lostQuotesCount: number;
  /** Taxa de conversão = vendas convertidas/aprovadas sobre cotações decididas ou totais aplicáveis */
  conversionRatePercent: number;

  confirmedSalesCount: number;
  confirmedOrIssuedCount: number;
  finalizedSalesCount: number;
  cancelledOperationsCount: number;

  totalSoldCents: number;
  totalReceivedCents: number;
  totalClientPendingCents: number;
  totalClientPendingRefundCents: number;
  totalSupplierContractedCents: number;
  totalSupplierPaidCents: number;
  totalSupplierPendingCents: number;
  estimatedProfitCents: number;
  averageMarginPercent: number;

  byProductType: Array<{
    productType: AgencyProductType;
    operationsCount: number;
    quotesCount: number;
    salesCount: number;
    soldCents: number;
    costCents: number;
    receivedCents: number;
    profitCents: number;
  }>;
  byPeriodMonth: Array<{
    monthKey: string;
    label: string;
    salesCount: number;
    soldCents: number;
    costCents: number;
    receivedCents: number;
    profitCents: number;
  }>;
}

/* ==========================================================================
   Módulo Centralizado de Fornecedores (Integrado à Agência e Excursões)
   ========================================================================== */

export type SupplierStatus = 'ativo' | 'em_negociacao' | 'inativo' | 'suspenso';

export type SupplierServiceType =
  | AgencyProductType
  | 'transporte_excursao';

export type SupplierCommissionMode =
  | 'sem_comissao'
  | 'percentual'
  | 'valor_fixo';

export interface SupplierCommercialTerms {
  negotiationType: string;
  commissionMode: SupplierCommissionMode;
  commissionPercent?: number;
  commissionFixedCents?: number;
  adminFees: string;
  paymentTerms: string;
  paymentDeadline: string;
  cancellationPolicy: string;
  refundPolicy: string;
  changeRules: string;
  issuanceDeadline: string;
  commercialNotes: string;
}

export interface SupplierAppliedTermsSnapshot extends SupplierCommercialTerms {
  supplierId?: string;
  supplierName: string;
  capturedAt: string;
}

export type SupplierDocumentKind =
  | 'contrato'
  | 'tabela_comercial'
  | 'comprovante'
  | 'politica_comercial'
  | 'documento_cadastral'
  | 'portal'
  | 'outro';

export interface SupplierDocumentAttachment {
  id: string;
  title: string;
  kind: SupplierDocumentKind;
  url?: string;
  fileName?: string;
  mimeType?: string;
  dataUrl?: string;
  notes?: string;
  createdAt: string;
}

export interface Supplier {
  id: string;
  code: string;
  /** Nome comercial (obrigatório) */
  tradeName: string;
  legalName: string;
  /** CNPJ ou CPF (somente dígitos ou formatado; normalizado na deduplicação) */
  taxId: string;
  representativeName: string;
  phone: string;
  whatsapp: string;
  email: string;
  website: string;
  address: string;
  city: string;
  state: string;
  notes: string;
  /** Categorias (operadoras, consolidadoras, prestadores, customizadas) */
  categories: string[];
  /** Produtos e serviços oferecidos */
  offeredServices: SupplierServiceType[];
  commercialTerms: SupplierCommercialTerms;
  portalUrl?: string;
  portalAccessNotes?: string;
  documents: SupplierDocumentAttachment[];
  status: SupplierStatus;
  statusReason?: string;
  statusChangedAt?: string;
  createdAt: string;
  updatedAt: string;
}

/* ==========================================================================
   Módulo de Pacotes Turísticos — Catálogo, Precificação e Venda na Agência
   ========================================================================== */

export type TravelPackageStatus =
  | 'em_elaboracao'
  | 'disponivel'
  | 'divulgacao_suspensa'
  | 'esgotado'
  | 'encerrado'
  | 'arquivado';

export type PackageCategory =
  | 'rodoviario'
  | 'aereo'
  | 'resort_hotel'
  | 'cruzeiro'
  | 'parque_tematico'
  | 'internacional'
  | 'personalizado'
  | 'outro';

export type PackageComponentType =
  | 'aereo'
  | 'hospedagem'
  | 'ingresso'
  | 'transfer'
  | 'seguro'
  | 'alimentacao'
  | 'cruzeiro'
  | 'passeio'
  | 'outro';

export type TravelPackagePricingMode = 'target_price' | 'target_margin';

export interface TravelPackageComponent {
  id: string;
  type: PackageComponentType;
  title: string;
  supplierId?: string;
  supplierName: string;
  appliedCommercialTerms?: SupplierAppliedTermsSnapshot;
  unitCostCents: number;
  quantity: number;
  totalCostCents: number;
  notes: string;
}

export interface TravelPackageAppliedSnapshot {
  packageId: string;
  packageCode: string;
  packageTitle: string;
  category: PackageCategory;
  destination: string;
  durationDays: number;
  nightsCount: number;
  travelersBaseCount: number;
  componentsTotalCostCents: number;
  additionalCostsCents: number;
  taxesFeesCents: number;
  totalCostCents: number;
  salePriceCents: number;
  estimatedProfitCents: number;
  marginPercent: number;
  components: TravelPackageComponent[];
  inclusions: string;
  exclusions: string;
  paymentConditions: string;
  cancellationConditions: string;
  capturedAt: string;
}

export interface TravelPackage {
  id: string;
  code: string;
  title: string;
  subtitle: string;
  category: PackageCategory;
  destination: string;
  originCity: string;
  departurePeriodLabel: string;
  startDate: string;
  endDate: string;
  durationDays: number;
  nightsCount: number;
  travelersBaseCount: number;
  imageUrl?: string;
  imageDataUrl?: string;
  components: TravelPackageComponent[];
  additionalCostsCents: number;
  taxesFeesCents: number;
  pricingMode: TravelPackagePricingMode;
  desiredMarginPercent: number;
  salePriceCents: number;
  inclusions: string;
  exclusions: string;
  paymentConditions: string;
  cancellationConditions: string;
  notes: string;
  status: TravelPackageStatus;
  createdAt: string;
  updatedAt: string;
}

/* ==========================================================================
   Módulo Financeiro Central — Lançamentos Manuais e Consolidação Unificada
   ========================================================================== */

export type ManualFinanceEntryType = 'receita' | 'despesa';

export type ManualFinanceEntryStatus =
  | 'pendente'
  | 'parcialmente_pago'
  | 'pago'
  | 'vencido'
  | 'cancelado';

export interface ManualFinanceInstallment {
  id: string;
  label: string;
  dueDate: string;
  amountCents: number;
}

export interface ManualFinanceEntry {
  id: string;
  code: string;
  type: ManualFinanceEntryType;
  category: string;
  description: string;
  counterpartyName: string;
  supplierId?: string;
  clientId?: string;
  amountCents: number;
  issueDate: string;
  dueDate: string;
  installments?: ManualFinanceInstallment[];
  notes: string;
  cancelledAt?: string;
  cancellationReason?: string;
  createdAt: string;
  updatedAt: string;
}

export type ManualFinancePaymentMethod =
  | 'pix'
  | 'cartao_credito'
  | 'cartao_debito'
  | 'dinheiro'
  | 'transferencia'
  | 'boleto'
  | 'outro';

export interface ManualFinancePayment {
  id: string;
  entryId: string;
  type: 'movimento' | 'estorno';
  amountCents: number;
  date: string;
  method: ManualFinancePaymentMethod;
  notes: string;
  reversedPaymentId?: string;
  createdAt: string;
}



