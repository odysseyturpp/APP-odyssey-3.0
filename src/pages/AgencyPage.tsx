import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowRightCircle,
  BarChart3,
  Briefcase,
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock,
  Copy,
  DollarSign,
  FileSpreadsheet,
  GitBranch,
  LayoutGrid,
  Link2,
  List,
  MapPin,
  MessageSquarePlus,
  Phone,
  Plane,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Tag,
  Trash2,
  TrendingUp,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  AgencyFunnelStage,
  AgencyInquiry,
  AgencyLeadOrigin,
  AgencyOperation,
  AgencyOperationFinancialSummary,
  AgencyOperationStatus,
  AgencyProductType,
  AgencyQuote,
  AgencyQuoteStatus,
  Client,
  Supplier,
  SupplierServiceType,
  SupplierStatus,
} from '../types/domain';
import {
  AGENCY_FUNNEL_STAGE_MAP,
  AGENCY_FUNNEL_STAGES,
  AGENCY_LEAD_ORIGIN_LABELS,
  AGENCY_PRODUCT_MAP,
  AGENCY_PRODUCTS,
  AGENCY_QUOTE_STATUSES,
  AGENCY_QUOTE_STATUS_MAP,
  AGENCY_SALE_STATUS_IDS,
  AGENCY_STATUS_MAP,
  classifyFollowUp,
  computeAgencyCrmOverviewReport,
  getAdaptiveSaleStatusLabel,
  getOperationFilterDateISO,
  isAgencyActiveQuoteStatus,
} from '../domain/agencyEngine';
import {
  formatCommissionSummary,
  SUPPLIER_SERVICES,
  SUPPLIER_SERVICE_MAP,
  SUPPLIER_STATUSES,
} from '../domain/supplierEngine';
import { formatDateBR, todayISO } from '../domain/dates';
import { formatBRL } from '../domain/money';
import { formatCPF, formatTaxId, normalizeCPF, normalizeTaxId } from '../domain/rules';
import {
  defaultAgencyService,
  UnifiedClientDirectoryEntry,
} from '../services/agencyService';
import {
  defaultSupplierService,
  LegacySupplierNameCluster,
  SupplierSummaryRow,
} from '../services/supplierService';
import { defaultClientService } from '../services/clientService';
import {
  AgencyClientPaymentStatusLabel,
  AgencyFunnelStageLabel,
  AgencyOperationStatusLabel,
  AgencyQuoteStatusLabel,
  ConfirmDialog,
  SupplierStatusLabel,
  useToast,
} from '../components/ui/Feedback';
import { AgencyClientModal } from '../components/agency/AgencyClientModal';
import { AgencyInquiryModal } from '../components/agency/AgencyInquiryModal';
import { AgencyQuoteModal } from '../components/agency/AgencyQuoteModal';
import { AgencyConvertToSaleModal } from '../components/agency/AgencyConvertToSaleModal';
import { AgencyQuickOperationModal } from '../components/agency/AgencyQuickOperationModal';
import { AgencyOperationDetailPanel } from '../components/agency/AgencyOperationDetailPanel';
import { SupplierModal } from '../components/agency/SupplierModal';
import { SupplierProfilePanel } from '../components/agency/SupplierProfilePanel';
import { DeleteClientModal } from '../components/agency/DeleteClientModal';

interface AgencyPageProps {
  refreshToken: number;
  createSignal?: number;
  initialOperationId?: string | null;
  initialView?: AgencyInternalView | null;
  initialClientSearch?: string | null;
  initialSupplierId?: string | null;
  onClearInitialOperation?: () => void;
  onClearInitialNavigation?: () => void;
  onDataChanged: () => void;
}

type AgencyInternalView =
  | 'overview'
  | 'clients'
  | 'funnel'
  | 'quotes_sales'
  | 'suppliers'
  | 'finance';
type QuotesSalesSubTab = 'quotes' | 'sales';
type FunnelDisplayMode = 'board' | 'list';
type FollowUpFilterMode = 'todos' | 'atrasado' | 'hoje' | 'proximo' | 'aguardando_cliente';
type SalesListFilter =
  | 'todas'
  | 'confirmadas'
  | 'pendente_cliente'
  | 'pendente_fornecedor'
  | 'canceladas';

