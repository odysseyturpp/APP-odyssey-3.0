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
  StorageCorruptionError,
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
import { parseGooglePlaceToDestination } from '../components/excursions/DestinationAutocomplete';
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

test('Auditoria Busca de Cidades (13 cenarios): filtro rigoroso de cidade vs bairro/POI, homonimos, coords invalidas, abort e parser Google', async () => {
  const richFeatures = [
    // 1. Cidade BR normal
    {
      geometry: { coordinates: [-46.6333, -23.5505] },
      properties: {
        osm_id: 201,
        osm_key: 'place',
        osm_value: 'city',
        type: 'city',
        name: 'São Paulo',
        city: 'São Paulo',
        state: 'São Paulo',
        country: 'Brasil',
        countrycode: 'BR',
      },
    },
    // 2. Cidade internacional com estado e cidade sem estado
    {
      geometry: { coordinates: [-81.3792, 28.5383] },
      properties: {
        osm_id: 202,
        osm_key: 'place',
        osm_value: 'city',
        type: 'city',
        name: 'Orlando',
        city: 'Orlando',
        state: 'Florida',
        country: 'United States',
        countrycode: 'US',
      },
    },
    {
      geometry: { coordinates: [103.8198, 1.3521] },
      properties: {
        osm_id: 203,
        osm_key: 'place',
        osm_value: 'city',
        type: 'city',
        name: 'Singapore',
        city: 'Singapore',
        country: 'Singapore',
        countrycode: 'SG',
      },
    },
    // 3. Cidades homonimas (devem ser preservadas ambas)
    {
      geometry: { coordinates: [-56.4859, -21.1261] },
      properties: {
        osm_id: 204,
        osm_key: 'place',
        osm_value: 'town',
        type: 'city',
        name: 'Bonito',
        city: 'Bonito',
        state: 'Mato Grosso do Sul',
        country: 'Brasil',
        countrycode: 'BR',
      },
    },
    {
      geometry: { coordinates: [-35.7289, -8.4703] },
      properties: {
        osm_id: 205,
        osm_key: 'place',
        osm_value: 'town',
        type: 'city',
        name: 'Bonito',
        city: 'Bonito',
        state: 'Pernambuco',
        country: 'Brasil',
        countrycode: 'BR',
      },
    },
    // 4. Bairro/Suburbio e Rua (devem ser rejeitados no modo city)
    {
      geometry: { coordinates: [-43.1822, -22.9711] },
      properties: {
        osm_id: 206,
        osm_key: 'place',
        osm_value: 'suburb',
        type: 'district',
        name: 'Copacabana',
        city: 'Rio de Janeiro',
        state: 'Rio de Janeiro',
        country: 'Brasil',
        countrycode: 'BR',
      },
    },
    {
      geometry: { coordinates: [-46.6559, -23.5614] },
      properties: {
        osm_id: 207,
        osm_key: 'highway',
        osm_value: 'primary',
        type: 'street',
        name: 'Avenida Paulista',
        city: 'São Paulo',
        state: 'São Paulo',
        country: 'Brasil',
        countrycode: 'BR',
      },
    },
    // 5. POI turistico (rejeitado em city, aceito em place)
    {
      geometry: { coordinates: [-48.6177, -26.8004] },
      properties: {
        osm_id: 208,
        osm_key: 'tourism',
        osm_value: 'theme_park',
        type: 'house',
        name: 'Beto Carrero World',
        city: 'Penha',
        state: 'Santa Catarina',
        country: 'Brasil',
        countrycode: 'BR',
      },
    },
    // 6. Coordenadas invalidas (fora da faixa ou NaN)
    {
      geometry: { coordinates: [999, -120] },
      properties: {
        osm_id: 209,
        osm_key: 'place',
        osm_value: 'village',
        type: 'city',
        name: 'Vila Coordenada Inválida',
        city: 'Vila Coordenada Inválida',
        state: 'Minas Gerais',
        country: 'Brasil',
        countrycode: 'BR',
      },
    },
    // 7. Acentuacao (Sao Jose dos Campos)
    {
      geometry: { coordinates: [-45.8872, -23.2237] },
      properties: {
        osm_id: 210,
        osm_key: 'place',
        osm_value: 'city',
        type: 'city',
        name: 'São José dos Campos',
        city: 'São José dos Campos',
        state: 'São Paulo',
        country: 'Brasil',
        countrycode: 'BR',
      },
    },
  ];

  const norm = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();

  let fetchCalls = 0;
  const geo = new GeocodingService({}, async (urlStr) => {
    fetchCalls++;
    const u = new URL(urlStr);
    const q = norm(u.searchParams.get('q') || '');
    const layer = u.searchParams.get('layer');
    const matched = richFeatures.filter((f) => {
      if (layer === 'city' && f.properties.type !== 'city' && f.properties.type !== 'district') {
        return false;
      }
      return norm(f.properties.name).includes(q);
    });
    return new Response(JSON.stringify({ features: matched }), { status: 200 });
  });

  // Caso 1: Cidade BR
  const sp = await geo.searchDestinations('São Paulo', { mode: 'city' });
  assert.equal(sp.locations.length, 1);
  assert.equal(sp.locations[0].stateCode, 'SP');

  // Caso 2: Internacional
  const orl = await geo.searchDestinations('Orlando', { mode: 'city' });
  assert.equal(orl.locations[0].country, 'United States');

  // Caso 3: Homonimas preservadas (Bonito MS e Bonito PE)
  const bonito = await geo.searchDestinations('Bonito', { mode: 'city' });
  assert.equal(bonito.locations.length, 2);
  assert.deepEqual(
    bonito.locations.map((l) => l.stateCode).sort(),
    ['MS', 'PE']
  );

  // Caso 4: Sem acento encontra com acento ("Sao Jose")
  const sjc = await geo.searchDestinations('Sao Jose', { mode: 'city' });
  assert.equal(sjc.locations.length, 1);
  assert.equal(sjc.locations[0].name, 'São José dos Campos');

  // Caso 5: Prefixo incompleto ("Flor" -> vazio; "Orl" -> Orlando)
  const orlPrefix = await geo.searchDestinations('Orl', { mode: 'city' });
  assert.equal(orlPrefix.locations[0].name, 'Orlando');

  // Caso 6: Bairro e Rua rejeitados no modo city
  const suburb = await geo.searchDestinations('Copacabana', { mode: 'city' });
  assert.equal(suburb.locations.length, 0);
  const street = await geo.searchDestinations('Avenida Paulista', { mode: 'city' });
  assert.equal(street.locations.length, 0);

  // Caso 7: POI rejeitado em city, aceito em place
  const poiAsCity = await geo.searchDestinations('Beto Carrero', { mode: 'city' });
  assert.equal(poiAsCity.locations.length, 0);
  const poiAsPlace = await geo.searchDestinations('Beto Carrero', { mode: 'place' });
  assert.equal(poiAsPlace.locations.length, 1);
  assert.equal(poiAsPlace.locations[0].city, 'Penha');

  // Caso 8: Cidade sem estado formatada sem separador quebrado
  const sg = await geo.searchDestinations('Singapore', { mode: 'city' });
  assert.equal(sg.locations.length, 1);
  assert.equal(sg.locations[0].displayName, 'Singapore — Singapore');

  // Caso 9: Coordenadas invalidas descartadas com seguranca
  const badCoord = await geo.searchDestinations('Vila Coordenada', { mode: 'city' });
  assert.equal(badCoord.locations.length, 1);
  assert.equal(badCoord.locations[0].lat, undefined);
  assert.equal(badCoord.locations[0].lon, undefined);

  // Caso 10: Query inexistente nao faz fallback sem layer no modo city (1 unica chamada)
  const callsBeforeEmpty = fetchCalls;
  const none = await geo.searchDestinations('InexistenteABC', { mode: 'city' });
  assert.equal(none.locations.length, 0);
  assert.equal(fetchCalls - callsBeforeEmpty, 1);

  // Caso 11: Erro HTTP 500 tratado com mensagem amigavel
  const err500Geo = new GeocodingService({}, async () => new Response('Server Error', { status: 500 }));
  const err500 = await err500Geo.searchDestinations('Campinas', { mode: 'city' });
  assert.equal(err500.locations.length, 0);
  assert.ok(err500.error);

  // Caso 12: Requisicao abortada nao popula cache nem propaga erro
  const abortController = new AbortController();
  let abortGeoCalls = 0;
  const abortGeo = new GeocodingService({}, async (_url, init) => {
    abortGeoCalls++;
    if (init?.signal?.aborted) {
      const err = new Error('Aborted');
      err.name = 'AbortError';
      throw err;
    }
    return new Response(JSON.stringify({ features: [richFeatures[0]] }), { status: 200 });
  });
  abortController.abort();
  const abortedResult = await abortGeo.searchDestinations('São Paulo', {
    mode: 'city',
    signal: abortController.signal,
  });
  assert.equal(abortedResult.aborted, true);
  assert.equal(abortedResult.locations.length, 0);
  // Nao deve ter entrado no cache
  const freshAfterAbort = await abortGeo.searchDestinations('São Paulo', { mode: 'city' });
  assert.equal(freshAfterAbort.locations.length, 1);
  assert.equal(abortGeoCalls, 2);

  // Caso 13: Parser Google Place (city vs place, sem estado, sem coordenadas)
  const googleCity = parseGooglePlaceToDestination(
    {
      id: 'gp_1',
      displayName: 'Gramado',
      location: { lat: () => -29.3746, lng: () => -50.8764 } as unknown as google.maps.LatLng,
      addressComponents: [
        { longText: 'Gramado', shortText: 'Gramado', types: ['locality'] },
        { longText: 'Rio Grande do Sul', shortText: 'RS', types: ['administrative_area_level_1'] },
        { longText: 'Brasil', shortText: 'BR', types: ['country'] },
      ],
    },
    'Gramado',
    'city'
  );
  assert.equal(googleCity.city, 'Gramado');
  assert.equal(googleCity.stateCode, 'RS');
  assert.equal(googleCity.lat, -29.3746);

  const googlePoi = parseGooglePlaceToDestination(
    {
      id: 'gp_2',
      displayName: 'Thermas dos Laranjais',
      location: null,
      addressComponents: [
        { longText: 'Olímpia', shortText: 'Olímpia', types: ['administrative_area_level_2'] },
        { longText: 'Brasil', shortText: 'BR', types: ['country'] },
      ],
    },
    'Thermas',
    'place'
  );
  assert.equal(googlePoi.name, 'Thermas dos Laranjais');
  assert.equal(googlePoi.city, 'Olímpia');
  assert.equal(googlePoi.lat, undefined);
});

