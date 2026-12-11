import test from 'node:test';
import assert from 'node:assert/strict';

import {
  calculateNights,
  computeExcursionStatus,
  excursionSpansDate,
  validateExcursionDates,
} from '../domain/dates';
import { formatBRL, parseBRLToCents } from '../domain/money';
import {
  DEFAULT_PRICING_CONFIG,
  evaluateExcursionPricing,
} from '../domain/pricingEngine';
import {
  canPhysicallyDeleteExcursion,
  isValidCPF,
  normalizeCPF,
} from '../domain/rules';
import {
  createMemoryStorageBackend,
  LocalStorageDatabase,
} from '../repositories/localStorageDb';
import { createLocalRepositories } from '../repositories/localRepositories';
import {
  createEmptyExcursionDraft,
  ExcursionService,
} from '../services/excursionService';
import { ClientService } from '../services/clientService';
import { ReservationService } from '../services/reservationService';
import { CostItem } from '../types/domain';

function createTestContext() {
  const backend = createMemoryStorageBackend();
  const db = new LocalStorageDatabase(backend, 'test_odyssey_db');
  const repos = createLocalRepositories(db);
  return {
    backend,
    db,
    repos,
    excursionService: new ExcursionService(repos),
    clientService: new ClientService(repos),
    reservationService: new ReservationService(repos),
  };
}

test('Monetario: centavos inteiros sem erro de ponto flutuante', () => {
  assert.equal(parseBRLToCents('1.250,50'), 125050);
  assert.equal(parseBRLToCents('199,99'), 19999);
  assert.equal(parseBRLToCents('-10'), 0);
  assert.ok(formatBRL(125050).includes('1.250,50'));
});

test('Datas e horarios: bate e volta, pernoite, noites e validacoes', () => {
  const bateVolta = validateExcursionDates(
    '2026-12-20',
    '06:00',
    '2026-12-20',
    '20:00',
    'bate_e_volta'
  );
  assert.equal(bateVolta.valid, true);
  assert.equal(bateVolta.nightsCount, 0);

  const pernoite = validateExcursionDates(
    '2026-12-20',
    '06:00',
    '2026-12-22',
    '19:00',
    'pernoite'
  );
  assert.equal(pernoite.valid, true);
  assert.equal(pernoite.nightsCount, 2);
  assert.equal(calculateNights('2026-12-20', '2026-12-22', 'pernoite'), 2);

  const invalidReturn = validateExcursionDates(
    '2026-12-22',
    '08:00',
    '2026-12-20',
    '18:00',
    'pernoite'
  );
  assert.equal(invalidReturn.valid, false);
  assert.ok(invalidReturn.errors.returnDate);

  assert.equal(
    excursionSpansDate(
      { departureDate: '2026-12-20', returnDate: '2026-12-22' },
      '2026-12-21'
    ),
    true
  );

  const status = computeExcursionStatus(
    {
      status: 'ativa',
      departureDate: '2026-12-20',
      departureTime: '06:00',
      returnDate: '2026-12-22',
      returnTime: '19:00',
    },
    new Date(2026, 11, 21, 12, 0)
  );
  assert.equal(status, 'em_andamento');
});

