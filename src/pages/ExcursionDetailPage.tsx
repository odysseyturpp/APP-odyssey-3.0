import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Bus,
  Calculator,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Compass,
  Copy,
  Edit2,
  ExternalLink,
  Landmark,
  LayoutDashboard,
  MapPin,
  Receipt,
  RotateCcw,
  Trash2,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import {
  defaultExcursionService,
  ExcursionDetailBundle,
} from '../services/excursionService';
import { isSafeHttpUrl } from '../domain/closingEngine';
import { formatDateBR, formatDurationLabel } from '../domain/dates';
import { formatBRL } from '../domain/money';
import {
  ConfirmDialog,
  ExcursionLifecycleBadge,
  useToast,
} from '../components/ui/Feedback';
import { DirectPassengersPanel } from '../components/excursions/DirectPassengersPanel';
import { ExcursionFinancePanel } from '../components/excursions/ExcursionFinancePanel';
import { SupplierExpensesPanel } from '../components/excursions/SupplierExpensesPanel';
import { ExcursionClosingPanel } from '../components/excursions/ExcursionClosingPanel';
import { ExcursionMapCard } from '../components/excursions/ExcursionMapCard';

interface ExcursionDetailPageProps {
  excursionId: string;
  refreshToken: number;
  onBack: () => void;
  onEditExcursion: (excursionId: string, step?: 1 | 2) => void;
  onOpenExcursion?: (excursionId: string) => void;
  onDataChanged: () => void;
}

type DetailTab =
  | 'visao_geral'
  | 'passageiros_diretos'
  | 'financeiro'
  | 'custos_fornecedores'
  | 'fechamento';

const TRANSPORT_LABELS: Record<string, string> = {
  onibus: 'Ônibus',
  micro_onibus: 'Micro-ônibus',
  van: 'Van',
  outro: 'Outro',
};

