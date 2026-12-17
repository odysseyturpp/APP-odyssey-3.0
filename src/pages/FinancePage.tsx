import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Ban,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  ExternalLink,
  Landmark,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  Trash2,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { ManualFinanceEntry, ManualFinanceEntryType } from '../types/domain';
import {
  ConsolidatedFinanceReport,
  ConsolidatedRevenueItem,
  FinanceOriginFilter,
  MANUAL_PAYMENT_METHOD_LABELS,
} from '../domain/financeEngine';
import { AGENCY_PAYMENT_METHOD_LABELS } from '../domain/agencyEngine';
import { formatDateBR } from '../domain/dates';
import { formatBRL } from '../domain/money';
import { buildFinanceCsv, downloadCsvFile } from '../domain/csvExport';
import { defaultFinanceService } from '../services/financeService';
import { ConfirmDialog, useToast } from '../components/ui/Feedback';
import { FinanceCharts } from '../components/finance/FinanceCharts';
import { ManualFinanceModal } from '../components/finance/ManualFinanceModal';
import {
  FinanceSettlementModal,
  SettlementTarget,
} from '../components/finance/FinanceSettlementModal';

interface FinancePageProps {
  refreshToken: number;
  createSignal?: number;
  onOpenExcursion: (excursionId: string) => void;
  onOpenAgencyOperation: (operationId: string) => void;
  onDataChanged: () => void;
}

type FinanceSubView =
  | 'overview'
  | 'revenues'
  | 'expenses'
  | 'receivables'
  | 'payables';

function getMethodLabel(method: string): string {
  return (
    AGENCY_PAYMENT_METHOD_LABELS[method as keyof typeof AGENCY_PAYMENT_METHOD_LABELS] ||
    MANUAL_PAYMENT_METHOD_LABELS[method] ||
    method
  );
}