export const AgencyPage: React.FC<AgencyPageProps> = ({
  refreshToken,
  createSignal = 0,
  initialOperationId,
  initialView,
  initialClientSearch,
  initialSupplierId,
  onClearInitialOperation,
  onClearInitialNavigation,
  onDataChanged,
}) => {
  const { showToast } = useToast();

  // Core state
  const [activeView, setActiveView] = useState<AgencyInternalView>('overview');
  const [quotesSalesSubTab, setQuotesSalesSubTab] = useState<QuotesSalesSubTab>('quotes');
  const [loading, setLoading] = useState(true);
  const [clients, setClients] = useState<Client[]>([]);
  const [unifiedClients, setUnifiedClients] = useState<UnifiedClientDirectoryEntry[]>([]);
  const [inquiries, setInquiries] = useState<AgencyInquiry[]>([]);
  const [quotes, setQuotes] = useState<AgencyQuote[]>([]);
  const [summaries, setSummaries] = useState<AgencyOperationFinancialSummary[]>([]);

  const [supplierSummaries, setSupplierSummaries] = useState<SupplierSummaryRow[]>([]);
  const [supplierCategories, setSupplierCategories] = useState<string[]>([]);
  const [legacySuppliers, setLegacySuppliers] = useState<LegacySupplierNameCluster[]>([]);

  const [selectedOperationId, setSelectedOperationId] = useState<string | null>(null);
  const [selectedSupplierId, setSelectedSupplierId] = useState<string | null>(null);

  // Overview period filter
  const [overviewStart, setOverviewStart] = useState('');
  const [overviewEnd, setOverviewEnd] = useState('');

  // CRM & Clients filters
  const [clientSearch, setClientSearch] = useState('');
  const [clientOriginFilter, setClientOriginFilter] = useState<'todos' | AgencyLeadOrigin>('todos');
  const [clientAssigneeFilter, setClientAssigneeFilter] = useState('todos');

  // Funnel / Inquiries filters
  const [funnelDisplay, setFunnelDisplay] = useState<FunnelDisplayMode>('board');
  const [funnelSearch, setFunnelSearch] = useState('');
  const [followUpFilter, setFollowUpFilter] = useState<FollowUpFilterMode>('todos');
  const [funnelStageFilter, setFunnelStageFilter] = useState<'todos' | AgencyFunnelStage>('todos');
  const [funnelAssigneeFilter, setFunnelAssigneeFilter] = useState('todos');
  const [showArchivedInquiries, setShowArchivedInquiries] = useState(false);

  // Quotes filters
  const [quoteSearch, setQuoteSearch] = useState('');
  const [quoteStatusFilter, setQuoteStatusFilter] = useState<'todos' | AgencyQuoteStatus>('todos');
  const [quoteProductFilter, setQuoteProductFilter] = useState<'todos' | AgencyProductType>('todos');

  // Sales & Finance filters
  const [salesSearch, setSalesSearch] = useState('');
  const [salesFilter, setSalesFilter] = useState<SalesListFilter>('todas');
  const [salesProductFilter, setSalesProductFilter] = useState<'todos' | AgencyProductType>('todos');
  const [salesPeriodStart, setSalesPeriodStart] = useState('');
  const [salesPeriodEnd, setSalesPeriodEnd] = useState('');

  // Reports filters (within Finance & Results view)
  const [reportStart, setReportStart] = useState('');
  const [reportEnd, setReportEnd] = useState('');
  const [reportProduct, setReportProduct] = useState<'todos' | AgencyProductType>('todos');
  const [reportAssignee, setReportAssignee] = useState('todos');

  // Suppliers directory filters
  const [supplierSearch, setSupplierSearch] = useState('');
  const [supplierCategoryFilter, setSupplierCategoryFilter] = useState('todas');
  const [supplierServiceFilter, setSupplierServiceFilter] = useState<
    'todos' | SupplierServiceType
  >('todos');
  const [supplierStatusFilter, setSupplierStatusFilter] = useState<
    'todos' | SupplierStatus
  >('todos');
  const [supplierCityStateFilter, setSupplierCityStateFilter] = useState('');
  const [linkingLegacyName, setLinkingLegacyName] = useState<string | null>(null);

  // Modals
  const [clientModalState, setClientModalState] = useState<{
    open: boolean;
    mode: 'create' | 'edit' | 'profile';
    entry?: UnifiedClientDirectoryEntry | null;
    target?: {
      clientId?: string;
      fullName?: string;
      cpf?: string;
      whatsapp?: string;
      email?: string;
    } | null;
  }>({ open: false, mode: 'create' });

  const [inquiryModalState, setInquiryModalState] = useState<{
    open: boolean;
    editingInquiry?: AgencyInquiry | null;
    initialStage?: AgencyFunnelStage;
    prefillClient?: {
      clientId?: string;
      fullName: string;
      phone?: string;
      email?: string;
      cpf?: string;
    } | null;
  }>({ open: false });

  const [quoteModalState, setQuoteModalState] = useState<{
    open: boolean;
    editingQuote?: AgencyQuote | null;
    fromInquiry?: AgencyInquiry | null;
    prefillClient?: {
      clientId?: string;
      fullName: string;
      phone?: string;
      cpf?: string;
    } | null;
  }>({ open: false });

  const [convertState, setConvertState] = useState<{
    open: boolean;
    quote?: AgencyQuote | null;
    operation?: AgencyOperation | null;
  }>({ open: false });

  const [quickSaleModal, setQuickSaleModal] = useState<{
    open: boolean;
    editingOp?: AgencyOperation | null;
  }>({ open: false });

  const [supplierModalState, setSupplierModalState] = useState<{
    open: boolean;
    editingSupplier?: Supplier | null;
    initialMode?: 'quick' | 'full';
    prefillTradeName?: string;
    autoLinkLegacyName?: string;
  }>({ open: false });

  // Quick follow-up scheduling modal
  const [followUpModalInquiry, setFollowUpModalInquiry] = useState<AgencyInquiry | null>(null);
  const [fupDate, setFupDate] = useState(todayISO());
  const [fupTime, setFupTime] = useState('');
  const [fupReason, setFupReason] = useState('');
  const [fupNotes, setFupNotes] = useState('');

  const [cancellingOp, setCancellingOp] = useState<AgencyOperation | null>(null);
  const [lostStageInquiry, setLostStageInquiry] = useState<AgencyInquiry | null>(null);
  const [deleteClientId, setDeleteClientId] = useState<string | null>(null);

  const lastCreateSignalRef = useRef(createSignal);
  useEffect(() => {
    if (createSignal !== lastCreateSignalRef.current) {
      lastCreateSignalRef.current = createSignal;
      setQuickSaleModal({ open: true, editingOp: null });
    }
  }, [createSignal]);

  useEffect(() => {
    if (initialOperationId) {
      setSelectedOperationId(initialOperationId);
      setActiveView('quotes_sales');
      setQuotesSalesSubTab('sales');
      onClearInitialOperation?.();
    }
  }, [initialOperationId, onClearInitialOperation]);

  useEffect(() => {
    if (!initialView && !initialClientSearch && !initialSupplierId) return;
    if (initialView) setActiveView(initialView);
    if (initialClientSearch !== null && initialClientSearch !== undefined) {
      setActiveView('clients');
      setClientSearch(initialClientSearch);
    }
    if (initialSupplierId) {
      setActiveView('suppliers');
      setSelectedSupplierId(initialSupplierId);
    }
    onClearInitialNavigation?.();
  }, [initialView, initialClientSearch, initialSupplierId, onClearInitialNavigation]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      defaultClientService.listAll(),
      defaultAgencyService.listUnifiedClients(),
      defaultAgencyService.listInquiries(),
      defaultAgencyService.listQuotes(),
      defaultAgencyService.listOperationSummaries(),
      defaultSupplierService.listSupplierSummaries(),
      defaultSupplierService.listCategories(),
      defaultSupplierService.listUnlinkedLegacySuppliers(),
    ])
      .then(
        ([
          rawClients,
          dirClients,
          inqs,
          qts,
          ops,
          supSummaries,
          supCats,
          legacySups,
        ]) => {
          if (!active) return;
          setClients(rawClients);
          setUnifiedClients(dirClients);
          setInquiries(inqs);
          setQuotes(qts);
          setSummaries(ops);
          setSupplierSummaries(supSummaries);
          setSupplierCategories(supCats);
          setLegacySuppliers(legacySups);
          setLoading(false);
        }
      )
      .catch(() => {
        if (!active) return;
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshToken]);

  const today = todayISO();

  const knownAssignees = useMemo(() => {
    const set = new Set<string>();
    clients.forEach((c) => c.assignedTo?.trim() && set.add(c.assignedTo.trim()));
    inquiries.forEach((i) => i.assignedTo?.trim() && set.add(i.assignedTo.trim()));
    quotes.forEach((q) => q.assignedTo?.trim() && set.add(q.assignedTo.trim()));
    summaries.forEach(
      (s) => s.operation.assignedTo?.trim() && set.add(s.operation.assignedTo.trim())
    );
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [clients, inquiries, quotes, summaries]);

  const overviewReport = useMemo(
    () =>
      computeAgencyCrmOverviewReport({
        clients,
        inquiries,
        quotes,
        operationSummaries: summaries,
        filters: {
          periodStart: overviewStart || undefined,
          periodEnd: overviewEnd || undefined,
        },
        referenceDateISO: today,
      }),
    [clients, inquiries, quotes, summaries, overviewStart, overviewEnd, today]
  );

  const detailedReport = useMemo(
    () =>
      computeAgencyCrmOverviewReport({
        clients,
        inquiries,
        quotes,
        operationSummaries: summaries,
        filters: {
          periodStart: reportStart || undefined,
          periodEnd: reportEnd || undefined,
          productType: reportProduct,
          assignedTo: reportAssignee,
        },
        referenceDateISO: today,
      }),
    [clients, inquiries, quotes, summaries, reportStart, reportEnd, reportProduct, reportAssignee, today]
  );

  // Follow-up & attention buckets for Overview & Funnel
  const pendingFollowUps = useMemo(() => {
    return inquiries
      .filter((inq) => {
        if (inq.archivedAt) return false;
        const isOpen = AGENCY_FUNNEL_STAGE_MAP[inq.stage]?.isOpen;
        if (!isOpen) return false;
        const bucket = classifyFollowUp(inq.nextFollowUp, today);
        return (
          bucket === 'atrasado' ||
          bucket === 'hoje' ||
          bucket === 'proximo' ||
          inq.stage === 'aguardando_cliente'
        );
      })
      .sort((a, b) => {
        const da = a.nextFollowUp?.date || '9999-12-31';
        const db = b.nextFollowUp?.date || '9999-12-31';
        return da.localeCompare(db);
      });
  }, [inquiries, today]);

  const openOpportunities = useMemo(
    () =>
      inquiries.filter(
        (i) => !i.archivedAt && AGENCY_FUNNEL_STAGE_MAP[i.stage]?.isOpen
      ),
    [inquiries]
  );

  const activeQuotes = useMemo(
    () => quotes.filter((q) => AGENCY_QUOTE_STATUS_MAP[q.status]?.isActive),
    [quotes]
  );

  const recentSales = useMemo(
    () => summaries.filter((s) => s.operation.isSale).slice(0, 6),
    [summaries]
  );

  // Filtered lists
  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    const qDigits = normalizeCPF(clientSearch);
    return unifiedClients.filter((c) => {
      if (clientOriginFilter !== 'todos' && c.origin !== clientOriginFilter) return false;
      if (
        clientAssigneeFilter !== 'todos' &&
        c.assignedTo.toLowerCase() !== clientAssigneeFilter.toLowerCase()
      ) {
        return false;
      }
      if (!q) return true;
      if (c.fullName.toLowerCase().includes(q)) return true;
      if (c.email.toLowerCase().includes(q)) return true;
      if (c.city.toLowerCase().includes(q)) return true;
      if (c.interestedDestinations.toLowerCase().includes(q)) return true;
      if (qDigits && c.cpf.includes(qDigits)) return true;
      if (qDigits && normalizeCPF(c.whatsapp).includes(qDigits)) return true;
      return false;
    });
  }, [unifiedClients, clientSearch, clientOriginFilter, clientAssigneeFilter]);

  const filteredInquiries = useMemo(() => {
    const q = funnelSearch.trim().toLowerCase();
    const qDigits = normalizeCPF(funnelSearch);
    return inquiries.filter((inq) => {
      if (!showArchivedInquiries && inq.archivedAt) return false;
      if (funnelStageFilter !== 'todos' && inq.stage !== funnelStageFilter) return false;
      if (
        funnelAssigneeFilter !== 'todos' &&
        inq.assignedTo.toLowerCase() !== funnelAssigneeFilter.toLowerCase()
      ) {
        return false;
      }
      if (followUpFilter !== 'todos') {
        const bucket = classifyFollowUp(inq.nextFollowUp, today);
        if (followUpFilter === 'aguardando_cliente') {
          if (inq.stage !== 'aguardando_cliente') return false;
        } else if (bucket !== followUpFilter) {
          return false;
        }
      }
      if (!q) return true;
      const hay = `${inq.code} ${inq.clientName} ${inq.destination} ${inq.description} ${inq.assignedTo}`.toLowerCase();
      if (hay.includes(q)) return true;
      if (qDigits && normalizeCPF(inq.clientPhone).includes(qDigits)) return true;
      return false;
    });
  }, [
    inquiries,
    showArchivedInquiries,
    funnelSearch,
    followUpFilter,
    funnelStageFilter,
    funnelAssigneeFilter,
    today,
  ]);

  const filteredQuotes = useMemo(() => {
    const q = quoteSearch.trim().toLowerCase();
    return quotes.filter((qt) => {
      if (quoteStatusFilter !== 'todos' && qt.status !== quoteStatusFilter) return false;
      if (quoteProductFilter !== 'todos' && qt.productType !== quoteProductFilter) return false;
      if (!q) return true;
      const hay = `${qt.code} ${qt.clientName} ${qt.destination} ${qt.description} ${qt.supplierName}`.toLowerCase();
      return hay.includes(q);
    });
  }, [quotes, quoteSearch, quoteStatusFilter, quoteProductFilter]);

  const legacyQuoteOps = useMemo(
    () =>
      summaries.filter(
        (s) => !s.operation.isSale && isAgencyActiveQuoteStatus(s.operation.status)
      ),
    [summaries]
  );

  const filteredSales = useMemo(() => {
    const q = salesSearch.trim().toLowerCase();
    const qDigits = normalizeCPF(salesSearch);
    return summaries.filter((s) => {
      const op = s.operation;
      if (!op.isSale && op.status !== 'cancelada') return false;

      if (salesFilter === 'confirmadas') {
        if (!s.isActiveSale) return false;
      } else if (salesFilter === 'pendente_cliente') {
        if (!s.isActiveSale || s.clientPendingBalanceCents <= 0) return false;
      } else if (salesFilter === 'pendente_fornecedor') {
        if (!s.isActiveSale || s.supplierPendingBalanceCents <= 0) return false;
      } else if (salesFilter === 'canceladas') {
        if (op.status !== 'cancelada') return false;
      }

      if (salesProductFilter !== 'todos' && op.productType !== salesProductFilter) {
        return false;
      }
      const refDate = getOperationFilterDateISO(op);
      if (salesPeriodStart && refDate < salesPeriodStart) return false;
      if (salesPeriodEnd && refDate > salesPeriodEnd) return false;

      if (q) {
        const hay = `${op.code} ${op.clientName} ${op.description} ${op.destination} ${op.supplierName} ${op.booking.locator} ${op.booking.confirmationCode}`.toLowerCase();
        const matchText = hay.includes(q);
        const matchDigits =
          Boolean(qDigits) &&
          (normalizeCPF(op.clientCpf).includes(qDigits) ||
            normalizeCPF(op.clientPhone).includes(qDigits));
        if (!matchText && !matchDigits) return false;
      }
      return true;
    });
  }, [
    summaries,
    salesSearch,
    salesFilter,
    salesProductFilter,
    salesPeriodStart,
    salesPeriodEnd,
  ]);

  const filteredSuppliers = useMemo(() => {
    const q = supplierSearch.trim().toLowerCase();
    const qDigits = normalizeTaxId(supplierSearch);
    const cityFilter = supplierCityStateFilter.trim().toLowerCase();

    return supplierSummaries.filter((row) => {
      const s = row.supplier;
      if (supplierStatusFilter !== 'todos' && s.status !== supplierStatusFilter) {
        return false;
      }
      if (
        supplierCategoryFilter !== 'todas' &&
        !s.categories.some(
          (c) => c.toLowerCase() === supplierCategoryFilter.toLowerCase()
        )
      ) {
        return false;
      }
      if (
        supplierServiceFilter !== 'todos' &&
        !s.offeredServices.includes(supplierServiceFilter)
      ) {
        return false;
      }
      if (cityFilter) {
        const loc = `${s.city} ${s.state} ${s.city}/${s.state}`.toLowerCase();
        if (!loc.includes(cityFilter)) return false;
      }
      if (!q) return true;

      const servicesText = s.offeredServices
        .map((id) => SUPPLIER_SERVICE_MAP[id]?.label || id)
        .join(' ')
        .toLowerCase();
      const hay = `${s.code} ${s.tradeName} ${s.legalName} ${s.representativeName} ${s.categories.join(' ')} ${servicesText} ${s.city} ${s.state}`.toLowerCase();
      if (hay.includes(q)) return true;
      if (qDigits && s.taxId.includes(qDigits)) return true;
      return false;
    });
  }, [
    supplierSummaries,
    supplierSearch,
    supplierCategoryFilter,
    supplierServiceFilter,
    supplierStatusFilter,
    supplierCityStateFilter,
  ]);

  const supplierOverviewMetrics = useMemo(() => {
    let activeCount = 0;
    let negotiatingCount = 0;
    let totalContractedCents = 0;
    let totalPendingCents = 0;
    let overdueCount = 0;
    for (const row of supplierSummaries) {
      if (row.supplier.status === 'ativo') activeCount++;
      if (row.supplier.status === 'em_negociacao') negotiatingCount++;
      totalContractedCents += row.totalContractedCents;
      totalPendingCents += row.totalPendingCents;
      overdueCount += row.overdueCount;
    }
    return {
      activeCount,
      negotiatingCount,
      totalContractedCents,
      totalPendingCents,
      overdueCount,
    };
  }, [supplierSummaries]);

  const pendingClientReceivables = useMemo(
    () =>
      summaries.filter(
        (s) => s.isActiveSale && s.clientPendingBalanceCents > 0
      ),
    [summaries]
  );

  const pendingSupplierPayablesAgency = useMemo(
    () =>
      summaries.filter(
        (s) => s.isActiveSale && s.supplierPendingBalanceCents > 0
      ),
    [summaries]
  );

  // Handlers
  const handleChangeInquiryStage = async (
    inq: AgencyInquiry,
    nextStage: AgencyFunnelStage
  ) => {
    if (nextStage === 'perdida') {
      setLostStageInquiry(inq);
      return;
    }
    const res = await defaultAgencyService.changeInquiryStage(inq.id, nextStage);
    if (res.error) {
      showToast('error', 'Erro ao mover etapa', res.error);
      return;
    }
    showToast(
      'success',
      'Etapa atualizada no funil',
      `${inq.code} → ${AGENCY_FUNNEL_STAGE_MAP[nextStage].label}`
    );
    onDataChanged();
  };

  const handleConfirmLostInquiry = async (reason?: string) => {
    if (!lostStageInquiry) return;
    const target = lostStageInquiry;
    setLostStageInquiry(null);
    const res = await defaultAgencyService.changeInquiryStage(target.id, 'perdida', {
      lossReason: reason,
    });
    if (res.error) {
      showToast('error', 'Motivo obrigatório', res.error);
      return;
    }
    showToast(
      'warning',
      'Oportunidade marcada como perdida',
      `${target.code} · ${reason}`
    );
    onDataChanged();
  };

  const handleToggleArchiveInquiry = async (inq: AgencyInquiry) => {
    const res = inq.archivedAt
      ? await defaultAgencyService.unarchiveInquiry(inq.id)
      : await defaultAgencyService.archiveInquiry(inq.id);
    if (res.error) {
      showToast('error', 'Não foi possível atualizar arquivo', res.error);
      return;
    }
    showToast(
      'info',
      inq.archivedAt ? 'Atendimento restaurado' : 'Atendimento arquivado',
      `${inq.code} · ${inq.clientName}`
    );
    onDataChanged();
  };

  const handleDuplicateQuote = async (qt: AgencyQuote) => {
    const res = await defaultAgencyService.duplicateQuote(qt.id);
    if (res.error || !res.quote) {
      showToast('error', 'Erro ao duplicar cotação', res.error);
      return;
    }
    showToast('success', 'Cotação duplicada', `${res.quote.code} pronta para revisão.`);
    onDataChanged();
    setQuoteModalState({ open: true, editingQuote: res.quote });
  };

  const handleCompleteFollowUp = async (inq: AgencyInquiry) => {
    const res = await defaultAgencyService.completeInquiryFollowUp(inq.id);
    if (res.error) {
      showToast('error', 'Erro ao concluir retorno', res.error);
      return;
    }
    showToast('success', 'Follow-up concluído', `${inq.code} · ${inq.clientName}`);
    onDataChanged();
  };

  const handleSaveFollowUpModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!followUpModalInquiry) return;
    const res = await defaultAgencyService.scheduleInquiryFollowUp(
      followUpModalInquiry.id,
      {
        date: fupDate,
        time: fupTime,
        reason: fupReason,
        notes: fupNotes,
      }
    );
    if (res.error) {
      showToast('error', 'Não foi possível agendar retorno', res.error);
      return;
    }
    showToast('success', 'Retorno agendado', `${followUpModalInquiry.clientName} · ${formatDateBR(fupDate)}`);
    setFollowUpModalInquiry(null);
    onDataChanged();
  };

  const handleQuickQuoteStatusChange = async (
    qt: AgencyQuote,
    nextStatus: AgencyQuoteStatus
  ) => {
    const res = await defaultAgencyService.changeQuoteStatus(qt.id, nextStatus);
    if (res.error) {
      showToast('error', 'Erro ao atualizar cotação', res.error);
      return;
    }
    showToast(
      'success',
      'Status da cotação atualizado',
      `${qt.code} · ${AGENCY_QUOTE_STATUS_MAP[nextStatus].label}`
    );
    onDataChanged();
  };

  const handleQuickSaleStatusChange = async (
    op: AgencyOperation,
    nextStatus: AgencyOperationStatus
  ) => {
    if (nextStatus === 'cancelada') {
      setCancellingOp(op);
      return;
    }
    const res = await defaultAgencyService.changeOperationStatus(op.id, nextStatus);
    if (res.error) {
      showToast('error', 'Erro ao atualizar situação', res.error);
      return;
    }
    showToast(
      'success',
      'Situação atualizada',
      `${op.code} · ${getAdaptiveSaleStatusLabel(nextStatus, op.productType)}`
    );
    onDataChanged();
  };

  const handleConfirmCancelInline = async (reason?: string) => {
    if (!cancellingOp) return;
    const target = cancellingOp;
    setCancellingOp(null);
    const res = await defaultAgencyService.changeOperationStatus(
      target.id,
      'cancelada',
      { cancellationReason: reason }
    );
    if (res.error) {
      showToast('error', 'Não foi possível cancelar', res.error);
      return;
    }
    showToast('warning', 'Venda cancelada', `${target.code} · histórico preservado.`);
    onDataChanged();
  };

  const openClientProfile = (entry: UnifiedClientDirectoryEntry) => {
    setClientModalState({
      open: true,
      mode: 'profile',
      entry,
      target: null,
    });
  };

  const handleLinkLegacyCluster = async (
    supplierId: string,
    legacyName: string
  ) => {
    setLinkingLegacyName(legacyName);
    const res = await defaultSupplierService.linkLegacyRecordsToSupplier(
      supplierId,
      legacyName
    );
    setLinkingLegacyName(null);
    if (res.error) {
      showToast('error', 'Erro ao vincular histórico', res.error);
      return;
    }
    showToast(
      'success',
      'Histórico vinculado ao fornecedor',
      `${res.updatedCount} registro(s) conectado(s) sem alterar valores.`
    );
    onDataChanged();
  };

  return (
    <div className="space-y-5">
      {/* Cabeçalho Principal + 5 Ações Rápidas dentro da Aba Única */}
      <section className="welcome-row">
        <div>
          <div className="eyebrow">
            <Plane className="w-3.5 h-3.5" />
            <span>CRM, Funil, Cotações e Vendas em Aba Única</span>
          </div>
          <h1>
            <span>Agência</span>
          </h1>
          <p>
            Central comercial completa: clientes, atendimentos, follow-ups, cotações, reservas, pagamentos e resultados em um só lugar.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full xl:w-auto">
          <button
            type="button"
            onClick={() =>
              setInquiryModalState({ open: true, initialStage: 'novo_contato' })
            }
            className="odyssey-btn-outline h-10 px-3 text-xs w-full sm:w-auto"
          >
            <MessageSquarePlus className="w-4 h-4 text-sky-400 shrink-0" />
            Novo atendimento
          </button>

          <button
            type="button"
            onClick={() => setClientModalState({ open: true, mode: 'create' })}
            className="odyssey-btn-outline h-10 px-3 text-xs w-full sm:w-auto"
          >
            <UserPlus className="w-4 h-4 text-sky-400 shrink-0" />
            Novo cliente
          </button>

          <button
            type="button"
            onClick={() =>
              setInquiryModalState({ open: true, initialStage: 'levantamento' })
            }
            className="odyssey-btn-outline h-10 px-3 text-xs w-full sm:w-auto"
          >
            <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
            Nova oportunidade
          </button>

          <button
            type="button"
            onClick={() => setQuoteModalState({ open: true })}
            className="odyssey-btn-outline h-10 px-3 text-xs w-full sm:w-auto"
          >
            <FileSpreadsheet className="w-4 h-4 text-sky-400 shrink-0" />
            Nova cotação
          </button>

          <button
            type="button"
            onClick={() => setQuickSaleModal({ open: true, editingOp: null })}
            className="col-span-2 sm:col-span-1 odyssey-btn-primary h-10 px-4 text-xs w-full sm:w-auto"
          >
            <Plus className="w-4 h-4 shrink-0" />
            Nova venda
          </button>
        </div>
      </section>

      {/* Navegação Interna Única da Aba Agência */}
      {!selectedOperationId && !selectedSupplierId && (
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="view-tabs overflow-x-auto max-w-full" role="tablist" aria-label="Áreas da Agência">
            <button
              type="button"
              aria-pressed={activeView === 'overview'}
              onClick={() => setActiveView('overview')}
            >
              Visão geral
            </button>
            <button
              type="button"
              aria-pressed={activeView === 'clients'}
              onClick={() => setActiveView('clients')}
              className="tabular-nums"
            >
              CRM e clientes ({unifiedClients.length})
            </button>
            <button
              type="button"
              aria-pressed={activeView === 'funnel'}
              onClick={() => setActiveView('funnel')}
              className="tabular-nums"
            >
              Atendimentos e oportunidades ({openOpportunities.length})
            </button>
            <button
              type="button"
              aria-pressed={activeView === 'quotes_sales'}
              onClick={() => setActiveView('quotes_sales')}
              className="tabular-nums"
            >
              Cotações e vendas ({quotes.length + overviewReport.confirmedSalesCount})
            </button>
            <button
              type="button"
              aria-pressed={activeView === 'suppliers'}
              onClick={() => setActiveView('suppliers')}
              className="tabular-nums"
            >
              Fornecedores ({supplierSummaries.length})
            </button>
            <button
              type="button"
              aria-pressed={activeView === 'finance'}
              onClick={() => setActiveView('finance')}
            >
              Financeiro e resultados
            </button>
          </div>
        </div>
      )}

      {selectedOperationId ? (
        <AgencyOperationDetailPanel
          operationId={selectedOperationId}
          refreshToken={refreshToken}
          onBack={() => setSelectedOperationId(null)}
          onEditQuick={(op) => setQuickSaleModal({ open: true, editingOp: op })}
          onConvertQuote={(op) => setConvertState({ open: true, operation: op })}
          onOpenClientHistory={(target) =>
            setClientModalState({ open: true, mode: 'profile', target })
          }
          onOpenSupplierProfile={(supId) => {
            setSelectedOperationId(null);
            setActiveView('suppliers');
            setSelectedSupplierId(supId);
          }}
          onDataChanged={onDataChanged}
        />
      ) : selectedSupplierId ? (
        <SupplierProfilePanel
          supplierId={selectedSupplierId}
          refreshToken={refreshToken}
          onBack={() => setSelectedSupplierId(null)}
          onOpenAgencyOperation={(opId) => {
            setSelectedSupplierId(null);
            setSelectedOperationId(opId);
          }}
          onDataChanged={onDataChanged}
        />
      ) : loading ? (
        <section className="content-band py-12 text-center text-xs text-slate-400">
          Carregando operações e CRM da Agência...
        </section>
      ) : (
        <>
          {/* ==============================================================
              ÁREA 1: VISÃO GERAL DA AGÊNCIA (12 KPIs + PRIORIDADES)
              ============================================================== */}
          {activeView === 'overview' && (
            <div className="space-y-5">
              {/* Filtro de Período */}
              <section className="content-band flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-slate-300">
                  <strong className="text-white">Resumo da operação comercial</strong> — acompanhe clientes, funil, cotações, retornos e resultados financeiros.
                </div>
                <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center w-full sm:w-auto">
                  <label className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-1.5 text-xs text-slate-400">
                    <span>De</span>
                    <input
                      type="date"
                      value={overviewStart}
                      onChange={(e) => setOverviewStart(e.target.value)}
                      className="odyssey-input w-full sm:w-auto font-mono text-xs px-2.5"
                    />
                  </label>
                  <label className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-1.5 text-xs text-slate-400">
                    <span>Até</span>
                    <input
                      type="date"
                      value={overviewEnd}
                      onChange={(e) => setOverviewEnd(e.target.value)}
                      className="odyssey-input w-full sm:w-auto font-mono text-xs px-2.5"
                    />
                  </label>
                  {(overviewStart || overviewEnd) && (
                    <button
                      type="button"
                      onClick={() => {
                        setOverviewStart('');
                        setOverviewEnd('');
                      }}
                      className="odyssey-btn-outline h-9 px-3 text-xs"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Limpar
                    </button>
                  )}
                </div>
              </section>

              {/* 12 Indicadores Reais em 3 faixas de 4 */}
              <section className="metrics metrics-4" aria-label="Indicadores de clientes e funil">
                <div className="metric">
                  <div className="metric-label">
                    <span>Total de clientes</span>
                    <Users />
                  </div>
                  <div className="metric-value tabular-nums">
                    {overviewReport.totalClientsCount}
                  </div>
                  <div className="metric-caption">Base central unificada</div>
                </div>

                <div className="metric">
                  <div className="metric-label">
                    <span>Novos clientes no período</span>
                    <UserPlus />
                  </div>
                  <div className="metric-value tabular-nums">
                    {overviewReport.newClientsInPeriodCount}
                  </div>
                  <div className="metric-caption">Primeiro contato no recorte</div>
                </div>

                <div className="metric">
                  <div className="metric-label">
                    <span>Atendimentos em andamento</span>
                    <MessageSquarePlus />
                  </div>
                  <div className="metric-value tabular-nums">
                    {overviewReport.inquiriesInProgressCount}
                  </div>
                  <div className="metric-caption">Em qualificação ou negociação</div>
                </div>

                <div className="metric">
                  <div className="metric-label">
                    <span>Oportunidades abertas</span>
                    <GitBranch />
                  </div>
                  <div className="metric-value tabular-nums">
                    {overviewReport.openOpportunitiesCount}
                  </div>
                  <div className="metric-caption">
                    {overviewReport.followUpsOverdueCount > 0
                      ? `${overviewReport.followUpsOverdueCount} retorno(s) atrasado(s)`
                      : `${overviewReport.followUpsTodayCount} retorno(s) hoje`}
                  </div>
                </div>
              </section>

              <section className="metrics metrics-4" aria-label="Indicadores de cotações e vendas">
                <div className="metric">
                  <div className="metric-label">
                    <span>Cotações em andamento</span>
                    <FileSpreadsheet />
                  </div>
                  <div className="metric-value tabular-nums">
                    {overviewReport.quotesInProgressCount}
                  </div>
                  <div className="metric-caption">Em elaboração ou negociação</div>
                </div>

                <div className="metric">
                  <div className="metric-label">
                    <span>Aguardando resposta</span>
                    <Clock />
                  </div>
                  <div className="metric-value tabular-nums">
                    {overviewReport.quotesAwaitingResponseCount}
                  </div>
                  <div className="metric-caption">
                    Conversão: {overviewReport.quoteConversionRatePercent}%
                  </div>
                </div>

                <div className="metric">
                  <div className="metric-label">
                    <span>Vendas confirmadas</span>
                    <CheckCircle2 />
                  </div>
                  <div className="metric-value tabular-nums">
                    {overviewReport.confirmedSalesCount}
                  </div>
                  <div className="metric-caption">Apenas vendas fechadas</div>
                </div>

                <div className="metric">
                  <div className="metric-label">
                    <span>Total vendido</span>
                    <DollarSign />
                  </div>
                  <div className="metric-value money-value tabular-nums">
                    {formatBRL(overviewReport.totalSoldCents)}
                  </div>
                  <div className="metric-caption">Faturamento contratado</div>
                </div>
              </section>

              <section className="metrics metrics-4" aria-label="Indicadores financeiros">
                <div className="metric">
                  <div className="metric-label">
                    <span>Total recebido</span>
                    <Wallet />
                  </div>
                  <div className="metric-value money-value positive tabular-nums">
                    {formatBRL(overviewReport.totalReceivedCents)}
                  </div>
                  <div className="metric-caption">Líquido de estornos</div>
                </div>

                <div className="metric">
                  <div className="metric-label">
                    <span>Pendente dos clientes</span>
                    <Clock />
                  </div>
                  <div
                    className={`metric-value money-value tabular-nums ${
                      overviewReport.totalClientPendingCents > 0 ? 'warning-text' : ''
                    }`}
                  >
                    {formatBRL(overviewReport.totalClientPendingCents)}
                  </div>
                  <div className="metric-caption">Saldo a receber</div>
                </div>

                <div className="metric">
                  <div className="metric-label">
                    <span>Pendente com fornecedores</span>
                    <Building2 />
                  </div>
                  <div
                    className={`metric-value money-value tabular-nums ${
                      overviewReport.totalSupplierPendingCents > 0 ? 'warning-text' : ''
                    }`}
                  >
                    {formatBRL(overviewReport.totalSupplierPendingCents)}
                  </div>
                  <div className="metric-caption">
                    Pago: {formatBRL(overviewReport.totalSupplierPaidCents)}
                  </div>
                </div>

                <div className="metric">
                  <div className="metric-label">
                    <span>Resultado bruto estimado</span>
                    <TrendingUp />
                  </div>
                  <div
                    className={`metric-value money-value tabular-nums ${
                      overviewReport.estimatedProfitCents >= 0 ? 'positive' : 'danger-text'
                    }`}
                  >
                    {formatBRL(overviewReport.estimatedProfitCents)}
                  </div>
                  <div className="metric-caption tabular-nums">
                    Margem média: {overviewReport.averageMarginPercent}%
                  </div>
                </div>
              </section>

              {/* Painel Operacional Priorizado */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Retornos / Follow-ups Pendentes */}
                <section className="content-band space-y-3">
                  <div className="section-heading">
                    <h2>
                      <CalendarClock />
                      Retornos e follow-ups pendentes ({pendingFollowUps.length})
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveView('funnel')}
                      className="section-link"
                    >
                      Ver funil completo
                    </button>
                  </div>

                  {pendingFollowUps.length === 0 ? (
                    <p className="text-xs text-slate-400 py-4">
                      Nenhum retorno atrasado ou agendado no momento.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {pendingFollowUps.slice(0, 5).map((inq) => {
                        const bucket = classifyFollowUp(inq.nextFollowUp, today);
                        return (
                          <div
                            key={inq.id}
                            className="rounded-xl border border-white/10 bg-white/[0.03] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-mono text-[11px] text-sky-300 font-semibold">
                                  {inq.code}
                                </span>
                                <span className="text-xs font-semibold text-white truncate">
                                  {inq.clientName}
                                </span>
                                {bucket === 'atrasado' && (
                                  <span className="status-badge status-cancelled">
                                    <span className="dot" />
                                    Atrasado ({formatDateBR(inq.nextFollowUp?.date || '')})
                                  </span>
                                )}
                                {bucket === 'hoje' && (
                                  <span className="status-badge status-attention">
                                    <span className="dot" />
                                    Retorno hoje
                                  </span>
                                )}
                                {bucket === 'proximo' && inq.nextFollowUp && (
                                  <span className="status-badge status-scheduled">
                                    <span className="dot" />
                                    {formatDateBR(inq.nextFollowUp.date)}
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-400 truncate">
                                {inq.nextFollowUp?.reason || inq.destination || inq.description || 'Aguardando retorno do cliente'}
                              </p>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {inq.nextFollowUp && inq.nextFollowUp.status === 'pendente' && (
                                <button
                                  type="button"
                                  onClick={() => handleCompleteFollowUp(inq)}
                                  className="odyssey-btn-outline h-8 px-2.5 text-[11px] text-emerald-300"
                                >
                                  Concluir
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  setInquiryModalState({ open: true, editingInquiry: inq })
                                }
                                className="odyssey-btn-outline h-8 px-2.5 text-[11px]"
                              >
                                Abrir
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Oportunidades que precisam de atenção */}
                <section className="content-band space-y-3">
                  <div className="section-heading">
                    <h2>
                      <GitBranch />
                      Oportunidades em andamento ({openOpportunities.length})
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveView('funnel')}
                      className="section-link"
                    >
                      Abrir quadro
                    </button>
                  </div>

                  {openOpportunities.length === 0 ? (
                    <p className="text-xs text-slate-400 py-4">
                      Nenhuma oportunidade aberta no funil. Clique em &ldquo;Novo atendimento&rdquo; para iniciar.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {openOpportunities.slice(0, 5).map((inq) => (
                        <div
                          key={inq.id}
                          className="rounded-xl border border-white/10 bg-white/[0.03] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-semibold text-white truncate">
                                {inq.clientName}
                              </span>
                              <AgencyFunnelStageLabel stage={inq.stage} />
                            </div>
                            <p className="text-[11px] text-slate-400 truncate">
                              {AGENCY_PRODUCT_MAP[inq.productType].shortLabel}
                              {inq.destination ? ` · ${inq.destination}` : ''}
                              {inq.assignedTo ? ` · ${inq.assignedTo}` : ''}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              setQuoteModalState({ open: true, fromInquiry: inq })
                            }
                            className="odyssey-btn-outline h-8 px-2.5 text-[11px] shrink-0"
                          >
                            Criar cotação
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Cotações ativas */}
                <section className="content-band space-y-3">
                  <div className="section-heading">
                    <h2>
                      <FileSpreadsheet />
                      Cotações em andamento ({activeQuotes.length})
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveView('quotes_sales');
                        setQuotesSalesSubTab('quotes');
                      }}
                      className="section-link"
                    >
                      Ver cotações
                    </button>
                  </div>

                  {activeQuotes.length === 0 ? (
                    <p className="text-xs text-slate-400 py-4">
                      Nenhuma cotação ativa no momento.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {activeQuotes.slice(0, 5).map((qt) => (
                        <div
                          key={qt.id}
                          className="rounded-xl border border-white/10 bg-white/[0.03] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono text-[11px] text-sky-300 font-semibold">
                                {qt.code}
                              </span>
                              <span className="text-xs font-semibold text-white truncate">
                                {qt.clientName}
                              </span>
                              <AgencyQuoteStatusLabel status={qt.status} />
                            </div>
                            <p className="text-[11px] text-slate-400 truncate">
                              {qt.destination || qt.description || AGENCY_PRODUCT_MAP[qt.productType].shortLabel}
                              {' · '}
                              <span className="font-mono text-slate-200">
                                {formatBRL(qt.proposedPriceCents)}
                              </span>
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => setConvertState({ open: true, quote: qt })}
                            className="odyssey-btn-primary h-8 px-2.5 text-[11px] shrink-0"
                          >
                            Converter
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Vendas recentes */}
                <section className="content-band space-y-3">
                  <div className="section-heading">
                    <h2>
                      <Briefcase />
                      Vendas recentes ({recentSales.length})
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveView('quotes_sales');
                        setQuotesSalesSubTab('sales');
                      }}
                      className="section-link"
                    >
                      Ver vendas e reservas
                    </button>
                  </div>

                  {recentSales.length === 0 ? (
                    <p className="text-xs text-slate-400 py-4">
                      Nenhuma venda confirmada registrada ainda.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {recentSales.map((s) => (
                        <button
                          key={s.operation.id}
                          type="button"
                          onClick={() => setSelectedOperationId(s.operation.id)}
                          className="w-full text-left rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.06] p-3 flex flex-wrap items-center justify-between gap-2.5 transition-colors"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono text-[11px] text-sky-300 font-semibold">
                                {s.operation.code}
                              </span>
                              <span className="text-xs font-semibold text-white truncate">
                                {s.operation.clientName}
                              </span>
                              <AgencyOperationStatusLabel
                                status={s.operation.status}
                                productType={s.operation.productType}
                              />
                            </div>
                            <p className="text-[11px] text-slate-400 truncate">
                              {s.operation.destination || s.operation.description || AGENCY_PRODUCT_MAP[s.operation.productType].shortLabel}
                            </p>
                          </div>
                          <div className="text-right font-mono text-xs shrink-0">
                            <div className="text-white font-semibold">
                              {formatBRL(s.effectiveSaleValueCents)}
                            </div>
                            <div className="text-[10.5px] text-emerald-400">
                              Lucro {formatBRL(s.estimatedProfitCents)}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>
          )}

          {/* ==============================================================
              ÁREA 2: CRM E CLIENTES
              ============================================================== */}
          {activeView === 'clients' && (
            <section className="content-band space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="section-heading">
                  <div>
                    <h2>
                      <Users />
                      CRM e clientes ({filteredClients.length})
                    </h2>
                    <p>
                      Base central unificada compartilhada com Excursões (com detecção automática de duplicidades por CPF, telefone e e-mail).
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setClientModalState({ open: true, mode: 'create' })}
                  className="odyssey-btn-primary h-9 px-3.5 text-xs shrink-0"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Novo cliente
                </button>
              </div>

              <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2.5">
                <div className="relative flex-1 min-w-0 sm:min-w-[240px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={clientSearch}
                    onChange={(e) => setClientSearch(e.target.value)}
                    placeholder="Buscar por nome, CPF, WhatsApp, e-mail, cidade ou destino..."
                    className="odyssey-input pl-10 text-xs"
                  />
                </div>

                <select
                  value={clientOriginFilter}
                  onChange={(e) =>
                    setClientOriginFilter(e.target.value as 'todos' | AgencyLeadOrigin)
                  }
                  className="odyssey-select w-full sm:w-auto sm:min-w-[160px] text-xs"
                  aria-label="Filtrar por origem"
                >
                  <option value="todos">Origem: todas</option>
                  {Object.entries(AGENCY_LEAD_ORIGIN_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>

                <select
                  value={clientAssigneeFilter}
                  onChange={(e) => setClientAssigneeFilter(e.target.value)}
                  className="odyssey-select w-full sm:w-auto sm:min-w-[165px] text-xs"
                  aria-label="Filtrar por responsável"
                >
                  <option value="todos">Responsável: todos</option>
                  {knownAssignees.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </div>

              {filteredClients.length === 0 ? (
                <div className="empty-state">
                  <Users className="w-10 h-10" />
                  <h3>Nenhum cliente encontrado</h3>
                  <p>
                    Cadastre rapidamente um novo cliente ou ajuste a busca acima. Passageiros das Excursões também aparecem aqui automaticamente.
                  </p>
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="occupancy-table">
                      <thead>
                        <tr>
                          <th>Cliente</th>
                          <th>Contato / CPF</th>
                          <th>Origem / Cidade</th>
                          <th>Interesses / Responsável</th>
                          <th className="text-right">Ações</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredClients.map((entry) => (
                          <tr
                            key={entry.key}
                            onClick={() => openClientProfile(entry)}
                            className="cursor-pointer"
                          >
                            <td>
                              <div className="font-semibold text-white">
                                {entry.fullName}
                              </div>
                              {entry.excursionOriginNames.length > 0 && (
                                <small className="text-sky-300">
                                  Excursão: {entry.excursionOriginNames.join(', ')}
                                </small>
                              )}
                            </td>
                            <td className="font-mono text-xs">
                              <div>{entry.whatsapp || entry.phone || 'Sem telefone'}</div>
                              {entry.cpf && (
                                <small>{formatCPF(entry.cpf)}</small>
                              )}
                            </td>
                            <td className="text-xs">
                              <div>
                                {entry.origin
                                  ? AGENCY_LEAD_ORIGIN_LABELS[entry.origin]
                                  : entry.source === 'excursao_direto'
                                    ? 'Excursão (leitura)'
                                    : 'Cadastro central'}
                              </div>
                              {entry.city && (
                                <small>
                                  {entry.city}
                                  {entry.state ? `/${entry.state}` : ''}
                                </small>
                              )}
                            </td>
                            <td className="text-xs">
                              <div className="truncate max-w-[200px]">
                                {entry.interestedDestinations || '—'}
                              </div>
                              {entry.assignedTo && (
                                <small>Resp.: {entry.assignedTo}</small>
                              )}
                            </td>
                            <td
                              className="text-right whitespace-nowrap"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setInquiryModalState({
                                      open: true,
                                      initialStage: 'novo_contato',
                                      prefillClient: {
                                        clientId: entry.clientId,
                                        fullName: entry.fullName,
                                        phone: entry.whatsapp || entry.phone,
                                        email: entry.email,
                                        cpf: entry.cpf,
                                      },
                                    })
                                  }
                                  className="odyssey-btn-outline h-8 px-2.5 text-[11px]"
                                >
                                  + Atendimento
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openClientProfile(entry)}
                                  className="odyssey-btn-primary h-8 px-2.5 text-[11px]"
                                >
                                  Perfil
                                </button>
                                {entry.source === 'central' && entry.clientId && (
                                  <button
                                    type="button"
                                    onClick={() => setDeleteClientId(entry.clientId!)}
                                    title="Excluir cliente"
                                    aria-label={`Excluir cliente ${entry.fullName}`}
                                    className="odyssey-btn-outline h-8 px-2 text-red-300 border-red-400/25 hover:bg-red-500/15"
                                  >
                                    <Trash2 className="w-3.5 h-3.5 text-red-400" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="occupancy-mobile-list">
                    {filteredClients.map((entry) => (
                      <div
                        key={entry.key}
                        onClick={() => openClientProfile(entry)}
                        className="occupancy-mobile-card cursor-pointer"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-white truncate">
                              {entry.fullName}
                            </div>
                            <div className="text-xs text-slate-300 font-mono">
                              {entry.whatsapp || entry.phone || 'Sem telefone'}
                              {entry.cpf ? ` · ${formatCPF(entry.cpf)}` : ''}
                            </div>
                          </div>
                          {entry.origin && (
                            <span className="status-badge status-neutral">
                              {AGENCY_LEAD_ORIGIN_LABELS[entry.origin]}
                            </span>
                          )}
                        </div>
                        {entry.excursionOriginNames.length > 0 && (
                          <div className="text-[11px] text-sky-300">
                            Excursão: {entry.excursionOriginNames.join(', ')}
                          </div>
                        )}
                        <div
                          className="flex items-center justify-end gap-2 pt-2 border-t border-white/10"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setInquiryModalState({
                                open: true,
                                initialStage: 'novo_contato',
                                prefillClient: {
                                  clientId: entry.clientId,
                                  fullName: entry.fullName,
                                  phone: entry.whatsapp || entry.phone,
                                  email: entry.email,
                                  cpf: entry.cpf,
                                },
                              })
                            }
                            className="odyssey-btn-outline h-9 px-3 text-xs"
                          >
                            + Atendimento
                          </button>
                          <button
                            type="button"
                            onClick={() => openClientProfile(entry)}
                            className="odyssey-btn-primary h-9 px-3 text-xs"
                          >
                            Ver perfil
                          </button>
                          {entry.source === 'central' && entry.clientId && (
                            <button
                              type="button"
                              onClick={() => setDeleteClientId(entry.clientId!)}
                              title="Excluir cliente"
                              aria-label={`Excluir cliente ${entry.fullName}`}
                              className="odyssey-btn-outline h-9 px-2.5 text-xs text-red-300 border-red-400/25 hover:bg-red-500/15"
                            >
                              <Trash2 className="w-3.5 h-3.5 text-red-400" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </section>
          )}

          {/* ==============================================================
              ÁREA 3: ATENDIMENTOS, OPORTUNIDADES, FUNIL E FOLLOW-UP
              ============================================================== */}
          {activeView === 'funnel' && (
            <div className="space-y-4">
              <section className="content-band space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="section-heading">
                    <div>
                      <h2>
                        <GitBranch />
                        Atendimentos e funil de vendas ({filteredInquiries.length})
                      </h2>
                      <p>
                        Acompanhe cada contato do primeiro atendimento até o fechamento com histórico cronológico e retornos agendados.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="view-tabs" role="group" aria-label="Modo de exibição do funil">
                      <button
                        type="button"
                        aria-pressed={funnelDisplay === 'board'}
                        onClick={() => setFunnelDisplay('board')}
                      >
                        <LayoutGrid className="w-3.5 h-3.5 inline mr-1" />
                        Funil visual
                      </button>
                      <button
                        type="button"
                        aria-pressed={funnelDisplay === 'list'}
                        onClick={() => setFunnelDisplay('list')}
                      >
                        <List className="w-3.5 h-3.5 inline mr-1" />
                        Lista e retornos
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setInquiryModalState({ open: true, initialStage: 'novo_contato' })
                      }
                      className="odyssey-btn-primary h-9 px-3.5 text-xs"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Novo atendimento
                    </button>
                  </div>
                </div>

                {/* Filtros de Follow-up + busca */}
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 pt-2 border-t border-white/10">
                  <div className="view-tabs overflow-x-auto max-w-full">
                    {(
                      [
                        ['todos', 'Todos'],
                        ['atrasado', `Atrasados (${overviewReport.followUpsOverdueCount})`],
                        ['hoje', `Hoje (${overviewReport.followUpsTodayCount})`],
                        ['proximo', `Próximos (${overviewReport.followUpsUpcomingCount})`],
                        ['aguardando_cliente', 'Aguardando cliente'],
                      ] as const
                    ).map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        aria-pressed={followUpFilter === k}
                        onClick={() => setFollowUpFilter(k)}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2">
                    <div className="relative flex-1 min-w-0 sm:min-w-[200px]">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="search"
                        value={funnelSearch}
                        onChange={(e) => setFunnelSearch(e.target.value)}
                        placeholder="Buscar cliente, destino ou código..."
                        className="odyssey-input pl-9 text-xs"
                      />
                    </div>
                    <select
                      value={funnelStageFilter}
                      onChange={(e) =>
                        setFunnelStageFilter(e.target.value as 'todos' | AgencyFunnelStage)
                      }
                      className="odyssey-select w-full sm:w-auto sm:min-w-[165px] text-xs"
                    >
                      <option value="todos">Etapa: todas</option>
                      {AGENCY_FUNNEL_STAGES.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.label}
                        </option>
                      ))}
                    </select>
                    <select
                      value={funnelAssigneeFilter}
                      onChange={(e) => setFunnelAssigneeFilter(e.target.value)}
                      className="odyssey-select w-full sm:w-auto sm:min-w-[155px] text-xs"
                    >
                      <option value="todos">Responsável: todos</option>
                      {knownAssignees.map((a) => (
                        <option key={a} value={a}>
                          {a}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      aria-pressed={showArchivedInquiries}
                      onClick={() => setShowArchivedInquiries((v) => !v)}
                      className={`odyssey-btn-outline h-9 px-3 text-xs shrink-0 ${
                        showArchivedInquiries
                          ? 'border-sky-400/50 bg-sky-500/15 text-sky-200'
                          : ''
                      }`}
                    >
                      <Archive className="w-3.5 h-3.5" />
                      {showArchivedInquiries ? 'Ocultar arquivados' : 'Mostrar arquivados'}
                    </button>
                  </div>
                </div>
              </section>

              {funnelDisplay === 'board' ? (
                /* Quadro Visual de 9 Etapas */
                <div className="flex gap-3 overflow-x-auto pb-2 snap-x">
                  {AGENCY_FUNNEL_STAGES.map((stageMeta) => {
                    const cards = filteredInquiries.filter(
                      (inq) => inq.stage === stageMeta.id
                    );
                    return (
                      <div
                        key={stageMeta.id}
                        className="min-w-[250px] w-[78vw] sm:w-[285px] sm:min-w-[275px] max-w-[295px] shrink-0 snap-start rounded-2xl border border-white/10 bg-slate-900/55 p-3 flex flex-col gap-2.5"
                      >
                        <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
                          <span className="text-xs font-semibold text-white truncate">
                            {stageMeta.label}
                          </span>
                          <span className="font-mono text-[11px] px-2 py-0.5 rounded-full bg-white/10 text-slate-200">
                            {cards.length}
                          </span>
                        </div>

                        {cards.length === 0 ? (
                          <div className="py-6 text-center text-[11px] text-slate-500">
                            Sem registros
                          </div>
                        ) : (
                          <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-0.5">
                            {cards.map((inq) => {
                              const bucket = classifyFollowUp(inq.nextFollowUp, today);
                              return (
                                <div
                                  key={inq.id}
                                  className="rounded-xl border border-white/10 bg-white/[0.04] hover:border-sky-400/35 p-3 space-y-2 transition-colors"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <div className="font-mono text-[10.5px] text-sky-300">
                                        {inq.code} · {AGENCY_PRODUCT_MAP[inq.productType].shortLabel}
                                      </div>
                                      <div className="text-xs font-semibold text-white truncate">
                                        {inq.clientName}
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setInquiryModalState({
                                          open: true,
                                          editingInquiry: inq,
                                        })
                                      }
                                      className="text-[11px] text-sky-400 hover:text-sky-300 shrink-0"
                                    >
                                      Editar
                                    </button>
                                  </div>

                                  {(inq.destination || inq.description) && (
                                    <p className="text-[11px] text-slate-300 line-clamp-2">
                                      {inq.destination ? `${inq.destination}` : ''}
                                      {inq.destination && inq.description ? ' — ' : ''}
                                      {inq.description}
                                    </p>
                                  )}

                                  {inq.nextFollowUp && inq.nextFollowUp.status === 'pendente' && (
                                    <div
                                      className={`rounded-lg px-2 py-1 text-[10.5px] flex items-center justify-between gap-1.5 ${
                                        bucket === 'atrasado'
                                          ? 'bg-red-500/15 text-red-200 border border-red-400/30'
                                          : bucket === 'hoje'
                                            ? 'bg-amber-500/15 text-amber-200 border border-amber-400/30'
                                            : 'bg-sky-500/10 text-sky-200 border border-sky-400/20'
                                      }`}
                                    >
                                      <span className="truncate">
                                        {bucket === 'atrasado' && (
                                          <AlertTriangle className="w-3 h-3 inline mr-1" />
                                        )}
                                        Retorno {formatDateBR(inq.nextFollowUp.date)}: {inq.nextFollowUp.reason}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => handleCompleteFollowUp(inq)}
                                        className="underline shrink-0"
                                      >
                                        Ok
                                      </button>
                                    </div>
                                  )}

                                  <div className="space-y-1.5 pt-1 border-t border-white/10">
                                    <select
                                      value={inq.stage}
                                      onChange={(e) =>
                                        handleChangeInquiryStage(
                                          inq,
                                          e.target.value as AgencyFunnelStage
                                        )
                                      }
                                      className="odyssey-select text-[11px] min-h-8 h-8 py-0 px-2"
                                      aria-label={`Etapa de ${inq.code}`}
                                    >
                                      {AGENCY_FUNNEL_STAGES.map((st) => (
                                        <option key={st.id} value={st.id}>
                                          {st.label}
                                        </option>
                                      ))}
                                    </select>

                                    <div className="flex items-center justify-between gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setFollowUpModalInquiry(inq);
                                          setFupDate(todayISO());
                                          setFupTime('');
                                          setFupReason('');
                                          setFupNotes('');
                                        }}
                                        className="odyssey-btn-outline h-7 px-2 text-[10.5px] flex-1"
                                      >
                                        <CalendarClock className="w-3 h-3" />
                                        Retorno
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setQuoteModalState({
                                            open: true,
                                            fromInquiry: inq,
                                          })
                                        }
                                        className="odyssey-btn-primary h-7 px-2 text-[10.5px] flex-1"
                                      >
                                        + Cotação
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleToggleArchiveInquiry(inq)}
                                        title={inq.archivedAt ? 'Desarquivar' : 'Arquivar'}
                                        className="odyssey-btn-outline h-7 px-2 text-[10.5px]"
                                      >
                                        <Archive className="w-3 h-3" />
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                /* Lista e Follow-ups */
                <section className="content-band space-y-3">
                  {filteredInquiries.length === 0 ? (
                    <div className="empty-state">
                      <GitBranch className="w-10 h-10" />
                      <h3>Nenhum atendimento encontrado</h3>
                      <p>Crie um atendimento rápido ou ajuste os filtros de etapa e retorno.</p>
                    </div>
                  ) : (
                    <>
                      <div className="overflow-x-auto">
                        <table className="occupancy-table">
                          <thead>
                            <tr>
                              <th>Atendimento / Cliente</th>
                              <th>Produto / Destino</th>
                              <th>Etapa</th>
                              <th>Próximo retorno</th>
                              <th>Responsável</th>
                              <th className="text-right">Ações</th>
                            </tr>
                          </thead>
                          <tbody>
                            {filteredInquiries.map((inq) => {
                              const bucket = classifyFollowUp(inq.nextFollowUp, today);
                              return (
                                <tr key={inq.id}>
                                  <td>
                                    <div className="flex items-center gap-2">
                                      <span className="font-mono text-[11px] text-sky-300">
                                        {inq.code}
                                      </span>
                                      <span className="font-semibold text-white">
                                        {inq.clientName}
                                      </span>
                                    </div>
                                    <small>{inq.description || AGENCY_LEAD_ORIGIN_LABELS[inq.channel]}</small>
                                  </td>
                                  <td className="text-xs">
                                    <div>{AGENCY_PRODUCT_MAP[inq.productType].shortLabel}</div>
                                    <small>{inq.destination || 'Destino a definir'}</small>
                                  </td>
                                  <td>
                                    <select
                                      value={inq.stage}
                                      onChange={(e) =>
                                        handleChangeInquiryStage(
                                          inq,
                                          e.target.value as AgencyFunnelStage
                                        )
                                      }
                                      className="odyssey-select text-[11px] min-h-8 h-8 py-0 px-2 w-auto min-w-[165px]"
                                    >
                                      {AGENCY_FUNNEL_STAGES.map((st) => (
                                        <option key={st.id} value={st.id}>
                                          {st.label}
                                        </option>
                                      ))}
                                    </select>
                                  </td>
                                  <td className="text-xs">
                                    {inq.nextFollowUp && inq.nextFollowUp.status === 'pendente' ? (
                                      <div className="space-y-0.5">
                                        <span
                                          className={`font-mono ${
                                            bucket === 'atrasado'
                                              ? 'text-red-400 font-semibold'
                                              : bucket === 'hoje'
                                                ? 'text-amber-300 font-semibold'
                                                : 'text-sky-300'
                                          }`}
                                        >
                                          {formatDateBR(inq.nextFollowUp.date)}
                                          {inq.nextFollowUp.time ? ` ${inq.nextFollowUp.time}` : ''}
                                        </span>
                                        <small>{inq.nextFollowUp.reason}</small>
                                      </div>
                                    ) : (
                                      <span className="text-slate-500">Sem retorno agendado</span>
                                    )}
                                  </td>
                                  <td className="text-xs text-slate-300">
                                    {inq.assignedTo || '—'}
                                  </td>
                                  <td className="text-right whitespace-nowrap">
                                    <div className="inline-flex items-center gap-1.5">
                                      {inq.nextFollowUp && inq.nextFollowUp.status === 'pendente' ? (
                                        <button
                                          type="button"
                                          onClick={() => handleCompleteFollowUp(inq)}
                                          className="odyssey-btn-outline h-8 px-2.5 text-[11px] text-emerald-300"
                                        >
                                          Concluir retorno
                                        </button>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setFollowUpModalInquiry(inq);
                                            setFupDate(todayISO());
                                            setFupTime('');
                                            setFupReason('');
                                            setFupNotes('');
                                          }}
                                          className="odyssey-btn-outline h-8 px-2.5 text-[11px]"
                                        >
                                          Agendar retorno
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setQuoteModalState({
                                            open: true,
                                            fromInquiry: inq,
                                          })
                                        }
                                        className="odyssey-btn-primary h-8 px-2.5 text-[11px]"
                                      >
                                        Criar cotação
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setInquiryModalState({
                                            open: true,
                                            editingInquiry: inq,
                                          })
                                        }
                                        className="odyssey-btn-outline h-8 px-2.5 text-[11px]"
                                      >
                                        Editar
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleToggleArchiveInquiry(inq)}
                                        className="odyssey-btn-outline h-8 px-2.5 text-[11px]"
                                      >
                                        {inq.archivedAt ? 'Restaurar' : 'Arquivar'}
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      <div className="occupancy-mobile-list">
                        {filteredInquiries.map((inq) => (
                          <div key={inq.id} className="occupancy-mobile-card">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="font-mono text-[11px] text-sky-300">
                                  {inq.code}
                                </div>
                                <div className="text-sm font-semibold text-white">
                                  {inq.clientName}
                                </div>
                                <div className="text-xs text-slate-300">
                                  {AGENCY_PRODUCT_MAP[inq.productType].shortLabel}
                                  {inq.destination ? ` · ${inq.destination}` : ''}
                                </div>
                              </div>
                              <AgencyFunnelStageLabel stage={inq.stage} />
                            </div>
                            <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                              <button
                                type="button"
                                onClick={() =>
                                  setInquiryModalState({ open: true, editingInquiry: inq })
                                }
                                className="odyssey-btn-outline h-9 px-3 text-xs flex-1"
                              >
                                Abrir
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setQuoteModalState({ open: true, fromInquiry: inq })
                                }
                                className="odyssey-btn-primary h-9 px-3 text-xs flex-1"
                              >
                                Criar cotação
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </section>
              )}
            </div>
          )}

          {/* ==============================================================
              ÁREA 4: COTAÇÕES E VENDAS
              ============================================================== */}
          {activeView === 'quotes_sales' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="view-tabs" role="tablist" aria-label="Cotações e vendas">
                  <button
                    type="button"
                    aria-pressed={quotesSalesSubTab === 'quotes'}
                    onClick={() => setQuotesSalesSubTab('quotes')}
                    className="tabular-nums"
                  >
                    Cotações e propostas ({quotes.length})
                  </button>
                  <button
                    type="button"
                    aria-pressed={quotesSalesSubTab === 'sales'}
                    onClick={() => setQuotesSalesSubTab('sales')}
                    className="tabular-nums"
                  >
                    Vendas e reservas ({filteredSales.length})
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => setQuoteModalState({ open: true })}
                    className="odyssey-btn-outline h-9 px-3 text-xs flex-1 sm:flex-none"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    Nova cotação
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuickSaleModal({ open: true, editingOp: null })}
                    className="odyssey-btn-primary h-9 px-3.5 text-xs flex-1 sm:flex-none"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    Nova venda direta
                  </button>
                </div>
              </div>

              {quotesSalesSubTab === 'quotes' && (
            <section className="content-band space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="section-heading">
                  <div>
                    <h2>
                      <FileSpreadsheet />
                      Cotações e propostas ({filteredQuotes.length})
                    </h2>
                    <p>
                      Compare fornecedores, registre revisões de preço mantendo o histórico e converta em venda com 1 clique.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setQuoteModalState({ open: true })}
                  className="odyssey-btn-primary h-9 px-3.5 text-xs shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Nova cotação
                </button>
              </div>

              <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2.5">
                <div className="relative flex-1 min-w-0 sm:min-w-[230px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={quoteSearch}
                    onChange={(e) => setQuoteSearch(e.target.value)}
                    placeholder="Buscar cotação, cliente, destino ou fornecedor..."
                    className="odyssey-input pl-10 text-xs"
                  />
                </div>

                <select
                  value={quoteStatusFilter}
                  onChange={(e) =>
                    setQuoteStatusFilter(e.target.value as 'todos' | AgencyQuoteStatus)
                  }
                  className="odyssey-select w-full sm:w-auto sm:min-w-[175px] text-xs"
                >
                  <option value="todos">Status: todos</option>
                  {AGENCY_QUOTE_STATUSES.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.label}
                    </option>
                  ))}
                </select>

                <select
                  value={quoteProductFilter}
                  onChange={(e) =>
                    setQuoteProductFilter(e.target.value as 'todos' | AgencyProductType)
                  }
                  className="odyssey-select w-full sm:w-auto sm:min-w-[175px] text-xs"
                >
                  <option value="todos">Produto: todos</option>
                  {AGENCY_PRODUCTS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>

              {filteredQuotes.length === 0 && legacyQuoteOps.length === 0 ? (
                <div className="empty-state">
                  <FileSpreadsheet className="w-10 h-10" />
                  <h3>Nenhuma cotação registrada</h3>
                  <p>
                    Crie uma cotação avulsa ou diretamente a partir de um atendimento no funil.
                  </p>
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="occupancy-table">
                      <thead>
                        <tr>
                          <th>Cotação / Cliente</th>
                          <th>Produto / Fornecedor</th>
                          <th>Status</th>
                          <th>Proposto / Lucro est.</th>
                          <th>Validade</th>
                          <th className="text-right">Ações</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredQuotes.map((qt) => {
                          const profit = qt.proposedPriceCents - qt.estimatedCostCents;
                          const linkedOp = qt.convertedOperationId
                            ? summaries.find(
                                (s) => s.operation.id === qt.convertedOperationId
                              )?.operation
                            : undefined;
                          const canConvert =
                            !qt.convertedOperationId &&
                            qt.status !== 'recusada' &&
                            qt.status !== 'expirada';
                          return (
                            <tr key={qt.id}>
                              <td>
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-mono text-[11px] text-sky-300 font-semibold">
                                    {qt.code}
                                  </span>
                                  <span className="font-semibold text-white">
                                    {qt.clientName}
                                  </span>
                                  {linkedOp?.status === 'cancelada' && (
                                    <span className="status-badge status-cancelled">
                                      <span className="dot" />
                                      Venda cancelada ({linkedOp.code})
                                    </span>
                                  )}
                                </div>
                                <small>
                                  {qt.description || qt.destination || 'Sem descrição'}
                                  {qt.history.length > 1
                                    ? ` · ${qt.history.length} reg. histórico`
                                    : ''}
                                </small>
                              </td>
                              <td className="text-xs">
                                <div>
                                  {AGENCY_PRODUCT_MAP[qt.productType].shortLabel}
                                  {qt.destination ? ` · ${qt.destination}` : ''}
                                </div>
                                <small>{qt.supplierName || 'Fornecedor a definir'}</small>
                              </td>
                              <td>
                                <select
                                  value={qt.status}
                                  onChange={(e) =>
                                    handleQuickQuoteStatusChange(
                                      qt,
                                      e.target.value as AgencyQuoteStatus
                                    )
                                  }
                                  disabled={Boolean(qt.convertedOperationId)}
                                  className="odyssey-select text-[11px] min-h-8 h-8 py-0 px-2 w-auto min-w-[165px]"
                                >
                                  {AGENCY_QUOTE_STATUSES.map((st) => (
                                    <option key={st.id} value={st.id}>
                                      {st.label}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="font-mono whitespace-nowrap">
                                <div className="text-white font-semibold">
                                  {formatBRL(qt.proposedPriceCents)}
                                </div>
                                <div
                                  className={`text-[11px] ${
                                    profit >= 0 ? 'text-emerald-400' : 'text-red-400'
                                  }`}
                                >
                                  Lucro est. {formatBRL(profit)}
                                </div>
                              </td>
                              <td className="font-mono text-xs whitespace-nowrap">
                                {qt.validUntil ? formatDateBR(qt.validUntil) : '—'}
                              </td>
                              <td className="text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  {qt.convertedOperationId ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setSelectedOperationId(qt.convertedOperationId!)
                                      }
                                      className={`odyssey-btn-outline h-8 px-2.5 text-[11px] ${
                                        linkedOp?.status === 'cancelada'
                                          ? 'text-red-300'
                                          : 'text-emerald-300'
                                      }`}
                                    >
                                      {linkedOp?.status === 'cancelada'
                                        ? 'Ver venda cancelada'
                                        : 'Abrir venda'}
                                    </button>
                                  ) : (
                                    canConvert && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setConvertState({ open: true, quote: qt })
                                        }
                                        className="odyssey-btn-primary h-8 px-2.5 text-[11px]"
                                      >
                                        <ArrowRightCircle className="w-3.5 h-3.5" />
                                        Converter em venda
                                      </button>
                                    )
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleDuplicateQuote(qt)}
                                    title="Duplicar cotação"
                                    className="odyssey-btn-outline h-8 px-2.5 text-[11px]"
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                    Duplicar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setQuoteModalState({ open: true, editingQuote: qt })
                                    }
                                    className="odyssey-btn-outline h-8 px-2.5 text-[11px]"
                                  >
                                    Revisar
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}

                        {/* Compatibilidade com cotações legadas em AgencyOperation */}
                        {legacyQuoteOps.map((s) => (
                          <tr key={s.operation.id}>
                            <td>
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-[11px] text-sky-300 font-semibold">
                                  {s.operation.code}
                                </span>
                                <span className="font-semibold text-white">
                                  {s.operation.clientName}
                                </span>
                              </div>
                              <small>{s.operation.description || 'Cotação'}</small>
                            </td>
                            <td className="text-xs">
                              <div>{AGENCY_PRODUCT_MAP[s.operation.productType].shortLabel}</div>
                              <small>{s.operation.supplierName || '—'}</small>
                            </td>
                            <td>
                              <AgencyOperationStatusLabel status={s.operation.status} />
                            </td>
                            <td className="font-mono">
                              <div className="text-white font-semibold">
                                {formatBRL(s.effectiveSaleValueCents)}
                              </div>
                              <div className="text-[11px] text-emerald-400">
                                Lucro est. {formatBRL(s.estimatedProfitCents)}
                              </div>
                            </td>
                            <td className="font-mono text-xs">—</td>
                            <td className="text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConvertState({ open: true, operation: s.operation })
                                  }
                                  className="odyssey-btn-primary h-8 px-2.5 text-[11px]"
                                >
                                  Converter em venda
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setSelectedOperationId(s.operation.id)}
                                  className="odyssey-btn-outline h-8 px-2.5 text-[11px]"
                                >
                                  Abrir
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="occupancy-mobile-list">
                    {filteredQuotes.map((qt) => {
                      const linkedOp = qt.convertedOperationId
                        ? summaries.find(
                            (s) => s.operation.id === qt.convertedOperationId
                          )?.operation
                        : undefined;
                      const canConvert =
                        !qt.convertedOperationId &&
                        qt.status !== 'recusada' &&
                        qt.status !== 'expirada';
                      return (
                        <div key={qt.id} className="occupancy-mobile-card">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-mono text-[11px] text-sky-300 font-semibold">
                                {qt.code}
                              </span>
                              <div className="text-sm font-semibold text-white truncate">
                                {qt.clientName}
                              </div>
                              <div className="text-xs text-slate-300 truncate">
                                {qt.destination || qt.description}
                              </div>
                              {linkedOp?.status === 'cancelada' && (
                                <span className="status-badge status-cancelled mt-1">
                                  <span className="dot" />
                                  Venda cancelada ({linkedOp.code})
                                </span>
                              )}
                            </div>
                            <AgencyQuoteStatusLabel status={qt.status} />
                          </div>
                          <div className="flex justify-between text-xs font-mono pt-2 border-t border-white/10">
                            <span className="text-white font-semibold">
                              {formatBRL(qt.proposedPriceCents)}
                            </span>
                            <span className="text-emerald-400">
                              Lucro {formatBRL(qt.proposedPriceCents - qt.estimatedCostCents)}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 pt-2 border-t border-white/10">
                            <button
                              type="button"
                              onClick={() => handleDuplicateQuote(qt)}
                              className="odyssey-btn-outline h-9 px-3 text-xs"
                            >
                              Duplicar
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setQuoteModalState({ open: true, editingQuote: qt })
                              }
                              className="odyssey-btn-outline h-9 px-3 text-xs flex-1"
                            >
                              Revisar
                            </button>
                            {canConvert && (
                              <button
                                type="button"
                                onClick={() => setConvertState({ open: true, quote: qt })}
                                className="odyssey-btn-primary h-9 px-3 text-xs flex-1"
                              >
                                Converter
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {legacyQuoteOps.map((s) => (
                      <div key={s.operation.id} className="occupancy-mobile-card">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-mono text-[11px] text-sky-300 font-semibold">
                              {s.operation.code}
                            </span>
                            <div className="text-sm font-semibold text-white truncate">
                              {s.operation.clientName}
                            </div>
                            <div className="text-xs text-slate-300 truncate">
                              {s.operation.description || 'Cotação'}
                            </div>
                          </div>
                          <AgencyOperationStatusLabel status={s.operation.status} />
                        </div>
                        <div className="flex justify-between text-xs font-mono pt-2 border-t border-white/10">
                          <span className="text-white font-semibold">
                            {formatBRL(s.effectiveSaleValueCents)}
                          </span>
                          <span className="text-emerald-400">
                            Lucro {formatBRL(s.estimatedProfitCents)}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 pt-2 border-t border-white/10">
                          <button
                            type="button"
                            onClick={() => setSelectedOperationId(s.operation.id)}
                            className="odyssey-btn-outline h-9 px-3 text-xs flex-1"
                          >
                            Abrir
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConvertState({ open: true, operation: s.operation })
                            }
                            className="odyssey-btn-primary h-9 px-3 text-xs flex-1"
                          >
                            Converter em venda
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </section>
              )}

              {quotesSalesSubTab === 'sales' && (
            <div className="space-y-5">
              {/* Filtros da lista de vendas */}
              <section className="content-band space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="relative flex-1 min-w-0 lg:max-w-lg">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={salesSearch}
                      onChange={(e) => setSalesSearch(e.target.value)}
                      placeholder="Pesquisar código, cliente, destino, fornecedor ou localizador..."
                      className="odyssey-input pl-10 text-xs"
                    />
                  </div>

                  <div className="view-tabs overflow-x-auto max-w-full">
                    {(
                      [
                        ['todas', 'Todas'],
                        ['confirmadas', 'Ativas'],
                        ['pendente_cliente', 'Receber cliente'],
                        ['pendente_fornecedor', 'Pagar fornecedor'],
                        ['canceladas', 'Canceladas'],
                      ] as const
                    ).map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        aria-pressed={salesFilter === k}
                        onClick={() => setSalesFilter(k)}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2.5 pt-2 border-t border-white/10">
                  <select
                    value={salesProductFilter}
                    onChange={(e) =>
                      setSalesProductFilter(e.target.value as 'todos' | AgencyProductType)
                    }
                    className="odyssey-select w-full sm:w-auto sm:min-w-[180px] text-xs"
                  >
                    <option value="todos">Produto: todos</option>
                    {AGENCY_PRODUCTS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>

                  <input
                    type="date"
                    value={salesPeriodStart}
                    onChange={(e) => setSalesPeriodStart(e.target.value)}
                    className="odyssey-input w-full sm:w-auto font-mono text-xs"
                    aria-label="Vendas data inicial"
                  />
                  <input
                    type="date"
                    value={salesPeriodEnd}
                    onChange={(e) => setSalesPeriodEnd(e.target.value)}
                    className="odyssey-input w-full sm:w-auto font-mono text-xs"
                    aria-label="Vendas data final"
                  />

                  <button
                    type="button"
                    onClick={() => setQuickSaleModal({ open: true, editingOp: null })}
                    className="odyssey-btn-primary w-full sm:w-auto h-9 px-3.5 text-xs sm:ml-auto"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Nova venda direta
                  </button>
                </div>
              </section>

              {/* Lista de Vendas & Operações */}
              <section className="content-band space-y-3">
                <div className="section-heading">
                  <div>
                    <h2>
                      <Briefcase />
                      Vendas e reservas da Agência ({filteredSales.length})
                    </h2>
                    <p>
                      Clique em qualquer venda para gerenciar reserva, vouchers, recebimentos parciais do cliente e pagamentos a fornecedores.
                    </p>
                  </div>
                </div>

                {filteredSales.length === 0 ? (
                  <div className="empty-state">
                    <Briefcase className="w-10 h-10" />
                    <h3>Nenhuma venda encontrada</h3>
                    <p>
                      Converta uma cotação aprovada ou clique em &ldquo;Nova venda direta&rdquo; para registrar um fechamento.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="overflow-x-auto">
                      <table className="occupancy-table">
                        <thead>
                          <tr>
                            <th>Venda / Cliente</th>
                            <th>Produto / Destino</th>
                            <th>Data</th>
                            <th>Situação</th>
                            <th>Venda / Lucro</th>
                            <th>Cliente (Rec. / Pend.)</th>
                            <th>Fornecedor (Pend.)</th>
                            <th className="text-right">Ações</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredSales.map((s) => {
                            const op = s.operation;
                            const prod = AGENCY_PRODUCT_MAP[op.productType];
                            return (
                              <tr
                                key={op.id}
                                onClick={() => setSelectedOperationId(op.id)}
                                className="cursor-pointer"
                              >
                                <td>
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono text-[11px] text-sky-300 font-semibold">
                                      {op.code}
                                    </span>
                                    <span className="truncate max-w-[175px]">
                                      {op.clientName}
                                    </span>
                                  </div>
                                  <small className="truncate max-w-[220px]">
                                    {op.description || 'Sem descrição'}
                                    {op.booking.locator ? ` · Loc. ${op.booking.locator}` : ''}
                                  </small>
                                </td>
                                <td>
                                  <div className="text-slate-100 font-medium">
                                    {prod.shortLabel}
                                  </div>
                                  <small>{op.destination || op.supplierName || '—'}</small>
                                </td>
                                <td className="font-mono text-xs whitespace-nowrap">
                                  {op.travelStartDate ? formatDateBR(op.travelStartDate) : '—'}
                                </td>
                                <td onClick={(e) => e.stopPropagation()}>
                                  <select
                                    value={op.status}
                                    onChange={(e) =>
                                      handleQuickSaleStatusChange(
                                        op,
                                        e.target.value as AgencyOperationStatus
                                      )
                                    }
                                    className="odyssey-select text-[11px] min-h-8 h-8 py-0 px-2 w-auto min-w-[175px]"
                                  >
                                    {AGENCY_SALE_STATUS_IDS.map((stId) => (
                                      <option key={stId} value={stId}>
                                        {getAdaptiveSaleStatusLabel(stId, op.productType)}
                                      </option>
                                    ))}
                                  </select>
                                </td>
                                <td className="font-mono whitespace-nowrap">
                                  <div className="text-white font-semibold">
                                    {formatBRL(s.effectiveSaleValueCents)}
                                  </div>
                                  <div
                                    className={`text-[11px] ${
                                      s.estimatedProfitCents >= 0
                                        ? 'text-emerald-400'
                                        : 'text-red-400'
                                    }`}
                                  >
                                    Lucro {formatBRL(s.estimatedProfitCents)}
                                  </div>
                                </td>
                                <td className="font-mono whitespace-nowrap">
                                  {s.isActiveSale ? (
                                    <>
                                      <div className="text-emerald-400 text-[11.5px]">
                                        Rec. {formatBRL(s.clientNetReceivedCents)}
                                      </div>
                                      <div
                                        className={`text-[11px] ${
                                          s.clientPendingBalanceCents > 0
                                            ? 'text-amber-300'
                                            : 'text-slate-400'
                                        }`}
                                      >
                                        Pend. {formatBRL(s.clientPendingBalanceCents)}
                                      </div>
                                    </>
                                  ) : (
                                    <AgencyClientPaymentStatusLabel
                                      status={s.clientPaymentStatus}
                                    />
                                  )}
                                </td>
                                <td className="font-mono whitespace-nowrap">
                                  {s.isActiveSale ? (
                                    <>
                                      <div
                                        className={`text-[11.5px] ${
                                          s.isSupplierOverdue
                                            ? 'text-red-400 font-semibold'
                                            : s.supplierPendingBalanceCents > 0
                                              ? 'text-amber-300'
                                              : 'text-slate-300'
                                        }`}
                                      >
                                        {formatBRL(s.supplierPendingBalanceCents)}
                                      </div>
                                      <small className="truncate max-w-[120px]">
                                        {op.supplierName || 'Fornecedor n/d'}
                                      </small>
                                    </>
                                  ) : (
                                    <span className="text-[11px] text-slate-400">—</span>
                                  )}
                                </td>
                                <td
                                  className="text-right whitespace-nowrap"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <button
                                    type="button"
                                    onClick={() => setSelectedOperationId(op.id)}
                                    className="odyssey-btn-outline h-8 px-2.5 text-[11px]"
                                  >
                                    Abrir
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    <div className="occupancy-mobile-list">
                      {filteredSales.map((s) => {
                        const op = s.operation;
                        return (
                          <div
                            key={op.id}
                            onClick={() => setSelectedOperationId(op.id)}
                            className="occupancy-mobile-card cursor-pointer"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <span className="font-mono text-[11px] text-sky-300 font-semibold">
                                  {op.code} · {AGENCY_PRODUCT_MAP[op.productType].shortLabel}
                                </span>
                                <div className="text-sm font-semibold text-white truncate">
                                  {op.clientName}
                                </div>
                                <div className="text-xs text-slate-300 truncate">
                                  {op.description || op.destination}
                                </div>
                              </div>
                              <AgencyOperationStatusLabel
                                status={op.status}
                                productType={op.productType}
                              />
                            </div>
                            <div className="grid grid-cols-2 gap-2 text-xs font-mono pt-2 border-t border-white/10">
                              <div>
                                <span className="text-[10.5px] text-slate-400 font-sans block">
                                  Venda / Lucro
                                </span>
                                <span className="text-white font-semibold">
                                  {formatBRL(s.effectiveSaleValueCents)}
                                </span>{' '}
                                <span className="text-emerald-400">
                                  ({formatBRL(s.estimatedProfitCents)})
                                </span>
                              </div>
                              <div>
                                <span className="text-[10.5px] text-slate-400 font-sans block">
                                  Pend. cliente / forn.
                                </span>
                                <span className="text-amber-300">
                                  {formatBRL(s.clientPendingBalanceCents)}
                                </span>{' '}
                                /{' '}
                                <span className="text-slate-200">
                                  {formatBRL(s.supplierPendingBalanceCents)}
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </section>
            </div>
              )}
            </div>
          )}

          {/* ==============================================================
              ÁREA 5: FORNECEDORES (CADASTRO CENTRALIZADO E FICHA COMPLETA)
              ============================================================== */}
          {activeView === 'suppliers' && (
            <div className="space-y-5">
              {/* KPIs consolidados de fornecedores */}
              <section className="metrics" aria-label="Indicadores de fornecedores">
                <div className="metric">
                  <div className="metric-label">
                    <span>Cadastrados</span>
                    <Building2 />
                  </div>
                  <div className="metric-value tabular-nums">
                    {supplierSummaries.length}
                  </div>
                  <div className="metric-caption">Base centralizada</div>
                </div>

                <div className="metric">
                  <div className="metric-label">
                    <span>Ativos</span>
                    <CheckCircle2 />
                  </div>
                  <div className="metric-value positive tabular-nums">
                    {supplierOverviewMetrics.activeCount}
                  </div>
                  <div className="metric-caption">Disponíveis nas operações</div>
                </div>

                <div className="metric">
                  <div className="metric-label">
                    <span>Em negociação</span>
                    <Clock />
                  </div>
                  <div className="metric-value tabular-nums">
                    {supplierOverviewMetrics.negotiatingCount}
                  </div>
                  <div className="metric-caption">Acordo em andamento</div>
                </div>

                <div className="metric">
                  <div className="metric-label">
                    <span>Total contratado</span>
                    <DollarSign />
                  </div>
                  <div className="metric-value money-value tabular-nums">
                    {formatBRL(supplierOverviewMetrics.totalContractedCents)}
                  </div>
                  <div className="metric-caption">Agência + Excursões</div>
                </div>

                <div className="metric">
                  <div className="metric-label">
                    <span>Saldo a pagar</span>
                    <Wallet />
                  </div>
                  <div
                    className={`metric-value money-value tabular-nums ${
                      supplierOverviewMetrics.overdueCount > 0
                        ? 'danger-text'
                        : supplierOverviewMetrics.totalPendingCents > 0
                          ? 'warning-text'
                          : 'positive'
                    }`}
                  >
                    {formatBRL(supplierOverviewMetrics.totalPendingCents)}
                  </div>
                  <div className="metric-caption">
                    {supplierOverviewMetrics.overdueCount > 0
                      ? `${supplierOverviewMetrics.overdueCount} vencimento(s) em atraso`
                      : 'Sem atrasos registrados'}
                  </div>
                </div>
              </section>

              {/* Vínculo seguro de fornecedores legados em texto livre */}
              {legacySuppliers.length > 0 && (
                <section className="content-band border-amber-400/30! bg-amber-500/[0.05]! space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <Link2 className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                      <div>
                        <h3 className="text-xs font-semibold text-amber-200">
                          Registros legados encontrados sem vínculo centralizado ({legacySuppliers.length})
                        </h3>
                        <p className="text-[11px] text-slate-300">
                          Estes nomes já existem em operações anteriores da Agência ou Excursões. Vincule sem alterar nenhum valor ou histórico financeiro.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {legacySuppliers.map((cluster) => {
                      const totalRefs =
                        cluster.agencyQuotesCount +
                        cluster.agencyOpsCount +
                        cluster.excursionExpensesCount +
                        cluster.excursionTransportsCount;
                      return (
                        <div
                          key={cluster.name}
                          className="rounded-xl border border-white/10 bg-black/25 px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-white truncate">
                              {cluster.name}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {totalRefs} registro(s):{' '}
                              {[
                                cluster.agencyQuotesCount > 0 &&
                                  `${cluster.agencyQuotesCount} cotação(ões)`,
                                cluster.agencyOpsCount > 0 &&
                                  `${cluster.agencyOpsCount} venda(s) Agência`,
                                cluster.excursionExpensesCount > 0 &&
                                  `${cluster.excursionExpensesCount} custo(s) Excursão`,
                                cluster.excursionTransportsCount > 0 &&
                                  `${cluster.excursionTransportsCount} transporte(s)`,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {cluster.suggestedSupplier ? (
                              <button
                                type="button"
                                disabled={linkingLegacyName === cluster.name}
                                onClick={() =>
                                  handleLinkLegacyCluster(
                                    cluster.suggestedSupplier!.id,
                                    cluster.name
                                  )
                                }
                                className="odyssey-btn-primary h-8 px-3 text-[11px]"
                              >
                                Vincular a {cluster.suggestedSupplier.tradeName}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  setSupplierModalState({
                                    open: true,
                                    initialMode: 'quick',
                                    prefillTradeName: cluster.name,
                                    autoLinkLegacyName: cluster.name,
                                  })
                                }
                                className="odyssey-btn-outline h-8 px-3 text-[11px] text-sky-300"
                              >
                                <Plus className="w-3 h-3" />
                                Cadastrar e vincular
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Diretório centralizado de fornecedores */}
              <section className="content-band space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="section-heading">
                    <div>
                      <h2>
                        <Building2 />
                        Fornecedores centralizados ({filteredSuppliers.length})
                      </h2>
                      <p>
                        Base única conectada a cotações, vendas da Agência e custos/transportes das Excursões.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setSupplierModalState({ open: true, initialMode: 'quick' })
                      }
                      className="odyssey-btn-primary h-9 px-3.5 text-xs shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Novo fornecedor
                    </button>
                  </div>
                </div>

                {/* Busca e filtros avançados */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
                  <div className="relative lg:col-span-4">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={supplierSearch}
                      onChange={(e) => setSupplierSearch(e.target.value)}
                      placeholder="Buscar por nome, CPF/CNPJ, categoria ou serviço..."
                      className="odyssey-input pl-10 text-xs"
                    />
                  </div>

                  <select
                    value={supplierCategoryFilter}
                    onChange={(e) => setSupplierCategoryFilter(e.target.value)}
                    className="odyssey-select lg:col-span-3 text-xs"
                    aria-label="Filtrar por categoria"
                  >
                    <option value="todas">Categoria: todas</option>
                    {supplierCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>

                  <select
                    value={supplierServiceFilter}
                    onChange={(e) =>
                      setSupplierServiceFilter(
                        e.target.value as 'todos' | SupplierServiceType
                      )
                    }
                    className="odyssey-select lg:col-span-2 text-xs"
                    aria-label="Filtrar por serviço"
                  >
                    <option value="todos">Serviço: todos</option>
                    {SUPPLIER_SERVICES.map((srv) => (
                      <option key={srv.id} value={srv.id}>
                        {srv.label}
                      </option>
                    ))}
                  </select>

                  <select
                    value={supplierStatusFilter}
                    onChange={(e) =>
                      setSupplierStatusFilter(
                        e.target.value as 'todos' | SupplierStatus
                      )
                    }
                    className="odyssey-select lg:col-span-1 text-xs"
                    aria-label="Filtrar por status"
                  >
                    <option value="todos">Status</option>
                    {SUPPLIER_STATUSES.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.label}
                      </option>
                    ))}
                  </select>

                  <input
                    type="text"
                    value={supplierCityStateFilter}
                    onChange={(e) => setSupplierCityStateFilter(e.target.value)}
                    placeholder="Cidade / UF"
                    className="odyssey-input lg:col-span-2 text-xs"
                    aria-label="Filtrar por cidade ou estado"
                  />
                </div>

                {filteredSuppliers.length === 0 ? (
                  <div className="empty-state">
                    <Building2 className="w-10 h-10" />
                    <h3>Nenhum fornecedor encontrado</h3>
                    <p>
                      {supplierSummaries.length === 0
                        ? 'Cadastre operadoras, consolidadoras, hotéis, transportadoras ou guias para agilizar cotações e controlar pagamentos.'
                        : 'Ajuste os filtros de busca, categoria, serviço, status ou cidade.'}
                    </p>
                    {supplierSummaries.length === 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setSupplierModalState({ open: true, initialMode: 'quick' })
                        }
                        className="odyssey-btn-primary h-9 px-4 text-xs mt-2"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Cadastrar primeiro fornecedor
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="overflow-x-auto">
                      <table className="occupancy-table">
                        <thead>
                          <tr>
                            <th>Fornecedor</th>
                            <th>Categorias e serviços</th>
                            <th>Contato / Local</th>
                            <th>Operações</th>
                            <th>Contas a pagar</th>
                            <th>Status</th>
                            <th className="text-right">Ações</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredSuppliers.map((row) => {
                            const s = row.supplier;
                            return (
                              <tr
                                key={s.id}
                                onClick={() => setSelectedSupplierId(s.id)}
                                className="cursor-pointer"
                              >
                                <td>
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono text-[11px] text-sky-300 font-semibold">
                                      {s.code}
                                    </span>
                                    <span className="font-semibold text-white">
                                      {s.tradeName}
                                    </span>
                                  </div>
                                  <small className="font-mono">
                                    {s.taxId
                                      ? formatTaxId(s.taxId)
                                      : s.legalName || 'Cadastro rápido'}
                                  </small>
                                </td>
                                <td className="text-xs">
                                  <div className="text-slate-100 truncate max-w-[210px]">
                                    {s.categories.length > 0
                                      ? s.categories.join(', ')
                                      : 'Sem categoria'}
                                  </div>
                                  <small className="truncate max-w-[220px]">
                                    {s.offeredServices.length > 0
                                      ? s.offeredServices
                                          .map(
                                            (id) =>
                                              SUPPLIER_SERVICE_MAP[id]?.shortLabel || id
                                          )
                                          .join(' · ')
                                      : formatCommissionSummary(s.commercialTerms)}
                                  </small>
                                </td>
                                <td className="text-xs">
                                  <div className="font-mono text-slate-200">
                                    {s.whatsapp || s.phone || s.email || 'Sem contato'}
                                  </div>
                                  <small>
                                    {s.representativeName
                                      ? `Rep: ${s.representativeName}`
                                      : ''}
                                    {s.representativeName && s.city ? ' · ' : ''}
                                    {s.city
                                      ? `${s.city}${s.state ? `/${s.state}` : ''}`
                                      : !s.representativeName
                                        ? '—'
                                        : ''}
                                  </small>
                                </td>
                                <td className="font-mono text-xs whitespace-nowrap">
                                  <div className="text-slate-200">
                                    {row.quotesCount} cot. · {row.salesCount} venda(s)
                                  </div>
                                  <small>
                                    {row.excursionsCount} exc. · {row.excursionExpensesCount} desp.
                                  </small>
                                </td>
                                <td className="font-mono text-xs whitespace-nowrap">
                                  <div
                                    className={`font-semibold ${
                                      row.overdueCount > 0
                                        ? 'text-red-400'
                                        : row.totalPendingCents > 0
                                          ? 'text-amber-300'
                                          : 'text-emerald-400'
                                    }`}
                                  >
                                    Pend. {formatBRL(row.totalPendingCents)}
                                  </div>
                                  <small>
                                    Contr. {formatBRL(row.totalContractedCents)}
                                  </small>
                                </td>
                                <td>
                                  <SupplierStatusLabel status={s.status} />
                                </td>
                                <td
                                  className="text-right whitespace-nowrap"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setSupplierModalState({
                                          open: true,
                                          editingSupplier: s,
                                          initialMode: 'full',
                                        })
                                      }
                                      className="odyssey-btn-outline h-8 px-2.5 text-[11px]"
                                    >
                                      Editar
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setSelectedSupplierId(s.id)}
                                      className="odyssey-btn-primary h-8 px-2.5 text-[11px]"
                                    >
                                      Ficha
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    <div className="occupancy-mobile-list">
                      {filteredSuppliers.map((row) => {
                        const s = row.supplier;
                        return (
                          <div
                            key={s.id}
                            onClick={() => setSelectedSupplierId(s.id)}
                            className="occupancy-mobile-card cursor-pointer"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <span className="font-mono text-[11px] text-sky-300 font-semibold">
                                  {s.code}
                                </span>
                                <div className="text-sm font-semibold text-white truncate">
                                  {s.tradeName}
                                </div>
                                <div className="text-[11px] text-slate-300 truncate">
                                  {s.categories.join(', ') || 'Sem categoria'}
                                </div>
                              </div>
                              <SupplierStatusLabel status={s.status} />
                            </div>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-300">
                              {(s.whatsapp || s.phone) && (
                                <span className="inline-flex items-center gap-1 font-mono">
                                  <Phone className="w-3 h-3 text-sky-400" />
                                  {s.whatsapp || s.phone}
                                </span>
                              )}
                              {s.city && (
                                <span className="inline-flex items-center gap-1">
                                  <MapPin className="w-3 h-3 text-sky-400" />
                                  {s.city}
                                  {s.state ? `/${s.state}` : ''}
                                </span>
                              )}
                              {s.offeredServices.length > 0 && (
                                <span className="inline-flex items-center gap-1">
                                  <Tag className="w-3 h-3 text-sky-400" />
                                  {s.offeredServices
                                    .slice(0, 3)
                                    .map((id) => SUPPLIER_SERVICE_MAP[id]?.shortLabel || id)
                                    .join(', ')}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center justify-between gap-2 text-xs font-mono pt-2 border-t border-white/10">
                              <span className="text-slate-300">
                                {row.quotesCount} cot. · {row.salesCount} v. · {row.excursionsCount} exc.
                              </span>
                              <span
                                className={
                                  row.overdueCount > 0
                                    ? 'text-red-400 font-semibold'
                                    : row.totalPendingCents > 0
                                      ? 'text-amber-300 font-semibold'
                                      : 'text-emerald-400'
                                }
                              >
                                Pend. {formatBRL(row.totalPendingCents)}
                              </span>
                            </div>

                            <div
                              className="flex items-center gap-2 pt-2 border-t border-white/10"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  setSupplierModalState({
                                    open: true,
                                    editingSupplier: s,
                                    initialMode: 'full',
                                  })
                                }
                                className="odyssey-btn-outline h-9 px-3 text-xs flex-1"
                              >
                                Editar
                              </button>
                              <button
                                type="button"
                                onClick={() => setSelectedSupplierId(s.id)}
                                className="odyssey-btn-primary h-9 px-3 text-xs flex-1"
                              >
                                Abrir ficha
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </section>
            </div>
          )}

          {/* ==============================================================
              ÁREA 6: FINANCEIRO E RESULTADOS DA AGÊNCIA
              ============================================================== */}
          {activeView === 'finance' && (
            <div className="space-y-5">
              {/* Indicadores financeiros da Agência + Consolidado Fornecedores */}
              <section className="metrics metrics-4" aria-label="Resumo financeiro da Agência">
                <div className="metric">
                  <div className="metric-label">
                    <span>Recebido dos clientes</span>
                    <Wallet />
                  </div>
                  <div className="metric-value money-value positive tabular-nums">
                    {formatBRL(overviewReport.totalReceivedCents)}
                  </div>
                  <div className="metric-caption">
                    Vendido: {formatBRL(overviewReport.totalSoldCents)}
                  </div>
                </div>

                <div className="metric">
                  <div className="metric-label">
                    <span>A receber de clientes</span>
                    <Clock />
                  </div>
                  <div
                    className={`metric-value money-value tabular-nums ${
                      overviewReport.totalClientPendingCents > 0 ? 'warning-text' : 'positive'
                    }`}
                  >
                    {formatBRL(overviewReport.totalClientPendingCents)}
                  </div>
                  <div className="metric-caption">
                    {pendingClientReceivables.length} venda(s) com saldo aberto
                  </div>
                </div>

                <div className="metric">
                  <div className="metric-label">
                    <span>Pagar fornecedores (Agência)</span>
                    <Building2 />
                  </div>
                  <div
                    className={`metric-value money-value tabular-nums ${
                      overviewReport.totalSupplierPendingCents > 0 ? 'warning-text' : 'positive'
                    }`}
                  >
                    {formatBRL(overviewReport.totalSupplierPendingCents)}
                  </div>
                  <div className="metric-caption">
                    Consolidado (+Excursões):{' '}
                    {formatBRL(supplierOverviewMetrics.totalPendingCents)}
                  </div>
                </div>

                <div className="metric">
                  <div className="metric-label">
                    <span>Resultado bruto estimado</span>
                    <TrendingUp />
                  </div>
                  <div
                    className={`metric-value money-value tabular-nums ${
                      overviewReport.estimatedProfitCents >= 0 ? 'positive' : 'danger-text'
                    }`}
                  >
                    {formatBRL(overviewReport.estimatedProfitCents)}
                  </div>
                  <div className="metric-caption">
                    Margem média: {overviewReport.averageMarginPercent}%
                  </div>
                </div>
              </section>

              {/* Contas a receber x Contas a pagar */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <section className="content-band space-y-3">
                  <div className="section-heading">
                    <h2>
                      <DollarSign />
                      Recebimentos pendentes de clientes ({pendingClientReceivables.length})
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveView('quotes_sales');
                        setQuotesSalesSubTab('sales');
                        setSalesFilter('pendente_cliente');
                      }}
                      className="section-link"
                    >
                      Ver vendas
                    </button>
                  </div>

                  {pendingClientReceivables.length === 0 ? (
                    <p className="text-xs text-slate-400 py-4">
                      Nenhum saldo pendente com clientes nas vendas confirmadas da Agência.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                      {pendingClientReceivables.map((s) => (
                        <button
                          key={s.operation.id}
                          type="button"
                          onClick={() => setSelectedOperationId(s.operation.id)}
                          className="w-full text-left rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.06] p-3 flex flex-wrap items-center justify-between gap-2.5 transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[11px] text-sky-300 font-semibold">
                                {s.operation.code}
                              </span>
                              <span className="text-xs font-semibold text-white truncate">
                                {s.operation.clientName}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-400 truncate">
                              {s.operation.destination || s.operation.description || AGENCY_PRODUCT_MAP[s.operation.productType].shortLabel}
                            </div>
                          </div>
                          <div className="text-right font-mono text-xs shrink-0">
                            <div className="text-amber-300 font-semibold">
                              {formatBRL(s.clientPendingBalanceCents)}
                            </div>
                            <div className="text-[10.5px] text-slate-400">
                              Rec. {formatBRL(s.clientNetReceivedCents)}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </section>

                <section className="content-band space-y-3">
                  <div className="section-heading">
                    <h2>
                      <Building2 />
                      Pagamentos pendentes a fornecedores ({pendingSupplierPayablesAgency.length})
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveView('suppliers')}
                      className="section-link"
                    >
                      Abrir fornecedores
                    </button>
                  </div>

                  {pendingSupplierPayablesAgency.length === 0 ? (
                    <p className="text-xs text-slate-400 py-4">
                      Nenhum pagamento pendente a fornecedores nas vendas da Agência.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                      {pendingSupplierPayablesAgency.map((s) => (
                        <div
                          key={s.operation.id}
                          className="rounded-xl border border-white/10 bg-white/[0.03] p-3 flex flex-wrap items-center justify-between gap-2.5"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono text-[11px] text-sky-300 font-semibold">
                                {s.operation.code}
                              </span>
                              <span className="text-xs font-semibold text-white truncate">
                                {s.operation.supplierName || 'Fornecedor a definir'}
                              </span>
                              {s.isSupplierOverdue && (
                                <span className="status-badge status-cancelled">
                                  <span className="dot" />
                                  Vencido
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400 truncate">
                              {s.operation.clientName}
                              {s.operation.supplierDueDate
                                ? ` · Venc. ${formatDateBR(s.operation.supplierDueDate)}`
                                : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <div className="text-right font-mono text-xs">
                              <div
                                className={`font-semibold ${
                                  s.isSupplierOverdue ? 'text-red-400' : 'text-amber-300'
                                }`}
                              >
                                {formatBRL(s.supplierPendingBalanceCents)}
                              </div>
                              <div className="text-[10.5px] text-slate-400">
                                Pago {formatBRL(s.supplierPaidCents)}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setSelectedOperationId(s.operation.id)}
                              className="odyssey-btn-outline h-8 px-2.5 text-[11px]"
                            >
                              Abrir
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>

              {/* Relatórios Comerciais e Financeiros da Agência */}
              <section className="content-band space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="section-heading">
                    <div>
                      <h2>
                        <BarChart3 />
                        Relatórios e conversão — Agência
                      </h2>
                      <p>
                        Indicadores isolados da Agência por período, produto, consultor responsável, conversão de cotações e novos clientes.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2">
                    <select
                      value={reportProduct}
                      onChange={(e) =>
                        setReportProduct(e.target.value as 'todos' | AgencyProductType)
                      }
                      className="odyssey-select w-full sm:w-auto sm:min-w-[165px] text-xs"
                    >
                      <option value="todos">Todos os produtos</option>
                      {AGENCY_PRODUCTS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>

                    <select
                      value={reportAssignee}
                      onChange={(e) => setReportAssignee(e.target.value)}
                      className="odyssey-select w-full sm:w-auto sm:min-w-[160px] text-xs"
                    >
                      <option value="todos">Todos responsáveis</option>
                      {knownAssignees.map((a) => (
                        <option key={a} value={a}>
                          {a}
                        </option>
                      ))}
                    </select>

                    <input
                      type="date"
                      value={reportStart}
                      onChange={(e) => setReportStart(e.target.value)}
                      className="odyssey-input w-full sm:w-auto font-mono text-xs"
                    />
                    <input
                      type="date"
                      value={reportEnd}
                      onChange={(e) => setReportEnd(e.target.value)}
                      className="odyssey-input w-full sm:w-auto font-mono text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                    <span className="text-[11px] text-slate-400 block">
                      Total vendido (recorte)
                    </span>
                    <span className="font-mono text-base font-bold text-white tabular-nums">
                      {formatBRL(detailedReport.totalSoldCents)}
                    </span>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                    <span className="text-[11px] text-slate-400 block">
                      Lucro bruto estimado
                    </span>
                    <span
                      className={`font-mono text-base font-bold tabular-nums ${
                        detailedReport.estimatedProfitCents >= 0
                          ? 'text-emerald-400'
                          : 'text-red-400'
                      }`}
                    >
                      {formatBRL(detailedReport.estimatedProfitCents)}
                    </span>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                    <span className="text-[11px] text-slate-400 block">
                      Cotações aprovadas / recus.
                    </span>
                    <span className="font-mono text-base font-bold text-sky-300 tabular-nums">
                      {detailedReport.quotesApprovedCount} /{' '}
                      {detailedReport.quotesRefusedOrExpiredCount}
                    </span>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                    <span className="text-[11px] text-slate-400 block">
                      Taxa de conversão
                    </span>
                    <span className="font-mono text-base font-bold text-emerald-400 tabular-nums">
                      {detailedReport.quoteConversionRatePercent}%
                    </span>
                  </div>
                  <div className="col-span-2 lg:col-span-1 rounded-xl border border-white/10 bg-white/[0.03] p-3">
                    <span className="text-[11px] text-slate-400 block">
                      Novos clientes no período
                    </span>
                    <span className="font-mono text-base font-bold text-white tabular-nums">
                      {detailedReport.newClientsInPeriodCount}
                    </span>
                  </div>
                </div>

                {detailedReport.byProductType.length > 0 && (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-2">
                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300 mb-2">
                        Resultados por tipo de produto
                      </h3>
                      <div className="overflow-x-auto">
                        <table className="occupancy-table">
                          <thead>
                            <tr>
                              <th>Produto</th>
                              <th>Vendas (Cot.)</th>
                              <th className="text-right">Vendido</th>
                              <th className="text-right">Lucro est.</th>
                            </tr>
                          </thead>
                          <tbody>
                            {detailedReport.byProductType.map((row) => (
                              <tr key={row.productType}>
                                <td>{AGENCY_PRODUCT_MAP[row.productType].shortLabel}</td>
                                <td className="font-mono">
                                  {row.salesCount}{' '}
                                  <span className="text-slate-400 text-[10.5px]">
                                    ({row.quotesCount})
                                  </span>
                                </td>
                                <td className="text-right font-mono">
                                  {formatBRL(row.soldCents)}
                                </td>
                                <td
                                  className={`text-right font-mono font-semibold ${
                                    row.profitCents >= 0 ? 'text-emerald-400' : 'text-red-400'
                                  }`}
                                >
                                  {formatBRL(row.profitCents)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      <div className="occupancy-mobile-list">
                        {detailedReport.byProductType.map((row) => (
                          <div key={row.productType} className="occupancy-mobile-card">
                            <div className="flex justify-between text-xs font-semibold text-white">
                              <span>{AGENCY_PRODUCT_MAP[row.productType].label}</span>
                              <span className="font-mono">{row.salesCount} venda(s)</span>
                            </div>
                            <div className="flex justify-between text-xs font-mono">
                              <span>{formatBRL(row.soldCents)}</span>
                              <span className="text-emerald-400">
                                Lucro {formatBRL(row.profitCents)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300 mb-2">
                        Desempenho por responsável
                      </h3>
                      {detailedReport.byAssignedTo.length === 0 ? (
                        <p className="text-xs text-slate-400 py-4">
                          Sem atendimentos ou vendas atribuídos neste recorte.
                        </p>
                      ) : (
                        <>
                          <div className="overflow-x-auto">
                            <table className="occupancy-table">
                              <thead>
                                <tr>
                                  <th>Responsável</th>
                                  <th>Atend. / Cot.</th>
                                  <th>Vendas</th>
                                  <th className="text-right">Vendido</th>
                                </tr>
                              </thead>
                              <tbody>
                                {detailedReport.byAssignedTo.map((r) => (
                                  <tr key={r.assignedTo}>
                                    <td>{r.assignedTo}</td>
                                    <td className="font-mono">
                                      {r.inquiriesCount} / {r.quotesCount}
                                    </td>
                                    <td className="font-mono">{r.salesCount}</td>
                                    <td className="text-right font-mono font-semibold text-white">
                                      {formatBRL(r.soldCents)}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>

                          <div className="occupancy-mobile-list">
                            {detailedReport.byAssignedTo.map((r) => (
                              <div key={r.assignedTo} className="occupancy-mobile-card">
                                <div className="flex justify-between text-xs font-semibold text-white">
                                  <span>{r.assignedTo}</span>
                                  <span className="font-mono">{r.salesCount} venda(s)</span>
                                </div>
                                <div className="flex justify-between text-xs font-mono">
                                  <span>
                                    Atend. {r.inquiriesCount} · Cot. {r.quotesCount}
                                  </span>
                                  <span>{formatBRL(r.soldCents)}</span>
                                </div>
                              </div>
                            ))}
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </section>
            </div>
          )}
        </>
      )}

      {/* Modais integrados */}
      <AgencyClientModal
        open={clientModalState.open}
        mode={clientModalState.mode}
        initialClientEntry={clientModalState.entry}
        initialTarget={clientModalState.target}
        onClose={() => setClientModalState((s) => ({ ...s, open: false }))}
        onSaved={onDataChanged}
        onSelectOperation={(opId) => setSelectedOperationId(opId)}
        onCreateInquiryForClient={(client) =>
          setInquiryModalState({
            open: true,
            initialStage: 'novo_contato',
            prefillClient: client,
          })
        }
        onCreateQuoteForClient={(client) =>
          setQuoteModalState({
            open: true,
            prefillClient: client,
          })
        }
        onEditQuote={(qt) => setQuoteModalState({ open: true, editingQuote: qt })}
        onEditInquiry={(inq) => setInquiryModalState({ open: true, editingInquiry: inq })}
      />

      <DeleteClientModal
        open={Boolean(deleteClientId)}
        clientId={deleteClientId}
        onClose={() => setDeleteClientId(null)}
        onDeleted={() => onDataChanged()}
      />

      <AgencyInquiryModal
        open={inquiryModalState.open}
        editingInquiry={inquiryModalState.editingInquiry}
        initialStage={inquiryModalState.initialStage}
        prefillClient={inquiryModalState.prefillClient}
        onClose={() => setInquiryModalState({ open: false })}
        onSaved={() => {
          setInquiryModalState({ open: false });
          onDataChanged();
        }}
        onCreateQuoteFromInquiry={(inq) => {
          setInquiryModalState({ open: false });
          setQuoteModalState({ open: true, fromInquiry: inq });
        }}
      />

      <AgencyQuoteModal
        open={quoteModalState.open}
        editingQuote={quoteModalState.editingQuote}
        fromInquiry={quoteModalState.fromInquiry}
        prefillClient={quoteModalState.prefillClient}
        onClose={() => setQuoteModalState({ open: false })}
        onSaved={() => {
          setQuoteModalState({ open: false });
          onDataChanged();
        }}
        onConvertToSale={(qt) => {
          setQuoteModalState({ open: false });
          setConvertState({ open: true, quote: qt });
        }}
      />

      <AgencyConvertToSaleModal
        open={convertState.open}
        quote={convertState.quote}
        operation={convertState.operation}
        onClose={() => setConvertState({ open: false })}
        onConverted={(op) => {
          setConvertState({ open: false });
          onDataChanged();
          setSelectedOperationId(op.id);
        }}
      />

      <AgencyQuickOperationModal
        open={quickSaleModal.open}
        editingOperation={quickSaleModal.editingOp}
        defaultAsSale
        onClose={() => setQuickSaleModal({ open: false, editingOp: null })}
        onSaved={(op) => {
          setQuickSaleModal({ open: false, editingOp: null });
          onDataChanged();
          setSelectedOperationId(op.id);
        }}
      />

      <SupplierModal
        open={supplierModalState.open}
        editingSupplier={supplierModalState.editingSupplier}
        initialMode={supplierModalState.initialMode}
        prefillTradeName={supplierModalState.prefillTradeName}
        onClose={() => setSupplierModalState({ open: false })}
        onSelectExisting={async (existing) => {
          const legacyName = supplierModalState.autoLinkLegacyName;
          setSupplierModalState({ open: false });
          if (legacyName) {
            await handleLinkLegacyCluster(existing.id, legacyName);
          } else {
            setSelectedSupplierId(existing.id);
          }
        }}
        onSaved={async (saved) => {
          const legacyName = supplierModalState.autoLinkLegacyName;
          setSupplierModalState({ open: false });
          if (legacyName) {
            await handleLinkLegacyCluster(saved.id, legacyName);
          } else {
            onDataChanged();
          }
        }}
      />

      {/* Modal rápido de Follow-up */}
      {followUpModalInquiry && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Agendar retorno"
        >
          <form
            onSubmit={handleSaveFollowUpModal}
            className="glass-modal rounded-t-2xl sm:rounded-2xl max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-sky-400" />
                <h3 className="font-display text-sm font-semibold text-white">
                  Agendar follow-up — {followUpModalInquiry.clientName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setFollowUpModalInquiry(null)}
                className="text-slate-400 hover:text-white p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-300 mb-1">
                  Data do retorno
                </label>
                <input
                  type="date"
                  required
                  value={fupDate}
                  onChange={(e) => setFupDate(e.target.value)}
                  className="odyssey-input text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-300 mb-1">
                  Horário (opcional)
                </label>
                <input
                  type="time"
                  value={fupTime}
                  onChange={(e) => setFupTime(e.target.value)}
                  className="odyssey-input text-xs font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-slate-300 mb-1">
                Motivo do retorno
              </label>
              <input
                type="text"
                required
                value={fupReason}
                onChange={(e) => setFupReason(e.target.value)}
                placeholder="Ex: Cobrar decisão da cotação"
                className="odyssey-input text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-300 mb-1">
                Observações (opcional)
              </label>
              <input
                type="text"
                value={fupNotes}
                onChange={(e) => setFupNotes(e.target.value)}
                className="odyssey-input text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setFollowUpModalInquiry(null)}
                className="odyssey-btn-outline h-9 px-3.5 text-xs"
              >
                Cancelar
              </button>
              <button type="submit" className="odyssey-btn-primary h-9 px-4 text-xs">
                Salvar retorno
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(cancellingOp)}
        title="Cancelar venda da Agência"
        description={
          cancellingOp
            ? `Ao cancelar ${cancellingOp.code} (${cancellingOp.clientName}), o histórico financeiro será preservado e qualquer saldo já recebido ficará marcado como devolução pendente.`
            : ''
        }
        confirmLabel="Confirmar cancelamento"
        variant="warning"
        reasonFieldLabel="Motivo do cancelamento"
        reasonRequired
        onConfirm={handleConfirmCancelInline}
        onCancel={() => setCancellingOp(null)}
      />

      <ConfirmDialog
        open={Boolean(lostStageInquiry)}
        title="Registrar oportunidade como perdida"
        description={
          lostStageInquiry
            ? `Informe o motivo da perda de ${lostStageInquiry.code} (${lostStageInquiry.clientName}) para manter o histórico comercial.`
            : ''
        }
        confirmLabel="Confirmar perda"
        variant="warning"
        reasonFieldLabel="Motivo da perda"
        reasonRequired
        onConfirm={handleConfirmLostInquiry}
        onCancel={() => setLostStageInquiry(null)}
      />
    </div>
  );
};
