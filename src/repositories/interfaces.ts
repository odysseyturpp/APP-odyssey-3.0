import {
  Client,
  CostItem,
  Excursion,
  Participant,
  PaymentTransaction,
  Reservation,
} from '../types/domain';

export interface IExcursionRepository {
  getAll(): Promise<Excursion[]>;
  getById(id: string): Promise<Excursion | null>;
  save(excursion: Excursion): Promise<Excursion>;
  delete(id: string): Promise<void>;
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

export interface RepositoryContainer {
  excursions: IExcursionRepository;
  costs: ICostRepository;
  clients: IClientRepository;
  reservations: IReservationRepository;
  payments: IPaymentRepository;
  runAtomic?<T>(operation: (repos: RepositoryContainer) => Promise<T>): Promise<T>;
}
