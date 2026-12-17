import {
  AgencyClientPayment,
  AgencyInquiry,
  AgencyOperation,
  AgencyQuote,
  AgencySupplierPayment,
  CaravanasTransfer,
  Client,
  CostItem,
  DirectPassenger,
  DirectPassengerPayment,
  Excursion,
  ManualFinanceEntry,
  ManualFinancePayment,
  Participant,
  PaymentTransaction,
  Reservation,
  Supplier,
  SupplierExpense,
  SupplierPayment,
  TravelPackage,
} from '../types/domain';

export interface IExcursionRepository {
  getAll(): Promise<Excursion[]>;
  getById(id: string): Promise<Excursion | null>;
  save(excursion: Excursion): Promise<Excursion>;
  delete(id: string): Promise<void>;
  deleteCascade?(id: string): Promise<void>;
}

export interface ICostRepository {
  getByExcursionId(excursionId: string): Promise<CostItem[]>;
  getAll(): Promise<CostItem[]>;
  save(item: CostItem): Promise<CostItem>;
  delete(id: string): Promise<void>;
  deleteByExcursionId(excursionId: string): Promise<void>;
}

export interface IClientRepository {
  getAll(): Promise<Client[]>;
  getById(id: string): Promise<Client | null>;
  save(client: Client): Promise<Client>;
  delete(id: string): Promise<void>;
}

export interface IReservationRepository {
  getAllReservations(): Promise<Reservation[]>;
  getReservationsByExcursion(excursionId: string): Promise<Reservation[]>;
  getReservationById(id: string): Promise<Reservation | null>;
  saveReservation(reservation: Reservation): Promise<Reservation>;
  deleteReservation(id: string): Promise<void>;

  getAllParticipants(): Promise<Participant[]>;
  getParticipantsByExcursion(excursionId: string): Promise<Participant[]>;
  getParticipantsByReservation(reservationId: string): Promise<Participant[]>;
  getParticipantById(id: string): Promise<Participant | null>;
  saveParticipant(participant: Participant): Promise<Participant>;
  deleteParticipant(id: string): Promise<void>;
  deleteParticipantsByReservation(reservationId: string): Promise<void>;
}

export interface IPaymentRepository {
  getAll(): Promise<PaymentTransaction[]>;
  getByExcursionId(excursionId: string): Promise<PaymentTransaction[]>;
  getByParticipantId(participantId: string): Promise<PaymentTransaction[]>;
  append(transaction: PaymentTransaction): Promise<PaymentTransaction>;
}

export interface IDirectPassengerRepository {
  getAllPassengers(): Promise<DirectPassenger[]>;
  getByExcursionId(excursionId: string): Promise<DirectPassenger[]>;
  getById(id: string): Promise<DirectPassenger | null>;
  savePassenger(passenger: DirectPassenger): Promise<DirectPassenger>;
  deletePassenger(id: string): Promise<void>;

  getAllPayments(): Promise<DirectPassengerPayment[]>;
  getPaymentsByExcursionId(excursionId: string): Promise<DirectPassengerPayment[]>;
  getPaymentsByPassengerId(passengerId: string): Promise<DirectPassengerPayment[]>;
  appendPayment(payment: DirectPassengerPayment): Promise<DirectPassengerPayment>;
  deletePayment(id: string): Promise<void>;
  deletePaymentsByPassengerId(passengerId: string): Promise<void>;
}

export interface ICaravanasTransferRepository {
  getAll(): Promise<CaravanasTransfer[]>;
  getByExcursionId(excursionId: string): Promise<CaravanasTransfer[]>;
  getById(id: string): Promise<CaravanasTransfer | null>;
  save(transfer: CaravanasTransfer): Promise<CaravanasTransfer>;
  delete(id: string): Promise<void>;
}

export interface ISupplierExpenseRepository {
  getAllExpenses(): Promise<SupplierExpense[]>;
  getExpensesByExcursionId(excursionId: string): Promise<SupplierExpense[]>;
  getExpenseById(id: string): Promise<SupplierExpense | null>;
  saveExpense(expense: SupplierExpense): Promise<SupplierExpense>;
  deleteExpense(id: string): Promise<void>;