export const ExcursionDetailPage: React.FC<ExcursionDetailPageProps> = ({
  excursionId,
  refreshToken,
  onBack,
  onEditExcursion,
  onOpenExcursion,
  onDataChanged,
}) => {
  const { showToast } = useToast();
  const [bundle, setBundle] = useState<ExcursionDetailBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<DetailTab>('visao_geral');

  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  const loadDetail = useCallback(async () => {
    const data = await defaultExcursionService.getExcursionDetail(excursionId);
    setBundle(data);
    setLoading(false);
  }, [excursionId]);

  useEffect(() => {
    setLoading(true);
    loadDetail();
  }, [loadDetail, refreshToken]);

  const handleRefreshAll = async () => {
    onDataChanged();
    await loadDetail();
  };

  if (loading) {
    return (
      <div className="content-band text-sm text-slate-400">
        Carregando dados da excursão...
      </div>
    );
  }

  if (!bundle) {
    return (
      <div className="content-band text-center py-10">
        <p className="text-sm font-medium text-white">Excursão não encontrada.</p>
        <button
          type="button"
          onClick={onBack}
          className="mt-4 odyssey-btn-primary h-9 px-4 text-xs"
        >
          Voltar para Excursões
        </button>
      </div>
    );
  }

  const {
    excursion,
    lifecycleStatus,
    occupancy,
    directSummaries,
    archivedDirectSummaries = [],
    caravanasTransfers,
    supplierSummaries,
    closing,
  } = bundle;

  const safeCaravanasUrl = isSafeHttpUrl(excursion.caravanasUrl)
    ? excursion.caravanasUrl
    : '';

  const handleCancelExcursion = async (reason?: string) => {
    setCancelDialogOpen(false);
    const res = await defaultExcursionService.cancelExcursion(
      excursion.id,
      reason || ''
    );
    if (res.error) {
      showToast('error', 'Erro ao cancelar', res.error);
      return;
    }
    showToast(
      'warning',
      'Excursão cancelada',
      'Os registros financeiros, passageiros diretos e despesas foram preservados.'
    );
    await handleRefreshAll();
  };

  const handleReactivate = async () => {
    const res = await defaultExcursionService.reactivateExcursion(excursion.id);
    if (res.error) {
      showToast('error', 'Erro ao reativar', res.error);
      return;
    }
    showToast('success', 'Excursão reativada');
    await handleRefreshAll();
  };

  const hasExcursionRecords =
    directSummaries.length > 0 ||
    archivedDirectSummaries.length > 0 ||
    caravanasTransfers.length > 0 ||
    supplierSummaries.length > 0 ||
    bundle.participantSummaries.length > 0 ||
    occupancy.confirmedSeatsCount > 0 ||
    occupancy.pendingSeatsCount > 0 ||
    occupancy.waitlistCount > 0 ||
    bundle.costs.some((c) => c.status !== 'previsto');

  const handleDeleteExcursion = async (force = false) => {
    setDeleteDialogOpen(false);
    const res = await defaultExcursionService.deleteExcursion(excursion.id, {
      force,
    });
    if (!res.deleted) {
      showToast('error', 'Não foi possível excluir a excursão', res.error);
      return;
    }
    showToast(
      'success',
      force ? 'Excursão e vínculos excluídos' : 'Excursão excluída',
      force
        ? `${excursion.name} e todos os passageiros, repasses e despesas dela foram removidos.`
        : undefined
    );
    onDataChanged();
    onBack();
  };

  const handleDuplicateExcursion = async () => {
    const res = await defaultExcursionService.duplicateExcursion(excursion.id);
    if (res.error || !res.excursion) {
      showToast('error', 'Erro ao duplicar', res.error || 'Tente novamente.');
      return;
    }
    showToast(
      'success',
      'Excursão duplicada',
      `Criada como planejamento com roteiro e custos previstos (${res.excursion.name}).`
    );
    onDataChanged();
    if (onOpenExcursion) {
      onOpenExcursion(res.excursion.id);
    }
  };

  const tabsMeta: Array<{
    key: DetailTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { key: 'visao_geral', label: 'Visão geral', icon: LayoutDashboard },
    {
      key: 'passageiros_diretos',
      label: `Passageiros diretos (${closing.activeDirectPassengersCount})`,
      icon: Users,
    },
    { key: 'financeiro', label: 'Financeiro', icon: Wallet },
    {
      key: 'custos_fornecedores',
      label: `Custos e fornecedores (${closing.expensesCount})`,
      icon: Receipt,
    },
    { key: 'fechamento', label: 'Fechamento da excursão', icon: ClipboardCheck },
  ];

  const directReceivedPct =
    closing.directContractedCents > 0
      ? Math.min(
          100,
          Math.round((closing.directReceivedCents / closing.directContractedCents) * 100)
        )
      : 0;

  return (
    <div className="space-y-6">
      {/* Cabeçalho da Excursão */}
      <section className="content-band space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-2.5 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-sky-300 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Voltar para Excursões
            </button>

            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-display text-xl md:text-2xl font-bold text-white tracking-tight">
                {excursion.name}
              </h2>
              <ExcursionLifecycleBadge status={lifecycleStatus} />
              {excursion.caravanasRegistered === true ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-500/15 border border-emerald-400/25 text-emerald-300 text-xs font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Cadastrada na Caravanas
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-500/15 border border-amber-400/25 text-amber-300 text-xs font-medium">
                  <Clock className="w-3.5 h-3.5" />
                  Não cadastrada na Caravanas
                </span>
              )}
              {safeCaravanasUrl && (
                <a
                  href={safeCaravanasUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-sky-500/15 border border-sky-400/25 text-sky-200 hover:bg-sky-500/25 text-xs font-medium transition-colors"
                >
                  Abrir na Caravanas
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-300">
              <span className="inline-flex items-center gap-1.5 font-medium text-white">
                <MapPin className="w-3.5 h-3.5 text-sky-400" />
                {excursion.primaryDestination?.displayName || 'Destino não informado'}
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-slate-300">
                <Calendar className="w-3.5 h-3.5 text-sky-400/80" />
                {formatDateBR(excursion.departureDate)} {excursion.departureTime} até{' '}
                {formatDateBR(excursion.returnDate)} {excursion.returnTime}
              </span>
              <span className="inline-flex items-center gap-1.5 text-slate-300">
                <Bus className="w-3.5 h-3.5 text-sky-400/80" />
                {TRANSPORT_LABELS[excursion.transport.type] || 'Veículo'} ·{' '}
                {formatDurationLabel(
                  excursion.departureDate,
                  excursion.departureTime,
                  excursion.returnDate,
                  excursion.returnTime,
                  excursion.nightsCount
                )}
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono text-sky-300 tabular-nums">
                Valor cobrado / passageiro:{' '}
                <strong className="text-white">
                  {formatBRL(excursion.pricingConfig.currentSalePriceCents)}
                </strong>
              </span>
            </div>

            {excursion.status === 'cancelada' && excursion.cancellationReason && (
              <div className="mt-2 px-3 py-2 bg-red-500/15 border border-red-400/30 rounded-lg text-xs text-red-300">
                <strong>Motivo do cancelamento:</strong> {excursion.cancellationReason}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto lg:shrink-0">
            <button
              type="button"
              onClick={() => onEditExcursion(excursion.id, 2)}
              className="odyssey-btn-outline min-h-10 sm:min-h-9 px-3.5 text-xs w-full sm:w-auto"
            >
              <Calculator className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              Calculadora
            </button>

            <button
              type="button"
              onClick={() => onEditExcursion(excursion.id, 1)}
              className="odyssey-btn-outline min-h-10 sm:min-h-9 px-3.5 text-xs w-full sm:w-auto"
            >
              <Edit2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              Editar excursão
            </button>

            <button
              type="button"
              onClick={handleDuplicateExcursion}
              className="odyssey-btn-outline min-h-10 sm:min-h-9 px-3.5 text-xs w-full sm:w-auto"
              title="Duplicar roteiro, transporte e calculadora para uma nova viagem"
            >
              <Copy className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              Duplicar
            </button>

            {excursion.status === 'cancelada' ? (
              <button
                type="button"
                onClick={handleReactivate}
                className="inline-flex items-center justify-center gap-1.5 min-h-10 sm:min-h-9 px-3.5 text-xs font-medium text-sky-200 bg-sky-500/20 border border-sky-400/30 rounded-lg hover:bg-sky-500/30 transition-colors w-full sm:w-auto"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                Reativar
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setCancelDialogOpen(true)}
                className="inline-flex items-center justify-center gap-1.5 min-h-10 sm:min-h-9 px-3.5 text-xs font-medium text-amber-300 bg-amber-500/15 border border-amber-400/30 rounded-lg hover:bg-amber-500/25 transition-colors w-full sm:w-auto"
              >
                <Ban className="w-3.5 h-3.5 shrink-0" />
                Cancelar
              </button>
            )}

            <button
              type="button"
              onClick={() => setDeleteDialogOpen(true)}
              className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 min-h-10 sm:min-h-9 px-3.5 text-xs font-medium text-red-300 bg-red-500/10 border border-red-400/25 rounded-lg hover:bg-red-500/20 transition-colors w-full sm:w-auto"
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
              Excluir
            </button>
          </div>
        </div>

        {/* Barra de 5 Abas da Excursão */}
        <div className="border-t border-white/10 pt-3">
          <nav
            className="view-tabs max-w-full"
            aria-label="Seções da excursão"
          >
            {tabsMeta.map(({ key, label, icon: Icon }) => {
              const active = tab === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTab(key)}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </section>

      {/* Aba 1: Visão Geral */}
      {tab === 'visao_geral' && (
        <div className="space-y-6">
          <div className="metrics metrics-4 mb-0">
            <div className="metric">
              <div className="metric-label">
                <span>Passageiros diretos</span>
                <Users />
              </div>
              <div className="metric-value tabular-nums">
                {closing.activeDirectPassengersCount}{' '}
                <span className="text-sm font-normal text-slate-400">
                  / {occupancy.operationalCapacity}
                </span>
              </div>
              <div className="metric-caption">
                {closing.activeLapChildrenCount} no colo · {closing.paidCompleteCount}{' '}
                quitado(s) · {closing.paidPartialCount} parcial(is) · {closing.unpaidCount} sem pag.
              </div>
            </div>

            <div className="metric">
              <div className="metric-label">
                <span>Vendas diretas (cobrado)</span>
                <Wallet />
              </div>
              <div className="metric-value money-value tabular-nums">
                {formatBRL(closing.directContractedCents)}
              </div>
              <div className="mt-2">
                <progress
                  max={100}
                  value={directReceivedPct}
                  className="progress-confirmed"
                />
              </div>
              <div className="metric-caption">
                Pago {formatBRL(closing.directReceivedCents)} · Pendente{' '}
                {formatBRL(closing.directPendingCents)}
              </div>
            </div>

            <div className="metric">
              <div className="metric-label">
                <span>Repasses Caravanas</span>
                <Landmark />
              </div>
              <div className="metric-value money-value positive tabular-nums">
                {formatBRL(closing.caravanasNetTotalCents)}
              </div>
              <div className="metric-caption">
                {closing.caravanasTransferCount} repasse(s) · Receita total:{' '}
                {formatBRL(closing.consolidatedRevenueCents)}
              </div>
            </div>

            <div className="metric">
              <div className="metric-label">
                <span>Resultado estimado</span>
                <TrendingUp />
              </div>
              <div
                className={`metric-value money-value tabular-nums ${
                  closing.estimatedResultCents >= 0 ? 'positive' : 'danger-text'
                }`}
              >
                {formatBRL(closing.estimatedResultCents)}
              </div>
              <div className="metric-caption">
                Custos: {formatBRL(closing.expensesContractedCents)} · Caixa:{' '}
                {formatBRL(closing.cashBalanceCents)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Dados Operacionais e Atalhos */}
            <section className="content-band space-y-5">
              <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
                <h3 className="font-display text-base font-semibold text-white">
                  Informações operacionais e Caravanas
                </h3>
                <span className="font-mono text-xs text-sky-300 tabular-nums">
                  {formatBRL(excursion.pricingConfig.currentSalePriceCents)} / pax
                </span>
              </div>

              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10">
                  <dt className="text-slate-400">Modalidade</dt>
                  <dd className="font-semibold text-white mt-0.5">
                    {excursion.modality === 'pernoite'
                      ? `Com pernoite (${excursion.nightsCount} noites)`
                      : 'Bate e volta'}
                  </dd>
                </div>
                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10">
                  <dt className="text-slate-400">Transporte</dt>
                  <dd className="font-semibold text-white mt-0.5">
                    {TRANSPORT_LABELS[excursion.transport.type] || 'Veículo'}
                    {excursion.transport.supplier && ` · ${excursion.transport.supplier}`}
                    {excursion.transport.vehicleId && ` (${excursion.transport.vehicleId})`}
                  </dd>
                </div>
                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10">
                  <dt className="text-slate-400">Capacidade do veículo</dt>
                  <dd className="font-mono font-semibold text-white mt-0.5 tabular-nums">
                    {excursion.transport.totalCapacity} lugares ({occupancy.blockedSeatsCount}{' '}
                    bloqueio(s) equipe)
                  </dd>
                </div>
                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10">
                  <dt className="text-slate-400">Local de saída</dt>
                  <dd className="font-semibold text-white mt-0.5">
                    {excursion.originCity || 'Não informado'}
                  </dd>
                </div>
              </dl>

              {excursion.additionalDestinations.length > 0 && (
                <div className="pt-3 border-t border-white/10 text-xs">
                  <span className="text-slate-400 block mb-1">Destinos adicionais</span>
                  <p className="text-slate-100 font-medium">
                    {excursion.additionalDestinations
                      .map((d) => d.displayName)
                      .join(' · ')}
                  </p>
                </div>
              )}

              {excursion.modality === 'pernoite' &&
                (excursion.lodging.passengerLodging || excursion.lodging.teamLodging) && (
                  <div className="pt-3 border-t border-white/10 text-xs space-y-1">
                    {excursion.lodging.passengerLodging && (
                      <p className="text-slate-200">
                        <span className="text-slate-400">Hospedagem passageiros: </span>
                        <span className="font-medium">
                          {excursion.lodging.passengerLodging}
                        </span>
                      </p>
                    )}
                    {excursion.lodging.teamLodging && (
                      <p className="text-slate-200">
                        <span className="text-slate-400">Hospedagem equipe: </span>
                        <span className="font-medium">{excursion.lodging.teamLodging}</span>
                      </p>
                    )}
                  </div>
                )}

              {excursion.description && (
                <div className="pt-3 border-t border-white/10 text-xs">
                  <span className="text-slate-400 block mb-1">Descrição comercial</span>
                  <p className="text-slate-200 leading-relaxed">{excursion.description}</p>
                </div>
              )}

              {/* Atalhos diretos para as demais abas */}
              <div className="pt-3 border-t border-white/10 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setTab('passageiros_diretos')}
                  className="odyssey-btn-primary h-8 px-3 text-xs"
                >
                  <Users className="w-3.5 h-3.5" />
                  Passageiros diretos
                </button>
                <button
                  type="button"
                  onClick={() => setTab('financeiro')}
                  className="odyssey-btn-outline h-8 px-3 text-xs"
                >
                  <Landmark className="w-3.5 h-3.5 text-emerald-400" />
                  Repasses Caravanas
                </button>
                <button
                  type="button"
                  onClick={() => setTab('custos_fornecedores')}
                  className="odyssey-btn-outline h-8 px-3 text-xs"
                >
                  <Receipt className="w-3.5 h-3.5 text-amber-400" />
                  Custos e fornecedores
                </button>
                <button
                  type="button"
                  onClick={() => setTab('fechamento')}
                  className="odyssey-btn-outline h-8 px-3 text-xs"
                >
                  <ClipboardCheck className="w-3.5 h-3.5 text-sky-400" />
                  Fechamento
                </button>
              </div>
            </section>

            {/* Embarques e Roteiro */}
            <section className="content-band space-y-5">
              <div>
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <h3 className="font-display text-base font-semibold text-white">
                    Locais de embarque ({excursion.boardingPoints.length})
                  </h3>
                  {excursion.originCity && (
                    <span className="text-xs text-slate-400">
                      Origem: {excursion.originCity}
                    </span>
                  )}
                </div>

                {excursion.boardingPoints.length === 0 ? (
                  <p className="text-xs text-slate-400 mt-3">
                    Nenhum ponto de embarque cadastrado.
                  </p>
                ) : (
                  <ul className="mt-3 space-y-2.5 text-xs">
                    {excursion.boardingPoints.map((bp) => (
                      <li
                        key={bp.id}
                        className="p-3 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <span className="w-6 h-6 rounded-md bg-sky-500/20 border border-sky-400/30 text-sky-300 font-mono font-bold flex items-center justify-center shrink-0">
                            {bp.order}
                          </span>
                          <div className="min-w-0">
                            <p className="font-semibold text-white truncate">
                              {bp.name || bp.city}
                            </p>
                            <p className="text-slate-400 truncate">
                              {[bp.address, bp.city, bp.reference]
                                .filter(Boolean)
                                .join(' · ') || 'Endereço não informado'}
                            </p>
                          </div>
                        </div>
                        <span className="px-2.5 py-1 rounded-md bg-black/30 border border-white/15 font-mono font-semibold text-sky-300 shrink-0">
                          {bp.boardingTime}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {excursion.itineraryStops.length > 0 && (
                <div className="pt-4 border-t border-white/10">
                  <div className="flex items-center gap-2 mb-3">
                    <Compass className="w-4 h-4 text-sky-400" />
                    <h3 className="font-display text-sm font-semibold text-white">
                      Roteiro programado
                    </h3>
                  </div>
                  <ol className="relative border-l border-white/15 ml-2.5 space-y-3 text-xs">
                    {excursion.itineraryStops.map((stop) => (
                      <li key={stop.id} className="pl-4 relative">
                        <span className="w-2 h-2 rounded-full bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.8)] absolute -left-[4.5px] top-1.5" />
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-semibold text-white">
                              {stop.order}. {stop.name}
                            </p>
                            {stop.location && (
                              <p className="text-slate-400">{stop.location}</p>
                            )}
                          </div>
                          {(stop.arrivalTime || stop.departureTime) && (
                            <span className="font-mono text-slate-300 shrink-0 tabular-nums">
                              {stop.arrivalTime || '—'} → {stop.departureTime || '—'}
                            </span>
                          )}
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </section>
          </div>

          <ExcursionMapCard excursion={excursion} />
        </div>
      )}

      {/* Aba 2: Passageiros diretos */}
      {tab === 'passageiros_diretos' && (
        <DirectPassengersPanel
          excursion={excursion}
          summaries={directSummaries}
          archivedSummaries={archivedDirectSummaries}
          closing={closing}
          onRefresh={handleRefreshAll}
        />
      )}

      {/* Aba 3: Financeiro (Repasses Caravanas + Entradas) */}
      {tab === 'financeiro' && (
        <ExcursionFinancePanel
          excursion={excursion}
          transfers={caravanasTransfers}
          closing={closing}
          onRefresh={handleRefreshAll}
        />
      )}

      {/* Aba 4: Custos e fornecedores */}
      {tab === 'custos_fornecedores' && (
        <SupplierExpensesPanel
          excursion={excursion}
          summaries={supplierSummaries}
          closing={closing}
          onRefresh={handleRefreshAll}
        />
      )}

      {/* Aba 5: Fechamento da excursão */}
      {tab === 'fechamento' && (
        <ExcursionClosingPanel
          excursion={excursion}
          lifecycleStatus={lifecycleStatus}
          closing={closing}
          onRefresh={handleRefreshAll}
        />
      )}

      <ConfirmDialog
        open={cancelDialogOpen}
        title="Cancelar esta excursão?"
        description="A excursão será marcada como cancelada e preservará todos os passageiros diretos, repasses da Caravanas, despesas e pagamentos para auditoria."
        confirmLabel="Confirmar cancelamento"
        variant="warning"
        reasonFieldLabel="Motivo do cancelamento"
        reasonRequired
        onConfirm={handleCancelExcursion}
        onCancel={() => setCancelDialogOpen(false)}
      />

      {deleteDialogOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar exclusão da excursão"
        >
          <div className="glass-modal rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-lg shrink-0 border bg-red-500/15 text-red-400 border-red-400/25">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="font-display text-base font-semibold text-white">
                  Excluir excursão permanentemente?
                </h3>
                {hasExcursionRecords ? (
                  <div className="text-xs text-slate-300 mt-1.5 space-y-2 leading-relaxed">
                    <p>
                      A excursão <strong className="text-white">{excursion.name}</strong>{' '}
                      possui registros vinculados (
                      {directSummaries.length + archivedDirectSummaries.length} passageiro(s) direto(s),{' '}
                      {caravanasTransfers.length} repasse(s) Caravanas,{' '}
                      {supplierSummaries.length} despesa(s) de fornecedores).
                    </p>
                    <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-amber-100">
                      Ao excluir definitivamente, a excursão e <strong>todos</strong> os
                      passageiros, repasses, despesas e pagamentos vinculados a ela serão
                      removidos também do Financeiro. Se quiser preservar o histórico,
                      utilize o cancelamento.
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                    Tem certeza que deseja excluir definitivamente{' '}
                    <strong className="text-white">{excursion.name}</strong>? Esta ação
                    não pode ser desfeita.
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteDialogOpen(false)}
                className="odyssey-btn-outline w-full sm:w-auto min-h-10 sm:min-h-9 px-4 text-xs"
              >
                Voltar
              </button>
              {hasExcursionRecords && lifecycleStatus !== 'cancelada' && (
                <button
                  type="button"
                  onClick={() => {
                    setDeleteDialogOpen(false);
                    setCancelDialogOpen(true);
                  }}
                  className="inline-flex items-center justify-center w-full sm:w-auto rounded-[0.55rem] bg-amber-600 hover:bg-amber-500 border border-amber-400/30 text-white font-medium min-h-10 sm:min-h-9 px-3.5 py-2 text-xs text-center transition-colors"
                >
                  <Ban className="w-3.5 h-3.5 mr-1.5" />
                  Cancelar e preservar histórico
                </button>
              )}
              <button
                type="button"
                onClick={() => handleDeleteExcursion(true)}
                className="odyssey-btn-danger w-full sm:w-auto min-h-10 sm:min-h-9 px-4 text-xs"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {hasExcursionRecords ? 'Excluir tudo definitivamente' : 'Excluir excursão'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
