import test from 'node:test';
import assert from 'node:assert/strict';

import {
  calculateExcursionDays,
  calculateNights,
  computeExcursionStatus,
  excursionSpansDate,
  validateExcursionDates,
} from '../domain/dates';
import { formatBRL, parseBRLToCents } from '../domain/money';
import {
  DEFAULT_PRICING_CONFIG,
  derivePassengerMixFromBookings,
  evaluateExcursionPricing,
} from '../domain/pricingEngine';
import {
  canPhysicallyDeleteExcursion,
  computeExcursionOccupancy,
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
import {
  createManualDestination,
  GeocodingService,
} from '../services/geocodingService';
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

test('Datas e horarios: bate e volta, pernoite, diarias vs noites e validacoes', () => {
  const bateVolta = validateExcursionDates(
    '2026-12-20',
    '06:00',
    '2026-12-20',
    '20:00',
    'bate_e_volta'
  );
  assert.equal(bateVolta.valid, true);
  assert.equal(bateVolta.nightsCount, 0);
  assert.equal(calculateExcursionDays('2026-12-20', '2026-12-20'), 1);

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
  assert.equal(calculateExcursionDays('2026-12-20', '2026-12-22'), 3);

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

test('Custos: bate e volta com 0 noites zera hospedagem por noite, diferencia diaria vs noite e calcula unidades', () => {
  const sharedCosts: CostItem[] = [
    {
      id: 'c_fixo',
      excursionId: 'exc',
      category: 'transporte',
      subcategory: 'Fretamento',
      description: 'Ônibus',
      quantity: 1,
      unitValueCents: 200000, // 2.000
      unitType: 'fixo',
      status: 'contratado',
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'c_diaria',
      excursionId: 'exc',
      category: 'transporte',
      subcategory: 'Diária veículo',
      description: 'Diária extra',
      quantity: 1,
      unitValueCents: 30000, // 300 por diária
      unitType: 'por_diaria',
      status: 'previsto',
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'c_noite',
      excursionId: 'exc',
      category: 'hospedagem_alimentacao',
      subcategory: 'Hospedagem passageiros',
      description: 'Hotel por noite',
      quantity: 5,
      unitValueCents: 10000, // 5 * 100 = 500 por noite
      unitType: 'por_noite',
      status: 'previsto',
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'c_pct',
      excursionId: 'exc',
      category: 'administrativo_comercial',
      subcategory: 'Seguro / Taxa',
      description: 'Taxa administrativa',
      quantity: 1,
      unitValueCents: 0,
      unitType: 'percentual_venda',
      percentageRate: 4, // 4%
      status: 'previsto',
      createdAt: '',
      updatedAt: '',
    },
  ];

  // Bate e volta: 0 noites, 1 diária
  const bateVolta = evaluateExcursionPricing({
    excursion: {
      nightsCount: 0,
      departureDate: '2027-01-10',
      returnDate: '2027-01-10',
      transport: {
        type: 'onibus',
        supplier: '',
        vehicleId: '',
        totalCapacity: 40,
        blockedSeats: [],
        notes: '',
      },
      pricingConfig: {
        ...DEFAULT_PRICING_CONFIG,
        currentSalePriceCents: 25000,
        salesTaxPercent: 0,
        cardFeePercent: 0,
        commissionPercent: 0,
      },
    },
    costs: sharedCosts,
    passengerMix: {
      payingAdults: 20,
      payingChildren: 0,
      babies: 0,
      babiesWithSeat: 0,
      freePassengers: 0,
      complimentary: 0,
    },
  });

  const nightLineBateVolta = bateVolta.evaluatedItems.find(
    (l) => l.item.id === 'c_noite'
  )!;
  const dailyLineBateVolta = bateVolta.evaluatedItems.find(
    (l) => l.item.id === 'c_diaria'
  )!;
  assert.equal(nightLineBateVolta.computedTotalCents, 0); // 0 noites => 0!
  assert.equal(dailyLineBateVolta.computedTotalCents, 30000); // 1 dia => 300!
  assert.equal(bateVolta.fixedCostsCents, 230000);
  // Receita = 20 * 250 = 5.000 => 4% = 200
  assert.equal(bateVolta.salePercentageCostsCents, 20000);

  // 1 noite = 2 diárias
  const umaNoite = evaluateExcursionPricing({
    excursion: {
      nightsCount: 1,
      departureDate: '2027-01-10',
      returnDate: '2027-01-11',
      transport: {
        type: 'onibus',
        supplier: '',
        vehicleId: '',
        totalCapacity: 40,
        blockedSeats: [],
        notes: '',
      },
      pricingConfig: {
        ...DEFAULT_PRICING_CONFIG,
        currentSalePriceCents: 25000,
        salesTaxPercent: 0,
        cardFeePercent: 0,
        commissionPercent: 0,
      },
    },
    costs: sharedCosts,
    passengerMix: {
      payingAdults: 20,
      payingChildren: 0,
      babies: 0,
      babiesWithSeat: 0,
      freePassengers: 0,
      complimentary: 0,
    },
  });

  assert.equal(
    umaNoite.evaluatedItems.find((l) => l.item.id === 'c_noite')!.computedTotalCents,
    50000
  ); // 1 noite * 5 * 100
  assert.equal(
    umaNoite.evaluatedItems.find((l) => l.item.id === 'c_diaria')!.computedTotalCents,
    60000
  ); // 2 diárias * 300

  // Várias noites: 3 noites = 4 diárias
  const tresNoites = evaluateExcursionPricing({
    excursion: {
      nightsCount: 3,
      departureDate: '2027-01-10',
      returnDate: '2027-01-13',
      transport: {
        type: 'onibus',
        supplier: '',
        vehicleId: '',
        totalCapacity: 40,
        blockedSeats: [],
        notes: '',
      },
      pricingConfig: {
        ...DEFAULT_PRICING_CONFIG,
        currentSalePriceCents: 25000,
        salesTaxPercent: 0,
        cardFeePercent: 0,
        commissionPercent: 0,
      },
    },
    costs: sharedCosts,
    passengerMix: {
      payingAdults: 20,
      payingChildren: 0,
      babies: 0,
      babiesWithSeat: 0,
      freePassengers: 0,
      complimentary: 0,
    },
  });

  assert.equal(
    tresNoites.evaluatedItems.find((l) => l.item.id === 'c_noite')!.computedTotalCents,
    150000
  ); // 3 noites * 5 * 100
  assert.equal(
    tresNoites.evaluatedItems.find((l) => l.item.id === 'c_diaria')!.computedTotalCents,
    120000
  ); // 4 diárias * 300
});

test('Motor de precificacao: custos fixos, variaveis, equipe, noites, margem vs markup, break-even, cortesias e ocupacao 100% real', () => {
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
      unitValueCents: 80000, // R$ 800,00 (ignorado pois fuelIncludedInCharter=true)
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
        blockedSeats: ['01', '2', '02'], // duplicata '2'/'02' deve contar 1 vez -> operacional = 38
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
      babiesWithSeat: 0,
      freePassengers: 0,
      complimentary: 2, // 2 cortesias ocupam assento e consomem ingresso
    },
    customOccupancyCount: 38, // 38 pagantes + 2 cortesias = 40 > 38 (deve alertar excesso!)
  });

  // Capacidade operacional = 40 - 2 = 38 (sem duplicidade de bloqueio)
  assert.equal(result.operationalCapacity, 38);

  // Custos fixos: 3000 + 900 + 500 + 2000 = 6400,00
  assert.equal(result.fixedCostsCents, 640000);
  // Custos variaveis: (20 + 2) * 50 = 1100,00
  assert.equal(result.variableCostsCents, 110000);
  // Receita: 20 * 500 = 10000,00
  assert.equal(result.projectedRevenueCents, 1000000);
  // Taxas sobre venda (10% de 10000) = 1000,00
  assert.equal(result.salePercentageCostsCents, 100000);
  // Custo total = 8500,00
  assert.equal(result.totalCostsCents, 850000);
  // Lucro = 1500,00
  assert.equal(result.projectedProfitCents, 150000);
  // Margem = 15% | Markup = 20%
  assert.equal(Math.round(result.marginPercent * 10) / 10, 15.0);
  assert.equal(Math.round(result.markupPercent * 10) / 10, 20.0);

  // Preco sugerido: (6400 + 100 + 20*50)/20 / 0.7 = 53572
  assert.equal(result.suggestedPriceCents, 53572);

  // Break-even: 6500 / (500*0.9 - 50) = 16.25 -> 17 pagantes
  assert.equal(result.breakEvenPassengers, 17);

  // Situacao de custos separada
  assert.equal(result.byStatus.incorrido, 50000);
  assert.equal(result.byStatus.pago, 110000);

  // Cenario 100% com 38 lugares e 2 cortesias => 36 pagantes + 2 cortesias = 38 assentos!
  assert.equal(result.scenarios.length, 6);
  const fullOcc = result.scenarios.find((s) => s.id === 'occ_100')!;
  assert.equal(fullOcc.payingPassengers, 36);
  assert.equal(fullOcc.seatedPassengers, 38);
  assert.equal(fullOcc.exceedsCapacity, false);

  // Cenario personalizado 38 pagantes + 2 cortesias = 40 > 38 => aviso explicito!
  const customOcc = result.scenarios.find((s) => s.id === 'personalizada')!;
  assert.equal(customOcc.exceedsCapacity, true);
  assert.ok(customOcc.capacityWarning);
});

