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
import {
  IAgencyRepository,
  ICaravanasTransferRepository,
  IClientRepository,
  ICostRepository,
  IDirectPassengerRepository,
  IExcursionRepository,
  IFinanceRepository,
  IPackageRepository,
  IPaymentRepository,
  IReservationRepository,
  ISupplierExpenseRepository,
  ISupplierRepository,
  RepositoryContainer,
} from './interfaces';
import { defaultDatabase, LocalStorageDatabase } from './localStorageDb';

function upsertById<T extends { id: string }>(items: T[], item: T): T[] {
  const index = items.findIndex((existing) => existing.id === item.id);
  if (index === -1) {
    return [...items, item];
  }
  const copy = [...items];
  copy[index] = item;
  return copy;
}

export function createLocalRepositories(
  db: LocalStorageDatabase = defaultDatabase
): RepositoryContainer {
  const excursions: IExcursionRepository = {
    async getAll() {
      return db.read().excursions;
    },
    async getById(id: string) {
      return db.read().excursions.find((e) => e.id === id) ?? null;
    },
    async save(excursion: Excursion) {
      db.update((state) => ({
        ...state,
        excursions: upsertById(state.excursions, excursion),
      }));
      return excursion;
    },
    async delete(id: string) {
      db.update((state) => ({
        ...state,
        excursions: state.excursions.filter((e) => e.id !== id),
      }));
    },
    async deleteCascade(id: string) {
      db.update((state) => ({
        ...state,
        excursions: state.excursions.filter((e) => e.id !== id),
        costs: state.costs.filter((c) => c.excursionId !== id),
        reservations: state.reservations.filter((r) => r.excursionId !== id),
        participants: state.participants.filter((p) => p.excursionId !== id),
        payments: state.payments.filter((p) => p.excursionId !== id),
        directPassengers: state.directPassengers.filter((p) => p.excursionId !== id),
        directPassengerPayments: state.directPassengerPayments.filter(
          (p) => p.excursionId !== id
        ),
        caravanasTransfers: state.caravanasTransfers.filter((t) => t.excursionId !== id),
        supplierExpenses: state.supplierExpenses.filter((e) => e.excursionId !== id),
        supplierPayments: state.supplierPayments.filter((p) => p.excursionId !== id),
      }));
    },
  };

  const costs: ICostRepository = {
    async getAll() {
      return db.read().costs;
    },
    async getByExcursionId(excursionId: string) {
      return db.read().costs.filter((c) => c.excursionId === excursionId);
    },
    async save(item: CostItem) {
      db.update((state) => ({
        ...state,
        costs: upsertById(state.costs, item),
      }));
      return item;
    },
    async delete(id: string) {
      db.update((state) => ({
        ...state,
        costs: state.costs.filter((c) => c.id !== id),
      }));
    },
    async deleteByExcursionId(excursionId: string) {
      db.update((state) => ({
        ...state,
        costs: state.costs.filter((c) => c.excursionId !== excursionId),
      }));
    },
  };

  const clients: IClientRepository = {
    async getAll() {
      return db.read().clients;
    },
    async getById(id: string) {
      return db.read().clients.find((c) => c.id === id) ?? null;
    },
    async save(client: Client) {
      db.update((state) => ({
        ...state,
        clients: upsertById(state.clients, client),
      }));
      return client;
    },
    async delete(id: string) {
      db.update((state) => ({
        ...state,
        clients: state.clients.filter((c) => c.id !== id),
      }));
    },
  };

  const reservations: IReservationRepository = {
    async getAllReservations() {
      return db.read().reservations;
    },
    async getReservationsByExcursion(excursionId: string) {
      return db.read().reservations.filter((r) => r.excursionId === excursionId);
    },
    async getReservationById(id: string) {
      return db.read().reservations.find((r) => r.id === id) ?? null;
    },
    async saveReservation(reservation: Reservation) {
      db.update((state) => ({
        ...state,
        reservations: upsertById(state.reservations, reservation),
      }));
      return reservation;
    },
    async deleteReservation(id: string) {
      db.update((state) => ({
        ...state,
        reservations: state.reservations.filter((r) => r.id !== id),
      }));
    },
    async getAllParticipants() {
      return db.read().participants;
    },
    async getParticipantsByExcursion(excursionId: string) {
      return db.read().participants.filter((p) => p.excursionId === excursionId);
    },
    async getParticipantsByReservation(reservationId: string) {
      return db.read().participants.filter((p) => p.reservationId === reservationId);
    },
    async getParticipantById(id: string) {
      return db.read().participants.find((p) => p.id === id) ?? null;
    },
    async saveParticipant(participant: Participant) {
      db.update((state) => ({
        ...state,
        participants: upsertById(state.participants, participant),
      }));
      return participant;
    },
    async deleteParticipant(id: string) {
      db.update((state) => ({
        ...state,
        participants: state.participants.filter((p) => p.id !== id),
      }));
    },
    async deleteParticipantsByReservation(reservationId: string) {
      db.update((state) => ({
        ...state,
        participants: state.participants.filter((p) => p.reservationId !== reservationId),
      }));
    },
  };

  const payments: IPaymentRepository = {
    async getAll() {
      return db.read().payments;
    },
    async getByExcursionId(excursionId: string) {
      return db.read().payments.filter((p) => p.excursionId === excursionId);
    },
    async getByParticipantId(participantId: string) {
      return db.read().payments.filter((p) => p.participantId === participantId);
    },
    async append(transaction: PaymentTransaction) {
      db.update((state) => ({
        ...state,
        payments: [...state.payments, transaction],
      }));
      return transaction;
    },
  };

  const directPassengers: IDirectPassengerRepository = {
    async getAllPassengers() {
      return db.read().directPassengers;
    },
    async getByExcursionId(excursionId: string) {
      return db.read().directPassengers.filter((p) => p.excursionId === excursionId);
    },
    async getById(id: string) {
      return db.read().directPassengers.find((p) => p.id === id) ?? null;
    },
    async savePassenger(passenger: DirectPassenger) {
      db.update((state) => ({
        ...state,
        directPassengers: upsertById(state.directPassengers, passenger),
      }));
      return passenger;
    },
    async deletePassenger(id: string) {
      db.update((state) => ({
        ...state,
        directPassengers: state.directPassengers.filter((p) => p.id !== id),
        directPassengerPayments: state.directPassengerPayments.filter(
          (pay) => pay.passengerId !== id
        ),
      }));
    },
    async getAllPayments() {
      return db.read().directPassengerPayments;
    },
    async getPaymentsByExcursionId(excursionId: string) {
      return db
        .read()
        .directPassengerPayments.filter((p) => p.excursionId === excursionId);
    },
    async getPaymentsByPassengerId(passengerId: string) {
      return db
        .read()
        .directPassengerPayments.filter((p) => p.passengerId === passengerId);
    },
    async appendPayment(payment: DirectPassengerPayment) {
      db.update((state) => ({
        ...state,
        directPassengerPayments: [...state.directPassengerPayments, payment],
      }));
      return payment;
    },
    async deletePayment(id: string) {
      db.update((state) => ({
        ...state,
        directPassengerPayments: state.directPassengerPayments.filter((p) => p.id !== id),
      }));
    },
    async deletePaymentsByPassengerId(passengerId: string) {
      db.update((state) => ({
        ...state,
        directPassengerPayments: state.directPassengerPayments.filter(
          (p) => p.passengerId !== passengerId
        ),
      }));
    },
  };

  const caravanasTransfers: ICaravanasTransferRepository = {
    async getAll() {
      return db.read().caravanasTransfers;
    },
    async getByExcursionId(excursionId: string) {
      return db.read().caravanasTransfers.filter((t) => t.excursionId === excursionId);
    },
    async getById(id: string) {
      return db.read().caravanasTransfers.find((t) => t.id === id) ?? null;
    },
    async save(transfer: CaravanasTransfer) {
      db.update((state) => ({
        ...state,
        caravanasTransfers: upsertById(state.caravanasTransfers, transfer),
      }));
      return transfer;
    },
    async delete(id: string) {
      db.update((state) => ({
        ...state,
        caravanasTransfers: state.caravanasTransfers.filter((t) => t.id !== id),
      }));
    },
  };

  const supplierExpenses: ISupplierExpenseRepository = {
    async getAllExpenses() {
      return db.read().supplierExpenses;
    },
    async getExpensesByExcursionId(excursionId: string) {
      return db.read().supplierExpenses.filter((e) => e.excursionId === excursionId);
    },
    async getExpenseById(id: string) {
      return db.read().supplierExpenses.find((e) => e.id === id) ?? null;
    },
    async saveExpense(expense: SupplierExpense) {
      db.update((state) => ({
        ...state,
        supplierExpenses: upsertById(state.supplierExpenses, expense),
      }));
      return expense;
    },
    async deleteExpense(id: string) {
      db.update((state) => ({
        ...state,
        supplierExpenses: state.supplierExpenses.filter((e) => e.id !== id),
        supplierPayments: state.supplierPayments.filter((p) => p.expenseId !== id),
      }));
    },
    async getAllPayments() {
      return db.read().supplierPayments;
    },
    async getPaymentsByExcursionId(excursionId: string) {
      return db.read().supplierPayments.filter((p) => p.excursionId === excursionId);
    },
    async getPaymentsByExpenseId(expenseId: string) {
      return db.read().supplierPayments.filter((p) => p.expenseId === expenseId);
    },
    async appendPayment(payment: SupplierPayment) {
      db.update((state) => ({
        ...state,
        supplierPayments: [...state.supplierPayments, payment],
      }));
      return payment;
    },
    async deletePayment(id: string) {
      db.update((state) => ({
        ...state,
        supplierPayments: state.supplierPayments.filter((p) => p.id !== id),
      }));
    },
    async getCustomCategories() {
      return db.read().customExpenseCategories;
    },
    async addCustomCategory(category: string) {
      const clean = category.trim();
      if (!clean) return db.read().customExpenseCategories;
      const updated = db.update((state) => {
        const exists = state.customExpenseCategories.some(
          (c) => c.toLowerCase() === clean.toLowerCase()
        );
        if (exists) return state;
        return {
          ...state,
          customExpenseCategories: [...state.customExpenseCategories, clean],
        };
      });
      return updated.customExpenseCategories;
    },
  };

  const agency: IAgencyRepository = {
    async getAllInquiries() {
      return db.read().agencyInquiries ?? [];
    },
    async getInquiryById(id: string) {
      return (db.read().agencyInquiries ?? []).find((i) => i.id === id) ?? null;
    },
    async saveInquiry(inquiry: AgencyInquiry) {
      db.update((state) => ({
        ...state,
        agencyInquiries: upsertById(state.agencyInquiries ?? [], inquiry),
      }));
      return inquiry;
    },
    async deleteInquiry(id: string) {
      db.update((state) => ({
        ...state,
        agencyInquiries: (state.agencyInquiries ?? []).filter((i) => i.id !== id),
      }));
    },
    async getAllQuotes() {
      return db.read().agencyQuotes ?? [];
    },
    async getQuoteById(id: string) {
      return (db.read().agencyQuotes ?? []).find((q) => q.id === id) ?? null;
    },
    async saveQuote(quote: AgencyQuote) {
      db.update((state) => ({
        ...state,
        agencyQuotes: upsertById(state.agencyQuotes ?? [], quote),
      }));
      return quote;
    },
    async deleteQuote(id: string) {
      db.update((state) => ({
        ...state,
        agencyQuotes: (state.agencyQuotes ?? []).filter((q) => q.id !== id),
      }));
    },
    async getAllOperations() {
      return db.read().agencyOperations ?? [];
    },
    async getOperationById(id: string) {
      return (db.read().agencyOperations ?? []).find((o) => o.id === id) ?? null;
    },
    async saveOperation(operation: AgencyOperation) {
      db.update((state) => ({
        ...state,
        agencyOperations: upsertById(state.agencyOperations ?? [], operation),
      }));
      return operation;
    },
    async deleteOperation(id: string) {
      db.update((state) => ({
        ...state,
        agencyOperations: (state.agencyOperations ?? []).filter((o) => o.id !== id),
        agencyClientPayments: (state.agencyClientPayments ?? []).filter(
          (p) => p.operationId !== id
        ),
        agencySupplierPayments: (state.agencySupplierPayments ?? []).filter(
          (p) => p.operationId !== id
        ),
      }));
    },
    async getAllClientPayments() {
      return db.read().agencyClientPayments ?? [];
    },
    async getClientPaymentsByOperationId(operationId: string) {
      return (db.read().agencyClientPayments ?? []).filter(
        (p) => p.operationId === operationId
      );
    },
    async appendClientPayment(payment: AgencyClientPayment) {
      db.update((state) => ({
        ...state,
        agencyClientPayments: [...(state.agencyClientPayments ?? []), payment],
      }));
      return payment;
    },
    async deleteClientPayment(id: string) {
      db.update((state) => ({
        ...state,
        agencyClientPayments: (state.agencyClientPayments ?? []).filter(
          (p) => p.id !== id
        ),
      }));
    },
    async getAllSupplierPayments() {
      return db.read().agencySupplierPayments ?? [];
    },
    async getSupplierPaymentsByOperationId(operationId: string) {
      return (db.read().agencySupplierPayments ?? []).filter(
        (p) => p.operationId === operationId
      );
    },
    async appendSupplierPayment(payment: AgencySupplierPayment) {
      db.update((state) => ({
        ...state,
        agencySupplierPayments: [...(state.agencySupplierPayments ?? []), payment],
      }));
      return payment;
    },
  };

  const suppliers: ISupplierRepository = {
    async getAll() {
      return db.read().suppliers ?? [];
    },
    async getById(id: string) {
      return (db.read().suppliers ?? []).find((s) => s.id === id) ?? null;
    },
    async save(supplier: Supplier) {
      db.update((state) => ({
        ...state,
        suppliers: upsertById(state.suppliers ?? [], supplier),
      }));
      return supplier;
    },
    async delete(id: string) {
      db.update((state) => ({
        ...state,
        suppliers: (state.suppliers ?? []).filter((s) => s.id !== id),
      }));
    },
    async getCustomCategories() {
      return db.read().customSupplierCategories ?? [];
    },
    async addCustomCategory(category: string) {
      const clean = category.trim();
      if (!clean) return db.read().customSupplierCategories ?? [];
      const updated = db.update((state) => {
        const current = state.customSupplierCategories ?? [];
        const exists = current.some(
          (c) => c.toLowerCase() === clean.toLowerCase()
        );
        if (exists) return state;
        return {
          ...state,
          customSupplierCategories: [...current, clean],
        };
      });
      return updated.customSupplierCategories ?? [];
    },
  };

  const packages: IPackageRepository = {
    async getAll() {
      return db.read().travelPackages ?? [];
    },
    async getById(id: string) {
      return (db.read().travelPackages ?? []).find((p) => p.id === id) ?? null;
    },
    async save(pkg: TravelPackage) {
      db.update((state) => ({
        ...state,
        travelPackages: upsertById(state.travelPackages ?? [], pkg),
      }));
      return pkg;
    },
    async delete(id: string) {
      db.update((state) => ({
        ...state,
        travelPackages: (state.travelPackages ?? []).filter((p) => p.id !== id),
      }));
    },
  };

  const finance: IFinanceRepository = {
    async getAllEntries() {
      return db.read().manualFinanceEntries ?? [];
    },
    async getEntryById(id: string) {
      return (db.read().manualFinanceEntries ?? []).find((e) => e.id === id) ?? null;
    },
    async saveEntry(entry: ManualFinanceEntry) {
      db.update((state) => ({
        ...state,
        manualFinanceEntries: upsertById(state.manualFinanceEntries ?? [], entry),
      }));
      return entry;
    },
    async deleteEntry(id: string) {
      db.update((state) => ({
        ...state,
        manualFinanceEntries: (state.manualFinanceEntries ?? []).filter((e) => e.id !== id),
        manualFinancePayments: (state.manualFinancePayments ?? []).filter(
          (p) => p.entryId !== id
        ),
      }));
    },
    async getAllPayments() {
      return db.read().manualFinancePayments ?? [];
    },
    async getPaymentsByEntryId(entryId: string) {
      return (db.read().manualFinancePayments ?? []).filter((p) => p.entryId === entryId);
    },
    async appendPayment(payment: ManualFinancePayment) {
      db.update((state) => ({
        ...state,
        manualFinancePayments: [...(state.manualFinancePayments ?? []), payment],
      }));
      return payment;
    },
    async deletePayment(id: string) {
      db.update((state) => ({
        ...state,
        manualFinancePayments: (state.manualFinancePayments ?? []).filter((p) => p.id !== id),
      }));
    },
  };

  const container: RepositoryContainer = {
    excursions,
    costs,
    clients,
    reservations,
    payments,
    directPassengers,
    caravanasTransfers,
    supplierExpenses,
    suppliers,
    agency,
    packages,
    finance,
    async runAtomic<T>(operation: (repos: RepositoryContainer) => Promise<T>): Promise<T> {
      return db.runInTransaction(() => operation(container));
    },
  };

  return container;
}

export const defaultRepositories = createLocalRepositories();
