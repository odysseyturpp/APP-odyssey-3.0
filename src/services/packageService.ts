import {
  AgencyOperation,
  AgencyOperationFinancialSummary,
  AgencyOperationStatus,
  AgencyPaymentMethod,
  AgencySupplierAllocation,
  PackageCategory,
  TravelPackage,
  TravelPackageComponent,
  TravelPackagePricingMode,
  TravelPackageStatus,
} from '../types/domain';
import { IAgencyRepository, IPackageRepository, ISupplierRepository, RepositoryContainer } from '../repositories/interfaces';
import { defaultRepositories } from '../repositories/localRepositories';
import { generateId } from '../repositories/localStorageDb';
import { isValidISODate } from '../domain/dates';
import {
  buildAppliedPackageSnapshot,
  computeTravelPackagePricing,
  normalizePackageComponent,
  TravelPackagePricingResult,
} from '../domain/packageEngine';
import { buildAppliedTermsSnapshot } from '../domain/supplierEngine';
import { AgencyService, defaultAgencyService } from './agencyService';

export interface SaveTravelPackageInput {
  id?: string;
  title: string;
  subtitle?: string;
  category: PackageCategory;
  destination: string;
  originCity?: string;
  departurePeriodLabel?: string;
  startDate?: string;
  endDate?: string;
  durationDays?: number;
  nightsCount?: number;
  travelersBaseCount?: number;
  imageUrl?: string;
  imageDataUrl?: string;
  components: Array<Omit<TravelPackageComponent, 'totalCostCents'> & { totalCostCents?: number }>;
  additionalCostsCents?: number;
  taxesFeesCents?: number;
  pricingMode: TravelPackagePricingMode;
  desiredMarginPercent?: number;
  salePriceCents: number;
  inclusions?: string;
  exclusions?: string;
  paymentConditions?: string;
  cancellationConditions?: string;
  notes?: string;
  status: TravelPackageStatus;
}

export interface SellPackageToAgencyInput {
  packageId: string;
  clientId?: string;
  clientName: string;
  clientPhone?: string;
  clientCpf?: string;
  clientDueDate?: string;
  travelStartDate?: string;
  travelEndDate?: string;
  travelersCount?: number;
  salePriceCents: number;
  supplierCostCents: number;
  supplierId?: string;
  supplierName?: string;
  supplierDueDate?: string;
  supplierAllocations?: AgencySupplierAllocation[];
  assignedTo?: string;
  status?: AgencyOperationStatus;
  notes?: string;
  initialPaymentAmountCents?: number;
  initialPaymentDate?: string;
  initialPaymentMethod?: AgencyPaymentMethod;
  initialPaymentNotes?: string;
}

export interface TravelPackageOverview {
  pkg: TravelPackage;
  pricing: TravelPackagePricingResult;
  linkedSalesCount: number;
  linkedSoldTotalCents: number;
  linkedReceivedTotalCents: number;
  linkedSales: AgencyOperationFinancialSummary[];
}

function generatePackageCode(existingCount: number): string {
  const year = new Date().getFullYear().toString().slice(-2);
  const seq = String(existingCount + 1).padStart(4, '0');
  return `PCT-${year}${seq}`;
}

export class PackageService {
  private packagesRepo: IPackageRepository;
  private agencyRepo: IAgencyRepository;
  private suppliersRepo: ISupplierRepository;
  private agencyService: AgencyService;
  private repos: RepositoryContainer;

  constructor(repos: RepositoryContainer = defaultRepositories) {
    this.repos = repos;
    this.packagesRepo = repos.packages;
    this.agencyRepo = repos.agency;
    this.suppliersRepo = repos.suppliers;
    this.agencyService = new AgencyService(repos);
  }