test('Precificacao diferenciada adulto vs crianca, meta de lucro, prejuizo e protecao contra divisao por zero', () => {
  const costs: CostItem[] = [
    {
      id: 'fix1',
      excursionId: 'exc_diff',
      category: 'transporte',
      subcategory: 'Fretamento',
      description: 'Ônibus',
      quantity: 1,
      unitValueCents: 400000, // 4.000
      unitType: 'fixo',
      status: 'contratado',
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'ing_ad',
      excursionId: 'exc_diff',
      category: 'ingressos_passeios',
      subcategory: 'Ingressos adultos',
      description: 'Parque Adulto',
      quantity: 1,
      unitValueCents: 10000, // 100
      unitType: 'variavel_passageiro',
      ticketDetails: { targetCategory: 'adulto', ticketType: 'ingresso' },
      status: 'previsto',
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'ing_ch',
      excursionId: 'exc_diff',
      category: 'ingressos_passeios',
      subcategory: 'Ingressos infantis',
      description: 'Parque Criança',
      quantity: 1,
      unitValueCents: 4000, // 40 (custo diferente do adulto!)
      unitType: 'variavel_passageiro',
      ticketDetails: { targetCategory: 'crianca', ticketType: 'ingresso' },
      status: 'previsto',
      createdAt: '',
      updatedAt: '',
    },
  ];

  const diffResult = evaluateExcursionPricing({
    excursion: {
      nightsCount: 0,
      transport: {
        type: 'onibus',
        supplier: '',
        vehicleId: '',
        totalCapacity: 40,
        blockedSeats: [],
        notes: '',
      },
      pricingConfig: {
        ...DEFAULT_PRICING_CONFIG,
        minTargetPassengers: 20,
        currentSalePriceCents: 30000, // Adulto R$ 300
        childSalePriceCents: 15000, // Criança R$ 150 (50% da tarifa adulto)
        pricingGoalMode: 'profit',
        desiredProfitCents: 160000, // Lucro desejado R$ 1.600
        salesTaxPercent: 10,
        cardFeePercent: 0,
        commissionPercent: 0,
      },
    },
    costs,
    passengerMix: {
      payingAdults: 10,
      payingChildren: 10,
      babies: 1,
      babiesWithSeat: 0,
      freePassengers: 0,
      complimentary: 0,
    },
  });

  // Custo variável separado: adulto R$ 100, criança R$ 40 => total 10*100 + 10*40 = 1.400
  assert.equal(diffResult.unitVariableAdultCents, 10000);
  assert.equal(diffResult.unitVariableChildCents, 4000);
  assert.equal(diffResult.variableCostsCents, 140000);

  // Receita: 10*300 + 10*150 = 4.500 | Taxa 10% = 450 | Total custo = 4000 + 1400 + 450 = 5.850
  assert.equal(diffResult.projectedRevenueCents, 450000);
  assert.equal(diffResult.totalCostsCents, 585000);
  // Prejuízo de -1.350,00
  assert.equal(diffResult.projectedProfitCents, -135000);
  assert.equal(diffResult.marginPercent, -30);

  // Break-even ponderado (10 adultos, 10 crianças):
  // Margem contribuição média = ((300*0.9 - 100) + (150*0.9 - 40)) / 2 = (170 + 95) / 2 = 132,50
  // 4.000 / 132,50 = 30.18 -> 31 pagantes
  assert.equal(diffResult.breakEvenPassengers, 31);

  // Preço sugerido no modo lucro desejado (1.600) com taxa 10% e proporção criança = 0.5:
  // Receita líquida exigida = (4000 + 1400 + 1600) / 0.9 = 7777,78
  // Dividido por (10 + 10*0.5 = 15 equivalentes) => Adulto ~ R$ 518,52 e Criança ~ R$ 259,26
  assert.ok(diffResult.suggestedPriceCents > 51800);
  assert.ok(diffResult.suggestedChildPriceCents < diffResult.suggestedPriceCents);

  // Protecao contra divisao por zero (0 pagantes e taxas+margem >= 100%)
  const zeroDivCheck = evaluateExcursionPricing({
    excursion: {
      nightsCount: 0,
      transport: {
        type: 'onibus',
        supplier: '',
        vehicleId: '',
        totalCapacity: 40,
        blockedSeats: [],
        notes: '',
      },
      pricingConfig: {
        ...DEFAULT_PRICING_CONFIG,
        currentSalePriceCents: 0,
        pricingGoalMode: 'margin',
        desiredMarginPercent: 60,
        salesTaxPercent: 25,
        cardFeePercent: 10,
        commissionPercent: 10, // 60 + 45 = 105% >= 100%
      },
    },
    costs,
    passengerMix: {
      payingAdults: 0,
      payingChildren: 0,
      babies: 0,
      babiesWithSeat: 0,
      freePassengers: 0,
      complimentary: 0,
    },
  });

  assert.ok(zeroDivCheck.suggestedPriceWarning);
  assert.equal(zeroDivCheck.breakEvenPassengers, null);
  assert.equal(zeroDivCheck.marginPercent, 0);
  assert.equal(zeroDivCheck.markupPercent, 0);
});