test('Auditoria Motor Financeiro: Cenarios A, B (formula exata R$ 357,15), C, D, E, fixo_viagem e alertas', () => {
  const baseTransport = {
    type: 'onibus' as const,
    supplier: '',
    vehicleId: '',
    totalCapacity: 44,
    blockedSeats: [] as string[],
    notes: '',
  };

  // CENARIO A: Bate e volta simples (1 dia, 0 noites)
  const cenA = evaluateExcursionPricing({
    excursion: {
      nightsCount: 0,
      departureDate: '2027-04-10',
      returnDate: '2027-04-10',
      transport: baseTransport,
      pricingConfig: {
        ...DEFAULT_PRICING_CONFIG,
        minTargetPassengers: 30,
        currentSalePriceCents: 20000, // R$ 200
        desiredMarginPercent: 20,
        salesTaxPercent: 0,
        cardFeePercent: 0,
        commissionPercent: 0,
      },
    },
    costs: [
      {
        id: 'a1',
        excursionId: 'a',
        category: 'transporte',
        subcategory: 'Fretamento',
        description: 'Ônibus',
        quantity: 1,
        unitValueCents: 300000,
        unitType: 'fixo',
        status: 'contratado',
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'a2',
        excursionId: 'a',
        category: 'motoristas',
        subcategory: 'Motorista',
        description: 'Motorista',
        quantity: 1,
        unitValueCents: 0,
        unitType: 'por_motorista',
        driverDetails: {
          driverName: 'Paulo',
          driverCount: 1,
          dailyRateCents: 40000,
          days: 1,
          overtimeCents: 0,
          mealsCents: 0,
          lodgingCents: 0,
          travelCents: 0,
          extrasCents: 0,
        },
        status: 'previsto',
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'a3',
        excursionId: 'a',
        category: 'ingressos_passeios',
        subcategory: 'Ingresso',
        description: 'Passeio',
        quantity: 1,
        unitValueCents: 5000,
        unitType: 'variavel_passageiro',
        status: 'previsto',
        createdAt: '',
        updatedAt: '',
      },
    ],
    passengerMix: {
      payingAdults: 30,
      payingChildren: 0,
      babies: 0,
      babiesWithSeat: 0,
      freePassengers: 0,
      complimentary: 0,
    },
  });
  assert.equal(cenA.fixedCostsCents, 340000);
  assert.equal(cenA.variableCostsCents, 150000);
  assert.equal(cenA.totalCostsCents, 490000);
  assert.equal(cenA.projectedRevenueCents, 600000);
  assert.equal(cenA.projectedProfitCents, 110000);
  assert.equal(cenA.breakEvenPassengers, 23); // ceil(3400 / 150)

  // CENARIO B: Formula exata (Fixo 6000, Variavel 50, Taxas 10%, Margem 20%, 30 pagantes)
  // 6000 / 0.70 / 30 + 50 / 0.70 = 285.71428 + 71.42857 = 357.14285 -> R$ 357,15 (35715 cents)
  const cenB = evaluateExcursionPricing({
    excursion: {
      nightsCount: 0,
      transport: baseTransport,
      pricingConfig: {
        ...DEFAULT_PRICING_CONFIG,
        minTargetPassengers: 30,
        currentSalePriceCents: 35715,
        desiredMarginPercent: 20,
        salesTaxPercent: 5,
        cardFeePercent: 3,
        commissionPercent: 2, // soma = 10%
      },
    },
    costs: [
      {
        id: 'b1',
        excursionId: 'b',
        category: 'transporte',
        subcategory: 'Fretamento',
        description: 'Ônibus',
        quantity: 1,
        unitValueCents: 600000,
        unitType: 'fixo',
        status: 'contratado',
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'b2',
        excursionId: 'b',
        category: 'ingressos_passeios',
        subcategory: 'Ingresso',
        description: 'Parque',
        quantity: 1,
        unitValueCents: 5000,
        unitType: 'variavel_passageiro',
        status: 'previsto',
        createdAt: '',
        updatedAt: '',
      },
    ],
    passengerMix: {
      payingAdults: 30,
      payingChildren: 0,
      babies: 0,
      babiesWithSeat: 0,
      freePassengers: 0,
      complimentary: 0,
    },
  });
  assert.equal(cenB.suggestedPriceCents, 35715);
  assert.equal(cenB.projectedRevenueCents, 1071450);
  assert.equal(cenB.salePercentageCostsCents, 107145);
  assert.equal(cenB.totalCostsCents, 857145);
  assert.equal(cenB.projectedProfitCents, 214305);
  assert.ok(Math.abs(cenB.marginPercent - 20) < 0.01);

  // CENARIO C: Prejuizo e Meta de Lucro
  const cenC = evaluateExcursionPricing({
    excursion: {
      nightsCount: 0,
      transport: baseTransport,
      pricingConfig: {
        ...DEFAULT_PRICING_CONFIG,
        minTargetPassengers: 20,
        currentSalePriceCents: 20000,
        pricingGoalMode: 'profit',
        desiredProfitCents: 200000,
        salesTaxPercent: 10,
        cardFeePercent: 0,
        commissionPercent: 0,
      },
    },
    costs: [
      {
        id: 'c1',
        excursionId: 'c',
        category: 'transporte',
        subcategory: 'Fretamento',
        description: 'Ônibus',
        quantity: 1,
        unitValueCents: 500000,
        unitType: 'fixo',
        status: 'contratado',
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'c2',
        excursionId: 'c',
        category: 'ingressos_passeios',
        subcategory: 'Ingresso',
        description: 'Parque',
        quantity: 1,
        unitValueCents: 8000,
        unitType: 'variavel_passageiro',
        status: 'previsto',
        createdAt: '',
        updatedAt: '',
      },
    ],
    passengerMix: {
      payingAdults: 20,
      payingChildren: 0,
      babies: 0,
      babiesWithSeat: 0,
      freePassengers: 0,
      complimentary: 0,
    },
  });
  assert.equal(cenC.projectedProfitCents, -300000);
  assert.equal(cenC.marginPercent, -75);
  assert.equal(cenC.breakEvenPassengers, 50); // ceil(5000 / (180 - 80))
  assert.equal(cenC.suggestedPriceCents, 47778); // ceil((5000+1600+2000)/0.9 / 20)

  // CENARIO D: Mix complexo (adultos, criancas, cortesias, bebes colo/assento, gratuitos)
  const cenD = evaluateExcursionPricing({
    excursion: {
      nightsCount: 0,
      transport: {
        ...baseTransport,
        totalCapacity: 44,
        blockedSeats: ['01', '02'], // 42 operacionais
      },
      pricingConfig: {
        ...DEFAULT_PRICING_CONFIG,
        minTargetPassengers: 40, // 40 pagantes + 3 nao pagantes sentados = 43 > 42 => capacityAlert!
        currentSalePriceCents: 40000,
        childSalePriceCents: 25000,
        salesTaxPercent: 0,
        cardFeePercent: 0,
        commissionPercent: 0,
      },
    },
    costs: [
      {
        id: 'd1',
        excursionId: 'd',
        category: 'transporte',
        subcategory: 'Fretamento',
        description: 'Ônibus',
        quantity: 1,
        unitValueCents: 400000,
        unitType: 'fixo',
        status: 'contratado',
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'd2',
        excursionId: 'd',
        category: 'ingressos_passeios',
        subcategory: 'Ingresso',
        description: 'Parque (aplica cortesia)',
        quantity: 1,
        unitValueCents: 5000,
        unitType: 'variavel_passageiro',
        appliesToComplimentary: true,
        status: 'previsto',
        createdAt: '',
        updatedAt: '',
      },
    ],
    passengerMix: {
      payingAdults: 20,
      payingChildren: 5,
      babies: 2,
      babiesWithSeat: 1,
      freePassengers: 1,
      complimentary: 2,
    },
  });
  assert.equal(cenD.operationalCapacity, 42);
  assert.equal(cenD.remainingCapacityForPaying, 39); // 42 - (2 cortesias + 1 bebe c/ assento)
  assert.ok(cenD.capacityAlert); // minTarget=40 > 39!
  assert.equal(cenD.payingPassengers, 25);
  assert.equal(cenD.nonPayingPassengers, 6);
  assert.equal(cenD.totalPassengers, 31);
  assert.equal(cenD.seatedPassengers, 28); // 25 pagantes + 2 cortesias + 1 bebe c/ assento
  // Variavel aplica apenas a pagantes + cortesias = 27 * 50 = 1.350 (nao aplica a bebes nem free)
  assert.equal(cenD.variableCostsCents, 135000);
  const fullD = cenD.scenarios.find((s) => s.id === 'occ_100')!;
  assert.equal(fullD.payingPassengers, 39);
  assert.equal(fullD.nonPayingSeatedPassengers, 3);
  assert.equal(fullD.seatedPassengers, 42);
  assert.equal(fullD.exceedsCapacity, false);

  // CENARIO E: Pernoite 2 noites / 3 diarias, motorista fixo_viagem vs funcionario diaria e alerta taxa duplicada
  const cenE = evaluateExcursionPricing({
    excursion: {
      nightsCount: 2,
      departureDate: '2027-06-10',
      returnDate: '2027-06-12',
      transport: baseTransport,
      pricingConfig: {
        ...DEFAULT_PRICING_CONFIG,
        minTargetPassengers: 20,
        currentSalePriceCents: 50000,
        salesTaxPercent: 0,
        cardFeePercent: 3, // configurado no pricingConfig
        commissionPercent: 0,
      },
    },
    costs: [
      {
        id: 'e1',
        excursionId: 'e',
        category: 'hospedagem_alimentacao',
        subcategory: 'Hospedagem',
        description: 'Apartamento',
        quantity: 2,
        unitValueCents: 20000, // 2 * 200 * 2 noites = 800
        unitType: 'por_noite',
        status: 'previsto',
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'e2',
        excursionId: 'e',
        category: 'transporte',
        subcategory: 'Diária',
        description: 'Diária extra',
        quantity: 1,
        unitValueCents: 30000, // 1 * 300 * 3 diarias = 900
        unitType: 'por_diaria',
        status: 'previsto',
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'e3',
        excursionId: 'e',
        category: 'motoristas',
        subcategory: 'Motorista',
        description: 'Motorista fechado por viagem',
        quantity: 1,
        unitValueCents: 0,
        unitType: 'por_motorista',
        driverDetails: {
          driverName: 'Carlos',
          driverCount: 1,
          chargeBasis: 'fixo_viagem',
          dailyRateCents: 60000, // 600 fixo pela viagem (nao multiplica por 3 dias!)
          days: 3,
          overtimeCents: 0,
          mealsCents: 10000,
          lodgingCents: 0,
          travelCents: 0,
          extrasCents: 0,
        },
        status: 'previsto',
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'e4',
        excursionId: 'e',
        category: 'equipe',
        subcategory: 'Guia',
        description: 'Guias por diária',
        quantity: 1,
        unitValueCents: 0,
        unitType: 'por_funcionario',
        staffDetails: {
          staffName: 'Equipe',
          role: 'guia',
          staffCount: 2,
          chargeBasis: 'diaria',
          dailyRateCents: 15000, // 2 * 3 * 150 = 900
          days: 3,
          mealsCents: 0,
          lodgingCents: 0,
          transportCents: 0,
          extrasCents: 0,
        },
        status: 'previsto',
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'e5',
        excursionId: 'e',
        category: 'administrativo_comercial',
        subcategory: 'Taxa de cartão',
        description: 'Taxa de cartão adicional',
        quantity: 1,
        unitValueCents: 0,
        unitType: 'percentual_venda',
        percentageRate: 2,
        status: 'previsto',
        createdAt: '',
        updatedAt: '',
      },
    ],
    passengerMix: {
      payingAdults: 20,
      payingChildren: 0,
      babies: 0,
      babiesWithSeat: 0,
      freePassengers: 0,
      complimentary: 0,
    },
  });

  assert.equal(cenE.nightsCount, 2);
  assert.equal(cenE.daysCount, 3);
  assert.equal(
    cenE.evaluatedItems.find((i) => i.item.id === 'e1')!.computedTotalCents,
    80000
  );
  assert.equal(
    cenE.evaluatedItems.find((i) => i.item.id === 'e2')!.computedTotalCents,
    90000
  );
  assert.equal(
    cenE.evaluatedItems.find((i) => i.item.id === 'e3')!.computedTotalCents,
    70000
  );
  assert.equal(
    cenE.evaluatedItems.find((i) => i.item.id === 'e4')!.computedTotalCents,
    90000
  );
  assert.equal(cenE.fixedCostsCents, 330000);
  assert.ok(cenE.duplicateFeeWarnings.length >= 1);
});

