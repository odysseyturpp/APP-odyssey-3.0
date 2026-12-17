import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRightCircle,
  Ban,
  Building2,
  Calendar,
  CheckCircle2,
  CreditCard,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  History,
  Link as LinkIcon,
  Plane,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  User,
  Wallet,
} from 'lucide-react';
import {
  AgencyDocumentKind,
  AgencyOperation,
  AgencyOperationFinancialSummary,
  AgencyOperationStatus,
  AgencyPaymentMethod,
  SupplierAppliedTermsSnapshot,
  SupplierRecoveryStatus,
} from '../../types/domain';
import {
  AGENCY_DOCUMENT_KIND_LABELS,
  AGENCY_PAYMENT_METHOD_LABELS,
  AGENCY_PRODUCT_MAP,
  AGENCY_SALE_STATUS_IDS,
  AGENCY_STATUSES,
  getAdaptiveSaleStatusLabel,
} from '../../domain/agencyEngine';
import {
  formatCommissionSummary,
  hasAnyCommercialTerms,
} from '../../domain/supplierEngine';
import { formatDateBR, todayISO } from '../../domain/dates';
import { formatBRL } from '../../domain/money';
import { formatCPF } from '../../domain/rules';
import { defaultAgencyService } from '../../services/agencyService';
import { MoneyInput } from '../ui/MoneyInput';
import {
  AgencyClientPaymentStatusLabel,
  AgencyOperationStatusLabel,
  ConfirmDialog,
  useToast,
} from '../ui/Feedback';
import { SupplierSelectorField } from './SupplierSelectorField';

interface AgencyOperationDetailPanelProps {
  operationId: string;
  refreshToken: number;
  onBack: () => void;
  onEditQuick: (operation: AgencyOperation) => void;
  onConvertQuote: (operation: AgencyOperation) => void;
  onOpenClientHistory: (target: {
    clientId?: string;
    fullName?: string;
    cpf?: string;
    whatsapp?: string;
  }) => void;
  onOpenSupplierProfile?: (supplierId: string) => void;
  onDataChanged: () => void;
}

const MAX_ATTACHMENT_BYTES = 500 * 1024; // 500 KB para preservar limite do localStorage