test('Ocupacao unificada: bebes com/sem assento, cancelamentos, lista de espera e igualdade calculadora vs operacao', async () => {
  const ctx = createTestContext();
  const draft = createEmptyExcursionDraft('2027-03-20');
  draft.name = 'Excursão Unificada';
  draft.primaryDestination = {
    id: 'dest_u',
    name: 'Holambra',
    city: 'Holambra',
    state: 'São Paulo',
    stateCode: 'SP',
    country: 'Brasil',
    displayName: 'Holambra — São Paulo (SP) — Brasil',
  };
  draft.transport.totalCapacity = 10;
  draft.transport.blockedSeats = ['01', '1', '99']; // '01' e '1' deduplicam, '99' fora da faixa -> 9 operacionais
  draft.pricingConfig.currentSalePriceCents = 20000;
  draft.status = 'ativa';

  const savedExc = await ctx.excursionService.saveExcursion(draft);
  const exc = savedExc.excursion!;

  const cli = await ctx.clientService.saveClient({
    fullName: 'Carlos Mendes',
    cpf: '52998224725',
    birthDate: '1988-01-10',
    phone: '11988887777',
    whatsapp: '11988887777',
    email: '',
    notes: '',
  });
  const client = cli.client!;

  // Reserva confirmada com: 1 adulto (#02), 1 bebê com assento (#03), 1 bebê de colo (sem assento)
  const booking1 = await ctx.reservationService.createReservation({
    excursionId: exc.id,
    responsibleClientId: client.id,
    status: 'confirmada',
    notes: '',
    participants: [
      {
        clientId: client.id,
        fullName: 'Carlos Mendes',
        cpf: client.cpf,
        birthDate: '1988-01-10',
        phone: client.phone,
        relationship: 'Titular',
        category: 'adulto',
        occupiesSeat: true,
        isPaying: true,
        seatNumber: '2', // normaliza para '02'
        individualTariffCents: 20000,
        discountCents: 0,
        notes: '',
      },
      {
        fullName: 'Bebê Assento',
        cpf: '',
        birthDate: '2025-02-01',
        phone: '',
        relationship: 'Filho',
        category: 'bebe',
        occupiesSeat: true,
        isPaying: false,
        seatNumber: '03',
        individualTariffCents: 0,
        discountCents: 0,
        notes: '',
      },
      {
        fullName: 'Bebê Colo',
        cpf: '',
        birthDate: '2025-11-01',
        phone: '',
        relationship: 'Filho',
        category: 'bebe',
        occupiesSeat: false,
        isPaying: false,
        seatNumber: null,
        individualTariffCents: 0,
        discountCents: 0,
        notes: '',
      },
    ],
  });
  assert.ok(booking1.reservation);

  // Tentar duplicar assento '02' passando '02' ou '2' deve falhar
  const dupSeat = await ctx.reservationService.createReservation({
    excursionId: exc.id,
    responsibleClientId: client.id,
    status: 'confirmada',
    notes: '',
    participants: [
      {
        fullName: 'Outro Passageiro',
        cpf: '',
        birthDate: '',
        phone: '',
        relationship: 'Amigo',
        category: 'adulto',
        occupiesSeat: true,
        isPaying: true,
        seatNumber: '02',
        individualTariffCents: 20000,
        discountCents: 0,
        notes: '',
      },
    ],
  });
  assert.ok(dupSeat.error);

  // Reserva em lista de espera e reserva cancelada NÃO podem contar na ocupação
  const waitlistBooking = await ctx.reservationService.createReservation({
    excursionId: exc.id,
    responsibleClientId: client.id,
    status: 'lista_espera',
    notes: '',
    participants: [
      {
        fullName: 'Espera Um',
        cpf: '',
        birthDate: '',
        phone: '',
        relationship: 'Amigo',
        category: 'adulto',
        occupiesSeat: true,
        isPaying: true,
        seatNumber: null,
        individualTariffCents: 20000,
        discountCents: 0,
        notes: '',
      },
    ],
  });
  assert.ok(waitlistBooking.reservation);

  const cancelableBooking = await ctx.reservationService.createReservation({
    excursionId: exc.id,
    responsibleClientId: client.id,
    status: 'confirmada',
    notes: '',
    participants: [
      {
        fullName: 'Vai Cancelar',
        cpf: '',
        birthDate: '',
        phone: '',
        relationship: 'Amigo',
        category: 'adulto',
        occupiesSeat: true,
        isPaying: true,
        seatNumber: '04',
        individualTariffCents: 20000,
        discountCents: 0,
        notes: '',
      },
    ],
  });
  assert.ok(cancelableBooking.reservation);
  await ctx.reservationService.updateReservationStatus(
    cancelableBooking.reservation.id,
    'cancelada'
  );

  // O assento 04 liberado pelo cancelamento agora pode ser reservado novamente
  const reuseSeat04 = await ctx.reservationService.createReservation({
    excursionId: exc.id,
    responsibleClientId: client.id,
    status: 'pendente',
    notes: '',
    participants: [
      {
        fullName: 'Novo Assento 04',
        cpf: '',
        birthDate: '',
        phone: '',
        relationship: 'Amigo',
        category: 'cortesia',
        occupiesSeat: true,
        isPaying: false,
        seatNumber: '04',
        individualTariffCents: 0,
        discountCents: 0,
        notes: '',
      },
    ],
  });
  assert.ok(reuseSeat04.reservation);

  // Comparar ocupacao operacional vs calculadora
  const detail = await ctx.excursionService.getExcursionDetail(exc.id);
  const allRes = await ctx.repos.reservations.getReservationsByExcursion(exc.id);
  const allParts = await ctx.repos.reservations.getParticipantsByExcursion(exc.id);
  const occ = computeExcursionOccupancy(exc, allRes, allParts);
  const mix = derivePassengerMixFromBookings(allRes, allParts);
  const calc = evaluateExcursionPricing({
    excursion: exc,
    costs: detail!.costs,
    passengerMix: mix,
  });

  // 10 total - 1 bloqueado valido ('01') = 9 operacionais
  assert.equal(occ.operationalCapacity, 9);
  assert.equal(calc.operationalCapacity, 9);
  // Assentos ocupados: Carlos (#02) + Bebê Assento (#03) + Novo Assento 04 (#04 cortesia) = 3
  assert.equal(occ.confirmedSeatsCount + occ.pendingSeatsCount, 3);
  assert.equal(calc.seatedPassengers, 3);
  // Bebê de colo conta em totalPassengers (4), não em seatedPassengers (3)
  assert.equal(mix.babies, 1);
  assert.equal(mix.babiesWithSeat, 1);
  assert.equal(calc.totalPassengers, 4);
  assert.equal(occ.waitlistCount, 1);
});