test('Motor de precificacao: custos fixos, variaveis, equipe, noites, margem vs markup, break-even, cortesias e ocupacao', () => {
  const costs: CostItem[] = [
    {
      id: 'c1',
      excursionId: 'exc_1',
      category: 'transporte',
      subcategory: 'Fretamento',
      description: 'Ônibus fretado',
      quantity: 1,
      unitValueCents: 300000, // R$ 3.000,00
      unitType: 'fixo',
      status: 'contratado',
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'c2',
      excursionId: 'exc_1',
      category: 'transporte',
      subcategory: 'Combustível',
      description: 'Diesel',
      quantity: 1,
      unitValueCents: 80000, // R$ 800,00 (deve ser ignorado pois fuelIncludedInCharter=true)
      unitType: 'fixo',
      status: 'previsto',
      isFuelCost: true,
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'c3',
      excursionId: 'exc_1',
      category: 'motoristas',
      subcategory: 'Motorista',
      description: 'Motorista João',
      quantity: 1,
      unitValueCents: 0,
      unitType: 'por_motorista',
      status: 'previsto',
      driverDetails: {
        driverName: 'João',
        driverCount: 1,
        dailyRateCents: 25000, // 250 * 2 dias = 500
        days: 2,
        overtimeCents: 10000,
        mealsCents: 10000,
        lodgingCents: 15000,
        travelCents: 0,
        extrasCents: 5000, // total = 900,00
      },
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'c4',
      excursionId: 'exc_1',
      category: 'equipe',
      subcategory: 'Guia',
      description: 'Guia Maria',
      quantity: 1,
      unitValueCents: 0,
      unitType: 'por_funcionario',
      status: 'incorrido',
      staffDetails: {
        staffName: 'Maria',
        role: 'guia',
        staffCount: 1,
        dailyRateCents: 20000, // 200 * 2 = 400
        days: 2,
        mealsCents: 10000,
        lodgingCents: 0,
        transportCents: 0,
        extrasCents: 0, // total = 500,00
      },
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'c5',
      excursionId: 'exc_1',
      category: 'hospedagem_alimentacao',
      subcategory: 'Hospedagem passageiros',
      description: 'Diárias hotel',
      quantity: 10, // 10 unidades/quartos por noite
      unitValueCents: 10000, // R$ 100 * 10 * 2 noites = R$ 2.000,00
      unitType: 'por_noite',
      status: 'previsto',
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'c6',
      excursionId: 'exc_1',
      category: 'ingressos_passeios',
      subcategory: 'Ingressos',
      description: 'Ingresso parque',
      quantity: 1,
      unitValueCents: 5000, // R$ 50 por pessoa
      unitType: 'variavel_passageiro',
      appliesToComplimentary: true,
      status: 'pago',
      createdAt: '',
      updatedAt: '',
    },
  ];

  const result = evaluateExcursionPricing({
    excursion: {
      nightsCount: 2,
      transport: {
        type: 'onibus',
        supplier: 'Viação Teste',
        vehicleId: '101',
        totalCapacity: 40,
        blockedSeats: ['01', '02'], // operacional = 38
        notes: '',
      },
      pricingConfig: {
        ...DEFAULT_PRICING_CONFIG,
        minTargetPassengers: 20,
        currentSalePriceCents: 50000, // R$ 500,00
        desiredMarginPercent: 20,
        salesTaxPercent: 5,
        cardFeePercent: 3,
        commissionPercent: 2, // total taxas venda = 10%
        fuelIncludedInCharter: true,
      },
    },
    costs,
    passengerMix: {
      payingAdults: 20,
      payingChildren: 0,
      babies: 0,
      freePassengers: 0,
      complimentary: 2, // 2 cortesias nao geram receita mas consomem ingresso (2 * 50 = 100)
    },
    customOccupancyCount: 30,
  });

  // Capacidade operacional = 40 - 2 = 38
  assert.equal(result.operationalCapacity, 38);

  // Custos fixos: 3000 (frete, combustivel ignorado) + 900 (motorista) + 500 (guia) + 2000 (hotel) = 6400,00
  assert.equal(result.fixedCostsCents, 640000);
  // Custos variaveis: (20 pagantes + 2 cortesias) * 50 = 1100,00
  assert.equal(result.variableCostsCents, 110000);
  // Receita: 20 pagantes * 500 = 10000,00 (cortesias nao geram receita!)
  assert.equal(result.projectedRevenueCents, 1000000);
  // Taxas sobre venda (10% de 10000) = 1000,00
  assert.equal(result.salePercentageCostsCents, 100000);
  // Custo total = 6400 + 1100 + 1000 = 8500,00
  assert.equal(result.totalCostsCents, 850000);
  // Lucro = 10000 - 8500 = 1500,00
  assert.equal(result.projectedProfitCents, 150000);
  // Margem = 1500 / 10000 = 15%
  assert.equal(Math.round(result.marginPercent * 10) / 10, 15.0);
  // Markup = (9000 - 7500) / 7500 = 20% (diferente da margem!)
  assert.equal(Math.round(result.markupPercent * 10) / 10, 20.0);

  // Preco sugerido para 20% margem + 10% taxas (denominador 0.70):
  // Base para 20 pagantes = 6400 + 100 (cortesias) + 20*50 = 7500 -> 375/pax -> 375 / 0.7 = 535,72 (53572 cents)
  assert.equal(result.suggestedPriceCents, 53572);

  // Ponto de equilibrio: fixo+cortesia (6500) / (500*0.9 - 50 = 400) = 16.25 -> 17 pagantes
  assert.equal(result.breakEvenPassengers, 17);

  // Situacao de custos separada: incorrido != pago
  assert.equal(result.byStatus.incorrido, 50000);
  assert.equal(result.byStatus.pago, 110000);

  // Cenarios de ocupacao incluem meta minima, 25%, 50%, 75%, 100% e personalizada
  assert.equal(result.scenarios.length, 6);
  const fullOcc = result.scenarios.find((s) => s.id === 'occ_100')!;
  assert.equal(fullOcc.payingPassengers, 38);
  assert.equal(fullOcc.exceedsCapacity, true); // 38 pag + 2 cortesias = 40 > 38
});