  async listPackages(filters?: {
    search?: string;
    category?: 'todas' | PackageCategory;
    status?: 'todos' | TravelPackageStatus;
    periodStart?: string;
    periodEnd?: string;
    includeArchived?: boolean;
  }): Promise<TravelPackageOverview[]> {
    const [allPackages, opSummaries] = await Promise.all([
      this.packagesRepo.getAll(),
      this.agencyService.listOperationSummaries(),
    ]);

    const salesByPackageId = new Map<string, AgencyOperationFinancialSummary[]>();
    for (const opSum of opSummaries) {
      if (!opSum.operation.packageId) continue;
      const list = salesByPackageId.get(opSum.operation.packageId) ?? [];
      list.push(opSum);
      salesByPackageId.set(opSum.operation.packageId, list);
    }

    const q = (filters?.search || '').trim().toLowerCase();

    return allPackages
      .filter((pkg) => {
        if (!filters?.includeArchived && filters?.status !== 'arquivado' && pkg.status === 'arquivado') {
          return false;
        }
        if (filters?.category && filters.category !== 'todas' && pkg.category !== filters.category) {
          return false;
        }
        if (filters?.status && filters.status !== 'todos' && pkg.status !== filters.status) {
          return false;
        }
        if (filters?.periodStart && pkg.endDate && pkg.endDate < filters.periodStart) {
          return false;
        }
        if (filters?.periodEnd && pkg.startDate && pkg.startDate > filters.periodEnd) {
          return false;
        }
        if (q) {
          const hay = [
            pkg.code,
            pkg.title,
            pkg.subtitle,
            pkg.destination,
            pkg.originCity,
            pkg.departurePeriodLabel,
            ...pkg.components.map((c) => `${c.title} ${c.supplierName}`),
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .map((pkg) => {
        const pricing = computeTravelPackagePricing({
          components: pkg.components,
          additionalCostsCents: pkg.additionalCostsCents,
          taxesFeesCents: pkg.taxesFeesCents,
          pricingMode: pkg.pricingMode,
          desiredMarginPercent: pkg.desiredMarginPercent,
          salePriceCents: pkg.salePriceCents,
          travelersBaseCount: pkg.travelersBaseCount,
        });
        const linkedAll = salesByPackageId.get(pkg.id) ?? [];
        const activeSales = linkedAll.filter((s) => s.isActiveSale);
        return {
          pkg,
          pricing,
          linkedSalesCount: activeSales.length,
          linkedSoldTotalCents: activeSales.reduce((s, item) => s + item.effectiveSaleValueCents, 0),
          linkedReceivedTotalCents: activeSales.reduce(
            (s, item) => s + item.clientNetReceivedCents,
            0
          ),
          linkedSales: linkedAll,
        };
      })
      .sort((a, b) => b.pkg.updatedAt.localeCompare(a.pkg.updatedAt));
  }

  async getPackageOverviewById(packageId: string): Promise<TravelPackageOverview | null> {
    const list = await this.listPackages({ includeArchived: true });
    return list.find((item) => item.pkg.id === packageId) ?? null;
  }

  async savePackage(input: SaveTravelPackageInput): Promise<{
    pkg?: TravelPackage;
    errors?: Record<string, string>;
  }> {
    const errors: Record<string, string> = {};
    const title = (input.title || '').trim();
    const destination = (input.destination || '').trim();

    if (title.length < 2) {
      errors.title = 'Informe um título ou nome comercial para o pacote.';
    }
    if (destination.length < 2) {
      errors.destination = 'Informe o destino principal do pacote.';
    }
    if (input.startDate && !isValidISODate(input.startDate)) {
      errors.startDate = 'Data inicial inválida.';
    }
    if (input.endDate && !isValidISODate(input.endDate)) {
      errors.endDate = 'Data final inválida.';
    }
    if (
      input.startDate &&
      input.endDate &&
      isValidISODate(input.startDate) &&
      isValidISODate(input.endDate) &&
      input.endDate < input.startDate
    ) {
      errors.endDate = 'A data final não pode ser anterior à data de ida.';
    }
    if (input.pricingMode === 'target_margin') {
      const margin = Number(input.desiredMarginPercent ?? 0);
      if (!Number.isFinite(margin) || margin < 0 || margin >= 100) {
        errors.desiredMarginPercent = 'Informe uma margem desejada entre 0% e 99%.';
      }
    }

    if (Object.keys(errors).length > 0) {
      return { errors };
    }

    const [existing, allPackages, allSuppliers] = await Promise.all([
      input.id ? this.packagesRepo.getById(input.id) : Promise.resolve(null),
      this.packagesRepo.getAll(),
      this.suppliersRepo.getAll(),
    ]);

    const suppliersById = new Map(allSuppliers.map((s) => [s.id, s]));

    const resolvedComponents: TravelPackageComponent[] = (input.components || [])
      .filter((c) => (c.title || '').trim().length > 0 || (c.unitCostCents || 0) > 0)
      .map((c) => {
        const linkedSupplier = c.supplierId ? suppliersById.get(c.supplierId) : undefined;
        const supplierName = (c.supplierName || linkedSupplier?.tradeName || '').trim();
        const appliedCommercialTerms =
          c.appliedCommercialTerms ??
          (linkedSupplier ? buildAppliedTermsSnapshot(linkedSupplier) : undefined);

        return normalizePackageComponent({
          id: c.id || generateId('pkcmp'),
          type: c.type,
          title: (c.title || '').trim() || 'Item do pacote',
          supplierId: c.supplierId?.trim() || undefined,
          supplierName,
          appliedCommercialTerms,
          unitCostCents: c.unitCostCents,
          quantity: c.quantity,
          totalCostCents: c.unitCostCents * c.quantity,
          notes: (c.notes || '').trim(),
        });
      });

    const travelersBaseCount = Math.max(1, Math.round(Number(input.travelersBaseCount) || 1));
    const pricing = computeTravelPackagePricing({
      components: resolvedComponents,
      additionalCostsCents: input.additionalCostsCents,
      taxesFeesCents: input.taxesFeesCents,
      pricingMode: input.pricingMode,
      desiredMarginPercent: input.desiredMarginPercent,
      salePriceCents: input.salePriceCents,
      travelersBaseCount,
    });

    const now = new Date().toISOString();
    const saved: TravelPackage = {
      id: existing?.id ?? input.id ?? generateId('pkg'),
      code: existing?.code ?? generatePackageCode(allPackages.length),
      title,
      subtitle: (input.subtitle || '').trim(),
      category: input.category,
      destination,
      originCity: (input.originCity || '').trim(),
      departurePeriodLabel: (input.departurePeriodLabel || '').trim(),
      startDate: input.startDate || '',
      endDate: input.endDate || '',
      durationDays: Math.max(1, Math.round(Number(input.durationDays) || 1)),
      nightsCount: Math.max(0, Math.round(Number(input.nightsCount) || 0)),
      travelersBaseCount,
      imageUrl: input.imageUrl?.trim() || undefined,
      imageDataUrl: input.imageDataUrl?.trim() || undefined,
      components: resolvedComponents,
      additionalCostsCents: pricing.additionalCostsCents,
      taxesFeesCents: pricing.taxesFeesCents,
      pricingMode: input.pricingMode,
      desiredMarginPercent: Math.max(0, Math.min(95, Number(input.desiredMarginPercent) || 0)),
      salePriceCents: pricing.effectiveSalePriceCents,
      inclusions: (input.inclusions || '').trim(),
      exclusions: (input.exclusions || '').trim(),
      paymentConditions: (input.paymentConditions || '').trim(),
      cancellationConditions: (input.cancellationConditions || '').trim(),
      notes: (input.notes || '').trim(),
      status: input.status,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    await this.packagesRepo.save(saved);
    return { pkg: saved };
  }

  async duplicatePackage(packageId: string): Promise<{ pkg?: TravelPackage; error?: string }> {
    const source = await this.packagesRepo.getById(packageId);
    if (!source) {
      return { error: 'Pacote de origem não encontrado.' };
    }
    const all = await this.packagesRepo.getAll();
    const now = new Date().toISOString();
    const copy: TravelPackage = {
      ...structuredClone(source),
      id: generateId('pkg'),
      code: generatePackageCode(all.length),
      title: `${source.title} (Cópia)`,
      status: 'em_elaboracao',
      components: source.components.map((c) => ({
        ...c,
        id: generateId('pkcmp'),
      })),
      createdAt: now,
      updatedAt: now,
    };
    await this.packagesRepo.save(copy);
    return { pkg: copy };
  }

  async changePackageStatus(
    packageId: string,
    status: TravelPackageStatus
  ): Promise<{ pkg?: TravelPackage; error?: string }> {
    const existing = await this.packagesRepo.getById(packageId);
    if (!existing) {
      return { error: 'Pacote não encontrado.' };
    }
    const updated: TravelPackage = {
      ...existing,
      status,
      updatedAt: new Date().toISOString(),
    };
    await this.packagesRepo.save(updated);
    return { pkg: updated };
  }

  async deletePackage(packageId: string): Promise<{ deleted: boolean; error?: string }> {
    const existing = await this.packagesRepo.getById(packageId);
    if (!existing) {
      return { deleted: false, error: 'Pacote não encontrado.' };
    }
    const ops = await this.agencyRepo.getAllOperations();
    const hasLinkedSales = ops.some((o) => o.packageId === packageId);
    if (hasLinkedSales) {
      return {
        deleted: false,
        error:
          'Este pacote já gerou vendas na Agência. Altere o status para Arquivado para preservar o histórico financeiro e comercial.',
      };
    }
    await this.packagesRepo.delete(packageId);
    return { deleted: true };
  }

  /**
   * Converte um pacote em venda real na Agência preservando um snapshot imutável do pacote original.
   * Alterações futuras no pacote mestre não alteram vendas já registradas.
   */
  async sellPackageToAgency(input: SellPackageToAgencyInput): Promise<{
    operation?: AgencyOperation;
    errors?: Record<string, string>;
  }> {
    const pkg = await this.packagesRepo.getById(input.packageId);
    if (!pkg) {
      return { errors: { general: 'Pacote não encontrado.' } };
    }
    if (pkg.status === 'arquivado' || pkg.status === 'encerrado') {
      return {
        errors: {
          general:
            'Este pacote está encerrado ou arquivado. Reative ou duplique o pacote para realizar uma nova venda.',
        },
      };
    }

    const errors: Record<string, string> = {};
    if (!input.clientName || input.clientName.trim().length < 2) {
      errors.clientName = 'Informe o nome completo do cliente para gerar a venda.';
    }
    if (input.salePriceCents <= 0) {
      errors.salePriceCents = 'Informe um valor de venda maior que zero.';
    }
    if (input.clientDueDate && !isValidISODate(input.clientDueDate)) {
      errors.clientDueDate = 'Data de vencimento do cliente inválida.';
    }
    if (
      input.initialPaymentAmountCents &&
      input.initialPaymentAmountCents > input.salePriceCents
    ) {
      errors.initialPaymentAmountCents =
        'O pagamento inicial não pode exceder o valor total da venda.';
    }
    if (Object.keys(errors).length > 0) {
      return { errors };
    }

    const snapshot = buildAppliedPackageSnapshot(pkg);

    // Determina fornecedor principal e rateio multi-fornecedor por componentes
    const primaryCompWithSupplier = pkg.components.find((c) => c.supplierId || c.supplierName);
    const resolvedSupplierId = input.supplierId ?? primaryCompWithSupplier?.supplierId;
    const resolvedSupplierName =
      (input.supplierName ?? primaryCompWithSupplier?.supplierName ?? '').trim();

    let resolvedAllocations: AgencySupplierAllocation[] | undefined =
      input.supplierAllocations && input.supplierAllocations.length > 0
        ? input.supplierAllocations.map((a) => ({
            ...a,
            id: a.id || generateId('agsupalloc'),
          }))
        : undefined;

    if (!resolvedAllocations && pkg.components.length > 0 && input.supplierCostCents > 0) {
      const distinctSuppliers = new Set(
        pkg.components
          .filter((c) => c.supplierId || c.supplierName.trim())
          .map((c) => c.supplierId || c.supplierName.trim().toLowerCase())
      );
      if (pkg.components.length > 1 || distinctSuppliers.size > 1) {
        const compAllocs: AgencySupplierAllocation[] = pkg.components
          .filter((c) => c.totalCostCents > 0 || c.supplierId || c.supplierName.trim())
          .map((c) => ({
            id: generateId('agsupalloc'),
            componentId: c.id,
            title: c.title,
            supplierId: c.supplierId,
            supplierName: c.supplierName || resolvedSupplierName || 'Fornecedor a definir',
            contractedCostCents: Math.max(0, Math.round(c.totalCostCents)),
            dueDate: input.supplierDueDate || '',
          }));
        const extraTotal = Math.max(
          0,
          Math.round((pkg.additionalCostsCents || 0) + (pkg.taxesFeesCents || 0))
        );
        if (extraTotal > 0) {
          compAllocs.push({
            id: generateId('agsupalloc'),
            title: 'Taxas e custos operacionais do pacote',
            supplierId: resolvedSupplierId,
            supplierName: resolvedSupplierName || 'Custos operacionais / taxas',
            contractedCostCents: extraTotal,
            dueDate: input.supplierDueDate || '',
          });
        }
        const sumComp = compAllocs.reduce((s, a) => s + a.contractedCostCents, 0);
        const diff = Math.round(input.supplierCostCents) - sumComp;
        if (diff !== 0 && compAllocs.length > 0) {
          // Ajusta apenas proporcionalmente ou no último item se não negativo
          const last = compAllocs[compAllocs.length - 1];
          if (last.contractedCostCents + diff >= 0) {
            last.contractedCostCents += diff;
          } else if (sumComp > 0) {
            let allocated = 0;
            compAllocs.forEach((a, idx) => {
              if (idx === compAllocs.length - 1) {
                a.contractedCostCents = Math.max(0, Math.round(input.supplierCostCents) - allocated);
              } else {
                const scaled = Math.round((a.contractedCostCents / sumComp) * input.supplierCostCents);
                a.contractedCostCents = Math.max(0, scaled);
                allocated += a.contractedCostCents;
              }
            });
          }
        }
        if (compAllocs.length > 0) {
          resolvedAllocations = compAllocs;
        }
      }
    }

    const run = async (): Promise<{
      operation?: AgencyOperation;
      errors?: Record<string, string>;
    }> => {
      const saveRes = await this.agencyService.saveOperation({
        clientId: input.clientId,
        clientName: input.clientName,
        clientPhone: input.clientPhone,
        clientCpf: input.clientCpf,
        clientDueDate: input.clientDueDate || '',
        productType: 'pacote',
        description: `${pkg.title} (${pkg.code})`,
        destination: pkg.destination,
        travelStartDate: input.travelStartDate || pkg.startDate,
        travelEndDate: input.travelEndDate || pkg.endDate,
        travelersCount: Math.max(1, Math.round(input.travelersCount || pkg.travelersBaseCount || 1)),
        supplierId: resolvedSupplierId,
        supplierName: resolvedSupplierName,
        appliedCommercialTerms: primaryCompWithSupplier?.appliedCommercialTerms,
        assignedTo: input.assignedTo,
        status: input.status || 'venda_aprovada',
        isSale: true,
        salePriceCents: input.salePriceCents,
        supplierCostCents: input.supplierCostCents,
        supplierDueDate: input.supplierDueDate || '',
        supplierAllocations: resolvedAllocations,
        productDetails: {
          passengersCount: Math.max(
            1,
            Math.round(input.travelersCount || pkg.travelersBaseCount || 1)
          ),
          includesFlight: pkg.components.some((c) => c.type === 'aereo'),
          includesHotel: pkg.components.some((c) => c.type === 'hospedagem'),
          includesTransfer: pkg.components.some((c) => c.type === 'transfer'),
          serviceScope: pkg.components.map((c) => c.title).join(' + '),
        },
        notes: [
          `Venda originada do pacote ${pkg.code} — ${pkg.title}.`,
          input.notes?.trim() || '',
        ]
          .filter(Boolean)
          .join('\n'),
        packageId: pkg.id,
        packageCode: pkg.code,
        appliedPackageSnapshot: snapshot,
      });

      if (saveRes.errors || !saveRes.operation) {
        return { errors: saveRes.errors ?? { general: 'Erro ao criar venda na Agência.' } };
      }

      if (input.initialPaymentAmountCents && input.initialPaymentAmountCents > 0) {
        const payRes = await this.agencyService.addClientPaymentOrRefund({
          operationId: saveRes.operation.id,
          type: 'pagamento',
          amountCents: input.initialPaymentAmountCents,
          date: input.initialPaymentDate || new Date().toISOString().slice(0, 10),
          method: input.initialPaymentMethod || 'pix',
          notes: input.initialPaymentNotes?.trim() || `Entrada na venda do pacote ${pkg.code}`,
        });
        if (payRes.error) {
          throw new Error(payRes.error);
        }
      }

      return { operation: saveRes.operation };
    };

    if (this.repos.runAtomic) {
      return this.repos.runAtomic(() => run());
    }
    return run();
  }
}

export const defaultPackageService = new PackageService();