test('Pagamentos e estornos: vinculo obrigatorio, estorno parcial/total, bloqueio duplicado/excesso e cancelamento com devolucao', async () => {
  const ctx = createTestContext();
  const draft = createEmptyExcursionDraft('2027-05-15');
  draft.name = 'Teste Ledger';
  draft.primaryDestination = {
    id: 'd_l',
    name: 'Campos do Jordão',
    city: 'Campos do Jordão',
    state: 'São Paulo',
    stateCode: 'SP',
    country: 'Brasil',
    displayName: 'Campos do Jordão — São Paulo (SP) — Brasil',
  };
  draft.pricingConfig.currentSalePriceCents = 80000;
  draft.status = 'ativa';
  const exc = (await ctx.excursionService.saveExcursion(draft)).excursion!;

  const client = (
    await ctx.clientService.saveClient({
      fullName: 'Maria Fernanda',
      cpf: '52998224725',
      birthDate: '',
      phone: '11977776666',
      whatsapp: '11977776666',
      email: '',
      notes: '',
    })
  ).client!;

  const booking = await ctx.reservationService.createReservation({
    excursionId: exc.id,
    responsibleClientId: client.id,
    status: 'confirmada',
    notes: '',
    participants: [
      {
        clientId: client.id,
        fullName: 'Maria Fernanda',
        cpf: client.cpf,
        birthDate: '',
        phone: client.phone,
        relationship: 'Titular',
        category: 'adulto',
        occupiesSeat: true,
        isPaying: true,
        seatNumber: '01',
        individualTariffCents: 80000,
        discountCents: 0,
        notes: '',
      },
    ],
  });
  const part = booking.participants![0];

  // Pagamento parcial R$ 300
  const p1 = await ctx.reservationService.addPaymentOrRefund({
    participantId: part.id,
    type: 'pagamento',
    amountCents: 30000,
    method: 'pix',
    description: 'Sinal',
  });
  assert.equal(p1.summary?.paymentStatus, 'parcialmente_pago');
  assert.equal(p1.summary?.remainingBalanceCents, 50000);

  // Quitação R$ 500
  const p2 = await ctx.reservationService.addPaymentOrRefund({
    participantId: part.id,
    type: 'pagamento',
    amountCents: 50000,
    method: 'cartao_credito',
    description: 'Parcela final',
  });
  assert.equal(p2.summary?.paymentStatus, 'pago_integralmente');

  // Estorno sem transação vinculada deve falhar
  const unlinkedRefund = await ctx.reservationService.addPaymentOrRefund({
    participantId: part.id,
    type: 'estorno',
    amountCents: 10000,
    method: 'pix',
    description: 'Sem vínculo',
  });
  assert.ok(unlinkedRefund.error);

  // Estorno acima do valor da transação p1 (300) deve falhar
  const overTxRefund = await ctx.reservationService.addPaymentOrRefund({
    participantId: part.id,
    type: 'estorno',
    amountCents: 35000,
    method: 'pix',
    description: 'Excede p1',
    reversedTransactionId: p1.transaction!.id,
  });
  assert.ok(overTxRefund.error);

  // Estorno parcial de R$ 100 vinculado a p1
  const r1 = await ctx.reservationService.addPaymentOrRefund({
    participantId: part.id,
    type: 'estorno',
    amountCents: 10000,
    method: 'pix',
    description: 'Estorno parcial sinal',
    reversedTransactionId: p1.transaction!.id,
  });
  assert.equal(r1.summary?.netReceivedCents, 70000);
  const p1Option = r1.summary?.refundablePayments.find(
    (o) => o.transactionId === p1.transaction!.id
  );
  assert.equal(p1Option?.availableToRefundCents, 20000);

  // Estorno restante total de p1 (R$ 200)
  const r2 = await ctx.reservationService.addPaymentOrRefund({
    participantId: part.id,
    type: 'estorno',
    amountCents: 20000,
    method: 'pix',
    description: 'Complemento estorno sinal',
    reversedTransactionId: p1.transaction!.id,
  });
  assert.equal(r2.summary?.netReceivedCents, 50000);

  // Tentativa de estorno duplicado em p1 (já integralmente estornado) deve falhar
  const dupRefund = await ctx.reservationService.addPaymentOrRefund({
    participantId: part.id,
    type: 'estorno',
    amountCents: 1000,
    method: 'pix',
    description: 'Duplicado',
    reversedTransactionId: p1.transaction!.id,
  });
  assert.ok(dupRefund.error);

  // Cancelamento da reserva mantendo R$ 500 recebidos líquidos -> status devolucao_pendente
  await ctx.reservationService.updateReservationStatus(
    booking.reservation!.id,
    'cancelada'
  );
  const detail = await ctx.excursionService.getExcursionDetail(exc.id);
  const mariaSummary = detail!.participantSummaries[0];
  assert.equal(mariaSummary.paymentStatus, 'devolucao_pendente');
  assert.equal(mariaSummary.pendingRefundCents, 50000);
});

