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
import { ExcursionManagementService } from '../services/excursionManagementService';
import { ClientService } from '../services/clientService';
import { ReservationService } from '../services/reservationService';
import {
  createManualDestination,
  GeocodingService,
} from '../services/geocodingService';
import {
  classifyFollowUp,
  computeAgencyCrmOverviewReport,
  computeAgencyDashboardSummary,
  getAdaptiveSaleStatusLabel,
  getOperationFilterDateISO,
} from '../domain/agencyEngine';
import { AgencyService } from '../services/agencyService';
import { SupplierService } from '../services/supplierService';
import { PackageService } from '../services/packageService';
import { FinanceService } from '../services/financeService';
import { StorageService } from '../services/storageService';
import {
  computePackageDateDuration,
  computeTravelPackagePricing,
} from '../domain/packageEngine';
import {
  buildAppliedTermsSnapshot,
  isSupplierSelectableByDefault,
  supplierOffersService,
} from '../domain/supplierEngine';
import { parseGooglePlaceToDestination } from '../components/excursions/DestinationAutocomplete';
import {
  buildDirectPassengersCsv,
  buildFinanceCsv,
  buildWhatsAppUrl,
} from '../domain/csvExport';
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
    managementService: new ExcursionManagementService(repos),
    clientService: new ClientService(repos),
    reservationService: new ReservationService(repos),
    agencyService: new AgencyService(repos),
    supplierService: new SupplierService(repos),
    packageService: new PackageService(repos),
    financeService: new FinanceService(repos),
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
  const sp = await geo.searchDestinations('São Paulo', undefined, 'city');
  assert.equal(sp.locations.length, 1);
  assert.equal(sp.locations[0].stateCode, 'SP');

  // Caso 2: Internacional
  const orl = await geo.searchDestinations('Orlando', undefined, 'city');
  assert.equal(orl.locations[0].country, 'United States');

  // Caso 3: Homonimas preservadas (Bonito MS e Bonito PE)
  const bonito = await geo.searchDestinations('Bonito', undefined, 'city');
  assert.equal(bonito.locations.length, 2);
  assert.deepEqual(
    bonito.locations.map((l) => l.stateCode).sort(),
    ['MS', 'PE']
  );

  // Caso 4: Sem acento encontra com acento ("Sao Jose")
  const sjc = await geo.searchDestinations('Sao Jose', undefined, 'city');
  assert.equal(sjc.locations.length, 1);
  assert.equal(sjc.locations[0].name, 'São José dos Campos');

  // Caso 5: Prefixo incompleto ("Orl" -> Orlando)
  const orlPrefix = await geo.searchDestinations('Orl', undefined, 'city');
  assert.equal(orlPrefix.locations[0].name, 'Orlando');

  // Caso 6: Bairro e Rua rejeitados no modo city
  const suburb = await geo.searchDestinations('Copacabana', undefined, 'city');
  assert.equal(suburb.locations.length, 0);
  const street = await geo.searchDestinations('Avenida Paulista', undefined, 'city');
  assert.equal(street.locations.length, 0);

  // Caso 7: POI rejeitado em city, aceito em place
  const poiAsCity = await geo.searchDestinations('Beto Carrero', undefined, 'city');
  assert.equal(poiAsCity.locations.length, 0);
  const poiAsPlace = await geo.searchDestinations('Beto Carrero', undefined, 'place');
  assert.equal(poiAsPlace.locations.length, 1);
  assert.equal(poiAsPlace.locations[0].city, 'Penha');

  // Caso 8: Cidade sem estado formatada sem separador quebrado
  const sg = await geo.searchDestinations('Singapore', undefined, 'city');
  assert.equal(sg.locations.length, 1);
  assert.equal(sg.locations[0].displayName, 'Singapore — Singapore');

  // Caso 9: Coordenadas invalidas descartadas com seguranca
  const badCoord = await geo.searchDestinations('Vila Coordenada', undefined, 'city');
  assert.equal(badCoord.locations.length, 1);
  assert.equal(badCoord.locations[0].lat, undefined);
  assert.equal(badCoord.locations[0].lon, undefined);

  // Caso 10: Query inexistente nao faz fallback sem layer no modo city (1 unica chamada)
  const callsBeforeEmpty = fetchCalls;
  const none = await geo.searchDestinations('InexistenteABC', undefined, 'city');
  assert.equal(none.locations.length, 0);
  assert.equal(fetchCalls - callsBeforeEmpty, 1);

  // Caso 11: Erro HTTP 500 tratado com mensagem amigavel
  const err500Geo = new GeocodingService({}, async () => new Response('Server Error', { status: 500 }));
  const err500 = await err500Geo.searchDestinations('Campinas', undefined, 'city');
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
  const abortedResult = await abortGeo.searchDestinations(
    'São Paulo',
    abortController.signal,
    'city'
  );
  assert.equal(abortedResult.locations.length, 0);
  // Nao deve ter entrado no cache; nova chamada busca da rede
  const freshAfterAbort = await abortGeo.searchDestinations('São Paulo', undefined, 'city');
  assert.equal(freshAfterAbort.locations.length, 1);
  assert.equal(abortGeoCalls, 1);

  // Caso 13: Parser Google Place (city vs place, sem estado, sem coordenadas)
  const googleCity = parseGooglePlaceToDestination(
    {
      id: 'gp_1',
      displayName: 'Gramado',
      location: { lat: () => -29.3746, lng: () => -50.8764 } as unknown as google.maps.LatLng,
      addressComponents: [
        { longText: 'Gramado', shortText: 'Gramado', types: ['locality'], toJSON: () => ({}) },
        { longText: 'Rio Grande do Sul', shortText: 'RS', types: ['administrative_area_level_1'], toJSON: () => ({}) },
        { longText: 'Brasil', shortText: 'BR', types: ['country'], toJSON: () => ({}) },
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
        { longText: 'Olímpia', shortText: 'Olímpia', types: ['administrative_area_level_2'], toJSON: () => ({}) },
        { longText: 'Brasil', shortText: 'BR', types: ['country'], toJSON: () => ({}) },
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
  assert.equal(cenD.remainingCapacityForPaying, 38); // 42 - (2 cortesias + 1 bebe c/ assento + 1 gratuito)
  assert.ok(cenD.capacityAlert); // minTarget=40 > 38!
  assert.equal(cenD.payingPassengers, 25);
  assert.equal(cenD.nonPayingPassengers, 6);
  assert.equal(cenD.totalPassengers, 31);
  assert.equal(cenD.seatedPassengers, 29); // 25 pagantes + 2 cortesias + 1 bebe c/ assento + 1 gratuito
  // Variavel aplica a pagantes + nao pagantes sentados (25 + 4 = 29 * 50 = 1.450)
  assert.equal(cenD.variableCostsCents, 145000);
  const fullD = cenD.scenarios.find((s) => s.id === 'occ_100')!;
  assert.equal(fullD.payingPassengers, 38);
  assert.equal(fullD.nonPayingSeatedPassengers, 4);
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

test('Reformulacao Modulo Excursoes — Testes 1 a 9 e compatibilidade de migracao v1', async () => {
  const ctx = createTestContext();

  // TESTE 1: Cadastro e edicao de excursao com Caravanas (Sim c/ link e Nao) e seguranca de URL
  const unsafeUrlDraft = createEmptyExcursionDraft('2027-09-15');
  unsafeUrlDraft.name = 'Excursão Insegura';
  unsafeUrlDraft.primaryDestination = createManualDestination('Olímpia', 'Olímpia', 'São Paulo', 'Brasil', 'SP');
  unsafeUrlDraft.status = 'vendas_abertas';
  unsafeUrlDraft.caravanasRegistered = true;
  unsafeUrlDraft.caravanasUrl = 'javascript:alert(1)';
  const unsafeRes = await ctx.excursionService.saveExcursion(unsafeUrlDraft);
  assert.ok(unsafeRes.errors?.caravanasUrl);

  const draftA = createEmptyExcursionDraft('2027-09-15');
  draftA.name = 'Olímpia Thermas Outubro';
  draftA.primaryDestination = createManualDestination('Olímpia', 'Olímpia', 'São Paulo', 'Brasil', 'SP');
  draftA.originCity = 'Presidente Prudente - SP';
  draftA.transport.totalCapacity = 44;
  draftA.pricingConfig.currentSalePriceCents = 35000; // R$ 350,00
  draftA.status = 'vendas_abertas';
  draftA.caravanasRegistered = true;
  draftA.caravanasUrl = 'https://caravanas.com.br/excursao/olimpia-10';

  const savedA = (await ctx.excursionService.saveExcursion(draftA)).excursion!;
  assert.equal(savedA.caravanasRegistered, true);
  assert.equal(savedA.caravanasUrl, 'https://caravanas.com.br/excursao/olimpia-10');
  assert.equal(savedA.pricingConfig.currentSalePriceCents, 35000);

  // Editar alterando para nao cadastrada limpa o link Caravanas e persiste alteracoes
  const editedA = (
    await ctx.excursionService.saveExcursion({
      ...savedA,
      caravanasRegistered: false,
      status: 'confirmada',
      pricingConfig: { ...savedA.pricingConfig, currentSalePriceCents: 38000 },
    })
  ).excursion!;
  assert.equal(editedA.caravanasRegistered, false);
  assert.equal(editedA.caravanasUrl, '');
  assert.equal(editedA.status, 'confirmada');
  assert.equal(editedA.pricingConfig.currentSalePriceCents, 38000);

  // TESTE 2: Passageiro direto com sinal parcial -> pagamento parcial -> quitacao -> pagamento completo
  const pax1 = (
    await ctx.managementService.saveDirectPassenger({
      excursionId: savedA.id,
      fullName: 'Mariana Souza',
      cpf: '52998224725',
      whatsapp: '18999990001',
      seatNumber: '12',
      chargedValueCents: 38000,
      hasLapChild: true,
      lapChildName: 'Lucas Souza',
      lapChildNotes: '2 anos',
      blockStatus: 'ativo',
      notes: 'Embarque centro',
    })
  ).passenger!;

  let detailA = (await ctx.excursionService.getExcursionDetail(savedA.id))!;
  assert.equal(detailA.directSummaries[0].paymentStatus, 'nao_pagou');
  assert.equal(detailA.directSummaries[0].pendingBalanceCents, 38000);

  const paySignal = await ctx.managementService.addDirectPassengerPaymentOrRefund({
    excursionId: savedA.id,
    passengerId: pax1.id,
    type: 'pagamento',
    amountCents: 15000,
    date: '2027-08-01',
    method: 'pix',
    notes: 'Sinal inicial',
  });
  assert.equal(paySignal.summary?.paymentStatus, 'pagamento_parcial');
  assert.equal(paySignal.summary?.netReceivedCents, 15000);
  assert.equal(paySignal.summary?.pendingBalanceCents, 23000);

  const payRest = await ctx.managementService.addDirectPassengerPaymentOrRefund({
    excursionId: savedA.id,
    passengerId: pax1.id,
    type: 'pagamento',
    amountCents: 23000,
    date: '2027-08-15',
    method: 'transferencia',
    notes: 'Quitação',
  });
  assert.equal(payRest.summary?.paymentStatus, 'pagamento_completo');
  assert.equal(payRest.summary?.pendingBalanceCents, 0);

  // Impede pagamento acima do saldo quitado
  const overPay = await ctx.managementService.addDirectPassengerPaymentOrRefund({
    excursionId: savedA.id,
    passengerId: pax1.id,
    type: 'pagamento',
    amountCents: 1000,
    date: '2027-08-16',
    method: 'pix',
    notes: 'Excesso',
  });
  assert.ok(overPay.error);

  // TESTE 3: Multiplos pagamentos em datas diferentes somados sem sobrescrever historico + estorno auditavel
  const pax2 = (
    await ctx.managementService.saveDirectPassenger({
      excursionId: savedA.id,
      fullName: 'Carlos Pereira',
      cpf: '',
      whatsapp: '18999990002',
      seatNumber: '14',
      chargedValueCents: 30000,
      hasLapChild: false,
      lapChildName: '',
      lapChildNotes: '',
      blockStatus: 'ativo',
      notes: '',
    })
  ).passenger!;

  const p2a = await ctx.managementService.addDirectPassengerPaymentOrRefund({
    excursionId: savedA.id,
    passengerId: pax2.id,
    type: 'pagamento',
    amountCents: 10000,
    date: '2027-08-02',
    method: 'pix',
    notes: 'Parcela 1/3',
  });
  await ctx.managementService.addDirectPassengerPaymentOrRefund({
    excursionId: savedA.id,
    passengerId: pax2.id,
    type: 'pagamento',
    amountCents: 10000,
    date: '2027-08-10',
    method: 'dinheiro',
    notes: 'Parcela 2/3',
  });
  const p2c = await ctx.managementService.addDirectPassengerPaymentOrRefund({
    excursionId: savedA.id,
    passengerId: pax2.id,
    type: 'pagamento',
    amountCents: 5000,
    date: '2027-08-20',
    method: 'cartao',
    notes: 'Parcela 3',
  });
  assert.equal(p2c.summary?.payments.length, 3);
  assert.equal(p2c.summary?.netReceivedCents, 25000);
  assert.equal(p2c.summary?.pendingBalanceCents, 5000);

  // Estorno parcial preserva historico e impede estorno acima do saldo disponivel
  const refundOk = await ctx.managementService.addDirectPassengerPaymentOrRefund({
    excursionId: savedA.id,
    passengerId: pax2.id,
    type: 'estorno',
    amountCents: 5000,
    date: '2027-08-21',
    method: 'pix',
    notes: 'Correção de taxa',
    reversedPaymentId: p2a.payment!.id,
  });
  assert.equal(refundOk.summary?.payments.length, 4);
  assert.equal(refundOk.summary?.netReceivedCents, 20000);
  assert.equal(refundOk.summary?.pendingBalanceCents, 10000);

  // TESTE 4: Liberacao de bloqueio de passageiro direto libera assento, sai de contratado ativo e preserva historico
  const pax3 = (
    await ctx.managementService.saveDirectPassenger({
      excursionId: savedA.id,
      fullName: 'Fernanda Lima',
      cpf: '',
      whatsapp: '18999990003',
      seatNumber: '08',
      chargedValueCents: 38000,
      hasLapChild: false,
      lapChildName: '',
      lapChildNotes: '',
      blockStatus: 'ativo',
      notes: '',
    })
  ).passenger!;

  await ctx.managementService.addDirectPassengerPaymentOrRefund({
    excursionId: savedA.id,
    passengerId: pax3.id,
    type: 'pagamento',
    amountCents: 10000,
    date: '2027-08-05',
    method: 'pix',
    notes: 'Sinal',
  });

  // Poltrona 08 nao pode ser duplicada enquanto bloqueio ativo
  const dupSeat = await ctx.managementService.saveDirectPassenger({
    excursionId: savedA.id,
    fullName: 'Outro Passageiro',
    cpf: '',
    whatsapp: '',
    seatNumber: '08',
    chargedValueCents: 38000,
    hasLapChild: false,
    lapChildName: '',
    lapChildNotes: '',
    blockStatus: 'ativo',
    notes: '',
  });
  assert.ok(dupSeat.errors?.seatNumber);

  // Liberar bloqueio preserva historico e libera poltrona 08
  await ctx.managementService.updateDirectPassengerBlockStatus(pax3.id, 'liberado');
  const blockedDelete = await ctx.managementService.deleteDirectPassenger(pax3.id);
  assert.equal(blockedDelete.deleted, false);
  assert.equal(blockedDelete.requiresPaymentConfirmation, true);
  assert.equal(blockedDelete.paymentsCount, 1);
  assert.equal(blockedDelete.netReceivedCents, 10000);

  const reuseSeat = await ctx.managementService.saveDirectPassenger({
    excursionId: savedA.id,
    fullName: 'Gustavo Nunes',
    cpf: '',
    whatsapp: '',
    seatNumber: '08',
    chargedValueCents: 38000,
    hasLapChild: false,
    lapChildName: '',
    lapChildNotes: '',
    blockStatus: 'ativo',
    notes: '',
  });
  assert.ok(reuseSeat.passenger);

  // TESTE 5: Repasses da plataforma Caravanas (somados uma unica vez, liquido de taxas)
  await ctx.excursionService.saveExcursion({
    ...editedA,
    caravanasRegistered: true,
    caravanasUrl: 'https://caravanas.com.br/excursao/olimpia-10',
  });
  await ctx.managementService.saveCaravanasTransfer({
    excursionId: savedA.id,
    description: 'Repasse Lote 1',
    netAmountCents: 420000, // R$ 4.200,00
    receivedDate: '2027-09-10',
    notes: 'Extrato lote 1',
  });
  await ctx.managementService.saveCaravanasTransfer({
    excursionId: savedA.id,
    description: 'Repasse Lote 2',
    netAmountCents: 185000, // R$ 1.850,00
    receivedDate: '2027-09-16',
    notes: 'Extrato lote 2',
  });

  // TESTE 6: Custos e fornecedores com categoria customizada, vencimento em atraso, parcial e pago
  const busExp = (
    await ctx.managementService.saveSupplierExpense({
      excursionId: savedA.id,
      supplierName: 'Viação Oceano',
      description: 'Fretamento ônibus',
      category: 'Aluguel de ônibus',
      contractedAmountCents: 500000, // R$ 5.000,00
      contractedDate: '2027-08-01',
      dueDate: '2020-01-10', // vencida para teste deterministico
      notes: '',
    })
  ).expense!;
  await ctx.managementService.addSupplierPayment({
    excursionId: savedA.id,
    expenseId: busExp.id,
    amountCents: 200000, // R$ 2.000,00
    paidDate: '2027-08-05',
    method: 'pix',
    notes: 'Entrada',
  });

  const taxExp = (
    await ctx.managementService.saveSupplierExpense({
      excursionId: savedA.id,
      supplierName: 'Prefeitura Olímpia',
      description: 'Taxa de turismo municipal',
      category: 'Taxa Turística Custom',
      contractedAmountCents: 50000, // R$ 500,00
      contractedDate: '2027-08-01',
      dueDate: '2099-12-31',
      notes: '',
    })
  ).expense!;
  await ctx.managementService.addSupplierPayment({
    excursionId: savedA.id,
    expenseId: taxExp.id,
    amountCents: 50000,
    paidDate: '2027-08-06',
    method: 'boleto',
    notes: 'Quitado',
  });

  const cats = await ctx.managementService.listExpenseCategories();
  assert.ok(cats.includes('Taxa Turística Custom'));

  // TESTE 7: Fechamento financeiro consolidado vs fluxo de caixa real separados
  detailA = (await ctx.excursionService.getExcursionDetail(savedA.id))!;
  const busSum = detailA.supplierSummaries.find((s) => s.expense.id === busExp.id)!;
  const taxSum = detailA.supplierSummaries.find((s) => s.expense.id === taxExp.id)!;
  assert.equal(busSum.status, 'vencido');
  assert.equal(busSum.remainingBalanceCents, 300000);
  assert.equal(taxSum.status, 'pago');

  // Ativos: pax1 (38000) + pax2 (30000) + Gustavo (38000) = 106000; pax3 (liberado) nao soma em contratado!
  assert.equal(detailA.closing.activeDirectPassengersCount, 3);
  assert.equal(detailA.closing.directContractedCents, 106000);
  // Recebido direto: pax1 (38000) + pax2 (20000) + pax3 (10000) = 68000
  assert.equal(detailA.closing.directReceivedCents, 68000);
  // Devolucao pendente de pax3 liberado = 10000
  assert.equal(detailA.closing.directPendingRefundsCents, 10000);
  // Caravanas = 420000 + 185000 = 605000
  assert.equal(detailA.closing.caravanasNetTotalCents, 605000);
  // Receita consolidada = 106000 + 605000 = 711000
  assert.equal(detailA.closing.consolidatedRevenueCents, 711000);
  // Despesas contratadas = 500000 + 50000 = 550000
  assert.equal(detailA.closing.expensesContractedCents, 550000);
  // Resultado estimado = 711000 - 550000 = 161000
  assert.equal(detailA.closing.estimatedResultCents, 161000);
  // Caixa recebido = 68000 + 605000 = 673000; pago = 250000; saldo caixa = 423000
  assert.equal(detailA.closing.cashReceivedCents, 673000);
  assert.equal(detailA.closing.cashPaidCents, 250000);
  assert.equal(detailA.closing.cashBalanceCents, 423000);

  // TESTE 8: Isolamento rigoroso entre excursoes A e B
  const draftB = createEmptyExcursionDraft('2027-10-20');
  draftB.name = 'Aparecida do Norte';
  draftB.primaryDestination = createManualDestination('Aparecida', 'Aparecida', 'São Paulo', 'Brasil', 'SP');
  draftB.status = 'vendas_abertas';
  draftB.caravanasRegistered = false;
  draftB.pricingConfig.currentSalePriceCents = 22000;
  const savedB = (await ctx.excursionService.saveExcursion(draftB)).excursion!;

  await ctx.managementService.saveDirectPassenger({
    excursionId: savedB.id,
    fullName: 'João Isolado',
    cpf: '',
    whatsapp: '',
    seatNumber: '01',
    chargedValueCents: 22000,
    hasLapChild: false,
    lapChildName: '',
    lapChildNotes: '',
    blockStatus: 'ativo',
    notes: '',
  });

  const detailB = (await ctx.excursionService.getExcursionDetail(savedB.id))!;
  assert.equal(detailB.directSummaries.length, 1);
  assert.equal(detailB.caravanasTransfers.length, 0);
  assert.equal(detailB.supplierSummaries.length, 0);
  assert.equal(detailB.closing.consolidatedRevenueCents, 22000);

  detailA = (await ctx.excursionService.getExcursionDetail(savedA.id))!;
  assert.equal(detailA.closing.activeDirectPassengersCount, 3);

  // TESTE 9: Preservacao completa apos concluir excursao (Realizada) + leitura de base legada v1
  const closedA = (
    await ctx.excursionService.updateExcursionClosing({
      excursionId: savedA.id,
      status: 'realizada',
      closingNotes: 'Fechamento conferido com Caravanas e fornecedores.',
    })
  ).excursion!;
  assert.equal(closedA.status, 'realizada');
  assert.ok(closedA.closedAt);

  const afterCloseA = (await ctx.excursionService.getExcursionDetail(savedA.id))!;
  assert.equal(afterCloseA.lifecycleStatus, 'realizada');
  assert.equal(afterCloseA.excursion.closingNotes, 'Fechamento conferido com Caravanas e fornecedores.');
  assert.equal(afterCloseA.closing.consolidatedRevenueCents, 711000);
  assert.equal(afterCloseA.closing.estimatedResultCents, 161000);
  assert.equal(afterCloseA.directSummaries.length, 4);
  assert.equal(afterCloseA.caravanasTransfers.length, 2);
  assert.equal(afterCloseA.supplierSummaries.length, 2);

  // Migracao segura de base legada v1 sem os novos arrays
  const legacyBackend = createMemoryStorageBackend();
  legacyBackend.setItem(
    'legacy_key',
    JSON.stringify({
      version: 1,
      excursions: [savedA],
      costs: [],
      clients: [],
      reservations: [],
      participants: [],
      payments: [],
    })
  );
  const legacyDb = new LocalStorageDatabase(legacyBackend, 'legacy_key');
  const upgraded = legacyDb.read();
  assert.equal(upgraded.excursions.length, 1);
  assert.deepEqual(upgraded.directPassengers, []);
  assert.deepEqual(upgraded.caravanasTransfers, []);
  assert.deepEqual(upgraded.supplierExpenses, []);
});

test('Passageiros diretos: saldo pendente (R$ 200 - R$ 50 = R$ 150), pagamentos parciais sucessivos e independencia de custo operacional', async () => {
  assert.equal(parseBRLToCents('1.200'), 120000);
  assert.equal(parseBRLToCents('200,00'), 20000);
  assert.equal(parseBRLToCents('1250.50'), 125050);

  const ctx = createTestContext();
  const draft = createEmptyExcursionDraft('2027-03-10');
  draft.name = 'Excursao Teste Saldo R$ 200';
  draft.primaryDestination = {
    id: 'dest_200',
    name: 'Campos do Jordao',
    city: 'Campos do Jordao',
    state: 'SP',
    country: 'Brasil',
    displayName: 'Campos do Jordao - SP',
  };
  draft.pricingConfig = {
    ...DEFAULT_PRICING_CONFIG,
    currentSalePriceCents: 20000,
    minTargetPassengers: 20,
    simulatedMix: {
      payingAdults: 20,
      payingChildren: 0,
      babies: 0,
      babiesWithSeat: 0,
      freePassengers: 0,
      complimentary: 0,
    },
  };
  draft.caravanasRegistered = true;
  draft.status = 'vendas_abertas';
  const exc = (await ctx.excursionService.saveExcursion(draft)).excursion!;

  // 1. Rejeita pagamento inicial maior que valor cobrado sem persistir passageiro parcial
  const badInit = await ctx.managementService.saveDirectPassenger({
    excursionId: exc.id,
    fullName: 'Passageiro Invalido',
    cpf: '',
    whatsapp: '',
    seatNumber: '01',
    chargedValueCents: 20000,
    hasLapChild: false,
    lapChildName: '',
    lapChildNotes: '',
    blockStatus: 'ativo',
    notes: '',
    initialPayment: {
      amountCents: 25000,
      date: '2026-12-10',
      method: 'pix',
      notes: 'Excesso',
    },
  });
  assert.ok(badInit.errors?.initialPaymentAmountCents);
  assert.equal((await ctx.excursionService.getExcursionDetail(exc.id))!.directSummaries.length, 0);

  // 2. Cenario principal: valor cobrado R$ 200,00 + sinal R$ 50,00 => saldo pendente R$ 150,00
  const createdWithSignal = await ctx.managementService.saveDirectPassenger({
    excursionId: exc.id,
    fullName: 'Joao da Silva',
    cpf: '',
    whatsapp: '(18) 99999-1111',
    seatNumber: '05',
    chargedValueCents: 20000,
    hasLapChild: false,
    lapChildName: '',
    lapChildNotes: '',
    blockStatus: 'ativo',
    notes: '',
    initialPayment: {
      amountCents: 5000,
      date: '2026-12-10',
      method: 'pix',
      notes: 'Sinal inicial',
    },
  });
  assert.ok(createdWithSignal.passenger);
  const paxId = createdWithSignal.passenger!.id;

  let detail = (await ctx.excursionService.getExcursionDetail(exc.id))!;
  assert.equal(detail.directSummaries.length, 1);
  assert.equal(detail.directSummaries[0].chargedCents, 20000);
  assert.equal(detail.directSummaries[0].netReceivedCents, 5000);
  assert.equal(detail.directSummaries[0].pendingBalanceCents, 15000);
  assert.equal(detail.directSummaries[0].paymentStatus, 'pagamento_parcial');
  assert.equal(detail.closing.directContractedCents, 20000);
  assert.equal(detail.closing.directReceivedCents, 5000);
  assert.equal(detail.closing.directPendingCents, 15000);

  // 3. Impede reduzir valor cobrado abaixo do total ja pago (R$ 50,00)
  const reduceBelowPaid = await ctx.managementService.saveDirectPassenger({
    id: paxId,
    excursionId: exc.id,
    fullName: 'Joao da Silva',
    cpf: '',
    whatsapp: '(18) 99999-1111',
    seatNumber: '05',
    chargedValueCents: 4000,
    hasLapChild: false,
    lapChildName: '',
    lapChildNotes: '',
    blockStatus: 'ativo',
    notes: '',
  });
  assert.ok(reduceBelowPaid.errors?.chargedValueCents);

  // 4. Novo pagamento parcial de R$ 70,00 soma com os R$ 50,00 => pago R$ 120,00, pendente R$ 80,00
  const pay2 = await ctx.managementService.addDirectPassengerPaymentOrRefund({
    excursionId: exc.id,
    passengerId: paxId,
    type: 'pagamento',
    amountCents: 7000,
    date: '2026-12-12',
    method: 'pix',
    notes: '2a parcela',
  });
  assert.equal(pay2.summary?.totalPaidCents, 12000);
  assert.equal(pay2.summary?.netReceivedCents, 12000);
  assert.equal(pay2.summary?.pendingBalanceCents, 8000);
  assert.equal(pay2.summary?.paymentStatus, 'pagamento_parcial');

  // 5. Independencia entre custo operacional por passageiro e valor cobrado do passageiro
  await ctx.excursionService.saveCostItem({
    excursionId: exc.id,
    category: 'transporte',
    subcategory: 'Fretamento',
    description: 'Onibus fretado',
    quantity: 1,
    unitValueCents: 600000, // R$ 6.000,00 / 20 pagantes = R$ 300,00 de custo operacional/pagante
    unitType: 'fixo',
    status: 'contratado',
  });
  await ctx.managementService.saveSupplierExpense({
    excursionId: exc.id,
    supplierName: 'Viacao Exemplo',
    description: 'Fretamento',
    category: 'Aluguel de ônibus',
    contractedAmountCents: 600000,
    contractedDate: '2026-12-01',
    dueDate: '2027-03-01',
    notes: '',
  });

  detail = (await ctx.excursionService.getExcursionDetail(exc.id))!;
  assert.equal(detail.pricing.costPerPayingPassengerCents, 30000);
  // Custo operacional (R$ 300,00) nao altera o valor cobrado (R$ 200,00) nem o saldo pendente (R$ 80,00)
  assert.equal(detail.directSummaries[0].chargedCents, 20000);
  assert.equal(detail.directSummaries[0].pendingBalanceCents, 8000);
  assert.equal(detail.closing.directPendingCents, 8000);

  // 6. Pagamento final de R$ 80,00 quita a divida (total pago R$ 200,00, pendente R$ 0,00, status pagamento_completo)
  const pay3 = await ctx.managementService.addDirectPassengerPaymentOrRefund({
    excursionId: exc.id,
    passengerId: paxId,
    type: 'pagamento',
    amountCents: 8000,
    date: '2026-12-14',
    method: 'dinheiro',
    notes: 'Quitacao',
  });
  assert.equal(pay3.summary?.totalPaidCents, 20000);
  assert.equal(pay3.summary?.netReceivedCents, 20000);
  assert.equal(pay3.summary?.pendingBalanceCents, 0);
  assert.equal(pay3.summary?.paymentStatus, 'pagamento_completo');

  const dash = await ctx.excursionService.getDashboardSnapshot();
  assert.equal(dash.directReceivedTotalCents, 20000);
  assert.equal(dash.directPendingTotalCents, 0);
});

test('Validacao obrigatoria em 5 etapas: cobrado R$ 200 (custo R$ 50), pagamentos 50 -> 30 -> 120 e consistencia global', async () => {
  const ctx = createTestContext();
  const draft = createEmptyExcursionDraft('2027-06-15');
  draft.name = 'Excursao Validacao 5 Etapas';
  draft.primaryDestination = createManualDestination('Holambra', 'Holambra', 'SP', 'Brasil', 'SP');
  draft.status = 'vendas_abertas';
  draft.caravanasRegistered = true;
  draft.pricingConfig = {
    ...DEFAULT_PRICING_CONFIG,
    currentSalePriceCents: 20000, // R$ 200,00 cobrado do passageiro
    minTargetPassengers: 10,
    simulatedMix: {
      payingAdults: 10,
      payingChildren: 0,
      babies: 0,
      babiesWithSeat: 0,
      freePassengers: 0,
      complimentary: 0,
    },
  };
  const exc = (await ctx.excursionService.saveExcursion(draft)).excursion!;

  // Custo operacional por passageiro = R$ 50,00 (fixo R$ 500,00 / 10 pagantes)
  await ctx.excursionService.saveCostItem({
    excursionId: exc.id,
    category: 'ingressos_passeios',
    subcategory: 'Ingressos adultos',
    description: 'Ingresso parque',
    quantity: 1,
    unitValueCents: 5000,
    unitType: 'variavel_passageiro',
    status: 'contratado',
  });

  // 1. Cadastrar passageiro com valor cobrado R$ 200,00 e pagamento inicial de R$ 50,00
  const pax = (
    await ctx.managementService.saveDirectPassenger({
      excursionId: exc.id,
      fullName: 'Mariana Souza',
      cpf: '',
      whatsapp: '18999992222',
      seatNumber: '10',
      chargedValueCents: 20000,
      hasLapChild: false,
      lapChildName: '',
      lapChildNotes: '',
      blockStatus: 'ativo',
      notes: '',
      initialPayment: {
        amountCents: 5000,
        date: '2026-12-10',
        method: 'pix',
        notes: 'Sinal R$ 50',
      },
    })
  ).passenger!;

  // 2. Verificar saldo pendente = R$ 150,00 e custo operacional = R$ 50,00 independente
  let detail = (await ctx.excursionService.getExcursionDetail(exc.id))!;
  assert.equal(detail.pricing.costPerPayingPassengerCents, 5000);
  assert.equal(detail.directSummaries[0].chargedCents, 20000);
  assert.equal(detail.directSummaries[0].netReceivedCents, 5000);
  assert.equal(detail.directSummaries[0].pendingBalanceCents, 15000);
  assert.equal(detail.directSummaries[0].paymentStatus, 'pagamento_parcial');
  assert.equal(detail.closing.directContractedCents, 20000);
  assert.equal(detail.closing.directReceivedCents, 5000);
  assert.equal(detail.closing.directPendingCents, 15000);

  // 3. Registrar outro pagamento de R$ 30,00 -> total pago R$ 80,00, pendente R$ 120,00
  await ctx.managementService.addDirectPassengerPaymentOrRefund({
    excursionId: exc.id,
    passengerId: pax.id,
    type: 'pagamento',
    amountCents: 3000,
    date: '2026-12-11',
    method: 'dinheiro',
    notes: 'Parcela R$ 30',
  });
  detail = (await ctx.excursionService.getExcursionDetail(exc.id))!;
  assert.equal(detail.directSummaries[0].netReceivedCents, 8000);
  assert.equal(detail.directSummaries[0].pendingBalanceCents, 12000);
  assert.equal(detail.directSummaries[0].paymentStatus, 'pagamento_parcial');
  assert.equal(detail.closing.directReceivedCents, 8000);
  assert.equal(detail.closing.directPendingCents, 12000);

  let overview = (await ctx.excursionService.listOverviews()).find((o) => o.excursion.id === exc.id)!;
  let dash = await ctx.excursionService.getDashboardSnapshot();
  assert.equal(overview.closing.directReceivedCents, 8000);
  assert.equal(overview.closing.directPendingCents, 12000);
  assert.equal(dash.directReceivedTotalCents, 8000);
  assert.equal(dash.directPendingTotalCents, 12000);

  // 4. Registrar R$ 120,00 -> total pago R$ 200,00, pendente R$ 0,00, status Pagamento completo
  await ctx.managementService.addDirectPassengerPaymentOrRefund({
    excursionId: exc.id,
    passengerId: pax.id,
    type: 'pagamento',
    amountCents: 12000,
    date: '2026-12-12',
    method: 'pix',
    notes: 'Quitacao R$ 120',
  });

  // 5. Conferir consistencia identica em todas as visoes (tabela, detalhe, overview, fechamento, dashboard)
  detail = (await ctx.excursionService.getExcursionDetail(exc.id))!;
  overview = (await ctx.excursionService.listOverviews()).find((o) => o.excursion.id === exc.id)!;
  dash = await ctx.excursionService.getDashboardSnapshot();

  assert.equal(detail.directSummaries[0].chargedCents, 20000);
  assert.equal(detail.directSummaries[0].netReceivedCents, 20000);
  assert.equal(detail.directSummaries[0].pendingBalanceCents, 0);
  assert.equal(detail.directSummaries[0].paymentStatus, 'pagamento_completo');
  assert.equal(detail.closing.directContractedCents, 20000);
  assert.equal(detail.closing.directReceivedCents, 20000);
  assert.equal(detail.closing.directPendingCents, 0);
  assert.equal(detail.closing.cashReceivedCents, 20000);
  assert.equal(overview.closing.directPendingCents, 0);
  assert.equal(overview.closing.directReceivedCents, 20000);
  assert.equal(dash.directReceivedTotalCents, 20000);
  assert.equal(dash.directPendingTotalCents, 0);
});

test('Exclusao de passageiros diretos: sem pagamentos (permanente), com pagamentos (logica preservando historico) e isolamento entre excursoes', async () => {
  const ctx = createTestContext();

  const draftA = createEmptyExcursionDraft('2027-07-10');
  draftA.name = 'Excursao A Exclusao';
  draftA.primaryDestination = createManualDestination('Brotas', 'Brotas', 'SP', 'Brasil', 'SP');
  draftA.status = 'vendas_abertas';
  draftA.caravanasRegistered = true;
  draftA.pricingConfig.currentSalePriceCents = 25000;
  const excA = (await ctx.excursionService.saveExcursion(draftA)).excursion!;

  const draftB = createEmptyExcursionDraft('2027-07-20');
  draftB.name = 'Excursao B Isolada';
  draftB.primaryDestination = createManualDestination('Socorro', 'Socorro', 'SP', 'Brasil', 'SP');
  draftB.status = 'vendas_abertas';
  draftB.caravanasRegistered = false;
  draftB.pricingConfig.currentSalePriceCents = 30000;
  const excB = (await ctx.excursionService.saveExcursion(draftB)).excursion!;

  // Passageiro sem pagamentos em A
  const paxNoPay = (
    await ctx.managementService.saveDirectPassenger({
      excursionId: excA.id,
      fullName: 'Sem Pagamento',
      cpf: '',
      whatsapp: '',
      seatNumber: '01',
      chargedValueCents: 25000,
      hasLapChild: false,
      lapChildName: '',
      lapChildNotes: '',
      blockStatus: 'ativo',
      notes: '',
    })
  ).passenger!;

  // Passageiro com pagamentos em A
  const paxWithPay = (
    await ctx.managementService.saveDirectPassenger({
      excursionId: excA.id,
      fullName: 'Com Pagamento',
      cpf: '',
      whatsapp: '',
      seatNumber: '02',
      chargedValueCents: 25000,
      hasLapChild: false,
      lapChildName: '',
      lapChildNotes: '',
      blockStatus: 'ativo',
      notes: '',
      initialPayment: {
        amountCents: 10000,
        date: '2026-12-10',
        method: 'pix',
        notes: 'Sinal',
      },
    })
  ).passenger!;

  // Outro passageiro ativo em A (deve permanecer intacto)
  const paxKeep = (
    await ctx.managementService.saveDirectPassenger({
      excursionId: excA.id,
      fullName: 'Passageiro Mantido',
      cpf: '',
      whatsapp: '',
      seatNumber: '03',
      chargedValueCents: 25000,
      hasLapChild: false,
      lapChildName: '',
      lapChildNotes: '',
      blockStatus: 'ativo',
      notes: '',
    })
  ).passenger!;

  // Passageiro em B (deve ficar 100% isolado)
  await ctx.managementService.saveDirectPassenger({
    excursionId: excB.id,
    fullName: 'Passageiro B',
    cpf: '',
    whatsapp: '',
    seatNumber: '02',
    chargedValueCents: 30000,
    hasLapChild: false,
    lapChildName: '',
    lapChildNotes: '',
    blockStatus: 'ativo',
    notes: '',
    initialPayment: {
      amountCents: 15000,
      date: '2026-12-10',
      method: 'pix',
      notes: 'Sinal B',
    },
  });

  // 1. Excluir passageiro sem pagamentos -> exclusao permanente
  const delNoPay = await ctx.managementService.deleteDirectPassenger(paxNoPay.id);
  assert.equal(delNoPay.deleted, true);
  assert.equal(delNoPay.mode, 'permanente');
  let detailA = (await ctx.excursionService.getExcursionDetail(excA.id))!;
  assert.equal(detailA.directSummaries.length, 2);
  assert.equal(detailA.closing.activeDirectPassengersCount, 2);
  assert.equal(detailA.closing.directContractedCents, 50000);

  // 2. Tentar excluir passageiro com pagamento sem confirmacao explicita -> exige confirmacao
  const delNeedConfirm = await ctx.managementService.deleteDirectPassenger(paxWithPay.id);
  assert.equal(delNeedConfirm.deleted, false);
  assert.equal(delNeedConfirm.requiresPaymentConfirmation, true);
  assert.equal(delNeedConfirm.paymentsCount, 1);
  assert.equal(delNeedConfirm.netReceivedCents, 10000);

  // 3. Confirmar exclusao com preservacao de historico -> exclusao logica
  const delWithPay = await ctx.managementService.deleteDirectPassenger(paxWithPay.id, {
    confirmWithPayments: true,
    reason: 'Desistencia formalizada com credito externo',
  });
  assert.equal(delWithPay.deleted, true);
  assert.equal(delWithPay.mode, 'logica');
  assert.equal(delWithPay.preservedPaymentsCount, 1);

  detailA = (await ctx.excursionService.getExcursionDetail(excA.id))!;
  assert.equal(detailA.directSummaries.length, 1);
  assert.equal(detailA.directSummaries[0].passenger.id, paxKeep.id);
  assert.equal(detailA.closing.activeDirectPassengersCount, 1);
  assert.equal(detailA.closing.directContractedCents, 25000);
  assert.equal(detailA.closing.directReceivedCents, 0);
  assert.equal(detailA.closing.directPendingCents, 25000);

  // Historico financeiro permanece intacto no banco e na auditoria
  assert.equal(detailA.archivedDirectSummaries?.length, 1);
  assert.equal(detailA.archivedDirectSummaries?.[0].payments.length, 1);
  assert.equal(detailA.archivedDirectSummaries?.[0].netReceivedCents, 10000);
  assert.equal(detailA.closing.archivedDirectPassengersCount, 1);

  // Poltrona #02 foi liberada para novo cadastro
  const rebookSeat2 = await ctx.managementService.saveDirectPassenger({
    excursionId: excA.id,
    fullName: 'Novo Ocupante 02',
    cpf: '',
    whatsapp: '',
    seatNumber: '02',
    chargedValueCents: 25000,
    hasLapChild: false,
    lapChildName: '',
    lapChildNotes: '',
    blockStatus: 'ativo',
    notes: '',
  });
  assert.ok(rebookSeat2.passenger);

  // Nao permite lancar pagamento no passageiro ja excluido logicamente
  const payOnDeleted = await ctx.managementService.addDirectPassengerPaymentOrRefund({
    excursionId: excA.id,
    passengerId: paxWithPay.id,
    type: 'pagamento',
    amountCents: 5000,
    date: '2026-12-14',
    method: 'pix',
    notes: 'Tentativa indevida',
  });
  assert.ok(payOnDeleted.error);

  // Excursao B e Dashboard refletem exatamente o esperado
  const detailB = (await ctx.excursionService.getExcursionDetail(excB.id))!;
  assert.equal(detailB.directSummaries.length, 1);
  assert.equal(detailB.closing.directContractedCents, 30000);
  assert.equal(detailB.closing.directReceivedCents, 15000);
  assert.equal(detailB.closing.directPendingCents, 15000);

  // Backup export/import preserva integridade referencial sem erros
  const backupJson = ctx.db.exportBackupJson();
  const restoreBackend = createMemoryStorageBackend();
  const restoreDb = new LocalStorageDatabase(restoreBackend, 'restore_test');
  const restored = restoreDb.importBackupJson(backupJson);
  assert.ok(restored.directPassengerPayments.some((p) => p.passengerId === paxWithPay.id));
});

test('Calculadora de custos e precificacao: todas as unidades, metas de margem/lucro, break-even exato e alertas', () => {
  const mkCost = (partial: Partial<CostItem> & Pick<CostItem, 'id' | 'category' | 'unitType'>): CostItem => ({
    excursionId: 'exc_calc',
    subcategory: 'Item',
    description: partial.description || partial.id,
    quantity: 1,
    unitValueCents: 0,
    status: 'previsto',
    createdAt: '2027-01-01T00:00:00Z',
    updatedAt: '2027-01-01T00:00:00Z',
    ...partial,
  });

  // 1. Teste das 8 unidades + combustivel incluso
  const costs: CostItem[] = [
    mkCost({ id: 'c_fixo', category: 'transporte', unitType: 'fixo', quantity: 1, unitValueCents: 120000 }),
    mkCost({ id: 'c_fuel', category: 'transporte', unitType: 'fixo', quantity: 1, unitValueCents: 50000, isFuelCost: true }),
    mkCost({ id: 'c_unit', category: 'administrativo_comercial', unitType: 'por_unidade', quantity: 2, unitValueCents: 15000 }),
    mkCost({ id: 'c_diaria', category: 'transporte', unitType: 'por_diaria', quantity: 1, unitValueCents: 20000 }), // 3 dias -> 60000
    mkCost({ id: 'c_noite', category: 'hospedagem_alimentacao', unitType: 'por_noite', quantity: 2, unitValueCents: 10000 }), // 2 noites -> 40000
    mkCost({
      id: 'c_mot_diaria',
      category: 'motoristas',
      unitType: 'por_motorista',
      driverDetails: {
        driverName: 'Carlos',
        driverCount: 1,
        chargeBasis: 'diaria',
        dailyRateCents: 25000,
        days: 3,
        overtimeCents: 5000,
        mealsCents: 4000,
        lodgingCents: 6000,
        travelCents: 1000,
        extrasCents: 2000,
      },
    }), // 1*25000*3 + 18000 = 93000
    mkCost({
      id: 'c_eq_fixo',
      category: 'equipe',
      unitType: 'por_funcionario',
      staffDetails: {
        staffName: 'Ana Guia',
        role: 'guia',
        staffCount: 2,
        chargeBasis: 'fixo_viagem',
        dailyRateCents: 30000,
        days: 3,
        mealsCents: 5000,
        lodgingCents: 0,
        transportCents: 2000,
        extrasCents: 1000,
      },
    }), // 2*30000*1 + 8000 = 68000
    mkCost({
      id: 'c_var_adulto',
      category: 'ingressos_passeios',
      unitType: 'variavel_passageiro',
      quantity: 1,
      unitValueCents: 8000,
      ticketDetails: { targetCategory: 'adulto', ticketType: 'ingresso' },
    }), // 15 * 8000 = 120000
    mkCost({
      id: 'c_var_crianca',
      category: 'ingressos_passeios',
      unitType: 'variavel_passageiro',
      quantity: 1,
      unitValueCents: 4000,
      ticketDetails: { targetCategory: 'crianca', ticketType: 'ingresso' },
    }), // 5 * 4000 = 20000
    mkCost({
      id: 'c_var_cortesia',
      category: 'ingressos_passeios',
      unitType: 'variavel_passageiro',
      quantity: 1,
      unitValueCents: 3000,
      ticketDetails: { targetCategory: 'cortesia', ticketType: 'ingresso' },
    }), // (1 gratuito + 1 cortesia) * 3000 = 6000
    mkCost({
      id: 'c_var_todos',
      category: 'hospedagem_alimentacao',
      unitType: 'variavel_passageiro',
      quantity: 1,
      unitValueCents: 2000,
      appliesToComplimentary: false,
    }), // apenas pagantes (20) * 2000 = 40000
    mkCost({
      id: 'c_pct_item',
      category: 'administrativo_comercial',
      subcategory: 'Impostos',
      description: 'Imposto municipal extra',
      unitType: 'percentual_venda',
      percentageRate: 2,
    }),
  ];

  const mix = {
    payingAdults: 15,
    payingChildren: 5,
    babies: 1,
    babiesWithSeat: 1,
    freePassengers: 1,
    complimentary: 1,
  };

  // Bate e volta (0 noites): item por_noite deve zerar
  const dayTripEval = evaluateExcursionPricing({
    excursion: {
      nightsCount: 0,
      departureDate: '2027-08-10',
      returnDate: '2027-08-10',
      transport: { type: 'onibus', totalCapacity: 44, blockedSeats: ['1', '2'], supplier: '', vehicleId: '', notes: '' },
      pricingConfig: { ...DEFAULT_PRICING_CONFIG, fuelIncludedInCharter: true },
    },
    costs,
    passengerMix: mix,
  });
  const dayTripNoite = dayTripEval.evaluatedItems.find((i) => i.item.id === 'c_noite')!;
  const dayTripFuel = dayTripEval.evaluatedItems.find((i) => i.item.id === 'c_fuel')!;
  assert.equal(dayTripNoite.computedTotalCents, 0);
  assert.equal(dayTripFuel.computedTotalCents, 0);
  assert.equal(dayTripFuel.ignoredDueToFuelInclusion, true);

  // Viagem de 3 dias / 2 noites com combustivel separado
  const baseConfig = {
    ...DEFAULT_PRICING_CONFIG,
    minTargetPassengers: 20,
    currentSalePriceCents: 40000,
    childSalePriceCents: 20000, // razao 0.5
    pricingGoalMode: 'margin' as const,
    desiredMarginPercent: 25,
    salesTaxPercent: 4,
    cardFeePercent: 3,
    commissionPercent: 1,
    fuelIncludedInCharter: false,
  };

  const evalMargin = evaluateExcursionPricing({
    excursion: {
      nightsCount: 2,
      departureDate: '2027-08-10',
      returnDate: '2027-08-12',
      transport: { type: 'onibus', totalCapacity: 44, blockedSeats: ['1', '2'], supplier: '', vehicleId: '', notes: '' },
      pricingConfig: baseConfig,
    },
    costs,
    passengerMix: mix,
  });

  // Verificar soma exata das unidades fixas + variaveis
  // Fixos = 120000 + 50000 + 30000 + 60000 + 40000 + 93000 + 68000 = 461000
  assert.equal(evalMargin.fixedCostsCents, 461000);
  // Variaveis = 120000 + 20000 + 6000 + 40000 = 186000
  assert.equal(evalMargin.variableCostsCents, 186000);
  // Taxa percentual total = 4 + 3 + 1 + 2 = 10%
  assert.equal(evalMargin.totalSaleFeePercent, 10);
  // Alerta de duplicidade de imposto detectado
  assert.ok(evalMargin.duplicateFeeWarnings.some((w) => w.includes('duplicidade de imposto')));

  // 2. Round-trip do preco sugerido no modo Margem (25%): aplicar suggestedPrice e conferir margem obtida
  assert.ok(evalMargin.suggestedPriceCents > 0);
  const appliedMarginEval = evaluateExcursionPricing({
    excursion: {
      nightsCount: 2,
      departureDate: '2027-08-10',
      returnDate: '2027-08-12',
      transport: { type: 'onibus', totalCapacity: 44, blockedSeats: ['1', '2'], supplier: '', vehicleId: '', notes: '' },
      pricingConfig: {
        ...baseConfig,
        currentSalePriceCents: evalMargin.suggestedPriceCents,
        childSalePriceCents: evalMargin.suggestedChildPriceCents,
      },
    },
    costs,
    passengerMix: mix,
  });
  assert.ok(appliedMarginEval.marginPercent >= 24.9 && appliedMarginEval.marginPercent <= 25.2);

  // 3. Round-trip do preco sugerido no modo Lucro Desejado (R$ 1500,00)
  const profitTargetConfig = {
    ...baseConfig,
    pricingGoalMode: 'profit' as const,
    desiredProfitCents: 150000,
  };
  const evalProfitMode = evaluateExcursionPricing({
    excursion: {
      nightsCount: 2,
      departureDate: '2027-08-10',
      returnDate: '2027-08-12',
      transport: { type: 'onibus', totalCapacity: 44, blockedSeats: ['1', '2'], supplier: '', vehicleId: '', notes: '' },
      pricingConfig: profitTargetConfig,
    },
    costs,
    passengerMix: mix,
  });
  const appliedProfitEval = evaluateExcursionPricing({
    excursion: {
      nightsCount: 2,
      departureDate: '2027-08-10',
      returnDate: '2027-08-12',
      transport: { type: 'onibus', totalCapacity: 44, blockedSeats: ['1', '2'], supplier: '', vehicleId: '', notes: '' },
      pricingConfig: {
        ...profitTargetConfig,
        currentSalePriceCents: evalProfitMode.suggestedPriceCents,
        childSalePriceCents: evalProfitMode.suggestedChildPriceCents,
      },
    },
    costs,
    passengerMix: mix,
  });
  assert.ok(appliedProfitEval.projectedProfitCents >= 150000);
  assert.ok(appliedProfitEval.projectedProfitCents < 152500);

  // 4. Verificacao exata do ponto de equilibrio (Break-even)
  const be = evalMargin.breakEvenPassengers!;
  assert.ok(be !== null && be > 1);
  const atBreakEven = evaluateExcursionPricing({
    excursion: {
      nightsCount: 2,
      departureDate: '2027-08-10',
      returnDate: '2027-08-12',
      transport: { type: 'onibus', totalCapacity: 44, blockedSeats: ['1', '2'], supplier: '', vehicleId: '', notes: '' },
      pricingConfig: baseConfig,
    },
    costs,
    passengerMix: mix,
    customOccupancyCount: be,
  });
  const belowBreakEven = evaluateExcursionPricing({
    excursion: {
      nightsCount: 2,
      departureDate: '2027-08-10',
      returnDate: '2027-08-12',
      transport: { type: 'onibus', totalCapacity: 44, blockedSeats: ['1', '2'], supplier: '', vehicleId: '', notes: '' },
      pricingConfig: baseConfig,
    },
    costs,
    passengerMix: mix,
    customOccupancyCount: be - 1,
  });
  const scAt = atBreakEven.scenarios.find((s) => s.id === 'personalizada')!;
  const scBelow = belowBreakEven.scenarios.find((s) => s.id === 'personalizada')!;
  assert.ok(scAt.profitCents >= -100, `Esperado equilibrio perto de >= 0 em ${be} pagantes, obteve ${scAt.profitCents}`);
  assert.ok(scBelow.profitCents < 0, `Esperado prejuizo abaixo do ponto de equilibrio em ${be - 1} pagantes, obteve ${scBelow.profitCents}`);
});

test('Modulo Agencia: 14 cenarios completos (cotacoes, conversao, produtos, pagamentos/fornecedores, estornos, cancelamento, filtros, historico, integracao Excursoes e persistencia)', async () => {
  const ctx = createTestContext();

  // 13 (Preparacao previa em Excursoes para validar integracao e isolamento)
  const excDraft = createEmptyExcursionDraft('2027-09-10');
  excDraft.name = 'Excursão Aparecida Setembro';
  excDraft.primaryDestination = {
    id: 'dest_ap',
    name: 'Aparecida',
    city: 'Aparecida',
    state: 'São Paulo',
    stateCode: 'SP',
    country: 'Brasil',
    displayName: 'Aparecida — São Paulo (SP) — Brasil',
  };
  excDraft.transport.totalCapacity = 44;
  excDraft.pricingConfig.currentSalePriceCents = 22000;
  excDraft.status = 'ativa';
  const excSaved = await ctx.excursionService.saveExcursion(excDraft);
  const excId = excSaved.excursion!.id;

  const paxExcursionRes = await ctx.managementService.saveDirectPassenger({
    excursionId: excId,
    fullName: 'Juliana Costa',
    cpf: '52998224725',
    whatsapp: '18991234567',
    seatNumber: '05',
    chargedValueCents: 22000,
    hasLapChild: false,
    lapChildName: '',
    lapChildNotes: '',
    blockStatus: 'ativo',
    notes: 'Passageira direta excursao',
    initialPayment: {
      amountCents: 10000,
      date: '2027-08-01',
      method: 'pix',
      notes: 'Sinal excursao',
    },
  });
  assert.ok(paxExcursionRes.passenger);

  // 1 & 2. Cadastro de cotacao completa e cotacao incompleta (NAO devem inflar vendas/receitas)
  const incompleteQuote = await ctx.agencyService.saveOperation({
    clientName: '',
    description: 'Cotação rápida Disney 4 dias sem cliente definido',
    productType: 'ingresso',
    status: 'nova_solicitacao',
    salePriceCents: 350000,
    supplierCostCents: 290000,
  });
  assert.ok(incompleteQuote.operation);
  assert.equal(incompleteQuote.operation.clientName, 'Cliente a definir');
  assert.equal(incompleteQuote.operation.isSale, false);

  const airQuoteRes = await ctx.agencyService.saveOperation({
    clientName: 'Rafael Oliveira',
    clientPhone: '18997778888',
    clientCpf: '11144477735',
    productType: 'aereo',
    description: 'GRU -> MCO Ida e Volta LATAM',
    destination: 'Orlando',
    travelStartDate: '2027-10-12',
    travelEndDate: '2027-10-22',
    supplierName: 'Consolidadora Sky',
    status: 'em_cotacao',
    salePriceCents: 600000, // R$ 6.000,00
    supplierCostCents: 480000, // R$ 4.800,00
    productDetails: {
      originCityOrAirport: 'GRU',
      airline: 'LATAM',
      tripType: 'ida_volta',
      passengersCount: 2,
    },
  });
  assert.ok(airQuoteRes.operation);
  const airOp = airQuoteRes.operation;
  assert.equal(airOp.isSale, false);

  // Conferir que cotacoes NAO entram em faturamento/saldo confirmado
  let allSums = await ctx.agencyService.listOperationSummaries();
  let dash = computeAgencyDashboardSummary(allSums);
  assert.equal(dash.activeQuotesCount, 2);
  assert.equal(dash.quotesInNegotiationValueCents, 950000);
  assert.equal(dash.confirmedSalesCount, 0);
  assert.equal(dash.totalSoldCents, 0);
  assert.equal(dash.totalClientPendingCents, 0);
  assert.equal(dash.totalSupplierPendingCents, 0);

  // 3. Alteracao de status da cotacao
  const statusUpdated = await ctx.agencyService.changeOperationStatus(
    airOp.id,
    'cotacao_enviada'
  );
  assert.equal(statusUpdated.operation?.status, 'cotacao_enviada');
  assert.equal(statusUpdated.operation?.isSale, false);

  // 4. Conversao de cotacao em venda preservando dados e entrando nos KPIs confirmados
  const converted = await ctx.agencyService.convertQuoteToSale({
    operationId: airOp.id,
    targetStatus: 'confirmada_emitida',
    locator: 'LA9988',
    confirmationCode: 'CONF-771',
    supplierDueDate: '2027-09-30',
  });
  assert.ok(converted.operation);
  assert.equal(converted.operation.isSale, true);
  assert.equal(converted.operation.salePriceCents, 600000);
  assert.equal(converted.operation.supplierCostCents, 480000);
  assert.equal(converted.operation.booking.locator, 'LA9988');
  assert.equal(converted.operation.description, 'GRU -> MCO Ida e Volta LATAM');

  // 5. Cadastro e reutilizacao de clientes sem duplicacao por CPF
  const secondOpSameCpf = await ctx.agencyService.saveOperation({
    clientName: 'Rafael O.',
    clientCpf: '111.444.777-35',
    productType: 'seguro',
    description: 'Seguro Viagem Internacional 11 dias',
    destination: 'Estados Unidos',
    travelStartDate: '2027-10-12',
    travelEndDate: '2027-10-22',
    supplierName: 'Assist Card',
    status: 'aprovada',
    isSale: true,
    salePriceCents: 80000, // R$ 800,00
    supplierCostCents: 50000, // R$ 500,00
    productDetails: {
      insurerOrPlan: 'AC 60',
      coverageRegion: 'EUA',
      passengersCount: 2,
    },
  });
  assert.ok(secondOpSameCpf.operation);
  assert.equal(secondOpSameCpf.operation.clientId, airOp.clientId);
  const centralClientsAfterReuse = await ctx.repos.clients.getAll();
  assert.equal(
    centralClientsAfterReuse.filter((c) => normalizeCPF(c.cpf) === '11144477735').length,
    1
  );

  // 6. Cadastro de outros tipos de produtos (hospedagem, pacote, transfer, chip, cruzeiro, outro)
  const hotelOp = (
    await ctx.agencyService.saveOperation({
      clientId: airOp.clientId,
      clientName: 'Rafael Oliveira',
      productType: 'hospedagem',
      description: 'Hotel Rosen Inn International',
      destination: 'Orlando',
      travelStartDate: '2027-10-12',
      travelEndDate: '2027-10-21',
      supplierName: 'Orinter',
      status: 'perdida',
      salePriceCents: 400000,
      supplierCostCents: 340000,
      productDetails: {
        hotelName: 'Rosen Inn',
        boardBasis: 'sem_cafe',
        roomsCount: 1,
      },
    })
  ).operation!;
  assert.equal(hotelOp.productType, 'hospedagem');
  assert.equal(hotelOp.isSale, false);

  const chipOp = (
    await ctx.agencyService.saveOperation({
      clientName: 'Marcos Vinicius',
      productType: 'chip',
      description: 'eSIM Ilimitado EUA 15 dias',
      destination: 'Estados Unidos',
      travelStartDate: '2027-11-05',
      travelEndDate: '2027-11-20',
      supplierName: 'AmericaChip',
      status: 'confirmada_emitida',
      isSale: true,
      salePriceCents: 25000,
      supplierCostCents: 15000,
      productDetails: { carrierOrPlan: 'T-Mobile', quantity: 1 },
    })
  ).operation!;
  assert.equal(chipOp.productType, 'chip');

  // 7. Pagamentos parciais do cliente e calculo exato de saldo pendente (cobrado - recebido)
  const cp1 = await ctx.agencyService.addClientPaymentOrRefund({
    operationId: airOp.id,
    type: 'pagamento',
    amountCents: 200000, // R$ 2.000,00
    date: '2027-08-15',
    method: 'pix',
    notes: 'Entrada',
  });
  assert.equal(cp1.summary?.clientNetReceivedCents, 200000);
  assert.equal(cp1.summary?.clientPendingBalanceCents, 400000);
  assert.equal(cp1.summary?.clientPaymentStatus, 'parcialmente_pago');

  const cp2 = await ctx.agencyService.addClientPaymentOrRefund({
    operationId: airOp.id,
    type: 'pagamento',
    amountCents: 400000, // R$ 4.000,00 -> quitacao
    date: '2027-08-20',
    method: 'cartao_credito',
    notes: 'Saldo restante',
  });
  assert.equal(cp2.summary?.clientNetReceivedCents, 600000);
  assert.equal(cp2.summary?.clientPendingBalanceCents, 0);
  assert.equal(cp2.summary?.clientPaymentStatus, 'pago_integralmente');

  // 8. Pagamentos parciais ao fornecedor e calculo de saldo pendente (contratado - pago)
  const sp1 = await ctx.agencyService.addSupplierPayment({
    operationId: airOp.id,
    amountCents: 180000, // R$ 1.800,00
    paidDate: '2027-08-21',
    method: 'transferencia',
    notes: 'Parcela 1 fornecedor',
  });
  assert.equal(sp1.summary?.supplierPaidCents, 180000);
  assert.equal(sp1.summary?.supplierPendingBalanceCents, 300000);
  assert.equal(sp1.summary?.supplierPaymentStatus, 'parcialmente_pago');

  // Pagamento em excesso ao fornecedor deve ser bloqueado
  const overSupPay = await ctx.agencyService.addSupplierPayment({
    operationId: airOp.id,
    amountCents: 350000,
    paidDate: '2027-08-22',
    method: 'pix',
    notes: 'Excesso',
  });
  assert.ok(overSupPay.error);

  // 9. Calculo de lucro bruto, margem e isolamento completo do modulo Excursoes
  assert.equal(sp1.summary?.estimatedProfitCents, 120000); // 6000 - 4800
  assert.equal(sp1.summary?.marginPercent, 20);
  allSums = await ctx.agencyService.listOperationSummaries();
  dash = computeAgencyDashboardSummary(allSums);
  // Vendas ativas: airOp (6000), seguro (800), chip (250) = R$ 7.050,00
  assert.equal(dash.confirmedSalesCount, 3);
  assert.equal(dash.totalSoldCents, 705000);
  assert.equal(dash.totalSupplierContractedCents, 545000); // 4800 + 500 + 150
  assert.equal(dash.estimatedProfitCents, 160000); // R$ 1.600,00
  assert.equal(dash.totalReceivedCents, 600000); // NAO inclui os R$ 100 da excursao!
  assert.equal(dash.lostQuotesCount, 1);

  // 10. Cancelamento preservando historico financeiro + bloqueio de exclusao fisica quando ha pagamentos
  const cancelPay = await ctx.agencyService.addClientPaymentOrRefund({
    operationId: chipOp.id,
    type: 'pagamento',
    amountCents: 10000,
    date: '2027-08-25',
    method: 'pix',
    notes: 'Sinal chip',
  });
  assert.ok(cancelPay.payment);

  const deleteBlocked = await ctx.agencyService.deleteOperation(chipOp.id);
  assert.equal(deleteBlocked.deleted, false);
  assert.ok(deleteBlocked.error);

  const cancelledChip = await ctx.agencyService.changeOperationStatus(
    chipOp.id,
    'cancelada',
    { cancellationReason: 'Cliente desistiu da viagem' }
  );
  assert.equal(cancelledChip.operation?.status, 'cancelada');
  const chipSummaryAfterCancel = await ctx.agencyService.getOperationSummary(chipOp.id);
  assert.equal(chipSummaryAfterCancel?.clientNetReceivedCents, 10000);
  assert.equal(chipSummaryAfterCancel?.clientPaymentStatus, 'devolucao_pendente');
  assert.equal(chipSummaryAfterCancel?.clientPendingRefundCents, 10000);

  // Anexo de documento na operacao aerea
  const docRes = await ctx.agencyService.addDocumentAttachment({
    operationId: airOp.id,
    title: 'E-ticket LATAM',
    kind: 'bilhete',
    url: 'https://latam.com/eticket/LA9988',
  });
  assert.ok(docRes.document);

  // 11. Pesquisa e filtros (produto, status, cliente, periodo)
  allSums = await ctx.agencyService.listOperationSummaries();
  const airFiltered = allSums.filter(
    (s) =>
      s.operation.productType === 'aereo' &&
      s.operation.booking.locator.includes('LA9988') &&
      getOperationFilterDateISO(s.operation) >= '2026-01-01'
  );
  assert.equal(airFiltered.length, 1);
  assert.equal(airFiltered[0].operation.id, airOp.id);

  // 12. Historico detalhado de eventos da operacao
  const airAfterEvents = (await ctx.agencyService.getOperationSummary(airOp.id))!
    .operation;
  assert.ok(airAfterEvents.history.some((h) => h.type === 'criacao'));
  assert.ok(airAfterEvents.history.some((h) => h.type === 'conversao_venda'));
  assert.ok(airAfterEvents.history.some((h) => h.type === 'pagamento_cliente'));
  assert.ok(airAfterEvents.history.some((h) => h.type === 'pagamento_fornecedor'));
  assert.ok(airAfterEvents.history.some((h) => h.type === 'documento'));

  // 13. Integracao com cadastro de clientes das Excursoes sem alterar dados da excursao
  const unified = await ctx.agencyService.listUnifiedClients('Juliana');
  assert.equal(unified.length, 1);
  assert.equal(unified[0].source, 'excursao_direto');
  assert.equal(unified[0].excursionOriginNames[0], 'Excursão Aparecida Setembro');

  // Criar venda na Agencia para a passageira Juliana vinda da Excursao
  const julianaAgencyOp = await ctx.agencyService.saveOperation({
    clientName: unified[0].fullName,
    clientPhone: unified[0].whatsapp,
    clientCpf: unified[0].cpf,
    productType: 'pacote',
    description: 'Pacote Maceió 7 dias',
    destination: 'Maceió',
    travelStartDate: '2027-12-01',
    travelEndDate: '2027-12-08',
    supplierName: 'CVC',
    status: 'aprovada',
    isSale: true,
    salePriceCents: 450000,
    supplierCostCents: 380000,
  });
  assert.ok(julianaAgencyOp.operation?.clientId);

  const julianaHistory = await ctx.agencyService.getClientHistory({
    clientId: julianaAgencyOp.operation!.clientId,
  });
  assert.equal(julianaHistory.agencyOperations.length, 1);
  assert.equal(julianaHistory.excursionRecords.length, 1);
  assert.equal(julianaHistory.excursionRecords[0].paidCents, 10000);

  // Garantir que fechamento da excursao permanece 100% intacto
  const excDetailAfter = await ctx.excursionService.getExcursionDetail(excId);
  assert.equal(excDetailAfter?.closing.directReceivedCents, 10000);
  assert.equal(excDetailAfter?.closing.directPendingCents, 12000);

  // 14. Persistencia dos dados apos reload e backup/restore
  const reloadedDb = new LocalStorageDatabase(ctx.backend, 'test_odyssey_db');
  const reloadedRepos = createLocalRepositories(reloadedDb);
  const reloadedAgency = new AgencyService(reloadedRepos);
  const reloadedAir = await reloadedAgency.getOperationSummary(airOp.id);
  assert.equal(reloadedAir?.clientNetReceivedCents, 600000);
  assert.equal(reloadedAir?.supplierPendingBalanceCents, 300000);
  assert.equal(reloadedAir?.operation.booking.documents.length, 1);

  const backupJson = reloadedDb.exportBackupJson();
  const cleanDb = new LocalStorageDatabase(
    createMemoryStorageBackend(),
    'clean_restore_db'
  );
  cleanDb.importBackupJson(backupJson);
  const restoredAgency = new AgencyService(createLocalRepositories(cleanDb));
  const restoredSummaries = await restoredAgency.listOperationSummaries();
  assert.equal(restoredSummaries.length, 6);
});

test('Modulo Agencia CRM Completo: 20 cenarios obrigatorios (CRM rapido, duplicidade, funil 9 etapas, follow-ups, cotacoes, conversao 1 clique, 9 produtos, Excursoes, financeiro, 12 KPIs e persistencia)', async () => {
  const ctx = createTestContext();
  const refToday = '2027-06-15';

  // Preparar excursao previa com passageira direta para validar integracao e isolamento
  const excDraft = createEmptyExcursionDraft('2027-08-20');
  excDraft.name = 'Excursão Campos do Jordão Inverno';
  excDraft.primaryDestination = {
    id: 'dest_cj',
    name: 'Campos do Jordão',
    city: 'Campos do Jordão',
    state: 'São Paulo',
    stateCode: 'SP',
    country: 'Brasil',
    displayName: 'Campos do Jordão — São Paulo (SP) — Brasil',
  };
  excDraft.transport.totalCapacity = 46;
  excDraft.pricingConfig.currentSalePriceCents = 35000;
  excDraft.status = 'ativa';
  const excSaved = await ctx.excursionService.saveExcursion(excDraft);
  const excId = excSaved.excursion!.id;

  const paxExc = await ctx.managementService.saveDirectPassenger({
    excursionId: excId,
    fullName: 'Beatriz Almeida',
    cpf: '52998224725',
    whatsapp: '18996665555',
    seatNumber: '12',
    chargedValueCents: 35000,
    hasLapChild: false,
    lapChildName: '',
    lapChildNotes: '',
    blockStatus: 'ativo',
    notes: 'Passageira direta excursao',
    initialPayment: {
      amountCents: 15000,
      date: '2027-06-01',
      method: 'pix',
      notes: 'Sinal 150',
    },
  });
  assert.ok(paxExc.passenger);

  // 1. Cadastro rapido de cliente (apenas nome + whatsapp) e validacao sem telefone
  const missingPhoneClient = await ctx.agencyService.saveCrmClient({
    fullName: 'Lucas Sem Telefone',
  });
  assert.ok(missingPhoneClient.errors?.phone);

  const quickClientRes = await ctx.agencyService.saveCrmClient({
    fullName: 'Camila Ferreira',
    whatsapp: '18998887777',
    cpf: '11144477735',
    email: 'camila@odyssey.test',
    origin: 'whatsapp',
    assignedTo: 'Mariana',
    firstContactDate: '2027-06-10',
    travelPreferences: 'Resort all inclusive',
    interestedDestinations: 'Porto de Galinhas',
    interestedProducts: ['pacote', 'aereo'],
  });
  assert.ok(quickClientRes.client);
  const camila = quickClientRes.client;
  assert.equal(camila.fullName, 'Camila Ferreira');

  // 2. Identificacao de duplicados por CPF, telefone/WhatsApp e e-mail
  const dupByCpf = await ctx.agencyService.detectClientDuplicates({
    cpf: '111.444.777-35',
  });
  assert.equal(dupByCpf.length, 1);
  assert.ok(dupByCpf[0].matchedBy.includes('cpf'));

  const dupByPhone = await ctx.agencyService.saveCrmClient({
    fullName: 'Camila F. Outro Cadastro',
    whatsapp: '(18) 99888-7777',
  });
  assert.ok(dupByPhone.duplicateCandidates?.length);
  assert.ok(dupByPhone.duplicateCandidates![0].matchedBy.includes('telefone'));

  const dupByEmail = await ctx.agencyService.saveCrmClient({
    fullName: 'Camila Email Igual',
    whatsapp: '18990001111',
    email: 'CAMILA@ODYSSEY.TEST',
  });
  assert.ok(dupByEmail.duplicateCandidates?.length);
  assert.ok(dupByEmail.duplicateCandidates![0].matchedBy.includes('email'));

  // 11. Deteccao de duplicidade / vinculo com passageiro direto de excursao
  const dupExcursionPax = await ctx.agencyService.detectClientDuplicates({
    whatsapp: '18996665555',
  });
  assert.equal(dupExcursionPax.length, 1);
  assert.equal(dupExcursionPax[0].source, 'excursao_direto');
  assert.equal(dupExcursionPax[0].excursionOriginName, 'Excursão Campos do Jordão Inverno');

  // 3. Cadastro de atendimento (inclusive parcial) sem criar venda
  const partialInq = await ctx.agencyService.saveInquiry({
    clientName: '',
    productType: 'pacote',
    destination: 'Maceió',
    description: 'Lead rapido Instagram pediu valores julho',
    channel: 'instagram',
    assignedTo: 'Carlos',
    contactDate: '2027-06-12',
    stage: 'novo_contato',
  });
  assert.ok(partialInq.inquiry);
  assert.equal(partialInq.inquiry.clientName, 'Cliente a definir');

  // 4. Criacao de oportunidade vinculada a cliente existente
  const camilaInqRes = await ctx.agencyService.saveInquiry({
    clientId: camila.id,
    clientName: camila.fullName,
    clientPhone: camila.whatsapp,
    clientEmail: camila.email,
    clientCpf: camila.cpf,
    contactDate: '2027-06-11',
    channel: 'whatsapp',
    productType: 'pacote',
    destination: 'Porto de Galinhas',
    desiredTravelDate: '2027-10-15',
    travelersCount: 2,
    assignedTo: 'Mariana',
    description: 'Pacote 7 noites casal com aéreo e resort',
    stage: 'em_atendimento',
  });
  assert.ok(camilaInqRes.inquiry);
  const camilaInq = camilaInqRes.inquiry;
  assert.equal(camilaInq.clientId, camila.id);

  // 5. Alteracao de etapa do funil mantendo historico cronologico completo
  await ctx.agencyService.changeInquiryStage(camilaInq.id, 'levantamento', 'Prefere voo direto');
  const stageToQuote = await ctx.agencyService.changeInquiryStage(
    camilaInq.id,
    'em_cotacao',
    'Consultando operadora'
  );
  assert.equal(stageToQuote.inquiry?.stage, 'em_cotacao');
  assert.ok((stageToQuote.inquiry?.history.length ?? 0) >= 3);
  assert.ok(
    stageToQuote.inquiry?.history.some((h) => h.title.includes('Levantamento'))
  );

  // 6. Registro e classificacao de follow-up (atrasado, hoje, proximo) e conclusao
  const overdueFup = await ctx.agencyService.scheduleInquiryFollowUp(partialInq.inquiry.id, {
    date: '2027-06-13',
    reason: 'Enviar opções de hotel em Maceió',
  });
  assert.equal(
    classifyFollowUp(overdueFup.inquiry?.nextFollowUp, refToday),
    'atrasado'
  );

  const todayFup = await ctx.agencyService.scheduleInquiryFollowUp(camilaInq.id, {
    date: refToday,
    time: '15:00',
    reason: 'Validar orçamento enviado no WhatsApp',
  });
  assert.equal(
    classifyFollowUp(todayFup.inquiry?.nextFollowUp, refToday),
    'hoje'
  );

  const completedFup = await ctx.agencyService.completeInquiryFollowUp(
    camilaInq.id,
    'Cliente respondeu solicitando ajuste de datas'
  );
  assert.equal(completedFup.inquiry?.nextFollowUp?.status, 'concluido');
  assert.equal(
    classifyFollowUp(completedFup.inquiry?.nextFollowUp, refToday),
    'concluido'
  );

  // Agendar novo follow-up futuro apos concluir
  const upcomingFup = await ctx.agencyService.scheduleInquiryFollowUp(camilaInq.id, {
    date: '2027-06-20',
    reason: 'Fechamento de proposta',
  });
  assert.equal(
    classifyFollowUp(upcomingFup.inquiry?.nextFollowUp, refToday),
    'proximo'
  );

  // 7. Criacao de cotacao (vinculada + avulsa) e revisoes preservando historico
  const linkedQuoteRes = await ctx.agencyService.saveQuote({
    inquiryId: camilaInq.id,
    clientId: camila.id,
    clientName: camila.fullName,
    clientPhone: camila.whatsapp,
    clientCpf: camila.cpf,
    productType: 'pacote',
    destination: 'Porto de Galinhas',
    travelStartDate: '2027-10-15',
    travelEndDate: '2027-10-22',
    travelersCount: 2,
    supplierName: 'Azul Viagens',
    assignedTo: 'Mariana',
    description: 'Pacote Porto de Galinhas Resort + Aéreo',
    estimatedCostCents: 680000, // R$ 6.800,00
    proposedPriceCents: 820000, // R$ 8.200,00
    validUntil: '2027-06-25',
    status: 'enviada',
    notes: 'Parcelamento em até 10x sem juros',
  });
  assert.ok(linkedQuoteRes.quote);
  const linkedQuote = linkedQuoteRes.quote;

  // Verificar avanço automatico do atendimento vinculado para cotacao_enviada
  const inqAfterQuote = (await ctx.repos.agency.getInquiryById(camilaInq.id))!;
  assert.equal(inqAfterQuote.stage, 'cotacao_enviada');
  assert.ok(inqAfterQuote.linkedQuoteIds.includes(linkedQuote.id));

  // Revisao de valor da cotacao mantendo historico anterior
  const revisedQuote = await ctx.agencyService.saveQuote({
    id: linkedQuote.id,
    clientId: camila.id,
    clientName: camila.fullName,
    productType: 'pacote',
    destination: 'Porto de Galinhas',
    travelStartDate: '2027-10-15',
    travelEndDate: '2027-10-22',
    travelersCount: 2,
    supplierName: 'Azul Viagens',
    assignedTo: 'Mariana',
    description: 'Pacote Porto de Galinhas Resort + Aéreo (quarto vista mar)',
    estimatedCostCents: 700000, // R$ 7.000,00
    proposedPriceCents: 850000, // R$ 8.500,00
    status: 'em_negociacao',
  });
  assert.ok(revisedQuote.quote);
  assert.ok(revisedQuote.quote.history.some((h) => h.details?.includes('8.200,00')));

  // Cotacao avulsa aguardando resposta (NAO entra em vendas)
  const standaloneQuote = (
    await ctx.agencyService.saveQuote({
      clientId: camila.id,
      clientName: camila.fullName,
      productType: 'ingresso',
      destination: 'Orlando',
      travelersCount: 2,
      supplierName: 'Disney Tickets',
      assignedTo: 'Carlos',
      description: '2 Ingressos 4 dias Park Hopper',
      estimatedCostCents: 400000,
      proposedPriceCents: 460000,
      status: 'aguardando_resposta',
    })
  ).quote!;
  assert.equal(standaloneQuote.status, 'aguardando_resposta');

  // Garantir que oportunidades abertas e cotacoes nao inflam vendas confirmadas
  let reportBeforeSale = computeAgencyCrmOverviewReport({
    clients: await ctx.repos.clients.getAll(),
    inquiries: await ctx.agencyService.listInquiries(),
    quotes: await ctx.agencyService.listQuotes(),
    operationSummaries: await ctx.agencyService.listOperationSummaries(),
    referenceDateISO: refToday,
  });
  assert.equal(reportBeforeSale.confirmedSalesCount, 0);
  assert.equal(reportBeforeSale.totalSoldCents, 0);
  assert.equal(reportBeforeSale.openOpportunitiesCount, 2);
  assert.equal(reportBeforeSale.quotesInProgressCount, 1);
  assert.equal(reportBeforeSale.quotesAwaitingResponseCount, 1);

  // 8. Conversao de cotacao em venda em 1 clique reaproveitando dados e atualizando cotacao + funil
  const convertedSale = await ctx.agencyService.convertQuoteRecordToSale({
    quoteId: linkedQuote.id,
    targetStatus: 'confirmada',
    supplierDueDate: '2027-09-10',
    locator: 'AZ-PORTO-99',
  });
  assert.ok(convertedSale.operation);
  assert.equal(convertedSale.quote?.status, 'aprovada');
  assert.equal(convertedSale.operation.clientId, camila.id);
  assert.equal(convertedSale.operation.salePriceCents, 850000);
  assert.equal(convertedSale.operation.supplierCostCents, 700000);
  assert.equal(convertedSale.operation.travelersCount, 2);
  assert.equal(convertedSale.operation.assignedTo, 'Mariana');
  const inqAfterConversion = (await ctx.repos.agency.getInquiryById(camilaInq.id))!;
  assert.equal(inqAfterConversion.stage, 'venda_aprovada');
  assert.equal(inqAfterConversion.linkedOperationId, convertedSale.operation.id);

  // 9 & 10. Todos os 9 tipos de produto + status adaptativos + reutilizacao do mesmo cliente sem duplicar
  assert.equal(getAdaptiveSaleStatusLabel('emitida', 'aereo'), 'Bilhete emitido');
  assert.equal(getAdaptiveSaleStatusLabel('emitida', 'seguro'), 'Apólice emitida');
  assert.equal(getAdaptiveSaleStatusLabel('confirmada', 'hospedagem'), 'Reserva confirmada no hotel');
  assert.equal(getAdaptiveSaleStatusLabel('confirmada', 'cruzeiro'), 'Cabine confirmada');

  const extraProducts: Array<{
    type:
      | 'aereo'
      | 'hospedagem'
      | 'transfer'
      | 'seguro'
      | 'chip'
      | 'cruzeiro'
      | 'outro';
    desc: string;
    sale: number;
    cost: number;
    status: 'emitida' | 'confirmada' | 'finalizada';
  }> = [
    { type: 'aereo', desc: 'Aéreo Recife Extra', sale: 120000, cost: 100000, status: 'emitida' },
    { type: 'hospedagem', desc: 'Diária extra Recife', sale: 60000, cost: 50000, status: 'confirmada' },
    { type: 'transfer', desc: 'Transfer REC-PGH', sale: 35000, cost: 25000, status: 'confirmada' },
    { type: 'seguro', desc: 'Seguro Nacional', sale: 15000, cost: 9000, status: 'emitida' },
    { type: 'chip', desc: 'Chip Viagem Brasil', sale: 10000, cost: 6000, status: 'emitida' },
    { type: 'cruzeiro', desc: 'Mini cruzeiro MSC', sale: 200000, cost: 170000, status: 'confirmada' },
    { type: 'outro', desc: 'Passeio buggy', sale: 40000, cost: 30000, status: 'finalizada' },
  ];

  let lastExtraOpId = '';
  for (const item of extraProducts) {
    const res = await ctx.agencyService.saveOperation({
      clientId: camila.id,
      clientName: camila.fullName,
      clientCpf: camila.cpf,
      productType: item.type,
      description: item.desc,
      supplierName: 'Fornecedor Parceiro',
      assignedTo: 'Mariana',
      status: item.status,
      isSale: true,
      salePriceCents: item.sale,
      supplierCostCents: item.cost,
    });
    assert.ok(res.operation);
    assert.equal(res.operation.clientId, camila.id);
    lastExtraOpId = res.operation.id;
  }

  // Verificar que cliente Camila nao foi duplicado
  const allClientsAfterMulti = await ctx.repos.clients.getAll();
  assert.equal(
    allClientsAfterMulti.filter((c) => normalizeCPF(c.cpf) === '11144477735').length,
    1
  );

  // 11. Integracao com passageira da excursao: promover para cliente central, vender pacote na Agencia e manter fechamento da excursao intocado
  const unifiedBeatriz = await ctx.agencyService.listUnifiedClients('Beatriz');
  assert.equal(unifiedBeatriz.length, 1);
  assert.equal(unifiedBeatriz[0].source, 'excursao_direto');

  const beatrizSale = await ctx.agencyService.saveOperation({
    clientName: unifiedBeatriz[0].fullName,
    clientPhone: unifiedBeatriz[0].whatsapp,
    clientCpf: unifiedBeatriz[0].cpf,
    productType: 'pacote',
    description: 'Pacote Gramado Outubro',
    destination: 'Gramado',
    supplierName: 'Frt Operadora',
    assignedTo: 'Carlos',
    status: 'venda_aprovada',
    isSale: true,
    salePriceCents: 300000, // R$ 3.000,00
    supplierCostCents: 240000, // R$ 2.400,00
  });
  assert.ok(beatrizSale.operation?.clientId);

  const beatrizProfile = await ctx.agencyService.getClientHistory({
    clientId: beatrizSale.operation!.clientId,
  });
  assert.equal(beatrizProfile.agencyOperations.length, 1);
  assert.equal(beatrizProfile.excursionRecords.length, 1);
  assert.equal(beatrizProfile.excursionRecords[0].paidCents, 15000);

  const excClosingAfter = await ctx.excursionService.getExcursionDetail(excId);
  assert.equal(excClosingAfter?.closing.directReceivedCents, 15000);
  assert.equal(excClosingAfter?.closing.directPendingCents, 20000);

  // 12, 13, 14 & 15. Pagamentos parciais cliente, estorno, pagamentos parciais fornecedor, bloqueio de excesso e saldos
  const p1 = await ctx.agencyService.addClientPaymentOrRefund({
    operationId: convertedSale.operation.id,
    type: 'pagamento',
    amountCents: 300000, // R$ 3.000,00
    date: '2027-06-15',
    method: 'pix',
    notes: 'Entrada',
  });
  assert.equal(p1.summary?.clientNetReceivedCents, 300000);
  assert.equal(p1.summary?.clientPendingBalanceCents, 550000);

  const p2 = await ctx.agencyService.addClientPaymentOrRefund({
    operationId: convertedSale.operation.id,
    type: 'pagamento',
    amountCents: 200000, // R$ 2.000,00
    date: '2027-06-16',
    method: 'cartao_credito',
    notes: 'Segunda parcela',
  });
  assert.equal(p2.summary?.clientNetReceivedCents, 500000);
  assert.equal(p2.summary?.clientPendingBalanceCents, 350000);

  const refundPartial = await ctx.agencyService.addClientPaymentOrRefund({
    operationId: convertedSale.operation.id,
    type: 'estorno',
    amountCents: 50000, // estorno R$ 500,00 -> liquido 4.500,00; pendente 4.000,00
    date: '2027-06-17',
    method: 'pix',
    notes: 'Ajuste taxa',
    reversedPaymentId: p1.payment!.id,
  });
  assert.equal(refundPartial.summary?.clientNetReceivedCents, 450000);
  assert.equal(refundPartial.summary?.clientPendingBalanceCents, 400000);

  const supPay = await ctx.agencyService.addSupplierPayment({
    operationId: convertedSale.operation.id,
    amountCents: 400000, // R$ 4.000,00 pago de R$ 7.000,00
    paidDate: '2027-06-18',
    method: 'transferencia',
    notes: 'Parcela operadora',
  });
  assert.equal(supPay.summary?.supplierPaidCents, 400000);
  assert.equal(supPay.summary?.supplierPendingBalanceCents, 300000);
  assert.equal(supPay.summary?.estimatedProfitCents, 150000); // 8500 - 7000

  const overSupplier = await ctx.agencyService.addSupplierPayment({
    operationId: convertedSale.operation.id,
    amountCents: 350000,
    paidDate: '2027-06-19',
    method: 'pix',
    notes: 'Excesso',
  });
  assert.ok(overSupplier.error);

  // 16. Cancelamento preservando historico financeiro e bloqueando exclusao fisica
  await ctx.agencyService.addClientPaymentOrRefund({
    operationId: lastExtraOpId,
    type: 'pagamento',
    amountCents: 20000,
    date: '2027-06-18',
    method: 'pix',
    notes: 'Sinal passeio',
  });
  const blockedDelete = await ctx.agencyService.deleteOperation(lastExtraOpId);
  assert.equal(blockedDelete.deleted, false);
  assert.ok(blockedDelete.error);

  await ctx.agencyService.changeOperationStatus(lastExtraOpId, 'cancelada', {
    cancellationReason: 'Chuva no destino',
  });
  const cancelledSummary = await ctx.agencyService.getOperationSummary(lastExtraOpId);
  assert.equal(cancelledSummary?.clientPaymentStatus, 'devolucao_pendente');
  assert.equal(cancelledSummary?.clientPendingRefundCents, 20000);

  // 17. Filtros e os 12 indicadores do relatorio CRM/Agencia (por periodo, produto, responsavel)
  const fullReport = computeAgencyCrmOverviewReport({
    clients: await ctx.repos.clients.getAll(),
    inquiries: await ctx.agencyService.listInquiries(),
    quotes: await ctx.agencyService.listQuotes(),
    operationSummaries: await ctx.agencyService.listOperationSummaries(),
    referenceDateISO: refToday,
  });
  assert.equal(fullReport.totalClientsCount, 2); // Camila + Beatriz
  assert.equal(fullReport.openOpportunitiesCount, 1); // partialInq (camilaInq foi para venda_aprovada)
  assert.equal(fullReport.followUpsOverdueCount, 1); // partialInq follow-up atrasado
  assert.equal(fullReport.quotesApprovedCount, 1);
  assert.equal(fullReport.quotesAwaitingResponseCount, 1);
  assert.equal(fullReport.quoteConversionRatePercent, 50); // 1 de 2 cotacoes aprovada
  assert.equal(fullReport.confirmedSalesCount, 8); // 1 pacote + 6 produtos extras ativos + 1 Beatriz (1 outro cancelado)
  assert.equal(fullReport.totalSoldCents, 850000 + 440000 + 300000); // 1.590.000
  assert.equal(fullReport.totalReceivedCents, 450000 + 20000); // inclui liquido da cancelada sem somar R$ 150 da excursao!
  assert.equal(fullReport.totalSupplierPaidCents, 400000);
  assert.equal(fullReport.estimatedProfitCents, 1590000 - (700000 + 360000 + 240000)); // 290.000

  const marianaReport = computeAgencyCrmOverviewReport({
    clients: await ctx.repos.clients.getAll(),
    inquiries: await ctx.agencyService.listInquiries(),
    quotes: await ctx.agencyService.listQuotes(),
    operationSummaries: await ctx.agencyService.listOperationSummaries(),
    filters: { assignedTo: 'Mariana' },
    referenceDateISO: refToday,
  });
  assert.equal(marianaReport.confirmedSalesCount, 7);
  assert.equal(marianaReport.totalSoldCents, 850000 + 440000);

  const carlosReport = computeAgencyCrmOverviewReport({
    clients: await ctx.repos.clients.getAll(),
    inquiries: await ctx.agencyService.listInquiries(),
    quotes: await ctx.agencyService.listQuotes(),
    operationSummaries: await ctx.agencyService.listOperationSummaries(),
    filters: { assignedTo: 'Carlos', productType: 'pacote' },
    referenceDateISO: refToday,
  });
  assert.equal(carlosReport.confirmedSalesCount, 1);
  assert.equal(carlosReport.totalSoldCents, 300000);

  // 18 & 20. Persistencia completa (clients, inquiries, quotes, operations, payments) apos reload e backup/restore
  const reloadedDb = new LocalStorageDatabase(ctx.backend, 'test_odyssey_db');
  const reloadedService = new AgencyService(createLocalRepositories(reloadedDb));
  assert.equal((await reloadedService.listInquiries()).length, 2);
  assert.equal((await reloadedService.listQuotes()).length, 2);
  assert.equal((await reloadedService.listOperationSummaries()).length, 9);

  const backupJson = reloadedDb.exportBackupJson();
  const cleanDb = new LocalStorageDatabase(
    createMemoryStorageBackend(),
    'clean_crm_restore'
  );
  cleanDb.importBackupJson(backupJson);
  const restoredService = new AgencyService(createLocalRepositories(cleanDb));
  assert.equal((await restoredService.listInquiries()).length, 2);
  assert.equal((await restoredService.listQuotes()).length, 2);
  const restoredBeatriz = await restoredService.getClientHistory({
    clientId: beatrizSale.operation!.clientId,
  });
  assert.equal(restoredBeatriz.excursionRecords.length, 1);
  assert.equal(restoredBeatriz.agencyOperations.length, 1);
});

test('Modulo Fornecedores (16 cenarios): cadastro, duplicidades, categorias, condicoes imutaveis, filtros, integracao Agencia + Excursoes, legados, inativacao, exclusao protegida e persistencia', async () => {
  const ctx = createTestContext();

  // 1. Validacao e criacao rapida e completa + deteccao de duplicidades (CNPJ 11222333000181 valido)
  const invalidTax = await ctx.supplierService.saveSupplier({
    tradeName: 'Operadora Inválida',
    taxId: '12345678000100',
  });
  assert.ok(invalidTax.errors?.taxId);

  const plaintextPassGuard = await ctx.supplierService.saveSupplier({
    tradeName: 'Operadora Senha',
    portalAccessNotes: 'senha: 123456',
  });
  assert.ok(plaintextPassGuard.errors?.portalAccessNotes);

  // Cadastro rapido
  const quickSupRes = await ctx.supplierService.saveSupplier({
    tradeName: 'Azul Viagens',
    whatsapp: '(18) 99700-1122',
    categories: ['Operadoras de turismo'],
    offeredServices: ['pacote', 'aereo', 'hospedagem'],
  });
  assert.ok(quickSupRes.supplier);
  assert.equal(quickSupRes.supplier.code, 'FOR-0001');
  assert.equal(quickSupRes.supplier.status, 'ativo');

  // Cadastro completo com CNPJ, representante, multiplas categorias, multiplos servicos e condicoes comerciais
  const fullSupRes = await ctx.supplierService.saveSupplier({
    tradeName: 'CVC Operadora Central',
    legalName: 'CVC Brasil Operadora e Agência de Viagens S.A.',
    taxId: '11.222.333/0001-81',
    representativeName: 'Fernanda Lima',
    whatsapp: '(11) 98888-2233',
    phone: '(11) 3000-2233',
    email: 'atendimento@cvc-teste.com.br',
    website: 'https://www.cvc.com.br',
    city: 'São Paulo',
    state: 'sp',
    categories: ['Operadoras de turismo', 'Consolidadoras aéreas'],
    offeredServices: ['aereo', 'hospedagem', 'pacote', 'seguro'],
    commercialTerms: {
      negotiationType: 'Comissionado',
      commissionMode: 'percentual',
      commissionPercent: 12,
      adminFees: 'DU 7% ou R$ 45',
      paymentTerms: 'Pix ou boleto 15 dias',
      paymentDeadline: 'D+15 após emissão',
      cancellationPolicy: 'Multa cia + R$ 150',
      refundPolicy: 'Crédito em até 60 dias',
      changeRules: 'Diferença tarifária + taxa',
      issuanceDeadline: '48h após confirmação',
      commercialNotes: 'Acordo corporativo 2027',
    },
    portalUrl: 'https://agente.cvc.com.br',
    portalAccessNotes: 'Login usuário agência via token corporativo',
  });
  assert.ok(fullSupRes.supplier);
  const cvc = fullSupRes.supplier;
  assert.equal(cvc.code, 'FOR-0002');
  assert.equal(cvc.state, 'SP');

  // Deteccao de duplicidade por CNPJ, email, telefone e nome
  const dupByCnpj = await ctx.supplierService.saveSupplier({
    tradeName: 'Outro Nome',
    taxId: '11222333000181',
  });
  assert.ok(dupByCnpj.errors?.taxId);
  assert.equal(dupByCnpj.duplicateCandidates?.[0].supplier.id, cvc.id);

  const dupByContact = await ctx.supplierService.saveSupplier({
    tradeName: 'CVC Filial',
    email: 'atendimento@cvc-teste.com.br',
    whatsapp: '11988882233',
  });
  assert.ok(dupByContact.duplicateCandidates);
  assert.ok(dupByContact.duplicateCandidates.some((c) => c.supplier.id === cvc.id));

  // Fornecedor de transporte e hotelaria para Excursoes
  const busSupRes = await ctx.supplierService.saveSupplier({
    tradeName: 'Viação Oceano Turismo',
    city: 'Presidente Prudente',
    state: 'SP',
    categories: ['Empresas de transporte'],
    offeredServices: ['transporte_excursao', 'transfer'],
    commercialTerms: {
      negotiationType: 'Net / Markup',
      commissionMode: 'sem_comissao',
      paymentTerms: '50% sinal + 50% antes da viagem',
    },
  });
  assert.ok(busSupRes.supplier);
  const busSup = busSupRes.supplier;

  // 2 & 3. Edicao de fornecedor, categoria personalizada e multiplos servicos
  const catsAfterCustom = await ctx.supplierService.addCustomCategory('Receptivos Regionais');
  assert.ok(catsAfterCustom.includes('Receptivos Regionais'));

  const editedCvc = await ctx.supplierService.saveSupplier({
    id: cvc.id,
    tradeName: 'CVC Operadora Central',
    categories: ['Operadoras de turismo', 'Consolidadoras aéreas', 'Receptivos Regionais'],
    offeredServices: ['aereo', 'hospedagem', 'pacote', 'seguro', 'cruzeiro'],
    city: 'Santo André',
    state: 'SP',
  });
  assert.ok(editedCvc.supplier);
  assert.equal(editedCvc.supplier.code, 'FOR-0002');
  assert.equal(editedCvc.supplier.city, 'Santo André');
  assert.ok(editedCvc.supplier.offeredServices.includes('cruzeiro'));

  // 5. Busca (nome, CNPJ, categoria) e filtros (status, categoria, servico, cidade/UF)
  const searchByCnpj = await ctx.supplierService.listSupplierSummaries({
    query: '11.222.333/0001-81',
  });
  assert.equal(searchByCnpj.length, 1);
  assert.equal(searchByCnpj[0].supplier.id, cvc.id);

  const searchByCustomCat = await ctx.supplierService.listSupplierSummaries({
    category: 'Receptivos Regionais',
  });
  assert.equal(searchByCustomCat.length, 1);
  assert.equal(searchByCustomCat[0].supplier.id, cvc.id);

  const filterTransport = await ctx.supplierService.listSupplierSummaries({
    service: 'transporte_excursao',
    city: 'Presidente Prudente',
  });
  assert.equal(filterTransport.length, 1);
  assert.equal(filterTransport[0].supplier.id, busSup.id);

  // 6 & 4. Selecao em cotacao filtrada por produto + snapshot imutavel de condicoes comerciais
  assert.equal(supplierOffersService(cvc, 'aereo'), true);
  assert.equal(supplierOffersService(busSup, 'aereo'), false);
  assert.equal(supplierOffersService(busSup, 'transporte_excursao'), true);

  const snapshotAtQuoteTime = buildAppliedTermsSnapshot(editedCvc.supplier);
  const quoteRes = await ctx.agencyService.saveQuote({
    clientName: 'Rafael Costa',
    clientPhone: '(18) 99123-0001',
    productType: 'pacote',
    destination: 'Maceió',
    travelStartDate: '2027-08-10',
    supplierId: cvc.id,
    supplierName: editedCvc.supplier.tradeName,
    appliedCommercialTerms: snapshotAtQuoteTime,
    estimatedCostCents: 400000, // R$ 4.000,00
    proposedPriceCents: 520000, // R$ 5.200,00
    status: 'enviada',
  });
  assert.ok(quoteRes.quote);
  assert.equal(quoteRes.quote.supplierId, cvc.id);
  assert.equal(quoteRes.quote.appliedCommercialTerms?.commissionPercent, 12);

  // Alterar condicoes comerciais no cadastro mestre do fornecedor NAO pode alterar cotacoes/vendas anteriores
  await ctx.supplierService.saveSupplier({
    id: cvc.id,
    tradeName: editedCvc.supplier.tradeName,
    commercialTerms: {
      ...editedCvc.supplier.commercialTerms,
      commissionPercent: 8,
      paymentTerms: 'À vista antecipado',
    },
  });
  const reloadedQuote = (await ctx.agencyService.listQuotes()).find(
    (q) => q.id === quoteRes.quote!.id
  );
  assert.equal(reloadedQuote?.appliedCommercialTerms?.commissionPercent, 12);
  assert.equal(
    reloadedQuote?.appliedCommercialTerms?.paymentTerms,
    'Pix ou boleto 15 dias'
  );

  // 10. Cotacao aberta NAO pode entrar no saldo a pagar de contas a pagar do fornecedor
  const profileBeforeConversion = await ctx.supplierService.getSupplierProfile(cvc.id);
  assert.equal(profileBeforeConversion?.quotes.length, 1);
  assert.equal(profileBeforeConversion?.payables.length, 0);
  assert.equal(profileBeforeConversion?.totals.totalContractedCents, 0);
  assert.equal(profileBeforeConversion?.totals.totalPendingCents, 0);

  // 7. Conversao de cotacao em venda preservando supplierId e snapshot comercial imutavel
  const convRes = await ctx.agencyService.convertQuoteRecordToSale({
    quoteId: quoteRes.quote.id,
    targetStatus: 'venda_aprovada',
    supplierDueDate: '2027-08-05',
  });
  assert.ok(convRes.operation);
  assert.equal(convRes.operation.supplierId, cvc.id);
  assert.equal(convRes.operation.appliedCommercialTerms?.commissionPercent, 12);
  assert.equal(
    convRes.operation.appliedCommercialTerms?.paymentTerms,
    'Pix ou boleto 15 dias'
  );

  // 8. Venda direta na Agencia com o mesmo fornecedor centralizado
  const directSaleRes = await ctx.agencyService.saveOperation({
    clientName: 'Patrícia Alves',
    productType: 'aereo',
    description: 'Passagem aérea ida e volta Lisboa',
    destination: 'Lisboa',
    travelStartDate: '2027-09-12',
    supplierId: cvc.id,
    supplierDueDate: '2027-09-01',
    status: 'aguardando_confirmacao',
    isSale: true,
    salePriceCents: 650000, // R$ 6.500,00
    supplierCostCents: 500000, // R$ 5.000,00
  });
  assert.ok(directSaleRes.operation);
  assert.equal(directSaleRes.operation.supplierName, 'CVC Operadora Central');
  assert.equal(directSaleRes.operation.appliedCommercialTerms?.commissionPercent, 8);

  // 9. Pagamento parcial ao fornecedor na Agencia + documento anexado na ficha
  await ctx.agencyService.addSupplierPayment({
    operationId: convRes.operation.id,
    amountCents: 150000, // R$ 1.500,00 de R$ 4.000,00
    paidDate: '2027-07-20',
    method: 'pix',
    notes: 'Sinal pacote Maceió',
  });
  const docRes = await ctx.supplierService.addSupplierDocument({
    supplierId: cvc.id,
    title: 'Contrato Acordo 2027',
    kind: 'contrato',
    url: 'https://exemplo.com/contrato-cvc-2027.pdf',
  });
  assert.ok(docRes.document);

  // 12. Uso de fornecedor centralizado nas Excursoes (transporte + despesa) sem alterar calculos da excursao
  const excDraft = createEmptyExcursionDraft();
  excDraft.name = 'Thermas dos Laranjais';
  excDraft.primaryDestination = createManualDestination('Olímpia', 'SP');
  excDraft.caravanasRegistered = false;
  excDraft.departureDate = '2027-10-10';
  excDraft.returnDate = '2027-10-12';
  excDraft.modality = 'pernoite';
  excDraft.nightsCount = 2;
  excDraft.pricingConfig.currentSalePriceCents = 45000;
  excDraft.transport = {
    type: 'onibus',
    supplierId: busSup.id,
    supplier: busSup.tradeName,
    vehicleId: 'BUS-4401',
    totalCapacity: 44,
    blockedSeats: [],
    notes: '',
  };
  const excSaved = await ctx.excursionService.saveExcursion(excDraft);
  assert.ok(excSaved.excursion);
  const excId = excSaved.excursion.id;

  // Passageiro direto para garantir que fechamento financeiro da excursao nao seja afetado
  await ctx.managementService.saveDirectPassenger({
    excursionId: excId,
    fullName: 'João Direto',
    cpf: '',
    whatsapp: '(18) 99999-1010',
    seatNumber: '01',
    chargedValueCents: 45000,
    hasLapChild: false,
    lapChildName: '',
    lapChildNotes: '',
    blockStatus: 'ativo',
    notes: '',
    initialPayment: {
      amountCents: 20000,
      date: '2027-09-01',
      method: 'pix',
      notes: 'Sinal',
    },
  });

  // Despesa vinculada a CVC (tambem usada na Agencia -> historico consolidado!) e outra vinculada a Viacao Oceano
  const cvcExpenseRes = await ctx.managementService.saveSupplierExpense({
    excursionId: excId,
    supplierId: cvc.id,
    supplierName: cvc.tradeName,
    description: 'Ingressos Thermas Grupo',
    category: 'Ingressos / passeios',
    contractedAmountCents: 300000, // R$ 3.000,00
    contractedDate: '2027-09-02',
    dueDate: '2027-10-05',
    installments: [],
    notes: '',
  });
  assert.ok(cvcExpenseRes.expense);

  const busExpenseRes = await ctx.managementService.saveSupplierExpense({
    excursionId: excId,
    supplierId: busSup.id,
    supplierName: busSup.tradeName,
    description: 'Fretamento Ônibus Double Deck',
    category: 'Aluguel de ônibus',
    contractedAmountCents: 600000, // R$ 6.000,00
    contractedDate: '2027-09-02',
    dueDate: '2027-10-08',
    installments: [],
    notes: '',
  });
  assert.ok(busExpenseRes.expense);

  await ctx.managementService.addSupplierPayment({
    excursionId: excId,
    expenseId: cvcExpenseRes.expense.id,
    amountCents: 100000, // R$ 1.000,00 pago
    paidDate: '2027-09-10',
    method: 'transferencia',
    notes: 'Sinal ingressos',
  });

  // Verifica integridade do fechamento financeiro da excursao
  const excDetail = await ctx.excursionService.getExcursionDetail(excId);
  assert.equal(excDetail?.closing.directReceivedCents, 20000);
  assert.equal(excDetail?.closing.directPendingCents, 25000);
  assert.equal(excDetail?.closing.expensesContractedCents, 900000);
  assert.equal(excDetail?.closing.expensesPaidCents, 100000);
  assert.equal(excDetail?.closing.expensesPendingCents, 800000);

  // 11. Historico consolidado Agencia + Excursoes no perfil do fornecedor
  const cvcProfile = await ctx.supplierService.getSupplierProfile(cvc.id);
  assert.ok(cvcProfile);
  assert.equal(cvcProfile.quotes.length, 1);
  assert.equal(cvcProfile.agencySales.length, 2);
  assert.equal(cvcProfile.excursionExpenses.length, 1);
  assert.equal(cvcProfile.totals.totalContractedCents, 400000 + 500000 + 300000); // 1.200.000
  assert.equal(cvcProfile.totals.totalPaidCents, 150000 + 100000); // 250.000
  assert.equal(cvcProfile.totals.totalPendingCents, 950000); // 1.200.000 - 250.000
  assert.equal(cvcProfile.financialHistory.length, 2);
  assert.equal(cvcProfile.supplier.documents.length, 1);

  const busProfile = await ctx.supplierService.getSupplierProfile(busSup.id);
  assert.equal(busProfile?.excursionTransports.length, 1);
  assert.equal(busProfile?.excursionExpenses.length, 1);
  assert.equal(busProfile?.totals.totalContractedCents, 600000);

  // 13. Registros legados sem supplierId preservados e vinculados sem alterar valores/saldos
  const legacyOpRes = await ctx.agencyService.saveOperation({
    clientName: 'Cliente Legado',
    productType: 'hospedagem',
    description: 'Diárias Campos do Jordão',
    destination: 'Campos do Jordão',
    supplierName: 'Hotel Mantiqueira Legado',
    status: 'venda_aprovada',
    isSale: true,
    salePriceCents: 200000,
    supplierCostCents: 150000,
  });
  assert.ok(legacyOpRes.operation);
  assert.equal(legacyOpRes.operation.supplierId, undefined);

  const legacyClusters = await ctx.supplierService.listUnlinkedLegacySuppliers();
  assert.equal(legacyClusters.length, 1);
  assert.equal(legacyClusters[0].name, 'Hotel Mantiqueira Legado');
  assert.equal(legacyClusters[0].agencyOpsCount, 1);

  const newHotelSup = await ctx.supplierService.saveSupplier({
    tradeName: 'Hotel Mantiqueira Resort',
    categories: ['Hotéis e resorts'],
    offeredServices: ['hospedagem'],
  });
  assert.ok(newHotelSup.supplier);
  const linkRes = await ctx.supplierService.linkLegacyRecordsToSupplier(
    newHotelSup.supplier.id,
    'Hotel Mantiqueira Legado'
  );
  assert.equal(linkRes.updatedCount, 1);

  const opAfterLink = await ctx.agencyService.getOperationSummary(
    legacyOpRes.operation.id
  );
  assert.equal(opAfterLink?.operation.supplierId, newHotelSup.supplier.id);
  assert.equal(opAfterLink?.effectiveSaleValueCents, 200000);
  assert.equal(opAfterLink?.supplierContractedCents, 150000);
  assert.equal((await ctx.supplierService.listUnlinkedLegacySuppliers()).length, 0);

  // 14. Inativacao exige motivo, exclui da selecao padrao preservando historico + bloqueia exclusao fisica com vinculos
  const missingReason = await ctx.supplierService.changeSupplierStatus(
    cvc.id,
    'inativo',
    ''
  );
  assert.ok(missingReason.error);

  const inactivated = await ctx.supplierService.changeSupplierStatus(
    cvc.id,
    'inativo',
    'Substituída por acordo direto'
  );
  assert.equal(inactivated.supplier?.status, 'inativo');
  assert.equal(isSupplierSelectableByDefault(inactivated.supplier!), false);

  const onlySelectableList = await ctx.supplierService.listSuppliers({
    onlySelectable: true,
  });
  assert.equal(
    onlySelectableList.some((s) => s.id === cvc.id),
    false
  );

  // Historico continua intacto mesmo inativo
  const inactiveProfile = await ctx.supplierService.getSupplierProfile(cvc.id);
  assert.equal(inactiveProfile?.totals.totalContractedCents, 1200000);

  // Exclusao fisica bloqueada quando ha vinculos; permitida apenas sem vinculos
  const blockedSupplierDelete = await ctx.supplierService.deleteSupplier(cvc.id);
  assert.equal(blockedSupplierDelete.deleted, false);
  assert.ok(blockedSupplierDelete.error);

  const orphanSup = await ctx.supplierService.saveSupplier({
    tradeName: 'Fornecedor Sem Vínculos',
  });
  assert.ok(orphanSup.supplier);
  const allowedDelete = await ctx.supplierService.deleteSupplier(orphanSup.supplier.id);
  assert.equal(allowedDelete.deleted, true);

  // 16. Integracao listKnownSuppliers mesclando base central ativa
  const knownSuppliers = await ctx.agencyService.listKnownSuppliers();
  assert.ok(knownSuppliers.includes('Azul Viagens'));
  assert.ok(knownSuppliers.includes('Viação Oceano Turismo'));

  // 15. Persistencia localStorage apos reload e backup/restore JSON
  const reloadedDb = new LocalStorageDatabase(ctx.backend, 'test_odyssey_db');
  const reloadedSupplierService = new SupplierService(
    createLocalRepositories(reloadedDb)
  );
  assert.equal((await reloadedSupplierService.listSuppliers()).length, 4);
  assert.ok(
    (await reloadedSupplierService.listCategories()).includes('Receptivos Regionais')
  );

  const backupJson = reloadedDb.exportBackupJson();
  const cleanDb = new LocalStorageDatabase(
    createMemoryStorageBackend(),
    'clean_supplier_restore'
  );
  cleanDb.importBackupJson(backupJson);
  const restoredSupplierService = new SupplierService(
    createLocalRepositories(cleanDb)
  );
  const restoredCvcProfile = await restoredSupplierService.getSupplierProfile(cvc.id);
  assert.equal(restoredCvcProfile?.supplier.status, 'inativo');
  assert.equal(restoredCvcProfile?.totals.totalPendingCents, 950000);
});

test('Módulo Pacotes: cadastro, componentes com fornecedores, cálculo por margem/preço, duplicação e conversão para venda na Agência com snapshot imutável', async () => {
  const ctx = createTestContext();

  const supAir = await ctx.supplierService.saveSupplier({
    tradeName: 'Cia Aérea Brasil',
    offeredServices: ['aereo'],
    categories: ['Companhias aéreas'],
  });
  const supHotel = await ctx.supplierService.saveSupplier({
    tradeName: 'Resort Porto Mar',
    offeredServices: ['hospedagem'],
    categories: ['Hotéis e resorts'],
  });
  assert.ok(supAir.supplier && supHotel.supplier);

  // 1. Calculadora pura por margem desejada (20%)
  const calc = computeTravelPackagePricing({
    components: [
      {
        id: 'c1',
        type: 'aereo',
        title: 'Aéreo ida/volta',
        supplierName: 'Cia Aérea Brasil',
        unitCostCents: 100000,
        quantity: 2,
        totalCostCents: 200000,
        notes: '',
      },
      {
        id: 'c2',
        type: 'hospedagem',
        title: '4 diárias Resort',
        supplierName: 'Resort Porto Mar',
        unitCostCents: 185000,
        quantity: 1,
        totalCostCents: 185000,
        notes: '',
      },
    ],
    additionalCostsCents: 10000,
    taxesFeesCents: 5000,
    pricingMode: 'target_margin',
    desiredMarginPercent: 20,
    salePriceCents: 0,
    travelersBaseCount: 2,
  });
  // Custo total = 200.000 + 185.000 + 10.000 + 5.000 = 400.000 (R$ 4.000,00)
  // Com margem de 20% sobre venda: 400.000 / 0.8 = 500.000 (R$ 5.000,00)
  assert.equal(calc.totalCostCents, 400000);
  assert.equal(calc.effectiveSalePriceCents, 500000);
  assert.equal(calc.estimatedProfitCents, 100000);
  assert.equal(calc.marginPercent, 20);
  assert.equal(calc.pricePerTravelerCents, 250000);

  // 2. Salvar pacote no repositório
  const pkgRes = await ctx.packageService.savePackage({
    title: 'Porto de Galinhas All Inclusive',
    subtitle: 'Aéreo + 4 noites pé na areia',
    category: 'resort_hotel',
    destination: 'Porto de Galinhas - PE',
    originCity: 'Presidente Prudente',
    startDate: '2027-07-10',
    endDate: '2027-07-14',
    durationDays: 5,
    nightsCount: 4,
    travelersBaseCount: 2,
    components: [
      {
        id: 'cmp_1',
        type: 'aereo',
        title: 'Aéreo ida/volta',
        supplierId: supAir.supplier.id,
        supplierName: supAir.supplier.tradeName,
        unitCostCents: 100000,
        quantity: 2,
        notes: '',
      },
      {
        id: 'cmp_2',
        type: 'hospedagem',
        title: '4 diárias All Inclusive',
        supplierId: supHotel.supplier.id,
        supplierName: supHotel.supplier.tradeName,
        unitCostCents: 185000,
        quantity: 1,
        notes: '',
      },
    ],
    additionalCostsCents: 10000,
    taxesFeesCents: 5000,
    pricingMode: 'target_margin',
    desiredMarginPercent: 20,
    salePriceCents: 0,
    inclusions: 'Aéreo + Hospedagem All Inclusive',
    status: 'disponivel',
  });
  assert.ok(pkgRes.pkg);
  assert.equal(pkgRes.pkg.salePriceCents, 500000);
  assert.ok(pkgRes.pkg.code.startsWith('PCT-'));

  // 3. Duplicação cria rascunho independente
  const dupRes = await ctx.packageService.duplicatePackage(pkgRes.pkg.id);
  assert.ok(dupRes.pkg);
  assert.equal(dupRes.pkg.status, 'em_elaboracao');
  assert.notEqual(dupRes.pkg.id, pkgRes.pkg.id);
  assert.notEqual(dupRes.pkg.code, pkgRes.pkg.code);

  // 4. Vender pacote na Agência (com entrada de R$ 1.500,00)
  const sellRes = await ctx.packageService.sellPackageToAgency({
    packageId: pkgRes.pkg.id,
    clientName: 'Juliana Mendes',
    clientPhone: '18999887766',
    salePriceCents: 520000, // negociado com cliente
    supplierCostCents: 400000,
    supplierId: supHotel.supplier.id,
    supplierName: supHotel.supplier.tradeName,
    supplierDueDate: '2027-06-20',
    status: 'confirmada',
    initialPaymentAmountCents: 150000,
    initialPaymentDate: '2027-05-10',
    initialPaymentMethod: 'pix',
  });
  assert.ok(sellRes.operation);
  assert.equal(sellRes.operation.isSale, true);
  assert.equal(sellRes.operation.packageId, pkgRes.pkg.id);
  assert.equal(sellRes.operation.packageCode, pkgRes.pkg.code);
  assert.equal(sellRes.operation.appliedPackageSnapshot?.salePriceCents, 500000);

  // 5. Alterar pacote mestre NÃO pode alterar a venda já realizada nem o snapshot
  const updatedMaster = await ctx.packageService.savePackage({
    id: pkgRes.pkg.id,
    title: 'Porto de Galinhas All Inclusive — Reajustado',
    category: 'resort_hotel',
    destination: 'Porto de Galinhas - PE',
    durationDays: 5,
    nightsCount: 4,
    travelersBaseCount: 2,
    components: [
      {
        id: 'cmp_1',
        type: 'aereo',
        title: 'Aéreo ida/volta',
        supplierId: supAir.supplier.id,
        supplierName: supAir.supplier.tradeName,
        unitCostCents: 150000,
        quantity: 2,
        notes: '',
      },
    ],
    pricingMode: 'target_price',
    salePriceCents: 650000,
    status: 'disponivel',
  });
  assert.equal(updatedMaster.pkg?.salePriceCents, 650000);

  const opSummary = await ctx.agencyService.getOperationSummary(sellRes.operation.id);
  assert.equal(opSummary?.effectiveSaleValueCents, 520000);
  assert.equal(opSummary?.effectiveCostValueCents, 400000);
  assert.equal(opSummary?.clientNetReceivedCents, 150000);
  assert.equal(opSummary?.clientPendingBalanceCents, 370000);
  assert.equal(opSummary?.operation.appliedPackageSnapshot?.salePriceCents, 500000);

  // Edição inline da operação na Agência também preserva packageId e snapshot
  await ctx.agencyService.saveOperation({
    id: sellRes.operation.id,
    clientName: 'Juliana Mendes',
    productType: 'pacote',
    description: sellRes.operation.description,
    destination: sellRes.operation.destination,
    status: 'confirmada',
    isSale: true,
    salePriceCents: 520000,
    supplierCostCents: 400000,
    notes: 'Editado após venda',
  });
  const opAfterEdit = await ctx.agencyService.getOperationSummary(sellRes.operation.id);
  assert.equal(opAfterEdit?.operation.packageId, pkgRes.pkg.id);
  assert.equal(opAfterEdit?.operation.appliedPackageSnapshot?.packageTitle, 'Porto de Galinhas All Inclusive');

  // 6. Exclusão física bloqueada quando há venda vinculada; arquivamento impede novas vendas
  const delBlocked = await ctx.packageService.deletePackage(pkgRes.pkg.id);
  assert.equal(delBlocked.deleted, false);

  await ctx.packageService.changePackageStatus(pkgRes.pkg.id, 'arquivado');
  const sellArchived = await ctx.packageService.sellPackageToAgency({
    packageId: pkgRes.pkg.id,
    clientName: 'Outro Cliente',
    salePriceCents: 500000,
    supplierCostCents: 400000,
  });
  assert.ok(sellArchived.errors?.general);
});

test('Financeiro Central Consolidado: Agência + Pacotes + Excursões + Caravanas + Manual sem duplicidade, baixas sincronizadas e backup/restore', async () => {
  const ctx = createTestContext();

  // 1. AGÊNCIA: 1 cotação (NÃO entra no financeiro), 1 venda avulsa e 1 venda de pacote
  const quoteRes = await ctx.agencyService.saveOperation({
    clientName: 'Lead em Cotação',
    productType: 'aereo',
    description: 'Cotação Europa',
    destination: 'Lisboa',
    status: 'em_cotacao',
    isSale: false,
    salePriceCents: 999900,
    supplierCostCents: 800000,
  });
  assert.ok(quoteRes.operation);

  const agSaleRes = await ctx.agencyService.saveOperation({
    clientName: 'Carlos Alberto',
    productType: 'aereo',
    description: 'Aéreo Maceió',
    destination: 'Maceió',
    travelStartDate: '2027-05-20',
    supplierName: 'Operadora Sol',
    supplierDueDate: '2027-05-15',
    status: 'confirmada',
    isSale: true,
    salePriceCents: 400000,
    supplierCostCents: 300000,
  });
  assert.ok(agSaleRes.operation);
  await ctx.agencyService.addClientPaymentOrRefund({
    operationId: agSaleRes.operation.id,
    type: 'pagamento',
    amountCents: 150000,
    date: '2027-05-02',
    method: 'pix',
    notes: 'Entrada',
  });
  await ctx.agencyService.addSupplierPayment({
    operationId: agSaleRes.operation.id,
    amountCents: 100000,
    paidDate: '2027-05-03',
    method: 'transferencia',
    notes: 'Sinal fornecedor',
  });

  // Pacote vendido via Agência (deve contar 1 única vez pela Agência)
  const pkg = await ctx.packageService.savePackage({
    title: 'Pacote Gramado',
    category: 'rodoviario',
    destination: 'Gramado - RS',
    travelersBaseCount: 2,
    components: [
      {
        id: 'pc1',
        type: 'hospedagem',
        title: 'Hotel Serra',
        supplierName: 'Rede Serra',
        unitCostCents: 380000,
        quantity: 1,
        notes: '',
      },
    ],
    pricingMode: 'target_price',
    salePriceCents: 500000,
    status: 'disponivel',
  });
  assert.ok(pkg.pkg);
  const pkgSale = await ctx.packageService.sellPackageToAgency({
    packageId: pkg.pkg.id,
    clientName: 'Fernanda Costa',
    travelStartDate: '2027-05-22',
    salePriceCents: 500000,
    supplierCostCents: 380000,
    supplierDueDate: '2027-05-18',
    status: 'confirmada',
    initialPaymentAmountCents: 500000,
    initialPaymentDate: '2027-05-04',
    initialPaymentMethod: 'cartao_credito',
  });
  assert.ok(pkgSale.operation);

  // 2. EXCURSÕES: 1 excursão com passageiro direto, 1 repasse Caravanas e 1 despesa de fornecedor
  const draft = createEmptyExcursionDraft();
  draft.name = 'Excursão Aparecida';
  draft.departureDate = '2027-05-25';
  draft.returnDate = '2027-05-25';
  draft.modality = 'bate_e_volta';
  draft.primaryDestination = createManualDestination('Aparecida', 'SP');
  draft.pricingConfig.currentSalePriceCents = 20000;
  draft.caravanasRegistered = true;
  const excSaved = await ctx.excursionService.saveExcursion(draft);
  assert.ok(excSaved.excursion);

  const pax = await ctx.managementService.saveDirectPassenger({
    excursionId: excSaved.excursion.id,
    fullName: 'Marcos Silva',
    cpf: '',
    whatsapp: '18999112233',
    seatNumber: '10',
    chargedValueCents: 20000,
    hasLapChild: false,
    lapChildName: '',
    lapChildNotes: '',
    blockStatus: 'ativo',
    notes: '',
    initialPayment: {
      amountCents: 5000,
      date: '2027-05-05',
      method: 'pix',
      notes: 'Sinal',
    },
  });
  assert.ok(pax.passenger);

  await ctx.managementService.saveCaravanasTransfer({
    excursionId: excSaved.excursion.id,
    description: 'Repasse Caravanas Lote 1',
    netAmountCents: 180000,
    receivedDate: '2027-05-06',
    notes: '',
  });

  const excExp = await ctx.managementService.saveSupplierExpense({
    excursionId: excSaved.excursion.id,
    supplierName: 'Viação Paulista',
    description: 'Fretamento ônibus',
    category: 'Transporte / Ônibus',
    contractedAmountCents: 120000,
    contractedDate: '2027-05-01',
    dueDate: '2027-05-20',
    notes: '',
  });
  assert.ok(excExp.expense);
  await ctx.managementService.addSupplierPayment({
    excursionId: excSaved.excursion.id,
    expenseId: excExp.expense.id,
    amountCents: 40000,
    paidDate: '2027-05-06',
    method: 'pix',
    notes: 'Sinal fretamento',
  });

  // 3. MANUAL / ADMIN: 1 despesa administrativa (R$ 300,00 com R$ 100,00 pagos) e 1 receita avulsa (R$ 150,00 pendente)
  const manExp = await ctx.financeService.saveManualEntry({
    type: 'despesa',
    category: 'Despesas administrativas',
    description: 'Energia e Internet Escritório',
    counterpartyName: 'Concessionária Energia',
    amountCents: 30000,
    issueDate: '2027-05-01',
    dueDate: '2027-05-12',
    initialSettledCents: 10000,
    initialSettledDate: '2027-05-07',
    initialSettledMethod: 'boleto',
  });
  assert.ok(manExp.entry);

  const manRev = await ctx.financeService.saveManualEntry({
    type: 'receita',
    category: 'Serviços de consultoria',
    description: 'Consultoria de visto',
    counterpartyName: 'Roberto Lima',
    amountCents: 15000,
    issueDate: '2027-05-08',
    dueDate: '2027-05-19',
  });
  assert.ok(manRev.entry);

  // 4. CONFERÊNCIA CONSOLIDADA
  const report = await ctx.financeService.getConsolidatedReport();
  // Receitas recebidas: 150000 + 500000 + 5000 + 180000 = 835000
  assert.equal(report.kpis.totalReceivedCents, 835000);
  // Despesas pagas: 100000 + 40000 + 10000 = 150000
  assert.equal(report.kpis.totalPaidCents, 150000);
  // Caixa: 835000 - 150000 = 685000
  assert.equal(report.kpis.cashBalanceCents, 685000);
  // A receber: (400000-150000=250000) + (20000-5000=15000) + 15000 = 280000
  assert.equal(report.kpis.totalReceivableCents, 280000);
  // A pagar: (300000-100000=200000) + 380000 + (120000-40000=80000) + (30000-10000=20000) = 680000
  assert.equal(report.kpis.totalPayableCents, 680000);
  // Resultado estimado: Agência (100000+120000=220000) + Excursões (200000-120000=80000) + Manual (15000-30000=-15000) = 285000
  assert.equal(report.kpis.estimatedResultCents, 285000);
  assert.equal(report.kpis.packageSalesCount, 1);
  assert.equal(report.kpis.packageSalesSoldCents, 500000);

  // Cotação NÃO entrou em nenhum item
  assert.equal(
    report.revenues.some((r) => r.description.includes('Europa')),
    false
  );
  assert.equal(
    report.receivables.some((r) => r.title.includes('Europa')),
    false
  );

  // 5. Baixa integrada direto pelo Financeiro sincroniza com o módulo de origem sem duplicar
  const excRec = report.receivables.find((r) => r.origin === 'excursoes');
  assert.ok(excRec);
  const settlePaxRes = await ctx.financeService.settleReceivable({
    item: excRec,
    amountCents: 15000,
    date: '2027-05-09',
    method: 'pix',
    notes: 'Quitação pelo Financeiro',
  });
  assert.equal(settlePaxRes.ok, true);

  const excDetailAfter = await ctx.excursionService.getExcursionDetail(
    excSaved.excursion.id
  );
  assert.ok(excDetailAfter);
  assert.equal(excDetailAfter.closing.directPendingCents, 0);
  assert.equal(excDetailAfter.closing.directReceivedCents, 20000);
  assert.equal(excDetailAfter.closing.paidCompleteCount, 1);

  const agPayable = report.payables.find((p) => p.sourceRef.recordId === agSaleRes.operation!.id);
  assert.ok(agPayable);
  const settleSupRes = await ctx.financeService.settlePayable({
    item: agPayable,
    amountCents: 200000,
    date: '2027-05-10',
    method: 'transferencia',
    notes: 'Quitação fornecedor',
  });
  assert.equal(settleSupRes.ok, true);

  const agOpAfter = await ctx.agencyService.getOperationSummary(agSaleRes.operation.id);
  assert.equal(agOpAfter?.supplierPendingBalanceCents, 0);
  assert.equal(agOpAfter?.supplierPaymentStatus, 'pago');

  // 6. Filtros por origem e periodo
  const onlyExcursions = await ctx.financeService.getConsolidatedReport({
    origin: 'excursoes',
  });
  assert.equal(onlyExcursions.kpis.totalReceivedCents, 200000);
  assert.equal(onlyExcursions.kpis.totalPaidCents, 40000);

  // 7. Backup e Restore preservam Pacotes e Financeiro Manual integralmente
  const exportedJson = ctx.db.exportBackupJson();
  const restoredDb = new LocalStorageDatabase(
    createMemoryStorageBackend(),
    'restored_full_db'
  );
  restoredDb.importBackupJson(exportedJson);
  const restoredFinance = new FinanceService(createLocalRepositories(restoredDb));
  const restoredReport = await restoredFinance.getConsolidatedReport();
  assert.equal(restoredReport.kpis.totalReceivedCents, 850000); // 835000 + 15000 baixado
  assert.equal(restoredReport.kpis.totalPaidCents, 350000); // 150000 + 200000 baixado
  assert.equal(restoredReport.kpis.totalReceivableCents, 265000);
  assert.equal(restoredReport.kpis.totalPayableCents, 480000);
});

test('Exclusao de cliente no CRM: verificacao de impacto, preservacao financeira vs remocao completa do historico de pagamentos', async () => {
  const ctx = createTestContext();

  // Cliente A: será removido do CRM preservando o histórico financeiro
  const cliARes = await ctx.agencyService.saveCrmClient({
    fullName: 'Helena Souza',
    whatsapp: '18991001122',
    origin: 'whatsapp',
  });
  assert.ok(cliARes.client);
  const cliAId = cliARes.client.id;

  const inqA = await ctx.agencyService.saveInquiry({
    clientId: cliAId,
    clientName: 'Helena Souza',
    clientPhone: '18991001122',
    productType: 'hospedagem',
    destination: 'Campos do Jordão',
  });
  assert.ok(inqA.inquiry);

  const qtA = await ctx.agencyService.saveQuote({
    inquiryId: inqA.inquiry.id,
    clientId: cliAId,
    clientName: 'Helena Souza',
    clientPhone: '18991001122',
    productType: 'hospedagem',
    destination: 'Campos do Jordão',
    estimatedCostCents: 120000,
    proposedPriceCents: 160000,
  });
  assert.ok(qtA.quote);

  const opARes = await ctx.agencyService.saveOperation({
    clientId: cliAId,
    clientName: 'Helena Souza',
    clientPhone: '18991001122',
    productType: 'hospedagem',
    description: 'Diárias Pousada Campos',
    destination: 'Campos do Jordão',
    travelStartDate: '2027-07-10',
    supplierName: 'Pousada Serra',
    status: 'confirmada',
    isSale: true,
    salePriceCents: 160000,
    supplierCostCents: 120000,
  });
  assert.ok(opARes.operation);

  await ctx.agencyService.addClientPaymentOrRefund({
    operationId: opARes.operation.id,
    type: 'pagamento',
    amountCents: 80000,
    date: '2027-06-01',
    method: 'pix',
    notes: 'Entrada Helena',
  });

  // Cliente B: será removido com exclusão completa do histórico e pagamentos
  const cliBRes = await ctx.agencyService.saveCrmClient({
    fullName: 'Eduardo Teste',
    whatsapp: '18992003344',
    origin: 'instagram',
  });
  assert.ok(cliBRes.client);
  const cliBId = cliBRes.client.id;

  const opBRes = await ctx.agencyService.saveOperation({
    clientId: cliBId,
    clientName: 'Eduardo Teste',
    clientPhone: '18992003344',
    productType: 'aereo',
    description: 'Passagem Teste',
    destination: 'Salvador',
    travelStartDate: '2027-07-15',
    supplierName: 'Companhia Aérea',
    status: 'confirmada',
    isSale: true,
    salePriceCents: 200000,
    supplierCostCents: 150000,
  });
  assert.ok(opBRes.operation);

  await ctx.agencyService.addClientPaymentOrRefund({
    operationId: opBRes.operation.id,
    type: 'pagamento',
    amountCents: 200000,
    date: '2027-06-02',
    method: 'cartao_credito',
    notes: 'Pagamento Eduardo',
  });
  await ctx.agencyService.addSupplierPayment({
    operationId: opBRes.operation.id,
    amountCents: 150000,
    paidDate: '2027-06-03',
    method: 'transferencia',
    notes: 'Repasse fornecedor Eduardo',
  });

  // Inspeção de impacto do Cliente A
  const impactA = await ctx.agencyService.inspectClientDeletionImpact(cliAId);
  assert.ok(impactA.impact);
  assert.equal(impactA.impact.inquiriesCount, 1);
  assert.equal(impactA.impact.quotesCount, 1);
  assert.equal(impactA.impact.operationsCount, 1);
  assert.equal(impactA.impact.clientPaymentsCount, 1);
  assert.equal(impactA.impact.clientNetReceivedCents, 80000);
  assert.equal(impactA.impact.hasFinancialHistory, true);

  // 1. Excluir Cliente A preservando histórico financeiro
  const delA = await ctx.agencyService.deleteClient(cliAId, {
    removeAgencyHistory: false,
  });
  assert.equal(delA.deleted, true);
  assert.equal(delA.mode, 'cadastro_apenas');

  // Cliente A sumiu do CRM, mas sua operação e pagamento permanecem íntegros
  assert.equal(await ctx.repos.clients.getById(cliAId), null);
  const opAAfter = await ctx.agencyService.getOperationSummary(opARes.operation.id);
  assert.ok(opAAfter);
  assert.equal(opAAfter.operation.clientId, undefined);
  assert.equal(opAAfter.operation.clientName, 'Helena Souza');
  assert.equal(opAAfter.clientNetReceivedCents, 80000);

  // 2. Excluir Cliente B apagando todo o histórico e pagamentos da Agência
  const delB = await ctx.agencyService.deleteClient(cliBId, {
    removeAgencyHistory: true,
  });
  assert.equal(delB.deleted, true);
  assert.equal(delB.mode, 'completo');
  assert.equal(delB.removedOperationsCount, 1);
  assert.equal(delB.removedClientPaymentsCount, 1);
  assert.equal(delB.removedSupplierPaymentsCount, 1);

  assert.equal(await ctx.repos.clients.getById(cliBId), null);
  assert.equal(await ctx.agencyService.getOperationSummary(opBRes.operation.id), null);

  // Financeiro consolidado reflete apenas Helena (R$ 800 recebidos, R$ 800 a receber, R$ 1.200 a pagar)
  const financeReport = await ctx.financeService.getConsolidatedReport();
  assert.equal(financeReport.kpis.totalReceivedCents, 80000);
  assert.equal(financeReport.kpis.totalPaidCents, 0);
  assert.equal(financeReport.kpis.totalReceivableCents, 80000);
  assert.equal(financeReport.kpis.totalPayableCents, 120000);
});

test('Exclusao de passageiro/pagamentos na Excursao zera receitas no Financeiro e Receitas permite adicionar e excluir lancamentos', async () => {
  const ctx = createTestContext();

  // 1. Criar excursão e dois passageiros diretos com pagamentos
  const draft = createEmptyExcursionDraft();
  draft.name = 'Excursão Holambra';
  draft.departureDate = '2027-08-10';
  draft.returnDate = '2027-08-10';
  draft.modality = 'bate_e_volta';
  draft.primaryDestination = createManualDestination('Holambra', 'SP');
  draft.pricingConfig.currentSalePriceCents = 25000;
  draft.caravanasRegistered = true;
  const excRes = await ctx.excursionService.saveExcursion(draft);
  assert.ok(excRes.excursion);
  const excId = excRes.excursion.id;

  const pax1 = await ctx.managementService.saveDirectPassenger({
    excursionId: excId,
    fullName: 'Lucas Excluído Lógico',
    cpf: '',
    whatsapp: '18991110001',
    seatNumber: '1',
    chargedValueCents: 25000,
    hasLapChild: false,
    lapChildName: '',
    lapChildNotes: '',
    blockStatus: 'ativo',
    notes: '',
    initialPayment: {
      amountCents: 10000,
      date: '2027-07-01',
      method: 'pix',
      notes: 'Sinal Lucas',
    },
  });
  assert.ok(pax1.passenger);

  const pax2 = await ctx.managementService.saveDirectPassenger({
    excursionId: excId,
    fullName: 'Marina Apagar Tudo',
    cpf: '',
    whatsapp: '18991110002',
    seatNumber: '2',
    chargedValueCents: 25000,
    hasLapChild: false,
    lapChildName: '',
    lapChildNotes: '',
    blockStatus: 'ativo',
    notes: '',
    initialPayment: {
      amountCents: 25000,
      date: '2027-07-02',
      method: 'pix',
      notes: 'Total Marina',
    },
  });
  assert.ok(pax2.passenger);

  let rep = await ctx.financeService.getConsolidatedReport();
  assert.equal(rep.revenues.length, 2);
  assert.equal(rep.kpis.totalReceivedCents, 35000);

  // Exclusão lógica do pax1 deve retirar sua receita do Financeiro -> Receitas
  const del1 = await ctx.managementService.deleteDirectPassenger(pax1.passenger.id, {
    confirmWithPayments: true,
    reason: 'Desistência',
  });
  assert.equal(del1.deleted, true);
  assert.equal(del1.mode, 'logica');

  rep = await ctx.financeService.getConsolidatedReport();
  assert.equal(rep.revenues.length, 1);
  assert.equal(rep.kpis.totalReceivedCents, 25000);

  // Exclusão permanente do pax2 com removePayments apaga passageiro e pagamentos
  const del2 = await ctx.managementService.deleteDirectPassenger(pax2.passenger.id, {
    removePayments: true,
  });
  assert.equal(del2.deleted, true);
  assert.equal(del2.mode, 'permanente');
  assert.equal(del2.deletedPaymentsCount, 1);
  assert.equal(
    (await ctx.repos.directPassengers.getPaymentsByPassengerId(pax2.passenger.id)).length,
    0
  );

  rep = await ctx.financeService.getConsolidatedReport();
  assert.equal(rep.revenues.length, 0);
  assert.equal(rep.kpis.totalReceivedCents, 0);

  // 2. Adicionar receita manual e excluir diretamente pelas Receitas do Financeiro (também testar Caravanas e passageiro ativo)
  const pax3 = await ctx.managementService.saveDirectPassenger({
    excursionId: excId,
    fullName: 'Renato Ativo',
    cpf: '',
    whatsapp: '18991110003',
    seatNumber: '3',
    chargedValueCents: 25000,
    hasLapChild: false,
    lapChildName: '',
    lapChildNotes: '',
    blockStatus: 'ativo',
    notes: '',
    initialPayment: {
      amountCents: 15000,
      date: '2027-07-05',
      method: 'pix',
      notes: 'Entrada Renato',
    },
  });
  assert.ok(pax3.passenger);

  await ctx.managementService.saveCaravanasTransfer({
    excursionId: excId,
    description: 'Repasse Lote Teste',
    netAmountCents: 50000,
    receivedDate: '2027-07-06',
    notes: '',
  });

  const manRev = await ctx.financeService.saveManualEntry({
    type: 'receita',
    category: 'Outras receitas',
    description: 'Comissão extra recebida',
    counterpartyName: 'Parceiro X',
    amountCents: 12000,
    issueDate: '2027-07-07',
    dueDate: '2027-07-07',
    initialSettledCents: 12000,
    initialSettledDate: '2027-07-07',
    initialSettledMethod: 'pix',
  });
  assert.ok(manRev.entry);

  rep = await ctx.financeService.getConsolidatedReport();
  assert.equal(rep.revenues.length, 3);
  assert.equal(rep.kpis.totalReceivedCents, 77000); // 15000 + 50000 + 12000

  // Excluir cada receita individualmente pela tela de Receitas
  const revPax3 = rep.revenues.find((r) => r.id.startsWith('exc_dpp_'));
  const revCar = rep.revenues.find((r) => r.id.startsWith('exc_car_'));
  const revMan = rep.revenues.find((r) => r.id.startsWith('man_rev_'));
  assert.ok(revPax3 && revCar && revMan);

  assert.equal((await ctx.financeService.deleteRevenueItem(revPax3)).deleted, true);
  assert.equal((await ctx.financeService.deleteRevenueItem(revCar)).deleted, true);
  assert.equal((await ctx.financeService.deleteRevenueItem(revMan)).deleted, true);

  rep = await ctx.financeService.getConsolidatedReport();
  assert.equal(rep.revenues.length, 0);
  assert.equal(rep.kpis.totalReceivedCents, 0);

  // Saldo pendente de Renato na excursão volta para R$ 250,00
  const excDetail = await ctx.excursionService.getExcursionDetail(excId);
  assert.equal(excDetail?.closing.directPendingCents, 25000);
});

test('Exclusao definitiva forcada de excursao com passageiros, repasses e despesas limpa todos os vinculos e o Financeiro', async () => {
  const ctx = createTestContext();

  const draft = createEmptyExcursionDraft();
  draft.name = 'Excursão Campos do Jordão';
  draft.departureDate = '2027-09-15';
  draft.returnDate = '2027-09-17';
  draft.modality = 'pernoite';
  draft.primaryDestination = createManualDestination('Campos do Jordão', 'SP');
  draft.pricingConfig.currentSalePriceCents = 45000;
  draft.caravanasRegistered = true;
  const excRes = await ctx.excursionService.saveExcursion(draft);
  assert.ok(excRes.excursion);
  const excId = excRes.excursion.id;

  // Passageiro direto com sinal
  const paxRes = await ctx.managementService.saveDirectPassenger({
    excursionId: excId,
    fullName: 'Carlos Eduardo',
    cpf: '',
    whatsapp: '18992223344',
    seatNumber: '5',
    chargedValueCents: 45000,
    hasLapChild: false,
    lapChildName: '',
    lapChildNotes: '',
    blockStatus: 'ativo',
    notes: '',
    initialPayment: {
      amountCents: 15000,
      date: '2027-08-01',
      method: 'pix',
      notes: 'Sinal Carlos',
    },
  });
  assert.ok(paxRes.passenger);

  // Repasse Caravanas
  await ctx.managementService.saveCaravanasTransfer({
    excursionId: excId,
    description: 'Repasse Caravanas Lote 1',
    netAmountCents: 80000,
    receivedDate: '2027-08-05',
    notes: '',
  });

  // Despesa de fornecedor com pagamento parcial
  const expRes = await ctx.managementService.saveSupplierExpense({
    excursionId: excId,
    supplierName: 'Pousada Serra Azul',
    description: 'Bloqueio de quartos',
    category: 'Hospedagem',
    contractedAmountCents: 200000,
    contractedDate: '2027-08-02',
    dueDate: '2027-09-10',
    notes: '',
  });
  assert.ok(expRes.expense);

  await ctx.managementService.addSupplierPayment({
    excursionId: excId,
    expenseId: expRes.expense.id,
    amountCents: 50000,
    paidDate: '2027-08-06',
    method: 'transferencia',
    notes: 'Entrada pousada',
  });

  // 1. Sem force: true, continua exigindo confirmação por integridade e informa contagens
  const blocked = await ctx.excursionService.deleteExcursion(excId);
  assert.equal(blocked.deleted, false);
  assert.equal(blocked.requiresForceConfirmation, true);
  assert.equal(blocked.counts?.directPassengersCount, 1);
  assert.equal(blocked.counts?.directPaymentsCount, 1);
  assert.equal(blocked.counts?.transfersCount, 1);
  assert.equal(blocked.counts?.expensesCount, 1);

  // 2. Financeiro antes da exclusão reflete os lançamentos
  let report = await ctx.financeService.getConsolidatedReport();
  assert.equal(report.revenues.length, 2);
  assert.equal(report.expenses.length, 1);
  assert.equal(report.kpis.totalReceivedCents, 95000); // 15000 + 80000
  assert.equal(report.kpis.totalPaidCents, 50000);

  // 3. Com force: true, exclui excursão e limpa todas as coleções vinculadas + Financeiro
  const forced = await ctx.excursionService.deleteExcursion(excId, { force: true });
  assert.equal(forced.deleted, true);

  assert.equal(await ctx.repos.excursions.getById(excId), null);
  assert.equal((await ctx.repos.directPassengers.getByExcursionId(excId)).length, 0);
  assert.equal((await ctx.repos.directPassengers.getPaymentsByExcursionId(excId)).length, 0);
  assert.equal((await ctx.repos.caravanasTransfers.getByExcursionId(excId)).length, 0);
  assert.equal((await ctx.repos.supplierExpenses.getExpensesByExcursionId(excId)).length, 0);
  assert.equal((await ctx.repos.supplierExpenses.getPaymentsByExcursionId(excId)).length, 0);
  assert.equal(ctx.db.inspectHealth().healthy, true);

  report = await ctx.financeService.getConsolidatedReport();
  assert.equal(report.revenues.length, 0);
  assert.equal(report.expenses.length, 0);
  assert.equal(report.kpis.totalReceivedCents, 0);
  assert.equal(report.kpis.totalPaidCents, 0);
  assert.equal(report.kpis.totalReceivableCents, 0);
  assert.equal(report.kpis.totalPayableCents, 0);
});

test('Estrategia de persistencia local e portabilidade: snapshot integral dos 5 modulos, health counts e protecao contra cota excedida', async () => {
  const ctx = createTestContext();
  const storageService = new StorageService(ctx.db);

  // 1. Popular os 5 módulos (Fornecedores, Clientes/Agência, Pacotes, Excursões, Financeiro)
  const supRes = await ctx.supplierService.saveSupplier({
    tradeName: 'Operadora Atlântico',
    categories: ['operadora', 'aereo'],
    status: 'ativo',
    notes: '',
  });
  assert.ok(supRes.supplier);

  const cliRes = await ctx.clientService.saveClient({
    fullName: 'Beatriz Nogueira',
    cpf: '',
    birthDate: '',
    phone: '18997776655',
    whatsapp: '18997776655',
    email: 'beatriz@odyssey.test',
    city: 'Presidente Prudente',
    state: 'SP',
    notes: '',
  });
  assert.ok(cliRes.client);

  const inqRes = await ctx.agencyService.saveInquiry({
    clientId: cliRes.client.id,
    clientName: cliRes.client.fullName,
    clientPhone: cliRes.client.whatsapp,
    productType: 'pacote',
    destination: 'Maceió - AL',
    travelersCount: 2,
    stage: 'cotacao_enviada',
    description: '',
  });
  assert.ok(inqRes.inquiry);

  const pkgRes = await ctx.packageService.savePackage({
    title: 'Maceió Verão',
    category: 'resort_hotel',
    destination: 'Maceió - AL',
    durationDays: 5,
    nightsCount: 4,
    travelersBaseCount: 2,
    components: [
      {
        id: 'cmp_m1',
        type: 'hospedagem',
        title: 'Pacote Operadora',
        supplierId: supRes.supplier.id,
        supplierName: supRes.supplier.tradeName,
        unitCostCents: 300000,
        quantity: 1,
        notes: '',
      },
    ],
    additionalCostsCents: 0,
    taxesFeesCents: 0,
    pricingMode: 'target_price',
    desiredMarginPercent: 0,
    salePriceCents: 360000,
    status: 'disponivel',
  });
  assert.ok(pkgRes.pkg);

  const sellRes = await ctx.packageService.sellPackageToAgency({
    packageId: pkgRes.pkg.id,
    clientId: cliRes.client.id,
    clientName: cliRes.client.fullName,
    clientPhone: cliRes.client.whatsapp,
    clientCpf: '',
    travelersCount: 2,
    salePriceCents: 360000,
    supplierCostCents: 300000,
    supplierId: supRes.supplier.id,
    supplierName: supRes.supplier.tradeName,
    status: 'venda_aprovada',
    initialPaymentAmountCents: 120000,
    initialPaymentDate: '2027-06-01',
    initialPaymentMethod: 'pix',
  });
  assert.ok(sellRes.operation);

  const excDraft = createEmptyExcursionDraft();
  excDraft.name = 'Excursão Aparecida';
  excDraft.departureDate = '2027-10-12';
  excDraft.returnDate = '2027-10-12';
  excDraft.modality = 'bate_e_volta';
  excDraft.primaryDestination = createManualDestination('Aparecida', 'SP');
  excDraft.pricingConfig.currentSalePriceCents = 22000;
  const excRes = await ctx.excursionService.saveExcursion(excDraft);
  assert.ok(excRes.excursion);

  await ctx.managementService.saveDirectPassenger({
    excursionId: excRes.excursion.id,
    fullName: 'João Marcos',
    cpf: '',
    whatsapp: '18998887766',
    seatNumber: '1',
    chargedValueCents: 22000,
    hasLapChild: false,
    lapChildName: '',
    lapChildNotes: '',
    blockStatus: 'ativo',
    notes: '',
    initialPayment: {
      amountCents: 10000,
      date: '2027-09-01',
      method: 'pix',
      notes: '',
    },
  });

  await ctx.financeService.saveManualEntry({
    type: 'despesa',
    category: 'Aluguel / Estrutura',
    description: 'Internet Escritório',
    counterpartyName: 'Operadora Fibra',
    amountCents: 18000,
    issueDate: '2027-06-05',
    dueDate: '2027-06-10',
    initialSettledCents: 18000,
    initialSettledDate: '2027-06-05',
    initialSettledMethod: 'pix',
  });

  // 2. Verificar contadores de saúde de todos os módulos
  const health = storageService.inspectHealth();
  assert.equal(health.healthy, true);
  assert.equal(health.counts?.excursions, 1);
  assert.equal(health.counts?.clients, 1);
  assert.equal(health.counts?.suppliers, 1);
  assert.equal(health.counts?.agencyInquiries, 1);
  assert.equal(health.counts?.agencyOperations, 1);
  assert.equal(health.counts?.travelPackages, 1);
  assert.equal(health.counts?.manualFinanceEntries, 1);

  const originalReport = await ctx.financeService.getConsolidatedReport();

  // 3. Exportar JSON e restaurar em outra instância limpa (simulando portabilidade / futura migração)
  const backupJson = storageService.exportBackupJson();
  const targetBackend = createMemoryStorageBackend();
  const targetDb = new LocalStorageDatabase(targetBackend, 'test_odyssey_migrated');
  const targetRepos = createLocalRepositories(targetDb);
  const targetStorage = new StorageService(targetDb);
  const targetFinance = new FinanceService(targetRepos);

  const restored = targetStorage.importBackupJson(backupJson);
  assert.equal(restored.excursions.length, 1);
  assert.equal((restored.suppliers ?? []).length, 1);
  assert.equal((restored.travelPackages ?? []).length, 1);
  assert.equal((restored.agencyOperations ?? []).length, 1);
  assert.equal((restored.manualFinanceEntries ?? []).length, 1);

  const restoredReport = await targetFinance.getConsolidatedReport();
  assert.equal(restoredReport.kpis.totalReceivedCents, originalReport.kpis.totalReceivedCents);
  assert.equal(restoredReport.kpis.totalPaidCents, originalReport.kpis.totalPaidCents);
  assert.equal(restoredReport.kpis.totalReceivableCents, originalReport.kpis.totalReceivableCents);
  assert.equal(restoredReport.kpis.totalPayableCents, originalReport.kpis.totalPayableCents);

  // 4. QuotaExceededError nao sobrescreve dados existentes
  const snapshotBeforeQuota = targetDb.read();
  const quotaDb = new LocalStorageDatabase(
    {
      getItem: (k) => targetBackend.getItem(k),
      setItem: () => {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      },
      removeItem: (k) => targetBackend.removeItem(k),
    },
    'test_odyssey_migrated'
  );
  assert.throws(() => quotaDb.write(snapshotBeforeQuota), /Limite de armazenamento local/i);
  assert.equal(targetDb.inspectHealth().healthy, true);
  assert.equal(targetDb.read().excursions.length, 1);
});

test('Produtividade: duplicacao de excursao, exportacao CSV (Excel BR) e link WhatsApp seguro', async () => {
  const ctx = createTestContext();

  // 1. Criar excursão completa com embarque, custo incorrido e passageiro direto
  const draft = createEmptyExcursionDraft();
  draft.name = 'Olímpia Thermas';
  draft.departureDate = '2027-11-10';
  draft.returnDate = '2027-11-12';
  draft.modality = 'pernoite';
  draft.primaryDestination = createManualDestination('Olímpia', 'SP');
  draft.caravanasRegistered = true;
  draft.caravanasUrl = 'https://caravanas.app/olimpia';
  draft.boardingPoints = [
    {
      id: 'bp_1',
      name: 'Terminal Rodoviário',
      address: 'Centro',
      city: 'Presidente Prudente',
      reference: '',
      boardingTime: '06:00',
      order: 1,
      notes: '',
    },
  ];
  draft.transport.blockedSeats = ['10', '11'];
  draft.pricingConfig.currentSalePriceCents = 59000;
  const excRes = await ctx.excursionService.saveExcursion(draft);
  assert.ok(excRes.excursion);

  await ctx.excursionService.saveCostItem({
    excursionId: excRes.excursion.id,
    category: 'transporte',
    subcategory: 'Fretamento',
    description: 'Fretamento executivo',
    quantity: 1,
    unitValueCents: 650000,
    unitType: 'fixo',
    status: 'incorrido',
    notes: '',
  });

  await ctx.managementService.saveDirectPassenger({
    excursionId: excRes.excursion.id,
    fullName: '=HYPERLINK("bad") Fernanda',
    cpf: '',
    whatsapp: '(18) 99123-4567',
    seatNumber: '12',
    chargedValueCents: 59000,
    hasLapChild: false,
    lapChildName: '',
    lapChildNotes: '',
    blockStatus: 'ativo',
    notes: 'Embarque centro',
    initialPayment: {
      amountCents: 20000,
      date: '2027-10-01',
      method: 'pix',
      notes: '',
    },
  });

  // 2. Duplicar excursão: deve clonar roteiro/embarques/custos previstos sem copiar passageiros nem bloqueios
  const dupRes = await ctx.excursionService.duplicateExcursion(excRes.excursion.id);
  assert.ok(dupRes.excursion);
  assert.notEqual(dupRes.excursion.id, excRes.excursion.id);
  assert.equal(dupRes.excursion.name, 'Olímpia Thermas (Cópia)');
  assert.equal(dupRes.excursion.status, 'planejamento');
  assert.equal(dupRes.excursion.caravanasRegistered, false);
  assert.equal(dupRes.excursion.transport.blockedSeats.length, 0);
  assert.equal(dupRes.excursion.boardingPoints.length, 1);
  assert.notEqual(dupRes.excursion.boardingPoints[0].id, 'bp_1');

  const dupDetail = await ctx.excursionService.getExcursionDetail(dupRes.excursion.id);
  assert.ok(dupDetail);
  assert.equal(dupDetail.costs.length, 1);
  assert.equal(dupDetail.costs[0].status, 'previsto');
  assert.equal(dupDetail.directSummaries.length, 0);

  // 3. Exportação CSV de passageiros diretos (UTF-8 BOM + ";" + proteção contra fórmula)
  const origDetail = await ctx.excursionService.getExcursionDetail(excRes.excursion.id);
  assert.ok(origDetail);
  const paxCsv = buildDirectPassengersCsv(origDetail.excursion.name, origDetail.directSummaries);
  assert.ok(paxCsv.startsWith('\uFEFF'));
  assert.ok(paxCsv.includes('Excursão;Poltrona;Passageiro;CPF;WhatsApp'));
  assert.ok(paxCsv.includes("'=HYPERLINK"));
  assert.ok(paxCsv.includes('590,00'));
  assert.ok(paxCsv.includes('390,00'));

  // 4. Exportação CSV do Financeiro Consolidado
  const report = await ctx.financeService.getConsolidatedReport();
  const finCsv = buildFinanceCsv('revenues', report);
  assert.ok(finCsv.startsWith('\uFEFFData;Origem;Descrição'));
  assert.ok(finCsv.includes('200,00'));

  // 5. Link WhatsApp normalizado
  assert.equal(
    buildWhatsAppUrl('(18) 99123-4567'),
    'https://wa.me/5518991234567'
  );
  assert.equal(buildWhatsAppUrl('12345'), null);
});

test('Auditoria 2.1: Devolucoes pendentes (Excursao e Agencia) aparecem em Contas a Pagar e quitacao via Financeiro sincroniza origem', async () => {
  const ctx = createTestContext();

  // 1. Excursão: passageiro direto paga sinal R$ 150,00 e tem bloqueio liberado sem estorno prévio
  const draft = createEmptyExcursionDraft('2027-10-10');
  draft.name = 'Excursão Aparecida Auditoria';
  draft.primaryDestination = createManualDestination('Aparecida', 'SP');
  draft.pricingConfig.currentSalePriceCents = 30000;
  const exc = (await ctx.excursionService.saveExcursion(draft)).excursion!;

  const pax = (
    await ctx.managementService.saveDirectPassenger({
      excursionId: exc.id,
      fullName: 'Helena Costa',
      cpf: '52998224725',
      whatsapp: '18991230001',
      seatNumber: '04',
      chargedValueCents: 30000,
      hasLapChild: false,
      lapChildName: '',
      lapChildNotes: '',
      blockStatus: 'ativo',
      notes: '',
      initialPayment: {
        amountCents: 15000,
        date: '2027-09-01',
        method: 'pix',
        notes: 'Sinal inicial',
      },
    })
  ).passenger!;

  await ctx.managementService.updateDirectPassengerBlockStatus(pax.id, 'liberado');
  const excDetailBefore = (await ctx.excursionService.getExcursionDetail(exc.id))!;
  const paxSummaryBefore = excDetailBefore.directSummaries.find((s) => s.passenger.id === pax.id);
  assert.equal(paxSummaryBefore?.pendingRefundCents, 15000);

  // 2. Agência: venda de R$ 2.000,00 com recebimento R$ 800,00 cancelada sem estorno prévio
  const op = (
    await ctx.agencyService.saveOperation({
      clientName: 'Paulo Ricardo',
      clientPhone: '18998887766',
      productType: 'hospedagem',
      description: 'Resort Recife',
      destination: 'Recife - PE',
      status: 'venda_aprovada',
      isSale: true,
      salePriceCents: 200000,
      supplierCostCents: 150000,
      supplierName: 'Hotel Atlântico',
      notes: '',
    })
  ).operation!;

  await ctx.agencyService.addClientPaymentOrRefund({
    operationId: op.id,
    type: 'pagamento',
    amountCents: 80000,
    date: '2027-09-02',
    method: 'pix',
    notes: 'Entrada reserva',
  });
  await ctx.agencyService.changeOperationStatus(op.id, 'cancelada', {
    cancellationReason: 'Desistência do cliente',
  });

  // Ambos devem constar em Contas a Pagar com payableKind === 'devolucao_cliente'
  let report = await ctx.financeService.getConsolidatedReport();
  assert.equal(report.kpis.pendingRefundsCents, 95000); // 15000 + 80000
  const excPayable = report.payables.find((p) => p.id.startsWith('exc_dref_'));
  const agPayable = report.payables.find((p) => p.id.startsWith('ag_ref_'));
  assert.ok(excPayable);
  assert.ok(agPayable);
  assert.equal(excPayable.payableKind, 'devolucao_cliente');
  assert.equal(excPayable.pendingCents, 15000);
  assert.equal(agPayable.payableKind, 'devolucao_cliente');
  assert.equal(agPayable.pendingCents, 80000);
  assert.ok(report.kpis.totalPayableCents >= 95000);

  // Motivo obrigatório ao quitar devolução pelo Financeiro
  const missingReason = await ctx.financeService.settlePayable({
    item: excPayable,
    amountCents: 15000,
    date: '2027-09-05',
    method: 'pix',
    notes: '   ',
  });
  assert.equal(missingReason.ok, false);

  // Quitar devolução da Excursão e devolução da Agência
  const settleExc = await ctx.financeService.settlePayable({
    item: excPayable,
    amountCents: 15000,
    date: '2027-09-05',
    method: 'pix',
    notes: 'Devolução via PIX confirmada',
  });
  assert.equal(settleExc.ok, true);

  const settleAg = await ctx.financeService.settlePayable({
    item: agPayable,
    amountCents: 80000,
    date: '2027-09-06',
    method: 'transferencia',
    notes: 'Devolução integral ao cliente',
  });
  assert.equal(settleAg.ok, true);

  report = await ctx.financeService.getConsolidatedReport();
  assert.equal(report.kpis.pendingRefundsCents, 0);
  assert.equal(report.payables.some((p) => p.payableKind === 'devolucao_cliente'), false);

  const opSummaryAfter = await ctx.agencyService.getOperationSummary(op.id);
  assert.equal(opSummaryAfter?.clientNetReceivedCents, 0);
  assert.equal(opSummaryAfter?.clientPendingRefundCents, 0);
});

test('Auditoria 2.2-2.5: Perdas nao recuperadas, recuperacao junto ao fornecedor e estornos (Agencia e Excursao)', async () => {
  const ctx = createTestContext();

  const sup = (
    await ctx.supplierService.saveSupplier({
      tradeName: 'Operadora Sul',
      categories: ['Operadoras de turismo'],
      offeredServices: ['pacote'],
    })
  ).supplier!;

  // 1. Venda Agência paga ao fornecedor e cancelada -> gera perda não recuperada até haver estorno/crédito
  const op = (
    await ctx.agencyService.saveOperation({
      clientName: 'Marcos Braga',
      clientPhone: '18997776655',
      productType: 'pacote',
      description: 'Pacote Gramado',
      destination: 'Gramado - RS',
      supplierId: sup.id,
      supplierName: sup.tradeName,
      status: 'venda_aprovada',
      isSale: true,
      salePriceCents: 300000,
      supplierCostCents: 200000,
      notes: '',
    })
  ).operation!;

  await ctx.agencyService.addSupplierPaymentOrRefund({
    operationId: op.id,
    type: 'pagamento',
    amountCents: 200000,
    paidDate: '2027-06-01',
    method: 'transferencia',
    notes: 'Pré-pagamento total fornecedor',
  });
  await ctx.agencyService.changeOperationStatus(op.id, 'cancelada', {
    cancellationReason: 'Cancelamento comercial',
  });

  // 2. Despesa de excursão paga R$ 1.000,00 e cancelada
  const draft = createEmptyExcursionDraft('2027-11-20');
  draft.name = 'Excursão Campos';
  draft.primaryDestination = createManualDestination('Campos', 'SP');
  const exc = (await ctx.excursionService.saveExcursion(draft)).excursion!;
  const exp = (
    await ctx.managementService.saveSupplierExpense({
      excursionId: exc.id,
      supplierId: sup.id,
      supplierName: sup.tradeName,
      description: 'Bloqueio Hotel',
      category: 'Hospedagem',
      contractedAmountCents: 100000,
      contractedDate: '2027-06-01',
      dueDate: '2027-06-15',
      notes: '',
    })
  ).expense!;
  await ctx.managementService.addSupplierPaymentOrRefund({
    excursionId: exc.id,
    expenseId: exp.id,
    type: 'pagamento',
    amountCents: 100000,
    paidDate: '2027-06-05',
    method: 'pix',
    notes: 'Sinal hotel',
  });
  await ctx.managementService.cancelSupplierExpense(exp.id, 'Troca de hotel');

  // Relatório inicial: 200.000 + 100.000 = 300.000 em perdas não recuperadas impactando lucro/resultado
  let report = await ctx.financeService.getConsolidatedReport();
  assert.equal(report.kpis.agencyGrossProfitCents, -200000);
  assert.equal(report.kpis.excursionsEstimatedResultCents, -100000);
  assert.equal(report.kpis.estimatedResultCents, -300000);
  assert.equal(report.kpis.totalPaidCents, 300000);

  // Estorno de fornecedor exige justificativa
  const missingJustification = await ctx.agencyService.addSupplierPaymentOrRefund({
    operationId: op.id,
    type: 'estorno',
    amountCents: 50000,
    paidDate: '2027-06-10',
    method: 'pix',
    notes: '',
    reason: '',
  });
  assert.ok(missingJustification.error);

  // Estorno parcial de R$ 1.200,00 na Agência + crédito parcial R$ 500,00 no fornecedor
  const agRefund = await ctx.agencyService.addSupplierPaymentOrRefund({
    operationId: op.id,
    type: 'estorno',
    amountCents: 120000,
    paidDate: '2027-06-10',
    method: 'transferencia',
    notes: 'Devolução parcial pela operadora',
    reason: 'Multa retida pela cia aérea',
  });
  assert.ok(agRefund.payment);
  await ctx.agencyService.updateOperationSupplierRecovery(op.id, {
    supplierRefundStatus: 'parcial',
    supplierCreditCents: 50000,
    supplierRefundNotes: 'Carta de crédito restante',
  });

  // Estorno integral na Excursão: R$ 1.000,00 devolvido em dinheiro
  const excRefund = await ctx.managementService.addSupplierPaymentOrRefund({
    excursionId: exc.id,
    expenseId: exp.id,
    type: 'estorno',
    amountCents: 100000,
    paidDate: '2027-06-12',
    method: 'pix',
    notes: 'Devolução total do hotel',
    reason: 'Cancelamento dentro do prazo',
  });
  assert.ok(excRefund.payment);

  report = await ctx.financeService.getConsolidatedReport();
  // Agência líquido retido sem estorno = 80.000 - 50.000 crédito = 30.000 perda; Excursão líquido = 0
  assert.equal(report.kpis.agencyGrossProfitCents, -30000);
  assert.equal(report.kpis.excursionsEstimatedResultCents, 0);
  assert.equal(report.kpis.estimatedResultCents, -30000);
  assert.equal(report.kpis.totalPaidCents, 80000);

  // Perfil do fornecedor exibe lançamento de estorno no histórico financeiro
  const profile = await ctx.supplierService.getSupplierProfile(sup.id);
  assert.ok(profile);
  const estornos = profile.financialHistory.filter((item) => item.type === 'estorno');
  assert.equal(estornos.length, 2);
});

test('Auditoria 2.6: Rateio multi-fornecedor em Pacotes, baixas parciais por alocacao e perfil isolado por fornecedor', async () => {
  const ctx = createTestContext();

  const ciaAerea = (
    await ctx.supplierService.saveSupplier({
      tradeName: 'Consolidadora Sky',
      categories: ['Consolidadoras aéreas'],
      offeredServices: ['aereo'],
    })
  ).supplier!;

  const hotelSul = (
    await ctx.supplierService.saveSupplier({
      tradeName: 'Hotel Serra Bella',
      categories: ['Hotéis e resorts'],
      offeredServices: ['hospedagem'],
    })
  ).supplier!;

  const pkg = (
    await ctx.packageService.savePackage({
      title: 'Combo Aéreo + Hotel',
      category: 'aereo',
      destination: 'Gramado - RS',
      startDate: '2027-08-10',
      endDate: '2027-08-14',
      durationDays: 5,
      nightsCount: 4,
      pricingMode: 'target_price',
      salePriceCents: 450000,
      status: 'disponivel',
      components: [
        {
          id: 'cmp_aereo',
          type: 'aereo',
          title: 'Passagem aérea ida/volta',
          supplierId: ciaAerea.id,
          supplierName: ciaAerea.tradeName,
          unitCostCents: 180000,
          quantity: 1,
          notes: '',
        },
        {
          id: 'cmp_hotel',
          type: 'hospedagem',
          title: '4 diárias café da manhã',
          supplierId: hotelSul.id,
          supplierName: hotelSul.tradeName,
          unitCostCents: 120000,
          quantity: 1,
          notes: '',
        },
      ],
    })
  ).pkg!;

  const sale = (
    await ctx.packageService.sellPackageToAgency({
      packageId: pkg.id,
      clientName: 'Juliana Mendes',
      clientPhone: '18996665544',
      clientDueDate: '2027-08-01',
      salePriceCents: 450000,
      supplierCostCents: 300000,
      supplierDueDate: '2027-08-05',
    })
  ).operation!;

  assert.equal(sale.supplierAllocations?.length, 2);
  const allocAereo = sale.supplierAllocations![0];
  const allocHotel = sale.supplierAllocations![1];

  // Quitar integralmente Consolidadora Sky e parcialmente Hotel Serra Bella
  await ctx.agencyService.addSupplierPaymentOrRefund({
    operationId: sale.id,
    allocationId: allocAereo.id,
    type: 'pagamento',
    amountCents: 180000,
    paidDate: '2027-07-01',
    method: 'pix',
    notes: 'Emissão aérea',
  });
  await ctx.agencyService.addSupplierPaymentOrRefund({
    operationId: sale.id,
    allocationId: allocHotel.id,
    type: 'pagamento',
    amountCents: 40000,
    paidDate: '2027-07-02',
    method: 'transferencia',
    notes: 'Sinal hospedagem',
  });

  const opSum = await ctx.agencyService.getOperationSummary(sale.id);
  assert.equal(opSum?.supplierPaidCents, 220000);
  assert.equal(opSum?.supplierPendingBalanceCents, 80000);
  assert.equal(opSum?.supplierAllocationSummaries?.length, 2);

  // Perfil de cada fornecedor mostra apenas sua parcela contratada e pendente
  const skyProfile = await ctx.supplierService.getSupplierProfile(ciaAerea.id);
  assert.equal(skyProfile?.totals.totalContractedCents, 180000);
  assert.equal(skyProfile?.totals.totalPaidCents, 180000);
  assert.equal(skyProfile?.totals.totalPendingCents, 0);

  const hotelProfile = await ctx.supplierService.getSupplierProfile(hotelSul.id);
  assert.equal(hotelProfile?.totals.totalContractedCents, 120000);
  assert.equal(hotelProfile?.totals.totalPaidCents, 40000);
  assert.equal(hotelProfile?.totals.totalPendingCents, 80000);

  // Financeiro gera contas a receber com vencimento do cliente e contas a pagar separadas por fornecedor
  const report = await ctx.financeService.getConsolidatedReport();
  const skyPayable = report.payables.find((p) => p.counterpartyName === 'Consolidadora Sky');
  const hotelPayable = report.payables.find((p) => p.counterpartyName === 'Hotel Serra Bella');
  assert.equal(skyPayable, undefined);
  assert.equal(hotelPayable?.pendingCents, 80000);
  const clientRec = report.receivables.find((r) => r.sourceRef.recordId === sale.id);
  assert.equal(clientRec?.dueDate, '2027-08-01');
});

test('Auditoria 3.x: Caravanas bloqueado sem flag, CPF duplicado ativo, mascara CSV e parcelamento/cancelamento de despesas', async () => {
  const ctx = createTestContext();

  const sup = (
    await ctx.supplierService.saveSupplier({
      tradeName: 'Viação Cerrado',
      categories: ['Empresas de transporte'],
      offeredServices: ['transporte_excursao'],
    })
  ).supplier!;

  const draft = createEmptyExcursionDraft('2027-12-05');
  draft.name = 'Excursão Caldas Novas';
  draft.primaryDestination = createManualDestination('Caldas Novas', 'GO');
  draft.caravanasRegistered = false;
  draft.pricingConfig.currentSalePriceCents = 42000;
  const exc = (await ctx.excursionService.saveExcursion(draft)).excursion!;

  // 1. Repasse Caravanas deve ser recusado enquanto caravanasRegistered === false
  const blockedCar = await ctx.managementService.saveCaravanasTransfer({
    excursionId: exc.id,
    description: 'Lote indevido',
    netAmountCents: 50000,
    receivedDate: '2027-11-01',
    notes: '',
  });
  assert.ok(blockedCar.errors?.general);

  // 2. CPF duplicado ativo bloqueado em passageiro direto e reserva; liberado após liberação/cancelamento
  const pax1 = await ctx.managementService.saveDirectPassenger({
    excursionId: exc.id,
    fullName: 'Beatriz Alves',
    cpf: '52998224725',
    whatsapp: '18991112233',
    seatNumber: '01',
    chargedValueCents: 42000,
    hasLapChild: false,
    lapChildName: '',
    lapChildNotes: '',
    blockStatus: 'ativo',
    notes: '',
  });
  assert.ok(pax1.passenger);

  const dupPax = await ctx.managementService.saveDirectPassenger({
    excursionId: exc.id,
    fullName: 'Beatriz Duplicada',
    cpf: '529.982.247-25',
    whatsapp: '18991112233',
    seatNumber: '02',
    chargedValueCents: 42000,
    hasLapChild: false,
    lapChildName: '',
    lapChildNotes: '',
    blockStatus: 'ativo',
    notes: '',
  });
  assert.ok(dupPax.errors?.cpf);

  // Reserva também bloqueia mesmo CPF ativo na excursão
  const respClient = (
    await ctx.clientService.saveClient({
      fullName: 'Beatriz Reserva',
      cpf: '',
      birthDate: '',
      phone: '18991112233',
      whatsapp: '18991112233',
      email: '',
      notes: '',
    })
  ).client!;
  const dupRes = await ctx.reservationService.createReservation({
    excursionId: exc.id,
    responsibleClientId: respClient.id,
    status: 'confirmada',
    notes: '',
    participants: [
      {
        fullName: 'Beatriz Reserva',
        cpf: '52998224725',
        birthDate: '',
        phone: '18991112233',
        relationship: 'titular',
        category: 'adulto',
        occupiesSeat: true,
        isPaying: true,
        seatNumber: '03',
        individualTariffCents: 42000,
        discountCents: 0,
        notes: '',
      },
    ],
  });
  assert.ok(dupRes.error);

  // 3. CSV mascara CPF por padrão e exporta completo apenas com includeUnmaskedCpf: true
  const detail = (await ctx.excursionService.getExcursionDetail(exc.id))!;
  const maskedCsv = buildDirectPassengersCsv(exc.name, detail.directSummaries);
  assert.ok(maskedCsv.includes('529.***.***-25'));
  assert.equal(maskedCsv.includes('52998224725'), false);

  const fullCsv = buildDirectPassengersCsv(exc.name, detail.directSummaries, {
    includeUnmaskedCpf: true,
  });
  assert.ok(fullCsv.includes('529.982.247-25'));

  // Após liberar passageiro, o CPF volta a ficar livre para novo cadastro
  await ctx.managementService.updateDirectPassengerBlockStatus(pax1.passenger.id, 'liberado');
  const allowedReuse = await ctx.managementService.saveDirectPassenger({
    excursionId: exc.id,
    fullName: 'Beatriz Alves Retorno',
    cpf: '52998224725',
    whatsapp: '18991112233',
    seatNumber: '02',
    chargedValueCents: 42000,
    hasLapChild: false,
    lapChildName: '',
    lapChildNotes: '',
    blockStatus: 'ativo',
    notes: '',
  });
  assert.ok(allowedReuse.passenger);

  // 4. Despesa de fornecedor: soma das parcelas divergente bloqueada; 2 despesas na mesma excursão = 1 excursão no resumo
  const badInstallments = await ctx.managementService.saveSupplierExpense({
    excursionId: exc.id,
    supplierId: sup.id,
    supplierName: sup.tradeName,
    description: 'Fretamento Ônibus',
    category: 'Transporte / Ônibus',
    contractedAmountCents: 500000,
    contractedDate: '2027-11-01',
    dueDate: '2027-11-20',
    installments: [
      { id: 'i1', label: 'Parcela 1', dueDate: '2027-11-20', amountCents: 200000 },
      { id: 'i2', label: 'Parcela 2', dueDate: '2027-12-01', amountCents: 250000 }, // soma 450k != 500k
    ],
    notes: '',
  });
  assert.ok(badInstallments.errors?.installments);

  const exp1 = await ctx.managementService.saveSupplierExpense({
    excursionId: exc.id,
    supplierId: sup.id,
    supplierName: sup.tradeName,
    description: 'Fretamento Ônibus',
    category: 'Transporte / Ônibus',
    contractedAmountCents: 500000,
    contractedDate: '2027-11-01',
    dueDate: '2027-11-20',
    installments: [
      { id: 'i1', label: 'Parcela 1', dueDate: '2027-11-20', amountCents: 250000 },
      { id: 'i2', label: 'Parcela 2', dueDate: '2027-12-01', amountCents: 250000 },
    ],
    notes: '',
  });
  const exp2 = await ctx.managementService.saveSupplierExpense({
    excursionId: exc.id,
    supplierId: sup.id,
    supplierName: sup.tradeName,
    description: 'Taxa motorista adicional',
    category: 'Motorista / Diária',
    contractedAmountCents: 50000,
    contractedDate: '2027-11-01',
    dueDate: '2027-12-02',
    notes: '',
  });
  assert.ok(exp1.expense && exp2.expense);

  const supRows = await ctx.supplierService.listSupplierSummaries();
  const cerradoRow = supRows.find((r) => r.supplier.id === sup.id);
  assert.equal(cerradoRow?.excursionsCount, 1);
  assert.equal(cerradoRow?.excursionExpensesCount, 2);
});

test('Auditoria 4.x-6.x: Motivo de perda, arquivamento de atendimento, expiracao e duplicacao de cotacao, e datas/vencimento em Pacotes', async () => {
  const ctx = createTestContext();

  // 1. Atendimento marcado como perdido exige motivo; arquivamento exclui de oportunidades abertas sem apagar; exclusão bloqueada com cotação vinculada
  const inq = (
    await ctx.agencyService.saveInquiry({
      clientName: 'Fernanda Lins',
      clientPhone: '18993334455',
      clientEmail: 'fernanda@teste.com',
      productType: 'cruzeiro',
      destination: 'Santos - Litoral',
      description: 'Cruzeiro Costa Favolosa',
      stage: 'em_atendimento',
      nextFollowUp: {
        date: '2027-06-15',
        reason: 'Enviar opções de cabine',
      },
    })
  ).inquiry!;

  const badLost = await ctx.agencyService.changeInquiryStage(inq.id, 'perdida', { lossReason: ' ' });
  assert.ok(badLost.error);

  const okLost = await ctx.agencyService.changeInquiryStage(inq.id, 'perdida', {
    lossReason: 'Preço acima do orçamento',
    lossNotes: 'Cliente preferiu outra data',
  });
  assert.equal(okLost.inquiry?.stage, 'perdida');
  assert.equal(okLost.inquiry?.lossReason, 'Preço acima do orçamento');

  await ctx.agencyService.archiveInquiry(inq.id, 'Encerrado após tentativa');
  let allInquiries = await ctx.agencyService.listInquiries();
  assert.ok(allInquiries[0].archivedAt);
  const overviewWhileArchived = computeAgencyCrmOverviewReport({
    clients: [],
    inquiries: allInquiries,
    quotes: [],
    operationSummaries: [],
    referenceDateISO: '2027-06-10',
  });
  assert.equal(overviewWhileArchived.openOpportunitiesCount, 0);
  assert.equal(overviewWhileArchived.followUpsUpcomingCount, 0);

  await ctx.agencyService.unarchiveInquiry(inq.id);
  allInquiries = await ctx.agencyService.listInquiries();
  assert.equal(allInquiries[0].archivedAt, undefined);

  // 2. Cotação com validade vencida expira automaticamente ao listar, bloqueia conversão e pode ser duplicada
  const expiredQuote = (
    await ctx.agencyService.saveQuote({
      inquiryId: inq.id,
      clientName: 'Fernanda Lins',
      clientPhone: '18993334455',
      productType: 'cruzeiro',
      destination: 'Santos - Litoral',
      description: 'Cabine Externa',
      estimatedCostCents: 350000,
      proposedPriceCents: 440000,
      validUntil: '2020-01-01',
      status: 'enviada',
      notes: '',
    })
  ).quote!;

  // Não permite excluir atendimento que possui cotação vinculada
  const delInqBlocked = await ctx.agencyService.deleteInquiry(inq.id);
  assert.equal(delInqBlocked.deleted, false);

  const syncedQuotes = await ctx.agencyService.listQuotes();
  const synced = syncedQuotes.find((q) => q.id === expiredQuote.id)!;
  assert.equal(synced.status, 'expirada');

  const convExpired = await ctx.agencyService.convertQuoteRecordToSale({ quoteId: synced.id });
  assert.ok(convExpired.error);

  const dupQuote = (await ctx.agencyService.duplicateQuote(synced.id)).quote!;
  assert.equal(dupQuote.status, 'em_elaboracao');
  assert.equal(dupQuote.duplicatedFromQuoteId, synced.id);

  // Bloqueia conversão de rascunho em_elaboracao se requireReviewedStatus = true sem draftConversionConfirmed
  const convDraftBlocked = await ctx.agencyService.convertQuoteRecordToSale({
    quoteId: dupQuote.id,
    requireReviewedStatus: true,
    draftConversionConfirmed: false,
  });
  assert.ok(convDraftBlocked.error);

  const convDraftOk = await ctx.agencyService.convertQuoteRecordToSale({
    quoteId: dupQuote.id,
    requireReviewedStatus: true,
    draftConversionConfirmed: true,
  });
  assert.ok(convDraftOk.operation);

  // 3. Pacotes: cálculo automático de dias/noites por datas e validação de vencimento do cliente na venda
  const validRange = computePackageDateDuration('2027-07-01', '2027-07-05');
  assert.equal(validRange?.valid, true);
  assert.equal(validRange?.nightsCount, 4);
  assert.equal(validRange?.durationDays, 5);

  const invalidRange = computePackageDateDuration('2027-07-05', '2027-07-01');
  assert.equal(invalidRange?.valid, false);

  const pkg = (
    await ctx.packageService.savePackage({
      title: 'Férias Maceió',
      category: 'aereo',
      destination: 'Maceió - AL',
      startDate: '2027-07-01',
      endDate: '2027-07-05',
      durationDays: 5,
      nightsCount: 4,
      pricingMode: 'target_price',
      salePriceCents: 380000,
      status: 'disponivel',
      components: [
        {
          id: 'cmp_maceio',
          type: 'hospedagem',
          title: 'Resort Jatiúca',
          supplierName: 'Hotel Jatiúca',
          unitCostCents: 280000,
          quantity: 1,
          notes: '',
        },
      ],
    })
  ).pkg!;

  const badClientDue = await ctx.packageService.sellPackageToAgency({
    packageId: pkg.id,
    clientName: 'Rafael Tavares',
    clientDueDate: '2027-99-99',
    salePriceCents: 380000,
    supplierCostCents: 280000,
  });
  assert.ok(badClientDue.errors?.clientDueDate);
});