test('Atomicidade e Rollback em reservas, bloqueio de lista de espera, troca de assento e devolucoes no Dashboard', async () => {
  const ctx = createTestContext();
  const draft = createEmptyExcursionDraft('2027-07-20');
  draft.name = 'Viagem Transacional';
  draft.primaryDestination = createManualDestination('Brotas', 'Brotas', 'São Paulo', 'Brasil', 'SP');
  draft.transport.totalCapacity = 20;
  draft.pricingConfig.currentSalePriceCents = 40000;
  draft.status = 'ativa';
  const exc = (await ctx.excursionService.saveExcursion(draft)).excursion!;
  const cli = (
    await ctx.clientService.saveClient({
      fullName: 'Rafael Costa',
      cpf: '52998224725',
      birthDate: '',
      phone: '11912345678',
      whatsapp: '11912345678',
      email: '',
      notes: '',
    })
  ).client!;

  // 1. Falha no 2o participante deve fazer rollback completo (0 reservas e 0 participantes orfaos)
  let savePartCount = 0;
  const flakyRepos = {
    ...ctx.repos,
    runAtomic: undefined, // testa tambem a compensacao explicita sem runAtomic
    reservations: {
      ...ctx.repos.reservations,
      async saveParticipant(p: Parameters<typeof ctx.repos.reservations.saveParticipant>[0]) {
        savePartCount++;
        if (savePartCount === 2) {
          throw new Error('Falha simulada ao gravar segundo participante');
        }
        return ctx.repos.reservations.saveParticipant(p);
      },
    },
  };
  const flakyService = new ReservationService(flakyRepos);

  await assert.rejects(
    () =>
      flakyService.createReservation({
        excursionId: exc.id,
        responsibleClientId: cli.id,
        status: 'confirmada',
        notes: '',
        participants: [
          {
            fullName: 'Participante 1',
            cpf: '',
            birthDate: '',
            phone: '',
            relationship: 'Titular',
            category: 'adulto',
            occupiesSeat: true,
            isPaying: true,
            seatNumber: '01',
            individualTariffCents: 40000,
            discountCents: 0,
            notes: '',
          },
          {
            fullName: 'Participante 2',
            cpf: '',
            birthDate: '',
            phone: '',
            relationship: 'Acompanhante',
            category: 'adulto',
            occupiesSeat: true,
            isPaying: true,
            seatNumber: '02',
            individualTariffCents: 40000,
            discountCents: 0,
            notes: '',
          },
        ],
      }),
    /Falha simulada/
  );

  assert.equal((await ctx.repos.reservations.getReservationsByExcursion(exc.id)).length, 0);
  assert.equal((await ctx.repos.reservations.getParticipantsByExcursion(exc.id)).length, 0);

  // 2. Lista de espera bloqueia pagamento; promover para pendente libera pagamento
  const waitlist = await ctx.reservationService.createReservation({
    excursionId: exc.id,
    responsibleClientId: cli.id,
    status: 'lista_espera',
    notes: '',
    participants: [
      {
        fullName: 'Rafael Costa',
        cpf: cli.cpf,
        birthDate: '',
        phone: cli.phone,
        relationship: 'Titular',
        category: 'adulto',
        occupiesSeat: true,
        isPaying: true,
        seatNumber: '05', // deve ser ignorado na lista de espera
        individualTariffCents: 40000,
        discountCents: 0,
        notes: '',
      },
    ],
  });
  const partWait = waitlist.participants![0];
  assert.equal(partWait.seatNumber, null);

  const blockedPay = await ctx.reservationService.addPaymentOrRefund({
    participantId: partWait.id,
    type: 'pagamento',
    amountCents: 10000,
    method: 'pix',
    description: 'Tentativa na espera',
  });
  assert.ok(blockedPay.error);

  await ctx.reservationService.updateReservationStatus(waitlist.reservation!.id, 'pendente');
  const seatSwap = await ctx.reservationService.updateParticipant(partWait.id, {
    seatNumber: '05',
  });
  assert.equal(seatSwap.participant?.seatNumber, '05');

  const okPay = await ctx.reservationService.addPaymentOrRefund({
    participantId: partWait.id,
    type: 'pagamento',
    amountCents: 15000,
    method: 'pix',
    description: 'Sinal após aprovação',
  });
  assert.equal(okPay.summary?.netReceivedCents, 15000);

  // 3. Cancelar reserva com saldo recebido deve refletir em Dashboard.pendingRefundsTotalCents
  await ctx.reservationService.updateReservationStatus(waitlist.reservation!.id, 'cancelada');
  const dash = await ctx.excursionService.getDashboardSnapshot(new Date(2027, 0, 1));
  assert.equal(dash.pendingRefundsTotalCents, 15000);
  assert.equal(dash.receivedTotalCents, 15000);
});