test('Busca automatica de cidades (Photon): prefixos, acentos, cidades semelhantes, internacionais, erro de rede e insercao manual', async () => {
  const capturedUrls: string[] = [];

  const mockFeatures = [
    {
      geometry: { coordinates: [-51.3889, -22.1256] },
      properties: {
        osm_id: 101,
        osm_key: 'place',
        osm_value: 'city',
        type: 'city',
        name: 'Presidente Prudente',
        city: 'Presidente Prudente',
        state: 'São Paulo',
        country: 'Brasil',
        countrycode: 'BR',
      },
    },
    {
      geometry: { coordinates: [-51.5528, -22.0061] },
      properties: {
        osm_id: 102,
        osm_key: 'place',
        osm_value: 'town',
        type: 'city',
        name: 'Presidente Bernardes',
        city: 'Presidente Bernardes',
        state: 'São Paulo',
        country: 'Brasil',
        countrycode: 'BR',
      },
    },
    {
      geometry: { coordinates: [-48.9147, -20.7372] },
      properties: {
        osm_id: 103,
        osm_key: 'place',
        osm_value: 'city',
        type: 'city',
        name: 'Olímpia',
        city: 'Olímpia',
        state: 'São Paulo',
        country: 'Brasil',
        countrycode: 'BR',
      },
    },
    {
      geometry: { coordinates: [2.3522, 48.8566] },
      properties: {
        osm_id: 104,
        osm_key: 'place',
        osm_value: 'city',
        type: 'city',
        name: 'Paris',
        city: 'Paris',
        state: 'Île-de-France',
        country: 'France',
        countrycode: 'FR',
      },
    },
  ];

  const mockFetch = async (input: string) => {
    capturedUrls.push(input);
    const url = new URL(input);
    const q = (url.searchParams.get('q') || '').toLowerCase();
    const norm = (s: string) =>
      s
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
    const matched = mockFeatures.filter((f) =>
      norm(f.properties.name).includes(norm(q))
    );
    return new Response(JSON.stringify({ features: matched }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  const geo = new GeocodingService({}, mockFetch);

  // 1. Nome incompleto + cidades semelhantes ("Presid") + garantia de que lang=pt NAO vai na URL
  const presidRes = await geo.searchDestinations('Presid');
  assert.ok(capturedUrls[0].includes('layer=city'));
  assert.equal(capturedUrls[0].includes('lang=pt'), false);
  assert.equal(presidRes.locations.length, 2);
  assert.equal(presidRes.locations[0].name, 'Presidente Prudente');
  assert.equal(presidRes.locations[0].stateCode, 'SP');
  assert.equal(presidRes.locations[1].name, 'Presidente Bernardes');
  assert.ok(presidRes.locations[0].displayName.includes('(SP)'));

  // 2. Busca sem acentos ("Olimpia" -> "Olímpia") e preservação de lat/lon/country
  const olimpiaRes = await geo.searchDestinations('Olimpia');
  assert.equal(olimpiaRes.locations.length, 1);
  assert.equal(olimpiaRes.locations[0].name, 'Olímpia');
  assert.equal(olimpiaRes.locations[0].country, 'Brasil');
  assert.equal(olimpiaRes.locations[0].lat, -20.7372);
  assert.equal(olimpiaRes.locations[0].lon, -48.9147);

  // 3. Cidade internacional ("Paris")
  const parisRes = await geo.searchDestinations('Paris');
  assert.equal(parisRes.locations.length, 1);
  assert.equal(parisRes.locations[0].name, 'Paris');
  assert.equal(parisRes.locations[0].country, 'France');

  // 4. Ausência de resultados (dispara fallback sem layer e retorna lista vazia sem erro)
  const emptyRes = await geo.searchDestinations('CidadeInexistenteXYZ');
  assert.equal(emptyRes.locations.length, 0);
  assert.equal(emptyRes.error, undefined);

  // 5. Falha de conexão / erro HTTP retorna mensagem amigável para fallback manual
  const failingGeo = new GeocodingService({}, async () => {
    throw new Error('Network error');
  });
  const netErrRes = await failingGeo.searchDestinations('Campinas');
  assert.equal(netErrRes.locations.length, 0);
  assert.ok(netErrRes.error);

  // 6. Inserção manual preserva UF e país
  const manual = createManualDestination(
    'Bonito',
    'Bonito',
    'Mato Grosso do Sul',
    'Brasil',
    'ms'
  );
  assert.equal(manual.isManual, true);
  assert.equal(manual.stateCode, 'MS');
  assert.equal(manual.displayName, 'Bonito — Mato Grosso do Sul (MS) — Brasil');
});

test('Fluxos completos 1 a 15 e 17: cadastro, destinos, embarques, reservas, assentos, pagamentos, estornos, edicao, cancelamento, persistencia e dashboard', async () => {
  const ctx = createTestContext();

  const draft1 = createEmptyExcursionDraft('2027-01-15');
  draft1.name = 'Bate e Volta Aparecida';
  draft1.primaryDestination = {
    id: 'd1',
    name: 'Aparecida',
    city: 'Aparecida',
    state: 'São Paulo',
    stateCode: 'SP',
    country: 'Brasil',
    displayName: 'Aparecida — São Paulo (SP) — Brasil',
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

  const draft2 = createEmptyExcursionDraft('2027-02-10');
  draft2.name = 'Olímpia Thermas';
  draft2.modality = 'pernoite';
  draft2.departureDate = '2027-02-10';
  draft2.returnDate = '2027-02-13';
  draft2.primaryDestination = {
    id: 'd2',
    name: 'Olímpia',
    city: 'Olímpia',
    state: 'São Paulo',
    stateCode: 'SP',
    country: 'Brasil',
    displayName: 'Olímpia — São Paulo (SP) — Brasil',
  };
  draft2.additionalDestinations = [
    {
      id: 'd3',
      name: 'Barretos',
      city: 'Barretos',
      state: 'São Paulo',
      stateCode: 'SP',
      country: 'Brasil',
      displayName: 'Barretos — São Paulo (SP) — Brasil',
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
  draft2.pricingConfig.currentSalePriceCents = 80000;
  draft2.status = 'ativa';

  const saved2 = await ctx.excursionService.saveExcursion(draft2);
  assert.ok(saved2.excursion);
  assert.equal(saved2.excursion.nightsCount, 3);
  assert.equal(saved2.excursion.additionalDestinations.length, 1);
  assert.equal(saved2.excursion.boardingPoints.length, 2);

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
  assert.ok(dupRes.error);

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
        seatNumber: '01',
        individualTariffCents: 60000,
        discountCents: 0,
        notes: '',
      },
    ],
  });
  assert.ok(dupSeatAttempt.error);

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
        discountCents: 5000,
        notes: '',
      },
    ],
  });
  assert.ok(validBooking.reservation);
  assert.equal(validBooking.participants?.length, 2);

  const anaPart = validBooking.participants![0];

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

  const overPay = await ctx.reservationService.addPaymentOrRefund({
    participantId: anaPart.id,
    type: 'pagamento',
    amountCents: 1000,
    method: 'pix',
    description: 'Excesso',
  });
  assert.ok(overPay.error);

  const refund1 = await ctx.reservationService.addPaymentOrRefund({
    participantId: anaPart.id,
    type: 'estorno',
    amountCents: 20000,
    method: 'pix',
    description: 'Devolução parcial',
    reversedTransactionId: pay1.transaction!.id,
  });
  assert.equal(refund1.summary?.netReceivedCents, 60000);
  assert.equal(refund1.summary?.remainingBalanceCents, 20000);
  assert.equal(refund1.summary?.transactions.length, 3);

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
  assert.equal(detailAfterEdit?.financial.contractedRevenueCents, 135000);

  const reloadedDb = new LocalStorageDatabase(ctx.backend, 'test_odyssey_db');
  const reloadedRepos = createLocalRepositories(reloadedDb);
  const reloadedService = new ExcursionService(reloadedRepos);
  const reloadedDetail = await reloadedService.getExcursionDetail(saved2.excursion.id);
  assert.equal(reloadedDetail?.financial.receivedCents, 60000);
  assert.equal(reloadedDetail?.costs.length, 2);

  const dashboard = await reloadedService.getDashboardSnapshot(new Date(2026, 11, 11));
  assert.equal(dashboard.totalExcursions, 2);
  assert.equal(dashboard.upcomingCount, 2);
  assert.equal(dashboard.confirmedPassengersTotal, 2);
  assert.equal(dashboard.contractedSalesTotalCents, 135000);
  assert.equal(dashboard.receivedTotalCents, 60000);
  assert.equal(dashboard.pendingReceivablesTotalCents, 75000);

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
  assert.equal(dashAfterCancel.receivedTotalCents, 60000);

  const guardCheck = canPhysicallyDeleteExcursion({
    reservationsCount: 0,
    paymentsCount: 0,
    costsWithEffectiveHistoryCount: 0,
  });
  assert.equal(guardCheck.allowed, true);
});