export const AgencyOperationDetailPanel: React.FC<AgencyOperationDetailPanelProps> = ({
  operationId,
  refreshToken,
  onBack,
  onEditQuick,
  onConvertQuote,
  onOpenClientHistory,
  onOpenSupplierProfile,
  onDataChanged,
}) => {
  const { showToast } = useToast();

  const [summary, setSummary] = useState<AgencyOperationFinancialSummary | null>(null);
  const [loading, setLoading] = useState(true);

  // Bloco 3: Reserva / Fornecedor (edicao inline)
  const [supplierId, setSupplierId] = useState<string | undefined>(undefined);
  const [supplierName, setSupplierName] = useState('');
  const [appliedCommercialTerms, setAppliedCommercialTerms] = useState<
    SupplierAppliedTermsSnapshot | undefined
  >(undefined);
  const [locator, setLocator] = useState('');
  const [confirmationCode, setConfirmationCode] = useState('');
  const [ticketNumber, setTicketNumber] = useState('');
  const [issueDate, setIssueDate] = useState('');
  const [deadlineDate, setDeadlineDate] = useState('');
  const [supplierDueDate, setSupplierDueDate] = useState('');
  const [issuanceNotes, setIssuanceNotes] = useState('');
  const [savingBooking, setSavingBooking] = useState(false);

  // Bloco 4: Ajuste inline de valores de venda / custo
  const [editingValues, setEditingValues] = useState(false);
  const [editSaleCents, setEditSaleCents] = useState(0);
  const [editCostCents, setEditCostCents] = useState(0);
  const [valuesError, setValuesError] = useState('');
  const [savingValues, setSavingValues] = useState(false);

  // Bloco 5: Recebimentos / Estornos do cliente
  const [clientTxType, setClientTxType] = useState<'pagamento' | 'estorno'>('pagamento');
  const [clientTxAmountCents, setClientTxAmountCents] = useState(0);
  const [clientTxDate, setClientTxDate] = useState(todayISO());
  const [clientTxMethod, setClientTxMethod] = useState<AgencyPaymentMethod>('pix');
  const [clientTxNotes, setClientTxNotes] = useState('');
  const [reversedPaymentId, setReversedPaymentId] = useState('');
  const [savingClientTx, setSavingClientTx] = useState(false);

  // Bloco 6: Pagamentos / Estornos ao fornecedor & Recuperação
  const [supTxType, setSupTxType] = useState<'pagamento' | 'estorno'>('pagamento');
  const [supAllocationId, setSupAllocationId] = useState('');
  const [reversedSupplierPaymentId, setReversedSupplierPaymentId] = useState('');
  const [supTxReason, setSupTxReason] = useState('');
  const [supTxAmountCents, setSupTxAmountCents] = useState(0);
  const [supTxDate, setSupTxDate] = useState(todayISO());
  const [supTxMethod, setSupTxMethod] = useState<AgencyPaymentMethod>('pix');
  const [supTxNotes, setSupTxNotes] = useState('');
  const [savingSupTx, setSavingSupTx] = useState(false);

  const [recoveryStatus, setRecoveryStatus] = useState<SupplierRecoveryStatus>('nenhum');
  const [recoveryCreditCents, setRecoveryCreditCents] = useState(0);
  const [recoveryNotes, setRecoveryNotes] = useState('');
  const [savingRecovery, setSavingRecovery] = useState(false);

  // Bloco 7: Documentos
  const [docTitle, setDocTitle] = useState('');
  const [docKind, setDocKind] = useState<AgencyDocumentKind>('voucher');
  const [docUrl, setDocUrl] = useState('');
  const [docFile, setDocFile] = useState<{
    fileName: string;
    mimeType: string;
    dataUrl: string;
  } | null>(null);
  const [docNotes, setDocNotes] = useState('');
  const [savingDoc, setSavingDoc] = useState(false);
  const [docToDelete, setDocToDelete] = useState<string | null>(null);

  // Bloco 8: Observacoes
  const [notesDraft, setNotesDraft] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);

  // Confirmations
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  const loadOperation = async () => {
    setLoading(true);
    try {
      const res = await defaultAgencyService.getOperationSummary(operationId);
      setSummary(res);
      if (res) {
        const op = res.operation;
        setSupplierId(op.supplierId || op.booking.supplierId || undefined);
        setSupplierName(op.supplierName || op.booking.supplierName);
        setAppliedCommercialTerms(op.appliedCommercialTerms);
        setLocator(op.booking.locator);
        setConfirmationCode(op.booking.confirmationCode);
        setTicketNumber(op.booking.ticketNumber);
        setIssueDate(op.booking.issueDate);
        setDeadlineDate(op.booking.deadlineDate);
        setSupplierDueDate(op.supplierDueDate);
        setIssuanceNotes(op.booking.issuanceNotes);

        setEditSaleCents(res.effectiveSaleValueCents);
        setEditCostCents(res.effectiveCostValueCents);
        setNotesDraft(op.notes);

        const firstRefundable = res.refundableClientPayments.find(
          (p) => p.availableToRefundCents > 0
        );
        setReversedPaymentId(firstRefundable?.paymentId || '');

        const firstRefundableSup = res.refundableSupplierPayments?.find(
          (p) => p.availableToRefundCents > 0
        );
        setReversedSupplierPaymentId(firstRefundableSup?.paymentId || '');
        setSupAllocationId('');
        setRecoveryStatus(op.supplierRefundStatus || 'nenhum');
        setRecoveryCreditCents(op.supplierCreditCents || 0);
        setRecoveryNotes(op.supplierRefundNotes || '');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOperation();
  }, [operationId, refreshToken]);

  if (loading && !summary) {
    return (
      <section className="content-band py-10 text-center text-xs text-slate-400">
        Carregando detalhes da operação...
      </section>
    );
  }

  if (!summary) {
    return (
      <section className="content-band space-y-3">
        <p className="text-sm text-slate-300">Operação não encontrada.</p>
        <button type="button" onClick={onBack} className="odyssey-btn-outline h-9 px-3.5 text-xs">
          <ArrowLeft className="w-3.5 h-3.5" />
          Voltar às operações
        </button>
      </section>
    );
  }

  const op = summary.operation;
  const prodMeta = AGENCY_PRODUCT_MAP[op.productType];

  const handleStatusChange = async (next: AgencyOperationStatus) => {
    if (next === 'cancelada') {
      setCancelDialogOpen(true);
      return;
    }
    const res = await defaultAgencyService.changeOperationStatus(op.id, next);
    if (res.error) {
      showToast('error', 'Erro ao atualizar situação', res.error);
      return;
    }
    showToast(
      'success',
      'Situação atualizada',
      getAdaptiveSaleStatusLabel(next, op.productType)
    );
    onDataChanged();
  };

  const handleConfirmCancel = async (reason?: string) => {
    setCancelDialogOpen(false);
    const res = await defaultAgencyService.changeOperationStatus(op.id, 'cancelada', {
      cancellationReason: reason,
    });
    if (res.error) {
      showToast('error', 'Não foi possível cancelar', res.error);
      return;
    }
    showToast('warning', 'Operação cancelada', 'Histórico financeiro preservado.');
    onDataChanged();
  };

  const handleConfirmDelete = async () => {
    setDeleteDialogOpen(false);
    const res = await defaultAgencyService.deleteOperation(op.id);
    if (!res.deleted) {
      showToast('error', 'Exclusão bloqueada', res.error);
      return;
    }
    showToast('success', 'Operação excluída', `${op.code} foi removida.`);
    onDataChanged();
    onBack();
  };

  const handleSaveBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBooking(true);
    const res = await defaultAgencyService.saveOperation({
      id: op.id,
      clientId: op.clientId,
      clientName: op.clientName,
      clientPhone: op.clientPhone,
      clientCpf: op.clientCpf,
      productType: op.productType,
      description: op.description,
      destination: op.destination,
      travelStartDate: op.travelStartDate,
      travelEndDate: op.travelEndDate,
      supplierId,
      supplierName,
      appliedCommercialTerms,
      supplierDueDate,
      status: op.status,
      isSale: op.isSale,
      salePriceCents: summary.effectiveSaleValueCents,
      supplierCostCents: summary.effectiveCostValueCents,
      productDetails: op.productDetails,
      packageId: op.packageId,
      packageCode: op.packageCode,
      appliedPackageSnapshot: op.appliedPackageSnapshot,
      booking: {
        supplierId,
        supplierName,
        locator,
        confirmationCode,
        ticketNumber,
        issueDate,
        deadlineDate,
        issuanceNotes,
        documents: op.booking.documents,
      },
      notes: op.notes,
    });
    setSavingBooking(false);
    if (res.errors) {
      showToast('error', 'Verifique os dados da reserva', Object.values(res.errors)[0]);
      return;
    }
    showToast('success', 'Reserva e fornecedor atualizados');
    onDataChanged();
  };

  const handleSaveValues = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingValues(true);
    setValuesError('');
    const res = await defaultAgencyService.saveOperation({
      id: op.id,
      clientId: op.clientId,
      clientName: op.clientName,
      clientPhone: op.clientPhone,
      clientCpf: op.clientCpf,
      productType: op.productType,
      description: op.description,
      destination: op.destination,
      travelStartDate: op.travelStartDate,
      travelEndDate: op.travelEndDate,
      supplierId: op.supplierId || op.booking.supplierId,
      supplierName: op.supplierName,
      appliedCommercialTerms: op.appliedCommercialTerms,
      supplierDueDate: op.supplierDueDate,
      status: op.status,
      isSale: op.isSale,
      salePriceCents: editSaleCents,
      supplierCostCents: editCostCents,
      productDetails: op.productDetails,
      booking: op.booking,
      notes: op.notes,
    });
    setSavingValues(false);
    if (res.errors) {
      setValuesError(Object.values(res.errors)[0] || 'Erro ao atualizar valores.');
      return;
    }
    setEditingValues(false);
    showToast('success', 'Valores atualizados');
    onDataChanged();
  };

  const handleSubmitClientTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (clientTxType === 'estorno' && !clientTxNotes.trim()) {
      showToast(
        'warning',
        'Motivo / descrição obrigatório',
        'Informe o motivo ou descrição do estorno ao cliente.'
      );
      return;
    }
    setSavingClientTx(true);
    const res = await defaultAgencyService.addClientPaymentOrRefund({
      operationId: op.id,
      type: clientTxType,
      amountCents: clientTxAmountCents,
      date: clientTxDate,
      method: clientTxMethod,
      notes: clientTxNotes,
      reversedPaymentId: clientTxType === 'estorno' ? reversedPaymentId : undefined,
    });
    setSavingClientTx(false);
    if (res.error) {
      showToast('error', 'Lançamento não registrado', res.error);
      return;
    }
    setClientTxAmountCents(0);
    setClientTxNotes('');
    showToast(
      'success',
      clientTxType === 'pagamento' ? 'Recebimento registrado' : 'Estorno registrado'
    );
    onDataChanged();
  };

  const handleSubmitSupplierTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (supTxType === 'estorno' && !supTxReason.trim() && !supTxNotes.trim()) {
      showToast(
        'warning',
        'Motivo obrigatório',
        'Informe o motivo do estorno/devolução do fornecedor.'
      );
      return;
    }
    setSavingSupTx(true);
    const res = await defaultAgencyService.addSupplierPaymentOrRefund({
      operationId: op.id,
      type: supTxType,
      allocationId: supAllocationId || undefined,
      reversedPaymentId: supTxType === 'estorno' ? reversedSupplierPaymentId : undefined,
      reason: supTxType === 'estorno' ? supTxReason : undefined,
      amountCents: supTxAmountCents,
      paidDate: supTxDate,
      method: supTxMethod,
      notes: supTxNotes,
    });
    setSavingSupTx(false);
    if (res.error) {
      showToast('error', 'Lançamento não registrado', res.error);
      return;
    }
    setSupTxAmountCents(0);
    setSupTxNotes('');
    setSupTxReason('');
    showToast(
      'success',
      supTxType === 'estorno'
        ? 'Estorno do fornecedor registrado'
        : 'Pagamento ao fornecedor registrado'
    );
    onDataChanged();
  };

  const handleSaveSupplierRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRecovery(true);
    const res = await defaultAgencyService.updateOperationSupplierRecovery(op.id, {
      supplierRefundStatus: recoveryStatus,
      supplierCreditCents: recoveryCreditCents,
      supplierRefundNotes: recoveryNotes,
    });
    setSavingRecovery(false);
    if (res.error) {
      showToast('error', 'Erro ao atualizar recuperação', res.error);
      return;
    }
    showToast('success', 'Recuperação junto ao fornecedor atualizada');
    onDataChanged();
  };

  const handlePickDocFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_ATTACHMENT_BYTES) {
      showToast(
        'warning',
        'Arquivo muito grande para armazenamento local',
        'Use arquivos de até 500 KB ou cole o link direto do voucher/drive.'
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      setDocFile({
        fileName: file.name,
        mimeType: file.type,
        dataUrl,
      });
      if (!docTitle.trim()) {
        setDocTitle(file.name.replace(/\.[^.]+$/, ''));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAddDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingDoc(true);
    const res = await defaultAgencyService.addDocumentAttachment({
      operationId: op.id,
      title: docTitle,
      kind: docKind,
      url: docUrl,
      fileName: docFile?.fileName,
      mimeType: docFile?.mimeType,
      dataUrl: docFile?.dataUrl,
      notes: docNotes,
    });
    setSavingDoc(false);
    if (res.error) {
      showToast('error', 'Erro ao anexar documento', res.error);
      return;
    }
    setDocTitle('');
    setDocUrl('');
    setDocFile(null);
    setDocNotes('');
    showToast('success', 'Documento anexado');
    onDataChanged();
  };

  const handleRemoveDocument = async () => {
    if (!docToDelete) return;
    const id = docToDelete;
    setDocToDelete(null);
    const res = await defaultAgencyService.removeDocumentAttachment(op.id, id);
    if (res.error) {
      showToast('error', 'Erro ao remover documento', res.error);
      return;
    }
    showToast('info', 'Documento removido');
    onDataChanged();
  };

  const handleSaveNotes = async () => {
    setSavingNotes(true);
    const res = await defaultAgencyService.saveOperation({
      id: op.id,
      clientId: op.clientId,
      clientName: op.clientName,
      clientPhone: op.clientPhone,
      clientCpf: op.clientCpf,
      productType: op.productType,
      description: op.description,
      destination: op.destination,
      travelStartDate: op.travelStartDate,
      travelEndDate: op.travelEndDate,
      supplierId: op.supplierId || op.booking.supplierId,
      supplierName: op.supplierName,
      appliedCommercialTerms: op.appliedCommercialTerms,
      supplierDueDate: op.supplierDueDate,
      status: op.status,
      isSale: op.isSale,
      salePriceCents: summary.effectiveSaleValueCents,
      supplierCostCents: summary.effectiveCostValueCents,
      productDetails: op.productDetails,
      booking: op.booking,
      notes: notesDraft,
    });
    setSavingNotes(false);
    if (res.errors) {
      showToast('error', 'Erro ao salvar observações');
      return;
    }
    showToast('success', 'Observações atualizadas');
    onDataChanged();
  };

  const hasAnyPayment =
    summary.clientPayments.length > 0 || summary.supplierPayments.length > 0;

  return (
    <div className="space-y-5">
      {/* Top navigation & actions */}
      <section className="content-band space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="odyssey-btn-outline h-9 px-3 text-xs shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Voltar
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono text-xs font-semibold text-sky-300">
                  {op.code}
                </span>
                <span className="text-slate-500">·</span>
                <span className="text-xs font-medium text-slate-300">
                  {prodMeta.label}
                </span>
                <AgencyOperationStatusLabel
                  status={op.status}
                  productType={op.productType}
                />
                {!op.isSale && op.status !== 'perdida' && op.status !== 'cancelada' && (
                  <span className="text-[11px] font-medium text-amber-300">
                    (Cotação — não contabilizada nas vendas confirmadas)
                  </span>
                )}
              </div>
              <h2 className="font-display text-lg sm:text-xl font-semibold text-white mt-1 truncate">
                {op.description || `${prodMeta.shortLabel} — ${op.destination || op.clientName}`}
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto lg:shrink-0">
            <select
              value={op.status}
              onChange={(e) => handleStatusChange(e.target.value as AgencyOperationStatus)}
              className="odyssey-select w-full sm:w-auto sm:min-w-[195px] text-xs"
              aria-label="Alterar situação da operação"
            >
              {(op.isSale ? AGENCY_SALE_STATUS_IDS : AGENCY_STATUSES.map((s) => s.id)).map(
                (stId) => (
                  <option key={stId} value={stId}>
                    {getAdaptiveSaleStatusLabel(stId, op.productType)}
                  </option>
                )
              )}
            </select>

            {!op.isSale && op.status !== 'cancelada' && (
              <button
                type="button"
                onClick={() => onConvertQuote(op)}
                className="odyssey-btn-primary h-9 px-3.5 text-xs"
              >
                <ArrowRightCircle className="w-3.5 h-3.5" />
                Converter em venda
              </button>
            )}

            <button
              type="button"
              onClick={() => onEditQuick(op)}
              className="odyssey-btn-outline h-9 px-3 text-xs"
            >
              <Edit3 className="w-3.5 h-3.5 text-sky-400" />
              Editar operação
            </button>

            {op.status !== 'cancelada' && (
              <button
                type="button"
                onClick={() => setCancelDialogOpen(true)}
                className="odyssey-btn-outline h-9 px-3 text-xs text-amber-300 hover:text-amber-200"
              >
                <Ban className="w-3.5 h-3.5" />
                Cancelar
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (hasAnyPayment) {
                  showToast(
                    'warning',
                    'Exclusão protegida',
                    'Operações com recebimentos ou pagamentos registrados devem ser canceladas para preservar o histórico financeiro.'
                  );
                  return;
                }
                setDeleteDialogOpen(true);
              }}
              className="odyssey-btn-danger h-9 px-3 text-xs"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Excluir
            </button>
          </div>
        </div>

        {op.status === 'cancelada' && op.cancellationReason && (
          <div className="rounded-lg bg-red-500/10 border border-red-400/25 px-3.5 py-2.5 text-xs text-red-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
            <span>
              <strong>Cancelada em {formatDateBR(op.cancelledAt?.slice(0, 10) || '')}:</strong>{' '}
              {op.cancellationReason}
            </span>
          </div>
        )}
      </section>

      {/* Bloco 1 e 2: Dados do Cliente + Produto e Viagem */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Bloco 1: Dados do Cliente */}
        <section className="content-band space-y-3">
          <div className="section-heading">
            <h2>
              <User />
              1. Dados do cliente
            </h2>
            <button
              type="button"
              onClick={() =>
                onOpenClientHistory({
                  clientId: op.clientId,
                  fullName: op.clientName,
                  cpf: op.clientCpf,
                  whatsapp: op.clientPhone,
                })
              }
              className="section-link"
            >
              Ver histórico completo
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <span className="text-[11px] text-slate-400 block">Nome</span>
              <span className="text-sm font-semibold text-white">{op.clientName}</span>
            </div>
            <div>
              <span className="text-[11px] text-slate-400 block">WhatsApp / Telefone</span>
              <span className="font-mono text-slate-200">
                {op.clientPhone || 'Não informado'}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-400 block">CPF</span>
              <span className="font-mono text-slate-200">
                {op.clientCpf ? formatCPF(op.clientCpf) : 'Não informado'}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-400 block">Vínculo cadastral</span>
              <span className="text-slate-200">
                {op.clientId ? 'Cliente centralizado' : 'Registro simplificado'}
              </span>
            </div>
            {op.clientDueDate && (
              <div>
                <span className="text-[11px] text-slate-400 block">Vencimento do cliente</span>
                <span className="font-mono text-slate-200">
                  {formatDateBR(op.clientDueDate)}
                </span>
              </div>
            )}
          </div>
        </section>

        {/* Bloco 2: Produto e Viagem */}
        <section className="content-band space-y-3">
          <div className="section-heading">
            <h2>
              <Plane />
              2. Produto e viagem
            </h2>
            <button
              type="button"
              onClick={() => onEditQuick(op)}
              className="section-link"
            >
              Alterar dados
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <span className="text-[11px] text-slate-400 block">Categoria</span>
              <span className="text-sm font-semibold text-white">{prodMeta.label}</span>
            </div>
            <div>
              <span className="text-[11px] text-slate-400 block">Destino / Rota</span>
              <span className="text-slate-200">{op.destination || 'A definir'}</span>
            </div>
            <div>
              <span className="text-[11px] text-slate-400 block">{prodMeta.dateLabel}</span>
              <span className="font-mono text-slate-200 tabular-nums">
                {op.travelStartDate ? formatDateBR(op.travelStartDate) : 'A definir'}
              </span>
            </div>
            {prodMeta.usesReturnDate && (
              <div>
                <span className="text-[11px] text-slate-400 block">
                  {prodMeta.endDateLabel || 'Término'}
                </span>
                <span className="font-mono text-slate-200 tabular-nums">
                  {op.travelEndDate ? formatDateBR(op.travelEndDate) : 'A definir'}
                </span>
              </div>
            )}
            <div>
              <span className="text-[11px] text-slate-400 block">Viajantes</span>
              <span className="font-mono text-slate-200 tabular-nums">
                {op.travelersCount || op.productDetails?.passengersCount || 1}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-400 block">Responsável</span>
              <span className="text-slate-200">
                {op.assignedTo || 'Não atribuído'}
              </span>
            </div>
          </div>

          {/* Detalhes especificos preenchidos */}
          {Object.entries(op.productDetails || {}).some(
            ([, v]) => v !== undefined && v !== '' && v !== false
          ) && (
            <div className="pt-2.5 border-t border-white/10 flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] text-slate-300">
              {op.productDetails.originCityOrAirport && (
                <span>Origem: <strong className="text-white">{op.productDetails.originCityOrAirport}</strong></span>
              )}
              {op.productDetails.airline && (
                <span>Cia: <strong className="text-white">{op.productDetails.airline}</strong></span>
              )}
              {op.productDetails.cabinOrBaggage && (
                <span>Bagagem: <strong className="text-white">{op.productDetails.cabinOrBaggage}</strong></span>
              )}
              {op.productDetails.hotelName && (
                <span>Hotel: <strong className="text-white">{op.productDetails.hotelName}</strong></span>
              )}
              {op.productDetails.roomType && (
                <span>Quarto: <strong className="text-white">{op.productDetails.roomType}</strong></span>
              )}
              {op.productDetails.boardBasis && (
                <span>Regime: <strong className="text-white">{op.productDetails.boardBasis.replace('_', ' ')}</strong></span>
              )}
              {op.productDetails.parkOrAttraction && (
                <span>Atração: <strong className="text-white">{op.productDetails.parkOrAttraction}</strong></span>
              )}
              {op.productDetails.ticketCategory && (
                <span>Ingresso: <strong className="text-white">{op.productDetails.ticketCategory}</strong></span>
              )}
              {op.productDetails.pickupLocation && (
                <span>Embarque: <strong className="text-white">{op.productDetails.pickupLocation}</strong></span>
              )}
              {op.productDetails.dropoffLocation && (
                <span>Destino transfer: <strong className="text-white">{op.productDetails.dropoffLocation}</strong></span>
              )}
              {op.productDetails.insurerOrPlan && (
                <span>Seguradora: <strong className="text-white">{op.productDetails.insurerOrPlan}</strong></span>
              )}
              {op.productDetails.carrierOrPlan && (
                <span>Chip: <strong className="text-white">{op.productDetails.carrierOrPlan}</strong></span>
              )}
              {op.productDetails.cruiseLineOrShip && (
                <span>Navio: <strong className="text-white">{op.productDetails.cruiseLineOrShip}</strong></span>
              )}
              {op.productDetails.passengersCount && (
                <span>Passageiros: <strong className="text-white">{op.productDetails.passengersCount}</strong></span>
              )}
              {op.productDetails.quantity && (
                <span>Qtd: <strong className="text-white">{op.productDetails.quantity}</strong></span>
              )}
            </div>
          )}

          {op.appliedPackageSnapshot && (
            <div className="mt-2 pt-3 border-t border-sky-400/20 rounded-xl bg-sky-500/[0.06] p-3 space-y-2 text-[11px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-sky-200">
                  Venda originada do pacote {op.appliedPackageSnapshot.packageCode} —{' '}
                  {op.appliedPackageSnapshot.packageTitle}
                </span>
                <span className="font-mono text-slate-300">
                  Snapshot em{' '}
                  {formatDateBR(op.appliedPackageSnapshot.capturedAt.slice(0, 10))}
                </span>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-300">
                <span>
                  Base do pacote:{' '}
                  <strong className="font-mono text-white">
                    {formatBRL(op.appliedPackageSnapshot.salePriceCents)}
                  </strong>
                </span>
                <span>
                  Custo base:{' '}
                  <strong className="font-mono text-white">
                    {formatBRL(op.appliedPackageSnapshot.totalCostCents)}
                  </strong>
                </span>
                <span>
                  Componentes:{' '}
                  <strong className="text-white">
                    {op.appliedPackageSnapshot.components.length}
                  </strong>
                </span>
              </div>
              <p className="text-[10.5px] text-slate-400">
                Valores desta venda permanecem independentes mesmo que o pacote mestre seja editado ou arquivado.
              </p>
            </div>
          )}
        </section>
      </div>

      {/* Bloco 3 e 4: Fornecedor e Reserva + Valores e Resultado */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Bloco 3: Fornecedor e Reserva */}
        <section className="content-band space-y-3">
          <div className="section-heading">
            <h2>
              <Building2 />
              3. Fornecedor e reserva
            </h2>
            {supplierId && onOpenSupplierProfile && (
              <button
                type="button"
                onClick={() => onOpenSupplierProfile(supplierId)}
                className="section-link"
              >
                Ver ficha do fornecedor
              </button>
            )}
          </div>

          <form onSubmit={handleSaveBooking} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <SupplierSelectorField
                  label="Fornecedor / Operadora"
                  serviceFilter={op.productType}
                  supplierId={supplierId}
                  supplierName={supplierName}
                  appliedTerms={appliedCommercialTerms}
                  placeholder="Ex: CVC, Azul, Orinter"
                  onChange={(next) => {
                    setSupplierId(next.supplierId);
                    setSupplierName(next.supplierName);
                    setAppliedCommercialTerms(next.appliedTerms);
                  }}
                />
              </div>

              {appliedCommercialTerms && hasAnyCommercialTerms(appliedCommercialTerms) && (
                <div className="sm:col-span-2 rounded-xl border border-emerald-400/20 bg-emerald-500/[0.05] px-3 py-2 text-[11px] text-slate-300 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-emerald-300 font-medium">
                    <span>Condições comerciais aplicadas (snapshot preservado)</span>
                    {appliedCommercialTerms.capturedAt && (
                      <span className="font-mono text-[10px] text-slate-400">
                        Registrado em {formatDateBR(appliedCommercialTerms.capturedAt.slice(0, 10))}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                    {appliedCommercialTerms.negotiationType && (
                      <span>Negociação: <strong className="text-white">{appliedCommercialTerms.negotiationType}</strong></span>
                    )}
                    <span>Comissão: <strong className="text-white">{formatCommissionSummary(appliedCommercialTerms)}</strong></span>
                    {appliedCommercialTerms.paymentTerms && (
                      <span>Pgto: <strong className="text-white">{appliedCommercialTerms.paymentTerms}</strong></span>
                    )}
                    {appliedCommercialTerms.paymentDeadline && (
                      <span>Prazo: <strong className="text-white">{appliedCommercialTerms.paymentDeadline}</strong></span>
                    )}
                    {appliedCommercialTerms.cancellationPolicy && (
                      <span>Cancelamento: <strong className="text-white">{appliedCommercialTerms.cancellationPolicy}</strong></span>
                    )}
                  </div>
                </div>
              )}
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Localizador
                </label>
                <input
                  type="text"
                  value={locator}
                  onChange={(e) => setLocator(e.target.value)}
                  placeholder="Ex: ABC123"
                  className="odyssey-input text-xs font-mono uppercase"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Código de confirmação
                </label>
                <input
                  type="text"
                  value={confirmationCode}
                  onChange={(e) => setConfirmationCode(e.target.value)}
                  placeholder="Número de confirmação"
                  className="odyssey-input text-xs font-mono"
                />
              </div>
              {(prodMeta.usesTicketNumber || ticketNumber) && (
                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    Número do bilhete / apólice
                  </label>
                  <input
                    type="text"
                    value={ticketNumber}
                    onChange={(e) => setTicketNumber(e.target.value)}
                    placeholder="957-0000000000"
                    className="odyssey-input text-xs font-mono"
                  />
                </div>
              )}
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Data de emissão
                </label>
                <input
                  type="date"
                  value={issueDate}
                  onChange={(e) => setIssueDate(e.target.value)}
                  className="odyssey-input text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Prazo / Deadline tarifa
                </label>
                <input
                  type="date"
                  value={deadlineDate}
                  onChange={(e) => setDeadlineDate(e.target.value)}
                  className="odyssey-input text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Vencimento do fornecedor
                </label>
                <input
                  type="date"
                  value={supplierDueDate}
                  onChange={(e) => setSupplierDueDate(e.target.value)}
                  className="odyssey-input text-xs font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Notas de emissão / regras da tarifa
                </label>
                <input
                  type="text"
                  value={issuanceNotes}
                  onChange={(e) => setIssuanceNotes(e.target.value)}
                  placeholder="Regras de remarcação, check-in ou franquia"
                  className="odyssey-input text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingBooking}
                className="odyssey-btn-outline h-9 px-3.5 text-xs"
              >
                <Save className="w-3.5 h-3.5 text-sky-400" />
                {savingBooking ? 'Salvando...' : 'Salvar reserva'}
              </button>
            </div>
          </form>
        </section>

        {/* Bloco 4: Valores e Resultado */}
        <section className="content-band space-y-4">
          <div className="section-heading">
            <h2>
              <Wallet />
              4. Valores e resultado
            </h2>
            <button
              type="button"
              onClick={() => {
                setEditingValues((v) => !v);
                setValuesError('');
              }}
              className="section-link"
            >
              {editingValues ? 'Cancelar edição' : 'Ajustar valores'}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <span className="text-[11px] text-slate-400 block">
                {op.isSale ? 'Valor de venda' : 'Valor cotado'}
              </span>
              <span className="font-mono text-lg font-bold text-white tabular-nums">
                {formatBRL(summary.effectiveSaleValueCents)}
              </span>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <span className="text-[11px] text-slate-400 block">
                {op.isSale ? 'Custo contratado' : 'Custo estimado'}
              </span>
              <span className="font-mono text-lg font-bold text-slate-200 tabular-nums">
                {formatBRL(summary.effectiveCostValueCents)}
              </span>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <span className="text-[11px] text-slate-400 block">
                Lucro bruto estimado
              </span>
              <span
                className={`font-mono text-lg font-bold tabular-nums ${
                  summary.estimatedProfitCents >= 0 ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                {formatBRL(summary.estimatedProfitCents)}
              </span>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <span className="text-[11px] text-slate-400 block">Margem</span>
              <span className="font-mono text-lg font-bold text-sky-300 tabular-nums">
                {summary.marginPercent}%
              </span>
            </div>
          </div>

          {editingValues && (
            <form
              onSubmit={handleSaveValues}
              className="rounded-xl border border-sky-400/25 bg-sky-500/[0.05] p-3.5 space-y-3"
            >
              {valuesError && (
                <p className="text-xs text-red-400">{valuesError}</p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-300 mb-1">
                    {op.isSale ? 'Valor de venda' : 'Valor cotado'}
                  </label>
                  <MoneyInput valueCents={editSaleCents} onChangeCents={setEditSaleCents} />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-300 mb-1">
                    Custo total
                  </label>
                  <MoneyInput valueCents={editCostCents} onChangeCents={setEditCostCents} />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="submit"
                  disabled={savingValues}
                  className="odyssey-btn-primary h-8 px-3.5 text-xs"
                >
                  {savingValues ? 'Salvando...' : 'Atualizar valores'}
                </button>
              </div>
            </form>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10 text-xs">
            <span className="text-slate-400">Situação do cliente:</span>
            <AgencyClientPaymentStatusLabel status={summary.clientPaymentStatus} />
          </div>
        </section>
      </div>

      {/* Bloco 5: Recebimentos do Cliente */}
      <section className="content-band space-y-4">
        <div className="section-heading">
          <div>
            <h2>
              <CreditCard />
              5. Recebimentos do cliente
            </h2>
            <p>
              Saldo do cliente = valor cobrado − pagamentos líquidos recebidos.
            </p>
          </div>
          <AgencyClientPaymentStatusLabel status={summary.clientPaymentStatus} />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <span className="text-[11px] text-slate-400 block">Valor cobrado</span>
            <span className="font-mono text-base font-semibold text-white tabular-nums">
              {formatBRL(summary.clientChargedCents)}
            </span>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <span className="text-[11px] text-slate-400 block">Recebido líquido</span>
            <span className="font-mono text-base font-semibold text-emerald-400 tabular-nums">
              {formatBRL(summary.clientNetReceivedCents)}
            </span>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <span className="text-[11px] text-slate-400 block">Saldo pendente</span>
            <span
              className={`font-mono text-base font-semibold tabular-nums ${
                summary.clientPendingBalanceCents > 0 ? 'text-amber-300' : 'text-slate-200'
              }`}
            >
              {formatBRL(summary.clientPendingBalanceCents)}
            </span>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <span className="text-[11px] text-slate-400 block">Devolução pendente</span>
            <span
              className={`font-mono text-base font-semibold tabular-nums ${
                summary.clientPendingRefundCents > 0 ? 'text-red-400' : 'text-slate-400'
              }`}
            >
              {formatBRL(summary.clientPendingRefundCents)}
            </span>
          </div>
        </div>

        {!op.isSale ? (
          <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-200">
            <span>
              Esta operação ainda está em fase de cotação. Converta para venda para registrar recebimentos do cliente.
            </span>
            {op.status !== 'cancelada' && (
              <button
                type="button"
                onClick={() => onConvertQuote(op)}
                className="odyssey-btn-primary h-8 px-3 text-xs shrink-0"
              >
                Converter em venda
              </button>
            )}
          </div>
        ) : (
          <form
            onSubmit={handleSubmitClientTx}
            className="rounded-xl border border-white/10 bg-white/[0.025] p-3.5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="view-tabs">
                <button
                  type="button"
                  aria-pressed={clientTxType === 'pagamento'}
                  onClick={() => setClientTxType('pagamento')}
                >
                  Registrar pagamento
                </button>
                <button
                  type="button"
                  aria-pressed={clientTxType === 'estorno'}
                  onClick={() => setClientTxType('estorno')}
                >
                  Registrar estorno
                </button>
              </div>

              {clientTxType === 'pagamento' && summary.clientPendingBalanceCents > 0 && (
                <button
                  type="button"
                  onClick={() => setClientTxAmountCents(summary.clientPendingBalanceCents)}
                  className="text-[11px] font-medium text-sky-300 hover:text-sky-200"
                >
                  Quitar saldo restante ({formatBRL(summary.clientPendingBalanceCents)})
                </button>
              )}
            </div>

            {clientTxType === 'estorno' && (
              <div>
                <label className="block text-[11px] text-slate-300 mb-1">
                  Pagamento original a estornar
                </label>
                <select
                  value={reversedPaymentId}
                  onChange={(e) => setReversedPaymentId(e.target.value)}
                  className="odyssey-select text-xs"
                >
                  <option value="">Selecionar recebimento...</option>
                  {summary.refundableClientPayments
                    .filter((p) => p.availableToRefundCents > 0)
                    .map((p) => (
                      <option key={p.paymentId} value={p.paymentId}>
                        {formatDateBR(p.date)} · {AGENCY_PAYMENT_METHOD_LABELS[p.method]} · Disponível{' '}
                        {formatBRL(p.availableToRefundCents)}
                      </option>
                    ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-[11px] text-slate-300 mb-1">Valor</label>
                <MoneyInput
                  valueCents={clientTxAmountCents}
                  onChangeCents={setClientTxAmountCents}
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-300 mb-1">Data</label>
                <input
                  type="date"
                  value={clientTxDate}
                  onChange={(e) => setClientTxDate(e.target.value)}
                  className="odyssey-input text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-300 mb-1">Forma</label>
                <select
                  value={clientTxMethod}
                  onChange={(e) =>
                    setClientTxMethod(e.target.value as AgencyPaymentMethod)
                  }
                  className="odyssey-select text-xs"
                >
                  {Object.entries(AGENCY_PAYMENT_METHOD_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-300 mb-1">
                  {clientTxType === 'estorno' ? 'Motivo / Descrição *' : 'Descrição'}
                </label>
                <input
                  type="text"
                  required={clientTxType === 'estorno'}
                  value={clientTxNotes}
                  onChange={(e) => setClientTxNotes(e.target.value)}
                  placeholder={
                    clientTxType === 'estorno'
                      ? 'Ex: Desistência dentro do prazo'
                      : 'Ex: Sinal 30%, parcela 2/3'
                  }
                  className="odyssey-input text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingClientTx}
                className="odyssey-btn-primary h-9 px-4 text-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                {savingClientTx
                  ? 'Registrando...'
                  : clientTxType === 'pagamento'
                    ? 'Registrar recebimento'
                    : 'Registrar estorno'}
              </button>
            </div>
          </form>
        )}

        {summary.clientPayments.length > 0 && (
          <>
            <table className="occupancy-table">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Tipo</th>
                  <th>Forma</th>
                  <th>Observação</th>
                  <th className="text-right">Valor</th>
                </tr>
              </thead>
              <tbody>
                {summary.clientPayments.map((tx) => (
                  <tr key={tx.id}>
                    <td className="font-mono">{formatDateBR(tx.date)}</td>
                    <td>
                      {tx.type === 'pagamento' ? (
                        <span className="text-emerald-400 font-medium">Recebimento</span>
                      ) : (
                        <span className="text-red-400 font-medium flex items-center gap-1">
                          <RotateCcw className="w-3 h-3" />
                          Estorno
                        </span>
                      )}
                    </td>
                    <td>{AGENCY_PAYMENT_METHOD_LABELS[tx.method]}</td>
                    <td className="text-slate-300">{tx.notes || '—'}</td>
                    <td
                      className={`text-right font-mono font-semibold ${
                        tx.type === 'pagamento' ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {tx.type === 'pagamento' ? '+' : '−'}
                      {formatBRL(tx.amountCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="occupancy-mobile-list">
              {summary.clientPayments.map((tx) => (
                <div key={tx.id} className="occupancy-mobile-card">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-white">
                      {tx.type === 'pagamento' ? 'Recebimento' : 'Estorno'} ·{' '}
                      {AGENCY_PAYMENT_METHOD_LABELS[tx.method]}
                    </span>
                    <span
                      className={`font-mono font-semibold ${
                        tx.type === 'pagamento' ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {tx.type === 'pagamento' ? '+' : '−'}
                      {formatBRL(tx.amountCents)}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 flex justify-between">
                    <span>{tx.notes || 'Sem observação'}</span>
                    <span className="font-mono">{formatDateBR(tx.date)}</span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      {/* Bloco 6: Pagamentos ao Fornecedor */}
      <section className="content-band space-y-4">
        <div className="section-heading">
          <div>
            <h2>
              <Building2 />
              6. Pagamentos ao fornecedor
            </h2>
            <p>
              Saldo do fornecedor = valor contratado − pagamentos realizados.
            </p>
          </div>
          {summary.isSupplierOverdue ? (
            <span className="status-badge status-cancelled">
              <span className="dot" />
              Vencimento em atraso
            </span>
          ) : summary.supplierPaymentStatus === 'pago' ? (
            <span className="status-badge status-confirmed">
              <span className="dot" />
              Fornecedor quitado
            </span>
          ) : null}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <span className="text-[11px] text-slate-400 block">Custo contratado</span>
            <span className="font-mono text-base font-semibold text-white tabular-nums">
              {formatBRL(summary.supplierContractedCents)}
            </span>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <span className="text-[11px] text-slate-400 block">Total pago</span>
            <span className="font-mono text-base font-semibold text-emerald-400 tabular-nums">
              {formatBRL(summary.supplierPaidCents)}
            </span>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <span className="text-[11px] text-slate-400 block">Saldo a pagar</span>
            <span
              className={`font-mono text-base font-semibold tabular-nums ${
                summary.supplierPendingBalanceCents > 0
                  ? 'text-amber-300'
                  : 'text-slate-200'
              }`}
            >
              {formatBRL(summary.supplierPendingBalanceCents)}
            </span>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <span className="text-[11px] text-slate-400 block">Vencimento</span>
            <span
              className={`font-mono text-base font-semibold tabular-nums ${
                summary.isSupplierOverdue ? 'text-red-400' : 'text-slate-200'
              }`}
            >
              {op.supplierDueDate ? formatDateBR(op.supplierDueDate) : 'Não definido'}
            </span>
          </div>
        </div>

        {summary.supplierAllocationSummaries &&
          summary.supplierAllocationSummaries.length > 0 && (
            <div className="rounded-xl border border-white/10 bg-white/[0.025] p-3.5 space-y-2.5">
              <div className="text-xs font-semibold text-sky-300">
                Rateio multi-fornecedor ({summary.supplierAllocationSummaries.length})
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {summary.supplierAllocationSummaries.map((allocSum) => {
                  const alloc = allocSum.allocation;
                  return (
                    <div
                      key={alloc.id}
                      className="rounded-xl border border-white/10 bg-slate-950/45 p-3 space-y-1.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-white truncate">
                            {alloc.title}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {alloc.supplierName}
                            {alloc.dueDate ? ` · Venc. ${formatDateBR(alloc.dueDate)}` : ''}
                          </div>
                        </div>
                        {allocSum.isOverdue && (
                          <span className="status-badge status-cancelled shrink-0">
                            <span className="dot" />
                            Vencido
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2 font-mono text-[11px] pt-1 border-t border-white/10">
                        <span className="text-slate-300">
                          Contr. {formatBRL(alloc.contractedCostCents)}
                        </span>
                        <span className="text-emerald-400">
                          Pago {formatBRL(allocSum.netPaidCents)}
                        </span>
                        <span
                          className={
                            allocSum.pendingBalanceCents > 0
                              ? 'text-amber-300 font-semibold'
                              : 'text-slate-400'
                          }
                        >
                          Pend. {formatBRL(allocSum.pendingBalanceCents)}
                        </span>
                      </div>
                      {op.isSale &&
                        op.status !== 'cancelada' &&
                        allocSum.pendingBalanceCents > 0 && (
                          <div className="flex justify-end pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                setSupTxType('pagamento');
                                setSupAllocationId(alloc.id);
                                setSupTxAmountCents(allocSum.pendingBalanceCents);
                              }}
                              className="text-[11px] font-medium text-sky-300 hover:text-sky-200 underline"
                            >
                              Pagar este fornecedor ({formatBRL(allocSum.pendingBalanceCents)})
                            </button>
                          </div>
                        )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

        {op.isSale && (op.status !== 'cancelada' || summary.supplierPaidCents > 0) && (
          <form
            onSubmit={handleSubmitSupplierTx}
            className="rounded-xl border border-white/10 bg-white/[0.025] p-3.5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="view-tabs">
                {op.status !== 'cancelada' && (
                  <button
                    type="button"
                    aria-pressed={supTxType === 'pagamento'}
                    onClick={() => setSupTxType('pagamento')}
                  >
                    Registrar pagamento
                  </button>
                )}
                <button
                  type="button"
                  aria-pressed={supTxType === 'estorno'}
                  onClick={() => setSupTxType('estorno')}
                >
                  Estorno do fornecedor
                </button>
              </div>
              {supTxType === 'pagamento' &&
                op.status !== 'cancelada' &&
                summary.supplierPendingBalanceCents > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSupAllocationId('');
                      setSupTxAmountCents(summary.supplierPendingBalanceCents);
                    }}
                    className="text-[11px] font-medium text-sky-300 hover:text-sky-200"
                  >
                    Pagar saldo total ({formatBRL(summary.supplierPendingBalanceCents)})
                  </button>
                )}
            </div>

            {summary.supplierAllocationSummaries &&
              summary.supplierAllocationSummaries.length > 0 && (
                <div>
                  <label className="block text-[11px] text-slate-300 mb-1">
                    Item / fornecedor do rateio (opcional)
                  </label>
                  <select
                    value={supAllocationId}
                    onChange={(e) => setSupAllocationId(e.target.value)}
                    className="odyssey-select text-xs"
                  >
                    <option value="">Geral da operação</option>
                    {summary.supplierAllocationSummaries.map((aSum) => (
                      <option key={aSum.allocation.id} value={aSum.allocation.id}>
                        {aSum.allocation.title} — {aSum.allocation.supplierName} (Pend.{' '}
                        {formatBRL(aSum.pendingBalanceCents)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

            {supTxType === 'estorno' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-slate-300 mb-1">
                    Pagamento original ao fornecedor
                  </label>
                  <select
                    value={reversedSupplierPaymentId}
                    onChange={(e) => setReversedSupplierPaymentId(e.target.value)}
                    className="odyssey-select text-xs"
                  >
                    <option value="">Selecionar pagamento...</option>
                    {(summary.refundableSupplierPayments || [])
                      .filter((p) => p.availableToRefundCents > 0)
                      .map((p) => (
                        <option key={p.paymentId} value={p.paymentId}>
                          {formatDateBR(p.paidDate)} · {AGENCY_PAYMENT_METHOD_LABELS[p.method]} · Disponível{' '}
                          {formatBRL(p.availableToRefundCents)}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-300 mb-1">
                    Motivo do estorno <span className="text-red-400">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={supTxReason}
                    onChange={(e) => setSupTxReason(e.target.value)}
                    placeholder="Ex: Reembolso de hotel/tarifa cancelada"
                    className="odyssey-input text-xs"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-[11px] text-slate-300 mb-1">Valor</label>
                <MoneyInput
                  valueCents={supTxAmountCents}
                  onChangeCents={setSupTxAmountCents}
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-300 mb-1">Data</label>
                <input
                  type="date"
                  value={supTxDate}
                  onChange={(e) => setSupTxDate(e.target.value)}
                  className="odyssey-input text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-300 mb-1">Forma</label>
                <select
                  value={supTxMethod}
                  onChange={(e) =>
                    setSupTxMethod(e.target.value as AgencyPaymentMethod)
                  }
                  className="odyssey-select text-xs"
                >
                  {Object.entries(AGENCY_PAYMENT_METHOD_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-300 mb-1">
                  {supTxType === 'estorno' ? 'Observação do estorno' : 'Observação'}
                </label>
                <input
                  type="text"
                  value={supTxNotes}
                  onChange={(e) => setSupTxNotes(e.target.value)}
                  placeholder="Ex: Fatura #402 / TED"
                  className="odyssey-input text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingSupTx}
                className="odyssey-btn-primary h-9 px-4 text-xs"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {savingSupTx
                  ? 'Registrando...'
                  : supTxType === 'estorno'
                    ? 'Registrar estorno do fornecedor'
                    : 'Registrar pagamento'}
              </button>
            </div>
          </form>
        )}

        {op.status === 'cancelada' && (summary.supplierGrossPaidCents || summary.supplierPaidCents) > 0 && (
          <form
            onSubmit={handleSaveSupplierRecovery}
            className="rounded-xl border border-amber-400/25 bg-amber-500/[0.05] p-3.5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-amber-200">
                Recuperação junto ao fornecedor (venda cancelada)
              </span>
              {summary.cancelledImpactCents !== undefined && (
                <span className="font-mono text-xs text-red-300">
                  Prejuízo não recuperado: {formatBRL(summary.cancelledImpactCents)}
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] text-slate-300 mb-1">
                  Situação da recuperação
                </label>
                <select
                  value={recoveryStatus}
                  onChange={(e) =>
                    setRecoveryStatus(e.target.value as SupplierRecoveryStatus)
                  }
                  className="odyssey-select text-xs"
                >
                  <option value="nenhum">Sem recuperação registrada</option>
                  <option value="solicitado">Solicitado ao fornecedor</option>
                  <option value="parcial">Recuperação parcial</option>
                  <option value="integral">Recuperação integral</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-300 mb-1">
                  Crédito futuro retido (sem devolução em dinheiro)
                </label>
                <MoneyInput
                  valueCents={recoveryCreditCents}
                  onChangeCents={setRecoveryCreditCents}
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-300 mb-1">
                  Observações da tratativa
                </label>
                <input
                  type="text"
                  value={recoveryNotes}
                  onChange={(e) => setRecoveryNotes(e.target.value)}
                  placeholder="Protocolo, prazo de crédito..."
                  className="odyssey-input text-xs"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingRecovery}
                className="odyssey-btn-outline h-8 px-3.5 text-xs text-amber-200"
              >
                <Save className="w-3.5 h-3.5" />
                {savingRecovery ? 'Salvando...' : 'Salvar recuperação'}
              </button>
            </div>
          </form>
        )}

        {summary.supplierPayments.length > 0 && (
          <>
            <table className="occupancy-table">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Tipo</th>
                  <th>Forma</th>
                  <th>Observação</th>
                  <th className="text-right">Valor</th>
                </tr>
              </thead>
              <tbody>
                {summary.supplierPayments.map((sp) => {
                  const isRefund = sp.type === 'estorno';
                  const allocTitle = sp.allocationId
                    ? op.supplierAllocations?.find((a) => a.id === sp.allocationId)?.supplierName
                    : undefined;
                  return (
                    <tr key={sp.id}>
                      <td className="font-mono">{formatDateBR(sp.paidDate)}</td>
                      <td>
                        {isRefund ? (
                          <span className="text-amber-300 font-medium flex items-center gap-1">
                            <RotateCcw className="w-3 h-3" />
                            Estorno
                          </span>
                        ) : (
                          <span className="text-sky-300 font-medium">Pagamento</span>
                        )}
                      </td>
                      <td>{AGENCY_PAYMENT_METHOD_LABELS[sp.method]}</td>
                      <td className="text-slate-300">
                        {[allocTitle, sp.reason, sp.notes].filter(Boolean).join(' · ') || '—'}
                      </td>
                      <td
                        className={`text-right font-mono font-semibold ${
                          isRefund ? 'text-amber-300' : 'text-sky-300'
                        }`}
                      >
                        {isRefund ? '−' : '+'}
                        {formatBRL(sp.amountCents)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <div className="occupancy-mobile-list">
              {summary.supplierPayments.map((sp) => {
                const isRefund = sp.type === 'estorno';
                return (
                  <div key={sp.id} className="occupancy-mobile-card">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-white">
                        {isRefund ? 'Estorno fornecedor' : 'Pagamento'} ·{' '}
                        {AGENCY_PAYMENT_METHOD_LABELS[sp.method]}
                      </span>
                      <span
                        className={`font-mono font-semibold ${
                          isRefund ? 'text-amber-300' : 'text-sky-300'
                        }`}
                      >
                        {isRefund ? '−' : '+'}
                        {formatBRL(sp.amountCents)}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 flex justify-between">
                      <span>{[sp.reason, sp.notes].filter(Boolean).join(' · ') || 'Sem observação'}</span>
                      <span className="font-mono">{formatDateBR(sp.paidDate)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>

      {/* Bloco 7 e 8: Documentos e Comprovantes + Histórico e Observações */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Bloco 7: Documentos e comprovantes */}
        <section className="content-band space-y-4">
          <div className="section-heading">
            <h2>
              <FileText />
              7. Documentos e comprovantes ({op.booking.documents.length})
            </h2>
          </div>

          <form onSubmit={handleAddDocument} className="space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                placeholder="Título (ex: Voucher Hotel)"
                className="odyssey-input text-xs sm:col-span-2"
              />
              <select
                value={docKind}
                onChange={(e) => setDocKind(e.target.value as AgencyDocumentKind)}
                className="odyssey-select text-xs"
              >
                {Object.entries(AGENCY_DOCUMENT_KIND_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="relative">
                <LinkIcon className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="url"
                  value={docUrl}
                  onChange={(e) => setDocUrl(e.target.value)}
                  placeholder="Link https://... (opcional)"
                  className="odyssey-input pl-9 text-xs"
                />
              </div>

              <label className="odyssey-btn-outline h-10 sm:h-9 px-3 text-xs cursor-pointer justify-center">
                <Upload className="w-3.5 h-3.5 text-sky-400" />
                <span className="truncate">
                  {docFile ? docFile.fileName : 'Anexar PDF/Imagem (até 500 KB)'}
                </span>
                <input
                  type="file"
                  accept="application/pdf,image/png,image/jpeg,image/webp"
                  onChange={handlePickDocFile}
                  className="hidden"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <input
                type="text"
                value={docNotes}
                onChange={(e) => setDocNotes(e.target.value)}
                placeholder="Observação curta (opcional)"
                className="odyssey-input text-xs flex-1 min-w-0"
              />
              <button
                type="submit"
                disabled={savingDoc}
                className="odyssey-btn-primary h-9 px-3.5 text-xs shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                {savingDoc ? 'Anexando...' : 'Anexar'}
              </button>
            </div>
          </form>

          {op.booking.documents.length === 0 ? (
            <p className="text-xs text-slate-400">
              Nenhum voucher, bilhete ou comprovante anexado nesta operação.
            </p>
          ) : (
            <div className="space-y-2">
              {op.booking.documents.map((doc) => (
                <div
                  key={doc.id}
                  className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 flex items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-white truncate">
                      {doc.title}
                    </div>
                    <div className="text-[10.5px] text-slate-400 truncate">
                      {AGENCY_DOCUMENT_KIND_LABELS[doc.kind]}
                      {doc.fileName ? ` · ${doc.fileName}` : ''}
                      {doc.notes ? ` · ${doc.notes}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {doc.url && (
                      <a
                        href={doc.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="odyssey-btn-outline h-8 px-2.5 text-[11px]"
                      >
                        <ExternalLink className="w-3 h-3 text-sky-400" />
                        Abrir
                      </a>
                    )}
                    {doc.dataUrl && (
                      <a
                        href={doc.dataUrl}
                        download={doc.fileName || `${doc.title}.pdf`}
                        className="odyssey-btn-outline h-8 px-2.5 text-[11px]"
                      >
                        <Download className="w-3 h-3 text-emerald-400" />
                        Baixar
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => setDocToDelete(doc.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                      aria-label="Remover documento"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Bloco 8: Histórico e Observações */}
        <section className="content-band space-y-4">
          <div className="section-heading">
            <h2>
              <History />
              8. Histórico e observações
            </h2>
          </div>

          <div className="space-y-2">
            <label className="block text-[11px] font-medium text-slate-300">
              Observações gerais da operação
            </label>
            <textarea
              rows={3}
              value={notesDraft}
              onChange={(e) => setNotesDraft(e.target.value)}
              placeholder="Anotações comerciais, combinações com o passageiro, detalhes de atendimento..."
              className="odyssey-textarea text-xs"
            />
            <div className="flex justify-end">
              <button
                type="button"
                disabled={savingNotes}
                onClick={handleSaveNotes}
                className="odyssey-btn-outline h-8 px-3 text-xs"
              >
                <Save className="w-3.5 h-3.5 text-sky-400" />
                {savingNotes ? 'Salvando...' : 'Salvar observações'}
              </button>
            </div>
          </div>

          <div className="pt-2 border-t border-white/10 space-y-2 max-h-64 overflow-y-auto pr-1">
            {op.history.map((entry) => (
              <div
                key={entry.id}
                className="flex items-start justify-between gap-3 text-xs py-1.5 border-b border-white/[0.05] last:border-b-0"
              >
                <div className="min-w-0">
                  <div className="font-medium text-slate-100">{entry.title}</div>
                  {entry.details && (
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {entry.details}
                    </div>
                  )}
                </div>
                <span className="text-[10.5px] font-mono text-slate-400 shrink-0 tabular-nums flex items-center gap-1">
                  <Calendar className="w-3 h-3" />
                  {formatDateBR(entry.timestamp.slice(0, 10))}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Confirm dialogs */}
      <ConfirmDialog
        open={cancelDialogOpen}
        title="Cancelar operação da Agência"
        description={`Ao cancelar ${op.code} (${op.clientName}), todos os lançamentos financeiros e documentos continuam preservados no histórico. Caso haja valor já recebido, ficará sinalizada a devolução pendente.`}
        confirmLabel="Confirmar cancelamento"
        variant="warning"
        reasonFieldLabel="Motivo do cancelamento"
        reasonRequired
        onConfirm={handleConfirmCancel}
        onCancel={() => setCancelDialogOpen(false)}
      />

      <ConfirmDialog
        open={deleteDialogOpen}
        title="Excluir operação"
        description={`Deseja excluir permanentemente a operação ${op.code} (${op.clientName})? Esta ação não pode ser desfeita.`}
        confirmLabel="Excluir operação"
        variant="danger"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteDialogOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(docToDelete)}
        title="Remover documento"
        description="Deseja remover este anexo/link da operação?"
        confirmLabel="Remover"
        variant="danger"
        onConfirm={handleRemoveDocument}
        onCancel={() => setDocToDelete(null)}
      />
    </div>
  );
};