export const FinancePage: React.FC<FinancePageProps> = ({
  refreshToken,
  createSignal = 0,
  onOpenExcursion,
  onOpenAgencyOperation,
  onDataChanged,
}) => {
  const { showToast } = useToast();

  const [subView, setSubView] = useState<FinanceSubView>('overview');
  const [originFilter, setOriginFilter] = useState<FinanceOriginFilter>('todos');
  const [periodStart, setPeriodStart] = useState('');
  const [periodEnd, setPeriodEnd] = useState('');
  const [search, setSearch] = useState('');

  const [report, setReport] = useState<ConsolidatedFinanceReport | null>(null);
  const [loading, setLoading] = useState(true);

  const [manualModal, setManualModal] = useState<{
    open: boolean;
    defaultType: ManualFinanceEntryType;
    editingEntry: ManualFinanceEntry | null;
  }>({ open: false, defaultType: 'despesa', editingEntry: null });

  const [settlementTarget, setSettlementTarget] = useState<SettlementTarget | null>(null);
  const [cancelManualId, setCancelManualId] = useState<string | null>(null);
  const [deleteRevenueTarget, setDeleteRevenueTarget] =
    useState<ConsolidatedRevenueItem | null>(null);

  const lastCreateSignalRef = useRef(createSignal);
  useEffect(() => {
    if (createSignal !== lastCreateSignalRef.current) {
      lastCreateSignalRef.current = createSignal;
      setManualModal({ open: true, defaultType: 'despesa', editingEntry: null });
    }
  }, [createSignal]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    defaultFinanceService
      .getConsolidatedReport({
        origin: originFilter,
        periodStart: periodStart || undefined,
        periodEnd: periodEnd || undefined,
        search: search || undefined,
      })
      .then((res) => {
        if (active) {
          setReport(res);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          setReport(null);
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [refreshToken, originFilter, periodStart, periodEnd, search]);

  const hasFilters = Boolean(
    originFilter !== 'todos' || periodStart || periodEnd || search.trim()
  );

  const handleOpenSource = (sourceRef: {
    module: 'agencia' | 'excursoes' | 'manual';
    recordId: string;
  }) => {
    if (sourceRef.module === 'agencia') {
      onOpenAgencyOperation(sourceRef.recordId);
    } else if (sourceRef.module === 'excursoes') {
      onOpenExcursion(sourceRef.recordId);
    }
  };

  const handleDeleteManual = async (entryId: string) => {
    const res = await defaultFinanceService.deleteManualEntry(entryId);
    if (!res.deleted) {
      showToast('error', 'Exclusão bloqueada', res.error || 'Tente cancelar o lançamento.');
      return;
    }
    showToast('success', 'Lançamento removido');
    onDataChanged();
  };

  const handleConfirmCancelManual = async (reason?: string) => {
    if (!cancelManualId) return;
    const id = cancelManualId;
    setCancelManualId(null);
    const res = await defaultFinanceService.cancelManualEntry(id, reason);
    if (res.error) {
      showToast('error', 'Erro ao cancelar', res.error);
      return;
    }
    showToast('warning', 'Lançamento cancelado', 'Histórico de caixa preservado.');
    onDataChanged();
  };

  const handleConfirmDeleteRevenue = async () => {
    if (!deleteRevenueTarget) return;
    const target = deleteRevenueTarget;
    setDeleteRevenueTarget(null);
    const res = await defaultFinanceService.deleteRevenueItem(target);
    if (!res.deleted) {
      showToast('error', 'Não foi possível excluir a receita', res.error);
      return;
    }
    showToast(
      'success',
      'Receita excluída',
      `${target.description} (${formatBRL(target.netCashCents)}) removida.`
    );
    onDataChanged();
  };

  const manualEntriesFiltered = useMemo(() => {
    if (!report) return [];
    const q = search.trim().toLowerCase();
    return report.manualSummaries.filter((ms) => {
      if (originFilter !== 'todos' && originFilter !== 'manual') return false;
      if (q) {
        const hay = `${ms.entry.code} ${ms.entry.description} ${ms.entry.category} ${ms.entry.counterpartyName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [report, originFilter, search]);

  return (
    <div className="space-y-5">
      {/* Cabeçalho */}
      <section className="welcome-row">
        <div>
          <div className="eyebrow">
            <Wallet className="w-3.5 h-3.5" />
            <span>Consolidação central · Agência, Excursões e Administrativo</span>
          </div>
          <h1>
            <span>Financeiro</span>
          </h1>
          <p>
            Visão unificada de receitas, despesas, contas a receber, contas a pagar e resultado real sem duplicidade.
          </p>
        </div>

        <div className="welcome-actions">
          <button
            type="button"
            onClick={() =>
              setManualModal({
                open: true,
                defaultType: 'receita',
                editingEntry: null,
              })
            }
            className="odyssey-btn-outline h-10 px-3.5 text-xs shrink-0"
          >
            <Plus className="w-4 h-4 text-emerald-400" />
            Nova receita
          </button>
          <button
            type="button"
            onClick={() =>
              setManualModal({
                open: true,
                defaultType: 'despesa',
                editingEntry: null,
              })
            }
            className="odyssey-btn-primary h-10 px-4 text-xs shrink-0"
          >
            <Plus className="w-4 h-4" />
            Nova despesa
          </button>
        </div>
      </section>

      {/* Sub-navegação interna */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="view-tabs" role="tablist" aria-label="Visões financeiras">
          {(
            [
              ['overview', 'Visão geral'],
              ['revenues', `Receitas (${report?.revenues.length ?? 0})`],
              ['expenses', `Despesas (${report?.expenses.length ?? 0})`],
              ['receivables', `A receber (${report?.receivables.length ?? 0})`],
              ['payables', `A pagar (${report?.payables.length ?? 0})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={subView === key}
              aria-pressed={subView === key}
              onClick={() => setSubView(key)}
            >
              {label}
            </button>
          ))}
        </div>

        {report && (
          <button
            type="button"
            onClick={() => {
              const csv = buildFinanceCsv(subView, report);
              const dateTag = new Date().toISOString().slice(0, 10);
              downloadCsvFile(`odyssey-financeiro-${subView}-${dateTag}.csv`, csv);
              showToast(
                'success',
                'Planilha CSV exportada',
                'Arquivo pronto para abrir no Excel com os filtros atuais.'
              );
            }}
            className="odyssey-btn-outline h-9 px-3.5 text-xs shrink-0 self-start lg:self-auto"
            title="Exportar visão atual para CSV (Excel)"
          >
            <Download className="w-3.5 h-3.5 text-sky-400" />
            Exportar CSV
          </button>
        )}
      </div>

      {/* Filtros Globais do Financeiro */}
      <section className="content-band space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar cliente, fornecedor, código ou viagem..."
              className="odyssey-input pl-10"
            />
          </div>

          <select
            value={originFilter}
            onChange={(e) => setOriginFilter(e.target.value as FinanceOriginFilter)}
            className="odyssey-select"
            aria-label="Filtrar por módulo de origem"
          >
            <option value="todos">Todas as origens (Consolidado)</option>
            <option value="agencia">Agência (incl. Pacotes)</option>
            <option value="excursoes">Excursões (Diretas + Caravanas)</option>
            <option value="manual">Lançamentos manuais / Admin</option>
          </select>

          <input
            type="date"
            value={periodStart}
            onChange={(e) => setPeriodStart(e.target.value)}
            className="odyssey-input font-mono"
            aria-label="Período inicial"
          />

          <div className="flex items-center gap-2">
            <input
              type="date"
              value={periodEnd}
              onChange={(e) => setPeriodEnd(e.target.value)}
              className="odyssey-input font-mono flex-1"
              aria-label="Período final"
            />
            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setOriginFilter('todos');
                  setPeriodStart('');
                  setPeriodEnd('');
                  setSearch('');
                }}
                className="odyssey-btn-outline h-10 px-3 text-xs shrink-0"
                title="Limpar filtros"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </section>

      {loading || !report ? (
        <div className="space-y-4 animate-pulse">
          <div className="metrics">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="metric h-20" />
            ))}
          </div>
          <div className="content-band h-64" />
        </div>
      ) : (
        <>
          {/* KPIs Principais Consolidados */}
          <section className="metrics" aria-label="Indicadores financeiros consolidados">
            <div className="metric">
              <div className="metric-label">
                <span>Receitas recebidas</span>
                <ArrowDownLeft />
              </div>
              <div className="metric-value money-value positive tabular-nums">
                {formatBRL(report.kpis.totalReceivedCents)}
              </div>
              <div className="metric-caption">Entradas líquidas no caixa</div>
            </div>

            <div className="metric">
              <div className="metric-label">
                <span>Despesas pagas</span>
                <ArrowUpRight />
              </div>
              <div className="metric-value money-value tabular-nums text-rose-300">
                {formatBRL(report.kpis.totalPaidCents)}
              </div>
              <div className="metric-caption">Fornecedores e admin</div>
            </div>

            <div className="metric">
              <div className="metric-label">
                <span>Saldo de caixa</span>
                <Landmark />
              </div>
              <div
                className={`metric-value money-value tabular-nums ${
                  report.kpis.cashBalanceCents >= 0 ? 'positive' : 'text-red-400'
                }`}
              >
                {formatBRL(report.kpis.cashBalanceCents)}
              </div>
              <div className="metric-caption">Recebido menos pago</div>
            </div>

            <div className="metric">
              <div className="metric-label">
                <span>Contas a receber</span>
                <Clock />
              </div>
              <div
                className={`metric-value money-value tabular-nums ${
                  report.kpis.totalReceivableCents > 0 ? 'warning-text' : ''
                }`}
              >
                {formatBRL(report.kpis.totalReceivableCents)}
              </div>
              <div className="metric-caption">
                {report.receivables.length} título(s) em aberto
              </div>
            </div>

            <div className="metric">
              <div className="metric-label">
                <span>Contas a pagar</span>
                <Receipt />
              </div>
              <div
                className={`metric-value money-value tabular-nums ${
                  report.kpis.overduePayablesCount > 0
                    ? 'text-red-400'
                    : report.kpis.totalPayableCents > 0
                      ? 'warning-text'
                      : ''
                }`}
              >
                {formatBRL(report.kpis.totalPayableCents)}
              </div>
              <div className="metric-caption">
                {report.kpis.overduePayablesCount > 0
                  ? `${report.kpis.overduePayablesCount} vencida(s)`
                  : `${report.payables.length} compromisso(s)`}
              </div>
            </div>

            <div className="metric">
              <div className="metric-label">
                <span>Resultado estimado</span>
                <TrendingUp />
              </div>
              <div
                className={`metric-value money-value tabular-nums ${
                  report.kpis.estimatedResultCents >= 0 ? 'positive' : 'text-red-400'
                }`}
              >
                {formatBRL(report.kpis.estimatedResultCents)}
              </div>
              <div className="metric-caption">
                Agência {formatBRL(report.kpis.agencyGrossProfitCents)} · Exc{' '}
                {formatBRL(report.kpis.excursionsEstimatedResultCents)}
              </div>
            </div>
          </section>

          {/* VISÃO GERAL */}
          {subView === 'overview' && (
            <div className="space-y-5">
              {(report.kpis.overduePayablesCount > 0 ||
                report.kpis.pendingRefundsCents > 0) && (
                <section className="content-band border-amber-400/25! bg-amber-500/[0.06]! py-3 px-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2.5 text-amber-200">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>
                      {report.kpis.overduePayablesCount > 0 &&
                        `${report.kpis.overduePayablesCount} conta(s) a pagar vencida(s). `}
                      {report.kpis.pendingRefundsCents > 0 &&
                        `Devoluções pendentes em cancelamentos: ${formatBRL(
                          report.kpis.pendingRefundsCents
                        )}.`}
                    </span>
                  </div>
                  {report.kpis.overduePayablesCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setSubView('payables')}
                      className="odyssey-btn-outline h-8 px-3 text-xs"
                    >
                      Ver contas a pagar
                    </button>
                  )}
                </section>
              )}

              <FinanceCharts report={report} />

              {/* Resumo de origem + acesso rápido */}
              <section className="content-band space-y-3">
                <h3 className="text-sm font-semibold text-white">
                  Consolidado por módulo de negócio
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-1">
                    <span className="text-slate-400 block">Agência (incl. Pacotes)</span>
                    <strong className="font-mono text-base text-white tabular-nums block">
                      Vendido: {formatBRL(report.kpis.agencySoldCents)}
                    </strong>
                    <span className="text-[11px] text-emerald-400 font-mono block">
                      Lucro bruto: {formatBRL(report.kpis.agencyGrossProfitCents)}
                    </span>
                    <span className="text-[11px] text-slate-400 block">
                      {report.kpis.packageSalesCount} venda(s) de pacotes (
                      {formatBRL(report.kpis.packageSalesSoldCents)})
                    </span>
                  </div>

                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-1">
                    <span className="text-slate-400 block">
                      Excursões (Vendas diretas + Caravanas)
                    </span>
                    <strong className="font-mono text-base text-white tabular-nums block">
                      Receita: {formatBRL(report.kpis.excursionsContractedRevenueCents)}
                    </strong>
                    <span className="text-[11px] text-emerald-400 font-mono block">
                      Resultado est.: {formatBRL(report.kpis.excursionsEstimatedResultCents)}
                    </span>
                    <span className="text-[11px] text-slate-400 block">
                      Repasses líquidos Caravanas já consolidados sem duplicação
                    </span>
                  </div>

                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-1">
                    <span className="text-slate-400 block">
                      Administrativo / Lançamentos manuais
                    </span>
                    <strong
                      className={`font-mono text-base tabular-nums block ${
                        report.kpis.manualNetResultCents >= 0
                          ? 'text-emerald-400'
                          : 'text-rose-300'
                      }`}
                    >
                      Saldo previsto: {formatBRL(report.kpis.manualNetResultCents)}
                    </strong>
                    <span className="text-[11px] text-slate-400 block">
                      {report.manualSummaries.length} lançamento(s) administrativo(s)/avulso(s)
                    </span>
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* RECEITAS */}
          {subView === 'revenues' && (
            <section className="content-band space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-white">
                    Receitas e entradas de caixa ({report.revenues.length})
                  </h2>
                  <p className="text-xs text-slate-400">
                    Pagamentos recebidos de clientes da Agência, vendas de pacotes, passageiros diretos, repasses Caravanas e receitas manuais.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <strong className="font-mono text-sm text-emerald-400 tabular-nums">
                    Líquido: {formatBRL(report.kpis.totalReceivedCents)}
                  </strong>
                  <button
                    type="button"
                    onClick={() =>
                      setManualModal({
                        open: true,
                        defaultType: 'receita',
                        editingEntry: null,
                      })
                    }
                    className="odyssey-btn-primary h-8 px-3 text-xs"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Adicionar receita
                  </button>
                </div>
              </div>

              {report.revenues.length === 0 ? (
                <div className="empty-state">
                  <ArrowDownLeft className="w-9 h-9" />
                  <h3>Nenhuma receita registrada neste filtro</h3>
                  <p>
                    Recebimentos de vendas da Agência, Excursões ou receitas manuais aparecerão aqui automaticamente.
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      setManualModal({
                        open: true,
                        defaultType: 'receita',
                        editingEntry: null,
                      })
                    }
                    className="odyssey-btn-primary h-9 px-4 text-xs mt-2"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Adicionar receita
                  </button>
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="occupancy-table">
                      <thead>
                        <tr>
                          <th>Data</th>
                          <th>Origem</th>
                          <th>Descrição / Categoria</th>
                          <th>Cliente / Origem</th>
                          <th>Forma</th>
                          <th className="text-right">Valor</th>
                          <th className="text-right">Ações</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.revenues.map((rev) => (
                          <tr key={rev.id}>
                            <td className="font-mono whitespace-nowrap">
                              {formatDateBR(rev.date)}
                            </td>
                            <td>
                              <span className="text-xs font-medium text-sky-300 block">
                                {rev.originLabel}
                              </span>
                              <small>{rev.subOriginLabel}</small>
                            </td>
                            <td>
                              {rev.description}
                              <small>{rev.category}</small>
                            </td>
                            <td>{rev.counterpartyName}</td>
                            <td className="whitespace-nowrap text-xs">
                              {getMethodLabel(rev.method)}
                            </td>
                            <td
                              className={`text-right font-mono font-semibold whitespace-nowrap tabular-nums ${
                                rev.netCashCents >= 0 ? 'text-emerald-400' : 'text-red-400'
                              }`}
                            >
                              {rev.isRefund ? 'Estorno ' : ''}
                              {formatBRL(rev.netCashCents)}
                            </td>
                            <td className="text-right whitespace-nowrap">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                {rev.origin !== 'manual' ? (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenSource(rev.sourceRef)}
                                    className="text-xs text-sky-300 hover:underline inline-flex items-center gap-1 mr-1"
                                  >
                                    Abrir
                                    <ExternalLink className="w-3 h-3" />
                                  </button>
                                ) : (
                                  <span className="text-[11px] text-slate-500 mr-1">
                                    Manual
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setDeleteRevenueTarget(rev)}
                                  title="Excluir receita"
                                  aria-label={`Excluir receita ${rev.description}`}
                                  className="h-7 w-7 rounded-lg border border-red-400/25 bg-red-500/10 hover:bg-red-500/20 inline-flex items-center justify-center text-red-300"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="occupancy-mobile-list">
                    {report.revenues.map((rev) => (
                      <div key={rev.id} className="occupancy-mobile-card space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-xs font-semibold text-white block truncate">
                              {rev.description}
                            </span>
                            <span className="text-[11px] text-slate-400 block">
                              {rev.originLabel} · {rev.counterpartyName} ·{' '}
                              {formatDateBR(rev.date)}
                            </span>
                          </div>
                          <strong
                            className={`font-mono text-xs tabular-nums ${
                              rev.netCashCents >= 0 ? 'text-emerald-400' : 'text-red-400'
                            }`}
                          >
                            {formatBRL(rev.netCashCents)}
                          </strong>
                        </div>
                        <div className="flex items-center justify-end gap-2 pt-1.5 border-t border-white/10">
                          {rev.origin !== 'manual' && (
                            <button
                              type="button"
                              onClick={() => handleOpenSource(rev.sourceRef)}
                              className="odyssey-btn-outline h-8 px-2.5 text-[11px]"
                            >
                              <ExternalLink className="w-3 h-3" />
                              Abrir origem
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setDeleteRevenueTarget(rev)}
                            className="odyssey-btn-outline h-8 px-2.5 text-[11px] text-red-300 border-red-400/25 hover:bg-red-500/15"
                          >
                            <Trash2 className="w-3 h-3" />
                            Excluir
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </section>
          )}

          {/* DESPESAS */}
          {subView === 'expenses' && (
            <div className="space-y-5">
              <section className="content-band space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-white">
                      Despesas e pagamentos efetuados ({report.expenses.length})
                    </h2>
                    <p className="text-xs text-slate-400">
                      Pagamentos a fornecedores da Agência, fornecedores de Excursões e despesas administrativas/operacionais.
                    </p>
                  </div>
                  <strong className="font-mono text-sm text-rose-300 tabular-nums">
                    Total pago: {formatBRL(report.kpis.totalPaidCents)}
                  </strong>
                </div>

                {report.expenses.length === 0 ? (
                  <div className="empty-state">
                    <ArrowUpRight className="w-9 h-9" />
                    <h3>Nenhuma despesa paga neste filtro</h3>
                    <p>
                      Pagamentos a fornecedores ou despesas administrativas quitadas aparecerão aqui.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="overflow-x-auto">
                      <table className="occupancy-table">
                        <thead>
                          <tr>
                            <th>Data</th>
                            <th>Origem</th>
                            <th>Descrição / Categoria</th>
                            <th>Fornecedor / Favorecido</th>
                            <th>Forma</th>
                            <th className="text-right">Valor</th>
                            <th className="text-right">Acesso</th>
                          </tr>
                        </thead>
                        <tbody>
                          {report.expenses.map((exp) => (
                            <tr key={exp.id}>
                              <td className="font-mono whitespace-nowrap">
                                {formatDateBR(exp.date)}
                              </td>
                              <td>
                                <span className="text-xs font-medium text-sky-300 block">
                                  {exp.originLabel}
                                </span>
                                <small>{exp.subOriginLabel}</small>
                              </td>
                              <td>
                                {exp.description}
                                <small>{exp.category}</small>
                              </td>
                              <td>{exp.counterpartyName}</td>
                              <td className="whitespace-nowrap text-xs">
                                {getMethodLabel(exp.method)}
                              </td>
                              <td className="text-right font-mono font-semibold text-rose-300 whitespace-nowrap tabular-nums">
                                {formatBRL(exp.netCashCents)}
                              </td>
                              <td className="text-right">
                                {exp.origin !== 'manual' ? (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenSource(exp.sourceRef)}
                                    className="text-xs text-sky-300 hover:underline inline-flex items-center gap-1"
                                  >
                                    Abrir
                                    <ExternalLink className="w-3 h-3" />
                                  </button>
                                ) : (
                                  <span className="text-[11px] text-slate-500">Manual</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="occupancy-mobile-list">
                      {report.expenses.map((exp) => (
                        <div key={exp.id} className="occupancy-mobile-card space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <span className="text-xs font-semibold text-white block truncate">
                                {exp.description}
                              </span>
                              <span className="text-[11px] text-slate-400 block">
                                {exp.originLabel} · {exp.counterpartyName} ·{' '}
                                {formatDateBR(exp.date)}
                              </span>
                              <span className="text-[10.5px] text-slate-500 block">
                                {exp.category} · {getMethodLabel(exp.method)}
                              </span>
                            </div>
                            <strong className="font-mono text-xs text-rose-300 tabular-nums shrink-0">
                              {formatBRL(exp.netCashCents)}
                            </strong>
                          </div>
                          {exp.origin !== 'manual' && (
                            <div className="flex items-center justify-end pt-1.5 border-t border-white/10">
                              <button
                                type="button"
                                onClick={() => handleOpenSource(exp.sourceRef)}
                                className="odyssey-btn-outline h-8 px-2.5 text-[11px]"
                              >
                                <ExternalLink className="w-3 h-3" />
                                Abrir origem
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </section>

              {/* Lançamentos Manuais Cadastrados */}
              <section className="content-band space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      Lançamentos manuais e administrativos ({manualEntriesFiltered.length})
                    </h3>
                    <p className="text-xs text-slate-400">
                      Despesas fixas, operacionais, marketing ou receitas avulsas cadastradas diretamente no Financeiro.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setManualModal({
                        open: true,
                        defaultType: 'despesa',
                        editingEntry: null,
                      })
                    }
                    className="odyssey-btn-outline h-8 px-3 text-xs"
                  >
                    <Plus className="w-3.5 h-3.5 text-sky-400" />
                    Novo lançamento manual
                  </button>
                </div>

                {manualEntriesFiltered.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center">
                    Nenhum lançamento manual cadastrado ainda.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {manualEntriesFiltered.map((ms) => {
                      const e = ms.entry;
                      return (
                        <div
                          key={e.id}
                          className="rounded-xl border border-white/10 bg-white/[0.025] p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-[11px] text-sky-300 font-semibold">
                                {e.code}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded text-[10.5px] font-medium ${
                                  e.type === 'receita'
                                    ? 'bg-emerald-500/15 text-emerald-300'
                                    : 'bg-rose-500/15 text-rose-300'
                                }`}
                              >
                                {e.type === 'receita' ? 'Receita' : 'Despesa'}
                              </span>
                              <span className="text-slate-400">{e.category}</span>
                              {e.cancelledAt && (
                                <span className="px-2 py-0.5 rounded bg-red-500/15 text-red-300 text-[10.5px]">
                                  Cancelado
                                </span>
                              )}
                            </div>
                            <p className="font-semibold text-white truncate">
                              {e.description}
                              {e.counterpartyName ? ` · ${e.counterpartyName}` : ''}
                            </p>
                            <p className="text-[11px] text-slate-400 font-mono tabular-nums">
                              Total: {formatBRL(ms.totalAmountCents)} · Quitado:{' '}
                              {formatBRL(ms.netSettledCents)} · Restante:{' '}
                              {formatBRL(ms.remainingBalanceCents)} · Venc:{' '}
                              {formatDateBR(ms.nextDueDate)}
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5">
                            {!e.cancelledAt && (
                              <button
                                type="button"
                                onClick={() =>
                                  setManualModal({
                                    open: true,
                                    defaultType: e.type,
                                    editingEntry: e,
                                  })
                                }
                                className="h-8 w-8 rounded-lg border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] inline-flex items-center justify-center text-slate-300"
                                title="Editar"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {!e.cancelledAt && ms.payments.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setCancelManualId(e.id)}
                                className="h-8 w-8 rounded-lg border border-white/10 bg-white/[0.04] hover:bg-amber-500/20 inline-flex items-center justify-center text-amber-300"
                                title="Cancelar lançamento"
                              >
                                <Ban className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {ms.payments.length === 0 && (
                              <button
                                type="button"
                                onClick={() => handleDeleteManual(e.id)}
                                className="h-8 w-8 rounded-lg border border-white/10 bg-white/[0.04] hover:bg-red-500/20 inline-flex items-center justify-center text-red-300"
                                title="Excluir lançamento sem pagamentos"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* CONTAS A RECEBER */}
          {subView === 'receivables' && (
            <section className="content-band space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-white">
                    Contas a receber ({report.receivables.length})
                  </h2>
                  <p className="text-xs text-slate-400">
                    Saldos em aberto de clientes da Agência (incl. pacotes), passageiros diretos das Excursões e receitas manuais.
                  </p>
                </div>
                <strong className="font-mono text-sm text-amber-300 tabular-nums">
                  Pendente: {formatBRL(report.kpis.totalReceivableCents)}
                </strong>
              </div>

              {report.receivables.length === 0 ? (
                <div className="empty-state">
                  <CheckCircle2 className="w-9 h-9 text-emerald-400" />
                  <h3>Nenhum valor em aberto a receber</h3>
                  <p>Todos os recebimentos ativos estão em dia neste filtro.</p>
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="occupancy-table">
                      <thead>
                        <tr>
                          <th>Origem</th>
                          <th>Operação / Título</th>
                          <th>Cliente</th>
                          <th>Data ref.</th>
                          <th className="text-right">Total</th>
                          <th className="text-right">Recebido</th>
                          <th className="text-right">Saldo pendente</th>
                          <th className="text-right">Ação</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.receivables.map((rec) => (
                          <tr key={rec.id}>
                            <td>
                              <span className="text-xs font-medium text-sky-300 block">
                                {rec.originLabel}
                              </span>
                              <small>{rec.category}</small>
                            </td>
                            <td>
                              {rec.title}
                              <small>{rec.statusLabel}</small>
                            </td>
                            <td>{rec.counterpartyName}</td>
                            <td className="font-mono whitespace-nowrap">
                              {rec.dueDate ? formatDateBR(rec.dueDate) : '—'}
                              {rec.isOverdue && (
                                <small className="text-red-300 font-sans">Em atraso</small>
                              )}
                            </td>
                            <td className="text-right font-mono tabular-nums">
                              {formatBRL(rec.totalCents)}
                            </td>
                            <td className="text-right font-mono text-emerald-400 tabular-nums">
                              {formatBRL(rec.receivedCents)}
                            </td>
                            <td className="text-right font-mono font-semibold text-amber-300 tabular-nums">
                              {formatBRL(rec.pendingCents)}
                            </td>
                            <td className="text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSettlementTarget({ kind: 'receivable', item: rec })
                                  }
                                  className="odyssey-btn-primary h-7 px-2.5 text-[11px]"
                                >
                                  Receber
                                </button>
                                {rec.origin !== 'manual' && (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenSource(rec.sourceRef)}
                                    className="h-7 w-7 rounded-md border border-white/10 inline-flex items-center justify-center text-sky-300 hover:bg-white/10"
                                    title="Abrir na origem"
                                  >
                                    <ExternalLink className="w-3 h-3" />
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
                    {report.receivables.map((rec) => (
                      <div key={rec.id} className="occupancy-mobile-card space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-[11px] font-medium text-sky-300 block">
                              {rec.originLabel} · {rec.category}
                            </span>
                            <span className="text-xs font-semibold text-white block truncate">
                              {rec.title}
                            </span>
                            <span className="text-[11px] text-slate-400 block truncate">
                              {rec.counterpartyName} · {rec.statusLabel}
                            </span>
                          </div>
                          <div className="text-right shrink-0">
                            <strong className="font-mono text-xs text-amber-300 tabular-nums block">
                              {formatBRL(rec.pendingCents)}
                            </strong>
                            {rec.isOverdue && (
                              <span className="text-[10px] text-red-300 font-medium">
                                Em atraso
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400 tabular-nums">
                          <span>Total {formatBRL(rec.totalCents)}</span>
                          <span className="text-emerald-400">
                            Rec. {formatBRL(rec.receivedCents)}
                          </span>
                          <span>
                            Ref. {rec.dueDate ? formatDateBR(rec.dueDate) : '—'}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-white/10">
                          {rec.origin !== 'manual' && (
                            <button
                              type="button"
                              onClick={() => handleOpenSource(rec.sourceRef)}
                              className="odyssey-btn-outline h-8 px-2.5 text-[11px]"
                            >
                              <ExternalLink className="w-3 h-3" />
                              Abrir origem
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setSettlementTarget({ kind: 'receivable', item: rec })
                            }
                            className="odyssey-btn-primary h-8 px-3 text-[11px] flex-1 sm:flex-none"
                          >
                            Receber
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </section>
          )}

          {/* CONTAS A PAGAR */}
          {subView === 'payables' && (
            <section className="content-band space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-white">
                    Contas a pagar ({report.payables.length})
                  </h2>
                  <p className="text-xs text-slate-400">
                    Compromissos pendentes com fornecedores da Agência, Excursões e despesas administrativas.
                  </p>
                </div>
                <strong className="font-mono text-sm text-rose-300 tabular-nums">
                  A pagar: {formatBRL(report.kpis.totalPayableCents)}
                </strong>
              </div>

              {report.payables.length === 0 ? (
                <div className="empty-state">
                  <CheckCircle2 className="w-9 h-9 text-emerald-400" />
                  <h3>Nenhuma conta a pagar em aberto</h3>
                  <p>Todos os compromissos com fornecedores e despesas estão quitados.</p>
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="occupancy-table">
                      <thead>
                        <tr>
                          <th>Origem</th>
                          <th>Compromisso</th>
                          <th>Fornecedor / Favorecido</th>
                          <th>Vencimento</th>
                          <th className="text-right">Contratado</th>
                          <th className="text-right">Pago</th>
                          <th className="text-right">Pendente</th>
                          <th className="text-right">Ação</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.payables.map((pay) => {
                          const isRefundPayable =
                            pay.payableKind === 'devolucao_cliente';
                          return (
                            <tr key={pay.id}>
                              <td>
                                <span className="text-xs font-medium text-sky-300 block">
                                  {pay.originLabel}
                                </span>
                                <small>{pay.category}</small>
                              </td>
                              <td>
                                {pay.title}
                                <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                  {isRefundPayable ? (
                                    <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-red-500/15 border border-red-400/25 text-[10px] font-medium text-red-300">
                                      Devolução pendente
                                    </span>
                                  ) : (
                                    <small>{pay.statusLabel}</small>
                                  )}
                                </div>
                              </td>
                              <td>{pay.counterpartyName}</td>
                              <td className="font-mono whitespace-nowrap">
                                {pay.dueDate ? formatDateBR(pay.dueDate) : 'Sem vencimento'}
                                {pay.isOverdue && (
                                  <small className="text-red-300 font-sans">Vencido</small>
                                )}
                                {!pay.isOverdue && pay.isDueSoon && (
                                  <small className="text-amber-300 font-sans">Vence em breve</small>
                                )}
                              </td>
                              <td className="text-right font-mono tabular-nums">
                                {formatBRL(pay.totalCents)}
                              </td>
                              <td className="text-right font-mono text-emerald-400 tabular-nums">
                                {formatBRL(pay.paidCents)}
                              </td>
                              <td
                                className={`text-right font-mono font-semibold tabular-nums ${
                                  pay.isOverdue || isRefundPayable
                                    ? 'text-red-400'
                                    : 'text-amber-300'
                                }`}
                              >
                                {formatBRL(pay.pendingCents)}
                              </td>
                              <td className="text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSettlementTarget({ kind: 'payable', item: pay })
                                    }
                                    className={
                                      isRefundPayable
                                        ? 'odyssey-btn-danger h-7 px-2.5 text-[11px]'
                                        : 'odyssey-btn-primary h-7 px-2.5 text-[11px]'
                                    }
                                  >
                                    {isRefundPayable ? 'Devolver' : 'Pagar'}
                                  </button>
                                  {pay.origin !== 'manual' && (
                                    <button
                                      type="button"
                                      onClick={() => handleOpenSource(pay.sourceRef)}
                                      className="h-7 w-7 rounded-md border border-white/10 inline-flex items-center justify-center text-sky-300 hover:bg-white/10"
                                      title="Abrir na origem"
                                    >
                                      <ExternalLink className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div className="occupancy-mobile-list">
                    {report.payables.map((pay) => {
                      const isRefundPayable =
                        pay.payableKind === 'devolucao_cliente';
                      return (
                        <div key={pay.id} className="occupancy-mobile-card space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <span className="text-[11px] font-medium text-sky-300 block">
                                {pay.originLabel} · {pay.category}
                              </span>
                              <span className="text-xs font-semibold text-white block truncate">
                                {pay.title}
                              </span>
                              <span className="text-[11px] text-slate-400 block truncate">
                                {pay.counterpartyName} ·{' '}
                                {isRefundPayable ? 'Devolução pendente' : pay.statusLabel}
                              </span>
                            </div>
                            <div className="text-right shrink-0">
                              <strong
                                className={`font-mono text-xs tabular-nums block ${
                                  pay.isOverdue || isRefundPayable
                                    ? 'text-red-400'
                                    : 'text-amber-300'
                                }`}
                              >
                                {formatBRL(pay.pendingCents)}
                              </strong>
                              {isRefundPayable && (
                                <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-red-500/15 border border-red-400/25 text-[10px] text-red-300 font-medium">
                                  Devolução pendente
                                </span>
                              )}
                              {!isRefundPayable && pay.isOverdue && (
                                <span className="text-[10px] text-red-300 font-medium">
                                  Vencido
                                </span>
                              )}
                              {!isRefundPayable && !pay.isOverdue && pay.isDueSoon && (
                                <span className="text-[10px] text-amber-300 font-medium">
                                  Vence em breve
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400 tabular-nums">
                            <span>
                              {isRefundPayable ? 'Recebido' : 'Contr.'}{' '}
                              {formatBRL(pay.totalCents)}
                            </span>
                            <span className="text-emerald-400">
                              {isRefundPayable ? 'Estorn.' : 'Pago'}{' '}
                              {formatBRL(pay.paidCents)}
                            </span>
                            <span>
                              Venc. {pay.dueDate ? formatDateBR(pay.dueDate) : 'Sem venc.'}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-white/10">
                            {pay.origin !== 'manual' && (
                              <button
                                type="button"
                                onClick={() => handleOpenSource(pay.sourceRef)}
                                className="odyssey-btn-outline h-8 px-2.5 text-[11px]"
                              >
                                <ExternalLink className="w-3 h-3" />
                                Abrir origem
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setSettlementTarget({ kind: 'payable', item: pay })
                              }
                              className={`${
                                isRefundPayable
                                  ? 'odyssey-btn-danger'
                                  : 'odyssey-btn-primary'
                              } h-8 px-3 text-[11px] flex-1 sm:flex-none`}
                            >
                              {isRefundPayable ? 'Devolver' : 'Pagar'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </section>
          )}
        </>
      )}

      {/* Modais */}
      <ManualFinanceModal
        open={manualModal.open}
        defaultType={manualModal.defaultType}
        editingEntry={manualModal.editingEntry}
        onClose={() =>
          setManualModal({ open: false, defaultType: 'despesa', editingEntry: null })
        }
        onSaved={() => {
          setManualModal({ open: false, defaultType: 'despesa', editingEntry: null });
          onDataChanged();
        }}
      />

      <FinanceSettlementModal
        target={settlementTarget}
        onClose={() => setSettlementTarget(null)}
        onSettled={() => {
          setSettlementTarget(null);
          onDataChanged();
        }}
      />

      <ConfirmDialog
        open={Boolean(cancelManualId)}
        title="Cancelar lançamento financeiro?"
        description="O saldo em aberto será zerado, mas o histórico de movimentações já realizadas no caixa será preservado."
        confirmLabel="Confirmar cancelamento"
        variant="danger"
        reasonRequired
        reasonFieldLabel="Motivo do cancelamento"
        onConfirm={handleConfirmCancelManual}
        onCancel={() => setCancelManualId(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteRevenueTarget)}
        title="Excluir receita do Financeiro?"
        description={
          deleteRevenueTarget
            ? `${deleteRevenueTarget.description} (${formatBRL(deleteRevenueTarget.netCashCents)} · ${deleteRevenueTarget.originLabel}). ${
                deleteRevenueTarget.origin === 'manual'
                  ? 'O lançamento de receita manual será removido do caixa.'
                  : deleteRevenueTarget.id.startsWith('exc_car_')
                    ? 'O repasse da Caravanas será removido da excursão e do Financeiro.'
                    : 'Este recebimento será removido do cadastro de origem e o saldo pendente será recalculado automaticamente.'
              }`
            : ''
        }
        confirmLabel="Excluir receita"
        variant="danger"
        onConfirm={handleConfirmDeleteRevenue}
        onCancel={() => setDeleteRevenueTarget(null)}
      />
    </div>
  );
};