test('Fluxos completos 1 a 15 e 17: cadastro, destinos, embarques, reservas, assentos, pagamentos, estornos, edicao, cancelamento, persistencia e dashboard', async () => {
  const ctx = createTestContext();

  // TESTE 1: Excursao bate e volta
  const draft1 = createEmptyExcursionDraft('2027-01-15');
  draft1.name = 'Bate e Volta Aparecida';
  draft1.primaryDestination = {
    id: 'd1',
    name: 'Aparecida',
    city: 'Aparecida',
    state: 'SP',
    country: 'Brasil',
    displayName: 'Aparecida, São Paulo, Brasil',
  };
  draft1.departureTime = '05:30';
  draft1.returnTime = '19:30';
  draft1.boardingPoints = [
    {
      id: 'bp1',
      name: 'Barra Funda',
      address: 'Av. Auro Soares, 664',
      city: 'São Paulo',
      reference: 'Plataforma 4',
      boardingTime: '05:30',
      order: 1,
      notes: '',
    },
  ];
  draft1.transport.totalCapacity = 44;
  draft1.pricingConfig.currentSalePriceCents = 25000;
  draft1.status = 'ativa';

  const saved1 = await ctx.excursionService.saveExcursion(draft1);
  assert.ok(saved1.excursion);
  assert.equal(saved1.excursion.nightsCount, 0);

  // TESTE 2 e 3: Excursao com pernoite, multiplos destinos e varios pontos de embarque
  const draft2 = createEmptyExcursionDraft('2027-02-10');
  draft2.name = 'Olímpia Thermas';
  draft2.modality = 'pernoite';
  draft2.departureDate = '2027-02-10';
  draft2.returnDate = '2027-02-13';
  draft2.primaryDestination = {
    id: 'd2',
    name: 'Olímpia',
    city: 'Olímpia',
    state: 'SP',
    country: 'Brasil',
    displayName: 'Olímpia, São Paulo, Brasil',
  };
  draft2.additionalDestinations = [
    {
      id: 'd3',
      name: 'Barretos',
      city: 'Barretos',
      state: 'SP',
      country: 'Brasil',
      displayName: 'Barretos, São Paulo, Brasil',
    },
  ];
  draft2.boardingPoints = [
    {
      id: 'bp2',
      name: 'Metrô Tietê',
      address: 'Av. Cruzeiro do Sul',
      city: 'São Paulo',
      reference: 'Portão A',
      boardingTime: '06:00',
      order: 1,
      notes: '',
    },
    {
      id: 'bp3',
      name: 'Campinas Shopping',
      address: 'Rua Jacy Teixeira',
      city: 'Campinas',
      reference: 'Estacionamento Sul',
      boardingTime: '07:30',
      order: 2,
      notes: '',
    },
  ];
  draft2.transport.totalCapacity = 30;
  draft2.pricingConfig.currentSalePriceCents = 80000; // R$ 800,00
  draft2.status = 'ativa';

  const saved2 = await ctx.excursionService.saveExcursion(draft2);
  assert.ok(saved2.excursion);
  assert.equal(saved2.excursion.nightsCount, 3);
  assert.equal(saved2.excursion.additionalDestinations.length, 1);
  assert.equal(saved2.excursion.boardingPoints.length, 2);

  // TESTE 4 e 5: Cadastrar custos e verificar soma
  await ctx.excursionService.saveCostItem({
    excursionId: saved2.excursion.id,
    category: 'transporte',
    subcategory: 'Fretamento',
    description: 'Ônibus Executivo',
    quantity: 1,
    unitValueCents: 450000,
    unitType: 'fixo',
    status: 'contratado',
  });
  await ctx.excursionService.saveCostItem({
    excursionId: saved2.excursion.id,
    category: 'ingressos_passeios',
    subcategory: 'Ingressos adultos',
    description: 'Parque Aquático',
    quantity: 1,
    unitValueCents: 15000,
    unitType: 'variavel_passageiro',
    status: 'previsto',
  });

  // TESTE 7: Cadastrar cliente com verificacao de duplicidade por CPF
  assert.equal(isValidCPF('52998224725'), true);
  const cliRes = await ctx.clientService.saveClient({
    fullName: 'Ana Paula Silva',
    cpf: '529.982.247-25',
    birthDate: '1990-05-12',
    phone: '11999990000',
    whatsapp: '11999990000',
    email: 'ana@teste.com',
    notes: '',
  });
  assert.ok(cliRes.client);
  assert.equal(normalizeCPF(cliRes.client.cpf), '52998224725');

  const dupRes = await ctx.clientService.saveClient({
    fullName: 'Outra Pessoa Mesmo CPF',
    cpf: '52998224725',
    birthDate: '',
    phone: '',
    whatsapp: '',
    email: '',
    notes: '',
  });
  assert.ok(dupRes.error); // Impede duplicidade!

  // TESTE 8 e 9: Criar reserva com varios participantes e validar duplicidade de assento
  const dupSeatAttempt = await ctx.reservationService.createReservation({
    excursionId: saved2.excursion.id,
    responsibleClientId: cliRes.client.id,
    status: 'confirmada',
    notes: '',
    participants: [
      {
        clientId: cliRes.client.id,
        fullName: 'Ana Paula Silva',
        cpf: cliRes.client.cpf,
        birthDate: '1990-05-12',
        phone: '11999990000',
        relationship: 'Titular',
        category: 'adulto',
        occupiesSeat: true,
        isPaying: true,
        seatNumber: '01',
        individualTariffCents: 80000,
        discountCents: 0,
        notes: '',
      },
      {
        fullName: 'Lucas Silva',
        cpf: '',
        birthDate: '2018-03-10',
        phone: '',
        relationship: 'Filho',
        category: 'crianca',
        occupiesSeat: true,
        isPaying: true,
        seatNumber: '01', // Duplicado!
        individualTariffCents: 60000,
        discountCents: 0,
        notes: '',
      },
    ],
  });
  assert.ok(dupSeatAttempt.error); // Bloqueia assento duplicado

  const validBooking = await ctx.reservationService.createReservation({
    excursionId: saved2.excursion.id,
    responsibleClientId: cliRes.client.id,
    status: 'confirmada',
    notes: '',
    participants: [
      {
        clientId: cliRes.client.id,
        fullName: 'Ana Paula Silva',
        cpf: cliRes.client.cpf,
        birthDate: '1990-05-12',
        phone: '11999990000',
        relationship: 'Titular',
        category: 'adulto',
        occupiesSeat: true,
        isPaying: true,
        seatNumber: '01',
        individualTariffCents: 80000,
        discountCents: 0,
        notes: '',
      },
      {
        fullName: 'Lucas Silva',
        cpf: '',
        birthDate: '2018-03-10',
        phone: '',
        relationship: 'Filho',
        category: 'crianca',
        occupiesSeat: true,
        isPaying: true,
        seatNumber: '02',
        individualTariffCents: 60000,
        discountCents: 5000, // liquido 550,00
        notes: '',
      },
    ],
  });
  assert.ok(validBooking.reservation);
  assert.equal(validBooking.participants?.length, 2);

  const anaPart = validBooking.participants![0];

  // TESTE 10, 11 e 12: Pagamento parcial, segundo pagamento e estorno preservando historico
  const pay1 = await ctx.reservationService.addPaymentOrRefund({
    participantId: anaPart.id,
    type: 'pagamento',
    amountCents: 30000,
    method: 'pix',
    description: 'Sinal',
  });
  assert.equal(pay1.summary?.paymentStatus, 'parcialmente_pago');
  assert.equal(pay1.summary?.remainingBalanceCents, 50000);

  const pay2 = await ctx.reservationService.addPaymentOrRefund({
    participantId: anaPart.id,
    type: 'pagamento',
    amountCents: 50000,
    method: 'cartao_credito',
    description: 'Quitação',
  });
  assert.equal(pay2.summary?.paymentStatus, 'pago_integralmente');
  assert.equal(pay2.summary?.remainingBalanceCents, 0);

  // Tentativa de pagamento acima do saldo deve falhar
  const overPay = await ctx.reservationService.addPaymentOrRefund({
    participantId: anaPart.id,
    type: 'pagamento',
    amountCents: 1000,
    method: 'pix',
    description: 'Excesso',
  });
  assert.ok(overPay.error);

  // Estorno parcial de R$ 200,00
  const refund1 = await ctx.reservationService.addPaymentOrRefund({
    participantId: anaPart.id,
    type: 'estorno',
    amountCents: 20000,
    method: 'pix',
    description: 'Devolução parcial',
  });
  assert.equal(refund1.summary?.netReceivedCents, 60000);
  assert.equal(refund1.summary?.remainingBalanceCents, 20000);
  assert.equal(refund1.summary?.transactions.length, 3); // Historico preservado!

  // TESTE 13: Editar excurssao e confirmar que reservas, custos e pagamentos permanecem integros
  await ctx.excursionService.saveExcursion({
    ...saved2.excursion,
    name: 'Olímpia Thermas — Edição Especial',
  });
  const detailAfterEdit = await ctx.excursionService.getExcursionDetail(
    saved2.excursion.id
  );
  assert.equal(detailAfterEdit?.excursion.name, 'Olímpia Thermas — Edição Especial');
  assert.equal(detailAfterEdit?.costs.length, 2);
  assert.equal(detailAfterEdit?.participantSummaries.length, 2);
  assert.equal(detailAfterEdit?.financial.receivedCents, 60000);
  assert.equal(detailAfterEdit?.financial.contractedRevenueCents, 135000); // 800 + 550

  // TESTE 15: Recarregar repositorios a partir do mesmo storage backend (simula F5)
  const reloadedDb = new LocalStorageDatabase(ctx.backend, 'test_odyssey_db');
  const reloadedRepos = createLocalRepositories(reloadedDb);
  const reloadedService = new ExcursionService(reloadedRepos);
  const reloadedDetail = await reloadedService.getExcursionDetail(saved2.excursion.id);
  assert.equal(reloadedDetail?.financial.receivedCents, 60000);
  assert.equal(reloadedDetail?.costs.length, 2);

  // TESTE 17: Dashboard reflete exatamente os dados reais
  const dashboard = await reloadedService.getDashboardSnapshot(new Date(2026, 11, 11));
  assert.equal(dashboard.totalExcursions, 2);
  assert.equal(dashboard.upcomingCount, 2);
  assert.equal(dashboard.confirmedPassengersTotal, 2);
  assert.equal(dashboard.contractedSalesTotalCents, 135000);
  assert.equal(dashboard.receivedTotalCents, 60000);
  assert.equal(dashboard.pendingReceivablesTotalCents, 75000);

  // TESTE 14: Cancelar excurssao preserva registros e bloqueia exclusao fisica
  const deleteBlocked = await reloadedService.deleteExcursion(saved2.excursion.id);
  assert.equal(deleteBlocked.deleted, false);
  assert.ok(deleteBlocked.error);

  const cancelled = await reloadedService.cancelExcursion(
    saved2.excursion.id,
    'Baixa adesão'
  );
  assert.equal(cancelled.excursion?.status, 'cancelada');

  const dashAfterCancel = await reloadedService.getDashboardSnapshot(
    new Date(2026, 11, 11)
  );
  assert.equal(dashAfterCancel.upcomingCount, 1);
  assert.equal(dashAfterCancel.cancelledCount, 1);
  // Mesmo cancelada, o valor liquido ja recebido permanece no consolidado financeiro
  assert.equal(dashAfterCancel.receivedTotalCents, 60000);

  const guardCheck = canPhysicallyDeleteExcursion({
    reservationsCount: 0,
    paymentsCount: 0,
    costsWithEffectiveHistoryCount: 0,
  });
  assert.equal(guardCheck.allowed, true);
});
