import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Briefcase,
  Building2,
  Calendar,
  CreditCard,
  Download,
  Edit3,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  History,
  Link as LinkIcon,
  Mail,
  MessageCircle,
  Percent,
  Phone,
  Plane,
  Plus,
  ShieldCheck,
  Tag,
  Trash2,
  Upload,
  Wallet,
} from 'lucide-react';
import {
  Supplier,
  SupplierDocumentKind,
  SupplierStatus,
} from '../../types/domain';
import {
  AGENCY_PAYMENT_METHOD_LABELS,
  AGENCY_PRODUCT_MAP,
} from '../../domain/agencyEngine';
import { isSafeHttpUrl } from '../../domain/closingEngine';
import { formatDateBR } from '../../domain/dates';
import { formatBRL } from '../../domain/money';
import { formatTaxId } from '../../domain/rules';
import {
  formatCommissionSummary,
  hasAnyCommercialTerms,
  SUPPLIER_DOCUMENT_KIND_LABELS,
  SUPPLIER_SERVICE_MAP,
  SUPPLIER_STATUSES,
} from '../../domain/supplierEngine';
import {
  defaultSupplierService,
  SupplierProfileSnapshot,
} from '../../services/supplierService';
import {
  AgencyOperationStatusLabel,
  AgencyQuoteStatusLabel,
  ConfirmDialog,
  SupplierStatusLabel,
  useToast,
} from '../ui/Feedback';
import { SupplierModal } from './SupplierModal';

interface SupplierProfilePanelProps {
  supplierId: string;
  refreshToken: number;
  onBack: () => void;
  onOpenAgencyOperation: (operationId: string) => void;
  onDataChanged: () => void;
}

const MAX_DOC_BYTES = 500 * 1024;

function buildSafeWhatsappUrl(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 10) return null;
  const full = digits.startsWith('55') ? digits : `55${digits}`;
  return `https://wa.me/${full}`;
}