test('Persistencia local protegida: deteccao de corrupcao sem sobrescrita, backup automatico, export/import e integridade referencial', async () => {
  const backend = createMemoryStorageBackend();
  const key = 'test_corrupt_guard';
  const db = new LocalStorageDatabase(backend, key);
  const repos = createLocalRepositories(db);
  const exService = new ExcursionService(repos);

  const draft = createEmptyExcursionDraft('2027-08-10');
  draft.name = 'Excursão Protegida';
  draft.primaryDestination = createManualDestination('Bonito', 'Bonito', 'Mato Grosso do Sul', 'Brasil', 'MS');
  draft.status = 'ativa';
  await exService.saveExcursion(draft);

  const exported = db.exportBackupJson();
  assert.ok(exported.includes('odyssey-tur-backup'));

  // Simular corrupcao direta no localStorage
  const corruptedPayload = '{ "version": 1, "excursions": [CORRUPTO';
  backend.setItem(key, corruptedPayload);

  // read() e update() NAO podem devolver vazio nem sobrescrever payload corrompido
  assert.throws(() => db.read(), StorageCorruptionError);
  assert.throws(
    () => db.update((s) => ({ ...s, excursions: [] })),
    StorageCorruptionError
  );
  assert.equal(backend.getItem(key), corruptedPayload);

  const health = db.inspectHealth();
  assert.equal(health.healthy, false);
  assert.equal(health.hasBackupData, true);

  // Restaurar do backup automatico recupera dados intactos
  const restored = db.restoreLastGoodBackup();
  assert.equal(restored.excursions.length, 1);
  assert.equal(db.inspectHealth().healthy, true);

  // Importacao rejeita arquivo com referencia orfa preservando base atual
  const invalidImport = JSON.stringify({
    version: 1,
    excursions: [],
    costs: [
      {
        id: 'c_orphan',
        excursionId: 'exc_inexistente',
        category: 'transporte',
        subcategory: 'Fretamento',
        description: 'Órfão',
        quantity: 1,
        unitValueCents: 1000,
        unitType: 'fixo',
        status: 'previsto',
        createdAt: '',
        updatedAt: '',
      },
    ],
    clients: [],
    reservations: [],
    participants: [],
    payments: [],
  });
  assert.throws(() => db.importBackupJson(invalidImport), /excursão inexistente/);
  assert.equal(db.read().excursions.length, 1);

  // Transacao com erro faz rollback completo do storage
  await assert.rejects(
    () =>
      db.runInTransaction(async () => {
        await repos.clients.save({
          id: 'cli_tx',
          fullName: 'Teste Rollback',
          cpf: '',
          birthDate: '',
          phone: '',
          whatsapp: '',
          email: '',
          notes: '',
          createdAt: '',
          updatedAt: '',
        });
        throw new Error('Erro dentro da transação');
      }),
    /Erro dentro da transação/
  );
  assert.equal(db.read().clients.length, 0);
});