  getAllPayments(): Promise<SupplierPayment[]>;
  getPaymentsByExcursionId(excursionId: string): Promise<SupplierPayment[]>;
  getPaymentsByExpenseId(expenseId: string): Promise<SupplierPayment[]>;
  appendPayment(payment: SupplierPayment): Promise<SupplierPayment>;
  deletePayment(id: string): Promise<void>;

  getCustomCategories(): Promise<string[]>;
  addCustomCategory(category: string): Promise<string[]>;
}

export interface IAgencyRepository {
  getAllInquiries(): Promise<AgencyInquiry[]>;
  getInquiryById(id: string): Promise<AgencyInquiry | null>;
  saveInquiry(inquiry: AgencyInquiry): Promise<AgencyInquiry>;
  deleteInquiry(id: string): Promise<void>;

  getAllQuotes(): Promise<AgencyQuote[]>;
  getQuoteById(id: string): Promise<AgencyQuote | null>;
  saveQuote(quote: AgencyQuote): Promise<AgencyQuote>;
  deleteQuote(id: string): Promise<void>;

  getAllOperations(): Promise<AgencyOperation[]>;
  getOperationById(id: string): Promise<AgencyOperation | null>;
  saveOperation(operation: AgencyOperation): Promise<AgencyOperation>;
  deleteOperation(id: string): Promise<void>;

  getAllClientPayments(): Promise<AgencyClientPayment[]>;
  getClientPaymentsByOperationId(operationId: string): Promise<AgencyClientPayment[]>;
  appendClientPayment(payment: AgencyClientPayment): Promise<AgencyClientPayment>;
  deleteClientPayment(id: string): Promise<void>;

  getAllSupplierPayments(): Promise<AgencySupplierPayment[]>;
  getSupplierPaymentsByOperationId(operationId: string): Promise<AgencySupplierPayment[]>;
  appendSupplierPayment(payment: AgencySupplierPayment): Promise<AgencySupplierPayment>;
}

export interface ISupplierRepository {
  getAll(): Promise<Supplier[]>;
  getById(id: string): Promise<Supplier | null>;
  save(supplier: Supplier): Promise<Supplier>;
  delete(id: string): Promise<void>;
  getCustomCategories(): Promise<string[]>;
  addCustomCategory(category: string): Promise<string[]>;
}

export interface IPackageRepository {
  getAll(): Promise<TravelPackage[]>;
  getById(id: string): Promise<TravelPackage | null>;
  save(pkg: TravelPackage): Promise<TravelPackage>;
  delete(id: string): Promise<void>;
}

export interface IFinanceRepository {
  getAllEntries(): Promise<ManualFinanceEntry[]>;
  getEntryById(id: string): Promise<ManualFinanceEntry | null>;
  saveEntry(entry: ManualFinanceEntry): Promise<ManualFinanceEntry>;
  deleteEntry(id: string): Promise<void>;

  getAllPayments(): Promise<ManualFinancePayment[]>;
  getPaymentsByEntryId(entryId: string): Promise<ManualFinancePayment[]>;
  appendPayment(payment: ManualFinancePayment): Promise<ManualFinancePayment>;
  deletePayment(id: string): Promise<void>;
}

export interface RepositoryContainer {
  excursions: IExcursionRepository;
  costs: ICostRepository;
  clients: IClientRepository;
  reservations: IReservationRepository;
  payments: IPaymentRepository;
  directPassengers: IDirectPassengerRepository;
  caravanasTransfers: ICaravanasTransferRepository;
  supplierExpenses: ISupplierExpenseRepository;
  suppliers: ISupplierRepository;
  agency: IAgencyRepository;
  packages: IPackageRepository;
  finance: IFinanceRepository;
  runAtomic?<T>(operation: (repos: RepositoryContainer) => Promise<T>): Promise<T>;
}