export const SupplierProfilePanel: React.FC<SupplierProfilePanelProps> = ({
  supplierId,
  refreshToken,
  onBack,
  onOpenAgencyOperation,
  onDataChanged,
}) => {
  const { showToast } = useToast();

  const [profile, setProfile] = useState<SupplierProfileSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [editOpen, setEditOpen] = useState(false);

  const [statusReasonDialog, setStatusReasonDialog] = useState<{
    open: boolean;
    targetStatus: 'inativo' | 'suspenso';
  }>({ open: false, targetStatus: 'inativo' });
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  // Bloco 11: Documentos e contratos
  const [docTitle, setDocTitle] = useState('');
  const [docKind, setDocKind] = useState<SupplierDocumentKind>('contrato');
  const [docUrl, setDocUrl] = useState('');
  const [docNotes, setDocNotes] = useState('');
  const [docFile, setDocFile] = useState<{
    fileName: string;
    mimeType: string;
    dataUrl: string;
  } | null>(null);
  const [savingDoc, setSavingDoc] = useState(false);
  const [docToDelete, setDocToDelete] = useState<string | null>(null);

  const loadProfile = async () => {
    setLoading(true);
    try {
      const snap = await defaultSupplierService.getSupplierProfile(supplierId);
      setProfile(snap);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfile();
  }, [supplierId, refreshToken]);

  if (loading && !profile) {
    return (
      <section className="content-band py-10 text-center text-xs text-slate-400">
        Carregando ficha do fornecedor...
      </section>
    );
  }

  if (!profile) {
    return (
      <section className="content-band space-y-3">
        <p className="text-sm text-slate-300">Fornecedor não encontrado.</p>
        <button
          type="button"
          onClick={onBack}
          className="odyssey-btn-outline h-9 px-3.5 text-xs"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Voltar para fornecedores
        </button>
      </section>
    );
  }

  const sup: Supplier = profile.supplier;
  const linkedReservations = profile.agencySales.filter(
    (s) =>
      s.operation.booking.locator ||
      s.operation.booking.confirmationCode ||
      s.operation.booking.ticketNumber ||
      s.operation.booking.deadlineDate
  );
  const waUrl = buildSafeWhatsappUrl(sup.whatsapp || sup.phone);
  const hasHistory =
    profile.quotes.length > 0 ||
    profile.agencySales.length > 0 ||
    profile.excursionExpenses.length > 0 ||
    profile.excursionTransports.length > 0;

  const handleStatusChange = async (nextStatus: SupplierStatus) => {
    if (nextStatus === sup.status) return;
    if (nextStatus === 'inativo' || nextStatus === 'suspenso') {
      setStatusReasonDialog({ open: true, targetStatus: nextStatus });
      return;
    }
    const res = await defaultSupplierService.changeSupplierStatus(
      sup.id,
      nextStatus
    );
    if (res.error) {
      showToast('error', 'Erro ao atualizar situação', res.error);
      return;
    }
    showToast('success', 'Situação do fornecedor atualizada');
    onDataChanged();
  };

  const handleConfirmStatusReason = async (reason?: string) => {
    const target = statusReasonDialog.targetStatus;
    setStatusReasonDialog((s) => ({ ...s, open: false }));
    const res = await defaultSupplierService.changeSupplierStatus(
      sup.id,
      target,
      reason
    );
    if (res.error) {
      showToast('error', 'Não foi possível alterar situação', res.error);
      return;
    }
    showToast(
      'warning',
      target === 'inativo' ? 'Fornecedor inativado' : 'Fornecedor suspenso',
      'Histórico preservado; removido das seleções padrão.'
    );
    onDataChanged();
  };

  const handleConfirmDelete = async () => {
    setDeleteDialogOpen(false);
    const res = await defaultSupplierService.deleteSupplier(sup.id);
    if (!res.deleted) {
      showToast('error', 'Exclusão bloqueada', res.error);
      return;
    }
    showToast('success', 'Fornecedor excluído', `${sup.tradeName} foi removido.`);
    onDataChanged();
    onBack();
  };

  const handlePickFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_DOC_BYTES) {
      showToast(
        'warning',
        'Arquivo maior que 500 KB',
        'Para preservar o armazenamento local, anexe arquivos de até 500 KB ou cole o link do contrato.'
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setDocFile({
        fileName: file.name,
        mimeType: file.type,
        dataUrl: typeof reader.result === 'string' ? reader.result : '',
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
    const res = await defaultSupplierService.addSupplierDocument({
      supplierId: sup.id,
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
      showToast('error', 'Não foi possível anexar documento', res.error);
      return;
    }
    setDocTitle('');
    setDocUrl('');
    setDocFile(null);
    setDocNotes('');
    showToast('success', 'Documento anexado ao fornecedor');
    onDataChanged();
  };

  const handleRemoveDocument = async () => {
    if (!docToDelete) return;
    const id = docToDelete;
    setDocToDelete(null);
    const res = await defaultSupplierService.removeSupplierDocument(sup.id, id);
    if (res.error) {
      showToast('error', 'Erro ao remover documento', res.error);
      return;
    }
    showToast('info', 'Documento removido');
    onDataChanged();
  };

  return (
    <div className="space-y-5">
      {/* Cabeçalho da Ficha Individual */}
      <section className="content-band space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="odyssey-btn-outline h-9 px-3 text-xs shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Fornecedores
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono text-xs font-semibold text-sky-300">
                  {sup.code}
                </span>
                <SupplierStatusLabel status={sup.status} />
                {sup.taxId && (
                  <span className="font-mono text-[11px] text-slate-400">
                    {formatTaxId(sup.taxId)}
                  </span>
                )}
              </div>
              <h2 className="font-display text-lg sm:text-xl font-semibold text-white mt-1 truncate">
                {sup.tradeName}
              </h2>
              {sup.legalName && (
                <p className="text-xs text-slate-400 truncate">{sup.legalName}</p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto lg:shrink-0">
            <select
              value={sup.status}
              onChange={(e) => handleStatusChange(e.target.value as SupplierStatus)}
              className="odyssey-select w-full sm:w-auto sm:min-w-[165px] text-xs"
              aria-label="Alterar situação do fornecedor"
            >
              {SUPPLIER_STATUSES.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setEditOpen(true)}
              className="odyssey-btn-outline h-9 px-3 text-xs"
            >
              <Edit3 className="w-3.5 h-3.5 text-sky-400" />
              Editar cadastro
            </button>

            <button
              type="button"
              onClick={() => {
                if (hasHistory) {
                  showToast(
                    'warning',
                    'Exclusão bloqueada',
                    'Este fornecedor possui histórico de cotações, vendas ou despesas. Utilize "Inativar" para preservar os registros.'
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

        {(sup.status === 'inativo' || sup.status === 'suspenso') && sup.statusReason && (
          <div className="rounded-lg bg-amber-500/10 border border-amber-400/25 px-3.5 py-2.5 text-xs text-amber-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              <strong>
                {sup.status === 'inativo' ? 'Inativado' : 'Suspenso'}
                {sup.statusChangedAt
                  ? ` em ${formatDateBR(sup.statusChangedAt.slice(0, 10))}`
                  : ''}
                :
              </strong>{' '}
              {sup.statusReason}
            </span>
          </div>
        )}

        {/* Resumo de indicadores do fornecedor */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-2 border-t border-white/10">
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <span className="text-[11px] text-slate-400 block">Cotações</span>
            <span className="font-mono text-base font-semibold text-white tabular-nums">
              {profile.totals.quotesCount}
            </span>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <span className="text-[11px] text-slate-400 block">Vendas / Excursões</span>
            <span className="font-mono text-base font-semibold text-sky-300 tabular-nums">
              {profile.totals.salesCount} / {profile.totals.excursionsCount} exc.
            </span>
            <span className="text-[10.5px] text-slate-400 block mt-0.5 tabular-nums">
              {profile.totals.excursionExpensesCount} lançamento(s) de despesa
            </span>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <span className="text-[11px] text-slate-400 block">Total contratado</span>
            <span className="font-mono text-base font-semibold text-white tabular-nums">
              {formatBRL(profile.totals.totalContractedCents)}
            </span>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <span className="text-[11px] text-slate-400 block">Total pago</span>
            <span className="font-mono text-base font-semibold text-emerald-400 tabular-nums">
              {formatBRL(profile.totals.totalPaidCents)}
            </span>
          </div>
          <div className="col-span-2 sm:col-span-1 rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <span className="text-[11px] text-slate-400 block">Saldo a pagar</span>
            <span
              className={`font-mono text-base font-semibold tabular-nums ${
                profile.totals.overdueCount > 0
                  ? 'text-red-400'
                  : profile.totals.totalPendingCents > 0
                    ? 'text-amber-300'
                    : 'text-slate-200'
              }`}
            >
              {formatBRL(profile.totals.totalPendingCents)}
            </span>
          </div>
        </div>
      </section>

      {/* Bloco 1 e 2: Dados cadastrais + Contatos */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="content-band space-y-3">
          <div className="section-heading">
            <h2>
              <Building2 />
              1. Dados cadastrais
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <span className="text-[11px] text-slate-400 block">Nome comercial</span>
              <span className="font-semibold text-white">{sup.tradeName}</span>
            </div>
            <div>
              <span className="text-[11px] text-slate-400 block">Razão social</span>
              <span className="text-slate-200">{sup.legalName || 'Não informada'}</span>
            </div>
            <div>
              <span className="text-[11px] text-slate-400 block">CNPJ / CPF</span>
              <span className="font-mono text-slate-200">
                {sup.taxId ? formatTaxId(sup.taxId) : 'Não informado'}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-400 block">Cidade / UF</span>
              <span className="text-slate-200">
                {sup.city ? `${sup.city}${sup.state ? ` / ${sup.state}` : ''}` : 'Não informada'}
              </span>
            </div>
            <div className="sm:col-span-2">
              <span className="text-[11px] text-slate-400 block">Endereço</span>
              <span className="text-slate-200">{sup.address || 'Não informado'}</span>
            </div>
            <div className="sm:col-span-2">
              <span className="text-[11px] text-slate-400 block">Site oficial</span>
              {sup.website && isSafeHttpUrl(sup.website) ? (
                <a
                  href={sup.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sky-300 hover:text-sky-200 inline-flex items-center gap-1"
                >
                  {sup.website}
                  <ExternalLink className="w-3 h-3" />
                </a>
              ) : (
                <span className="text-slate-400">Não informado</span>
              )}
            </div>
          </div>
        </section>

        <section className="content-band space-y-3">
          <div className="section-heading">
            <h2>
              <Phone />
              2. Contatos e portal de acesso
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <span className="text-[11px] text-slate-400 block">Representante comercial</span>
              <span className="font-semibold text-white">
                {sup.representativeName || 'Não informado'}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-400 block">WhatsApp</span>
              {waUrl ? (
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono text-emerald-300 hover:text-emerald-200 inline-flex items-center gap-1"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  {sup.whatsapp || sup.phone}
                </a>
              ) : (
                <span className="font-mono text-slate-400">Não informado</span>
              )}
            </div>
            <div>
              <span className="text-[11px] text-slate-400 block">Telefone</span>
              <span className="font-mono text-slate-200">
                {sup.phone || 'Não informado'}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-400 block">E-mail</span>
              {sup.email ? (
                <a
                  href={`mailto:${sup.email}`}
                  className="text-sky-300 hover:text-sky-200 inline-flex items-center gap-1 break-all"
                >
                  <Mail className="w-3.5 h-3.5 shrink-0" />
                  {sup.email}
                </a>
              ) : (
                <span className="text-slate-400">Não informado</span>
              )}
            </div>
            <div className="sm:col-span-2 pt-2 border-t border-white/10">
              <span className="text-[11px] text-slate-400 block">Portal B2B / Emissões</span>
              <div className="flex flex-wrap items-center gap-3 mt-0.5">
                {sup.portalUrl && isSafeHttpUrl(sup.portalUrl) ? (
                  <a
                    href={sup.portalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="odyssey-btn-outline h-8 px-2.5 text-[11px] text-sky-300"
                  >
                    <ExternalLink className="w-3 h-3" />
                    Abrir portal
                  </a>
                ) : (
                  <span className="text-slate-400">Nenhum link de portal cadastrado</span>
                )}
                {sup.portalAccessNotes && (
                  <span className="text-slate-300">{sup.portalAccessNotes}</span>
                )}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Bloco 3, 4 e 5: Categorias e Servicos + Condicoes Comerciais + Observacoes */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="content-band space-y-4">
          <div className="section-heading">
            <h2>
              <Tag />
              3. Categorias e serviços atendidos
            </h2>
          </div>

          <div className="space-y-3">
            <div>
              <span className="text-[11px] text-slate-400 block mb-1.5">
                Categorias vinculadas
              </span>
              {sup.categories.length === 0 ? (
                <span className="text-xs text-slate-400">Nenhuma categoria definida.</span>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {sup.categories.map((cat) => (
                    <span
                      key={cat}
                      className="px-2.5 py-1 rounded-md bg-white/[0.05] border border-white/15 text-xs text-slate-200"
                    >
                      {cat}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div>
              <span className="text-[11px] text-slate-400 block mb-1.5">
                Produtos / serviços operados
              </span>
              {sup.offeredServices.length === 0 ? (
                <span className="text-xs text-slate-400">Nenhum serviço marcado.</span>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {sup.offeredServices.map((srv) => (
                    <span
                      key={srv}
                      className="px-2.5 py-1 rounded-md bg-sky-500/15 border border-sky-400/30 text-xs text-sky-200 font-medium"
                    >
                      {SUPPLIER_SERVICE_MAP[srv]?.label || srv}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="pt-3 border-t border-white/10 space-y-1.5">
            <div className="section-heading">
              <h2>
                <FileText />
                5. Observações gerais
              </h2>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-wrap">
              {sup.notes || 'Sem observações operacionais cadastradas.'}
            </p>
          </div>
        </section>

        <section className="content-band space-y-3">
          <div className="section-heading">
            <h2>
              <Percent />
              4. Condições comerciais vigentes
            </h2>
            <button
              type="button"
              onClick={() => setEditOpen(true)}
              className="section-link"
            >
              Alterar condições
            </button>
          </div>

          {!hasAnyCommercialTerms(sup.commercialTerms) ? (
            <p className="text-xs text-slate-400 py-3">
              Nenhuma condição comercial cadastrada. Clique em &ldquo;Editar cadastro&rdquo; para registrar comissões, prazos e políticas.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-[11px] text-slate-400 block">Tipo de negociação</span>
                <span className="text-white font-medium">
                  {sup.commercialTerms.negotiationType || 'Não definido'}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-slate-400 block">Comissão padrão</span>
                <span className="text-emerald-300 font-medium font-mono">
                  {formatCommissionSummary(sup.commercialTerms)}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-slate-400 block">Taxas administrativas</span>
                <span className="text-slate-200">
                  {sup.commercialTerms.adminFees || '—'}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-slate-400 block">Prazo de emissão</span>
                <span className="text-slate-200">
                  {sup.commercialTerms.issuanceDeadline || '—'}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-slate-400 block">Formas de pagamento</span>
                <span className="text-slate-200">
                  {sup.commercialTerms.paymentTerms || '—'}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-slate-400 block">Prazo de pagamento</span>
                <span className="text-slate-200">
                  {sup.commercialTerms.paymentDeadline || '—'}
                </span>
              </div>
              {sup.commercialTerms.cancellationPolicy && (
                <div className="sm:col-span-2">
                  <span className="text-[11px] text-slate-400 block">Política de cancelamento</span>
                  <span className="text-slate-200">
                    {sup.commercialTerms.cancellationPolicy}
                  </span>
                </div>
              )}
              {sup.commercialTerms.refundPolicy && (
                <div className="sm:col-span-2">
                  <span className="text-[11px] text-slate-400 block">Política de reembolso</span>
                  <span className="text-slate-200">{sup.commercialTerms.refundPolicy}</span>
                </div>
              )}
              {sup.commercialTerms.changeRules && (
                <div className="sm:col-span-2">
                  <span className="text-[11px] text-slate-400 block">Regras de alteração</span>
                  <span className="text-slate-200">{sup.commercialTerms.changeRules}</span>
                </div>
              )}
              {sup.commercialTerms.commercialNotes && (
                <div className="sm:col-span-2">
                  <span className="text-[11px] text-slate-400 block">Observações comerciais</span>
                  <span className="text-slate-200">
                    {sup.commercialTerms.commercialNotes}
                  </span>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Bloco 6 e 7: Historico de Cotacoes + Historico de Vendas & Excursoes */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="content-band space-y-3">
          <div className="section-heading">
            <h2>
              <FileSpreadsheet />
              6. Histórico de cotações ({profile.quotes.length})
            </h2>
          </div>

          {profile.quotes.length === 0 ? (
            <p className="text-xs text-slate-400 py-3">
              Nenhuma cotação vinculada a este fornecedor.
            </p>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {profile.quotes.map((qt) => (
                <div
                  key={qt.id}
                  className="rounded-xl border border-white/10 bg-white/[0.03] p-3 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-[11px] text-sky-300 font-semibold">
                        {qt.code}
                      </span>
                      <span className="font-semibold text-white truncate">
                        {qt.clientName}
                      </span>
                      <AgencyQuoteStatusLabel status={qt.status} />
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">
                      {AGENCY_PRODUCT_MAP[qt.productType].shortLabel}
                      {qt.destination ? ` · ${qt.destination}` : ''}
                      {qt.appliedCommercialTerms
                        ? ` · ${formatCommissionSummary(qt.appliedCommercialTerms)}`
                        : ''}
                    </div>
                  </div>
                  <div className="text-right font-mono shrink-0">
                    <div className="text-white font-semibold">
                      {formatBRL(qt.proposedPriceCents)}
                    </div>
                    {qt.convertedOperationId && (
                      <button
                        type="button"
                        onClick={() => onOpenAgencyOperation(qt.convertedOperationId!)}
                        className="text-[10.5px] text-sky-300 hover:underline font-sans"
                      >
                        Ver venda
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="content-band space-y-3">
          <div className="section-heading">
            <h2>
              <Briefcase />
              7. Histórico de vendas e operações (
              {profile.agencySales.length + profile.excursionTransports.length})
            </h2>
          </div>

          {profile.agencySales.length === 0 &&
          profile.excursionTransports.length === 0 ? (
            <p className="text-xs text-slate-400 py-3">
              Nenhuma venda da Agência ou fretamento de Excursão vinculado ainda.
            </p>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {profile.agencySales.map((s) => (
                <button
                  key={s.operation.id}
                  type="button"
                  onClick={() => onOpenAgencyOperation(s.operation.id)}
                  className="w-full text-left rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.06] p-3 flex items-center justify-between gap-2 text-xs transition-colors"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-[11px] text-sky-300 font-semibold">
                        {s.operation.code}
                      </span>
                      <span className="font-semibold text-white truncate">
                        {s.operation.clientName}
                      </span>
                      <AgencyOperationStatusLabel
                        status={s.operation.status}
                        productType={s.operation.productType}
                      />
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">
                      {AGENCY_PRODUCT_MAP[s.operation.productType].shortLabel}
                      {s.operation.destination ? ` · ${s.operation.destination}` : ''}
                      {s.operation.appliedCommercialTerms
                        ? ` · ${formatCommissionSummary(s.operation.appliedCommercialTerms)}`
                        : ''}
                    </div>
                  </div>
                  <div className="text-right font-mono shrink-0">
                    <div className="text-white font-semibold">
                      {formatBRL(s.supplierContractedCents)}
                    </div>
                    <div className="text-[10.5px] text-slate-400">
                      Venda {formatBRL(s.effectiveSaleValueCents)}
                    </div>
                  </div>
                </button>
              ))}

              {profile.excursionTransports.map((tr) => (
                <div
                  key={tr.excursionId}
                  className="rounded-xl border border-white/10 bg-white/[0.03] p-3 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="status-badge status-scheduled">
                        <span className="dot" />
                        Excursão · Transporte
                      </span>
                      <span className="font-semibold text-white truncate">
                        {tr.excursionName}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5 font-mono">
                      Saída {formatDateBR(tr.departureDate)}
                      {tr.vehicleId ? ` · Veículo ${tr.vehicleId}` : ''}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Bloco 8: Reservas vinculadas */}
      <section className="content-band space-y-3">
        <div className="section-heading">
          <h2>
            <Plane />
            8. Reservas vinculadas ({linkedReservations.length})
          </h2>
        </div>

        {linkedReservations.length === 0 ? (
          <p className="text-xs text-slate-400">
            Nenhuma reserva com localizador ou bilhete registrado para este fornecedor.
          </p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="occupancy-table">
                <thead>
                  <tr>
                    <th>Venda / Cliente</th>
                    <th>Localizador</th>
                    <th>Confirmação / Bilhete</th>
                    <th>Emissão / Prazo</th>
                    <th>Situação</th>
                    <th className="text-right">Ação</th>
                  </tr>
                </thead>
                <tbody>
                  {linkedReservations.map((s) => (
                    <tr key={s.operation.id}>
                      <td>
                        <span className="font-mono text-[11px] text-sky-300 font-semibold mr-1.5">
                          {s.operation.code}
                        </span>
                        {s.operation.clientName}
                        <small>{s.operation.destination || s.operation.description}</small>
                      </td>
                      <td className="font-mono">{s.operation.booking.locator || '—'}</td>
                      <td className="font-mono">
                        {s.operation.booking.confirmationCode ||
                          s.operation.booking.ticketNumber ||
                          '—'}
                      </td>
                      <td className="font-mono text-xs">
                        {s.operation.booking.issueDate
                          ? formatDateBR(s.operation.booking.issueDate)
                          : '—'}
                        {s.operation.booking.deadlineDate
                          ? ` · Lim. ${formatDateBR(s.operation.booking.deadlineDate)}`
                          : ''}
                      </td>
                      <td>
                        <AgencyOperationStatusLabel
                          status={s.operation.status}
                          productType={s.operation.productType}
                        />
                      </td>
                      <td className="text-right">
                        <button
                          type="button"
                          onClick={() => onOpenAgencyOperation(s.operation.id)}
                          className="odyssey-btn-outline h-8 px-2.5 text-[11px]"
                        >
                          Abrir reserva
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="occupancy-mobile-list">
              {linkedReservations.map((s) => (
                <div key={s.operation.id} className="occupancy-mobile-card space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-mono text-[11px] text-sky-300 font-semibold block">
                        {s.operation.code}
                      </span>
                      <span className="text-sm font-semibold text-white block truncate">
                        {s.operation.clientName}
                      </span>
                      <span className="text-xs text-slate-400 block truncate">
                        {s.operation.destination || s.operation.description}
                      </span>
                    </div>
                    <AgencyOperationStatusLabel
                      status={s.operation.status}
                      productType={s.operation.productType}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-300 pt-1.5 border-t border-white/10">
                    <span>Loc: {s.operation.booking.locator || '—'}</span>
                    <span>
                      Conf/Bil:{' '}
                      {s.operation.booking.confirmationCode ||
                        s.operation.booking.ticketNumber ||
                        '—'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/10 text-[11px] text-slate-400">
                    <span className="font-mono">
                      {s.operation.booking.issueDate
                        ? `Emissão ${formatDateBR(s.operation.booking.issueDate)}`
                        : 'Sem emissão'}
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenAgencyOperation(s.operation.id)}
                      className="odyssey-btn-outline h-8 px-2.5 text-[11px]"
                    >
                      Abrir reserva
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      {/* Bloco 9: Valores a pagar (Consolidado Agencia + Excursoes) */}
      <section className="content-band space-y-3">
        <div className="section-heading">
          <div>
            <h2>
              <Wallet />
              9. Valores a pagar ({profile.payables.length})
            </h2>
            <p>
              Consolidado de vendas confirmadas na Agência e custos contratados em Excursões (cotações nunca entram no saldo devedor).
            </p>
          </div>
        </div>

        {profile.payables.length === 0 ? (
          <p className="text-xs text-slate-400">
            Nenhuma obrigação financeira contratada com este fornecedor.
          </p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="occupancy-table">
                <thead>
                  <tr>
                    <th>Origem</th>
                    <th>Referência / Descrição</th>
                    <th>Vencimento</th>
                    <th className="text-right">Contratado</th>
                    <th className="text-right">Pago</th>
                    <th className="text-right">Saldo pendente</th>
                    <th>Situação</th>
                    <th className="text-right">Ação</th>
                  </tr>
                </thead>
                <tbody>
                  {profile.payables.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <span
                          className={`status-badge ${
                            p.source === 'agencia' ? 'status-scheduled' : 'status-neutral'
                          }`}
                        >
                          <span className="dot" />
                          {p.source === 'agencia' ? 'Agência' : 'Excursão'}
                        </span>
                      </td>
                      <td>
                        {p.codeOrExcursion}
                        <small>{p.description}</small>
                      </td>
                      <td className="font-mono whitespace-nowrap">
                        {p.dueDate ? formatDateBR(p.dueDate) : '—'}
                      </td>
                      <td className="text-right font-mono">{formatBRL(p.contractedCents)}</td>
                      <td className="text-right font-mono text-emerald-400">
                        {formatBRL(p.paidCents)}
                      </td>
                      <td
                        className={`text-right font-mono font-semibold ${
                          p.isOverdue
                            ? 'text-red-400'
                            : p.pendingCents > 0
                              ? 'text-amber-300'
                              : 'text-slate-300'
                        }`}
                      >
                        {formatBRL(p.pendingCents)}
                      </td>
                      <td className="text-xs">{p.statusLabel}</td>
                      <td className="text-right">
                        {p.operationId ? (
                          <button
                            type="button"
                            onClick={() => onOpenAgencyOperation(p.operationId!)}
                            className="odyssey-btn-outline h-8 px-2.5 text-[11px]"
                          >
                            Pagar / Abrir
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">
                            Gerir na excursão
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="occupancy-mobile-list">
              {profile.payables.map((p) => (
                <div key={p.id} className="occupancy-mobile-card space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-[11px] text-sky-300 font-semibold block">
                        {p.source === 'agencia' ? 'Agência' : 'Excursão'} ·{' '}
                        {p.codeOrExcursion}
                      </span>
                      <div className="text-xs text-slate-300 truncate">
                        {p.description}
                      </div>
                      <span className="text-[10.5px] text-slate-400">
                        {p.statusLabel}
                        {p.dueDate ? ` · Venc. ${formatDateBR(p.dueDate)}` : ''}
                      </span>
                    </div>
                    <span
                      className={`text-xs font-mono font-semibold shrink-0 tabular-nums ${
                        p.isOverdue
                          ? 'text-red-400'
                          : p.pendingCents > 0
                            ? 'text-amber-300'
                            : 'text-slate-300'
                      }`}
                    >
                      {formatBRL(p.pendingCents)}
                    </span>
                  </div>
                  <div className="flex flex-wrap justify-between gap-2 text-[11px] text-slate-400 font-mono">
                    <span>Contratado {formatBRL(p.contractedCents)}</span>
                    <span>Pago {formatBRL(p.paidCents)}</span>
                  </div>
                  <div className="flex items-center justify-end pt-1.5 border-t border-white/10">
                    {p.operationId ? (
                      <button
                        type="button"
                        onClick={() => onOpenAgencyOperation(p.operationId!)}
                        className="odyssey-btn-outline h-8 px-2.5 text-[11px]"
                      >
                        Pagar / Abrir
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-400">
                        Gerir na excursão
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      {/* Bloco 10 e 11: Historico financeiro + Documentos e contratos */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="content-band space-y-3">
          <div className="section-heading">
            <h2>
              <History />
              10. Histórico financeiro ({profile.financialHistory.length})
            </h2>
          </div>

          {profile.financialHistory.length === 0 ? (
            <p className="text-xs text-slate-400">
              Nenhum pagamento efetuado a este fornecedor até o momento.
            </p>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {profile.financialHistory.map((item) => {
                const isRefund = item.type === 'estorno';
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <CreditCard
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isRefund ? 'text-amber-300' : 'text-emerald-400'
                          }`}
                        />
                        <span className="font-medium text-white truncate">
                          {item.referenceTitle}
                        </span>
                        {isRefund && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/30 text-amber-200">
                            Estorno do fornecedor
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 flex items-center gap-2 mt-0.5">
                        <span className="font-mono flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          {formatDateBR(item.paidDate)}
                        </span>
                        <span>
                          {AGENCY_PAYMENT_METHOD_LABELS[
                            item.method as keyof typeof AGENCY_PAYMENT_METHOD_LABELS
                          ] || item.method}
                        </span>
                        {item.notes && <span className="truncate">· {item.notes}</span>}
                      </div>
                    </div>
                    <span
                      className={`font-mono font-semibold shrink-0 ${
                        isRefund ? 'text-amber-300' : 'text-emerald-400'
                      }`}
                    >
                      {isRefund ? '−' : ''}
                      {formatBRL(item.amountCents)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="content-band space-y-4">
          <div className="section-heading">
            <h2>
              <ShieldCheck />
              11. Documentos e contratos ({sup.documents.length})
            </h2>
          </div>

          <form onSubmit={handleAddDocument} className="space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                placeholder="Título (ex: Contrato Tarifa Acordo 2026)"
                className="odyssey-input text-xs sm:col-span-2"
              />
              <select
                value={docKind}
                onChange={(e) =>
                  setDocKind(e.target.value as SupplierDocumentKind)
                }
                className="odyssey-select text-xs"
              >
                {Object.entries(SUPPLIER_DOCUMENT_KIND_LABELS).map(([k, lbl]) => (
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
                  onChange={handlePickFile}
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

          {sup.documents.length === 0 ? (
            <p className="text-xs text-slate-400">
              Nenhum contrato, tabela comercial ou comprovante anexado ainda.
            </p>
          ) : (
            <div className="space-y-2">
              {sup.documents.map((doc) => (
                <div
                  key={doc.id}
                  className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-white truncate">
                      {doc.title}
                    </div>
                    <div className="text-[10.5px] text-slate-400 truncate">
                      {SUPPLIER_DOCUMENT_KIND_LABELS[doc.kind]}
                      {doc.fileName ? ` · ${doc.fileName}` : ''}
                      {doc.notes ? ` · ${doc.notes}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {doc.url && isSafeHttpUrl(doc.url) && (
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
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-500/10"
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
      </div>

      <SupplierModal
        open={editOpen}
        editingSupplier={sup}
        initialMode="full"
        onClose={() => setEditOpen(false)}
        onSaved={() => {
          setEditOpen(false);
          onDataChanged();
        }}
      />

      <ConfirmDialog
        open={statusReasonDialog.open}
        title={
          statusReasonDialog.targetStatus === 'inativo'
            ? 'Inativar fornecedor'
            : 'Suspender fornecedor'
        }
        description={`Ao marcar ${sup.tradeName} como ${statusReasonDialog.targetStatus}, ele deixará de aparecer nas seleções padrão de novas cotações e vendas, preservando todo o histórico financeiro.`}
        confirmLabel="Confirmar"
        variant="warning"
        reasonFieldLabel="Motivo"
        reasonRequired
        onConfirm={handleConfirmStatusReason}
        onCancel={() =>
          setStatusReasonDialog((s) => ({ ...s, open: false }))
        }
      />

      <ConfirmDialog
        open={deleteDialogOpen}
        title="Excluir fornecedor"
        description={`Deseja excluir permanentemente ${sup.tradeName}? Esta ação só é permitida porque não há cotações, vendas ou despesas vinculadas.`}
        confirmLabel="Excluir fornecedor"
        variant="danger"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteDialogOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(docToDelete)}
        title="Remover documento"
        description="Deseja remover este documento/link do fornecedor?"
        confirmLabel="Remover"
        variant="danger"
        onConfirm={handleRemoveDocument}
        onCancel={() => setDocToDelete(null)}
      />
    </div>
  );
};
