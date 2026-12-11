import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  Bus,
  Calculator,
  Calendar,
  Compass,
  Edit2,
  LayoutDashboard,
  MapPin,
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
import { derivePassengerMixFromBookings } from '../domain/pricingEngine';
import { formatDateBR, formatDurationLabel } from '../domain/dates';
import { formatBRL } from '../domain/money';
import { ConfirmDialog, ExcursionStatusLabel, useToast } from '../components/ui/Feedback';
import { ExcursionCalculatorPanel } from '../components/excursions/ExcursionCalculatorPanel';
import { ExcursionPassengersPanel } from '../components/excursions/ExcursionPassengersPanel';
import { ExcursionPaymentsPanel } from '../components/excursions/ExcursionPaymentsPanel';
import { ExcursionMapCard } from '../components/excursions/ExcursionMapCard';

interface ExcursionDetailPageProps {
  excursionId: string;
  refreshToken: number;
  onBack: () => void;
  onEditExcursion: (excursionId: string) => void;
  onDataChanged: () => void;
}

type DetailTab = 'visao_geral' | 'calculadora' | 'passageiros' | 'pagamentos';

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

  const { excursion, computedStatus, costs, pricing, occupancy, financial, participantSummaries } =
    bundle;

  const allocatedSeats = occupancy.confirmedSeatsCount + occupancy.pendingSeatsCount;
  const occupancyPct =
    occupancy.operationalCapacity > 0
      ? Math.min(100, Math.round((allocatedSeats / occupancy.operationalCapacity) * 100))
      : 0;
  const receivedPct =
    financial.contractedRevenueCents > 0
      ? Math.min(
          100,
          Math.round((financial.receivedCents / financial.contractedRevenueCents) * 100)
        )
      : 0;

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
      'Os registros financeiros e reservas foram preservados.'
    );
    onDataChanged();
    await loadDetail();
  };

  const handleReactivate = async () => {
    const res = await defaultExcursionService.reactivateExcursion(excursion.id);
    if (res.error) {
      showToast('error', 'Erro ao reativar', res.error);
      return;
    }
    showToast('success', 'Excursão reativada');
    onDataChanged();
    await loadDetail();
  };

  const handleDeleteExcursion = async () => {
    setDeleteDialogOpen(false);
    const res = await defaultExcursionService.deleteExcursion(excursion.id);
    if (!res.deleted) {
      showToast('error', 'Exclusão bloqueada para integridade', res.error);
      return;
    }
    showToast('success', 'Excursão excluída');
    onDataChanged();
    onBack();
  };

  const tabsMeta: Array<{
    key: DetailTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { key: 'visao_geral', label: 'Visão geral', icon: LayoutDashboard },
    { key: 'calculadora', label: 'Calculadora', icon: Calculator },
    {
      key: 'passageiros',
      label: `Passageiros (${participantSummaries.length})`,
      icon: Users,
    },
    { key: 'pagamentos', label: 'Pagamentos', icon: Wallet },
  ];

  return (
    <div className="space-y-6">
      {/* Cabeçalho da Excursão */}
      <section className="content-band space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-2 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-sky-300 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Voltar para Excursões
            </button>

            <div className="flex flex-wrap items-center gap-3">
              <h2 className="font-display text-xl md:text-2xl font-bold text-white tracking-tight">
                {excursion.name}
              </h2>
              <ExcursionStatusLabel status={computedStatus} />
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
            </div>

            {excursion.status === 'cancelada' && excursion.cancellationReason && (
              <div className="mt-2 px-3 py-2 bg-red-500/15 border border-red-400/30 rounded-lg text-xs text-red-300">
                <strong>Motivo do cancelamento:</strong> {excursion.cancellationReason}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onEditExcursion(excursion.id)}
              className="odyssey-btn-outline h-9 px-3.5 text-xs"
            >
              <Edit2 className="w-3.5 h-3.5 text-sky-400" />
              Editar excursão
            </button>

            {excursion.status === 'cancelada' ? (
              <button
                type="button"
                onClick={handleReactivate}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-sky-200 bg-sky-500/20 border border-sky-400/30 rounded-lg hover:bg-sky-500/30 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reativar
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setCancelDialogOpen(true)}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-amber-300 bg-amber-500/15 border border-amber-400/30 rounded-lg hover:bg-amber-500/25 transition-colors"
              >
                <Ban className="w-3.5 h-3.5" />
                Cancelar
              </button>
            )}

            <button
              type="button"
              onClick={() => setDeleteDialogOpen(true)}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-red-300 bg-red-500/10 border border-red-400/25 rounded-lg hover:bg-red-500/20 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Excluir
            </button>
          </div>
        </div>

        {/* Barra de Abas integrada ao cabeçalho */}
        <div className="border-t border-white/10 pt-3">
          <nav
            className="view-tabs overflow-x-auto max-w-full"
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
                <span>Ocupação e vagas</span>
                <Users />
              </div>
              <div className="metric-value">
                {allocatedSeats}{' '}
                <span className="text-sm font-normal text-slate-400">
                  / {occupancy.operationalCapacity}
                </span>
              </div>
              <div className="mt-2">
                <progress
                  max={100}
                  value={occupancyPct}
                  className={occupancyPct >= 90 ? 'progress-confirmed' : ''}
                />
              </div>
              <div className="metric-caption">
                {occupancy.availableSeatsCount} disponíveis · {occupancy.pendingSeatsCount}{' '}
                pendentes
              </div>
            </div>

            <div className="metric">
              <div className="metric-label">
                <span>Receita contratada</span>
                <Wallet />
              </div>
              <div className="metric-value money-value">
                {formatBRL(financial.contractedRevenueCents)}
              </div>
              <div className="mt-2">
                <progress max={100} value={receivedPct} className="progress-confirmed" />
              </div>
              <div className="metric-caption">
                Recebido: {formatBRL(financial.receivedCents)} ({receivedPct}%)
              </div>
            </div>

            <div className="metric">
              <div className="metric-label">
                <span>Saldo pendente</span>
                <Wallet />
              </div>
              <div
                className={`metric-value money-value ${
                  financial.pendingCents > 0 ? 'warning-text' : 'positive'
                }`}
              >
                {formatBRL(financial.pendingCents)}
              </div>
              <div className="metric-caption">
                Devoluções pendentes: {formatBRL(financial.pendingRefundsCents)}
              </div>
            </div>

            <div className="metric">
              <div className="metric-label">
                <span>Resultado econômico</span>
                <TrendingUp />
              </div>
              <div
                className={`metric-value money-value ${
                  pricing.projectedProfitCents >= 0 ? 'positive' : 'danger-text'
                }`}
              >
                {formatBRL(pricing.projectedProfitCents)}
              </div>
              <div className="metric-caption">
                Custos: {formatBRL(pricing.totalCostsCents)} · Margem:{' '}
                {pricing.marginPercent.toFixed(1)}%
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Dados Operacionais e Atalhos */}
            <section className="content-band space-y-5">
              <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
                <h3 className="font-display text-base font-semibold text-white">
                  Informações operacionais
                </h3>
                <span className="font-mono text-xs text-sky-300 tabular-nums">
                  Tarifa adulto: {formatBRL(excursion.pricingConfig.currentSalePriceCents)}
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
                    bloqueados)
                  </dd>
                </div>
                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10">
                  <dt className="text-slate-400">Meta mínima / Equilíbrio</dt>
                  <dd className="font-mono font-semibold text-white mt-0.5 tabular-nums">
                    {excursion.pricingConfig.minTargetPassengers} pag. ·{' '}
                    {pricing.breakEvenPassengers === null
                      ? 'Inviável'
                      : `${pricing.breakEvenPassengers} p/ equilibrar`}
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
                        <span className="font-medium">{excursion.lodging.passengerLodging}</span>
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

              {/* Atalhos diretos para painéis operacionais */}
              <div className="pt-3 border-t border-white/10 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setTab('passageiros')}
                  className="odyssey-btn-primary h-8 px-3 text-xs"
                >
                  <Users className="w-3.5 h-3.5" />
                  Gerenciar passageiros
                </button>
                <button
                  type="button"
                  onClick={() => setTab('calculadora')}
                  className="odyssey-btn-outline h-8 px-3 text-xs"
                >
                  <Calculator className="w-3.5 h-3.5 text-sky-400" />
                  Abrir calculadora
                </button>
                <button
                  type="button"
                  onClick={() => setTab('pagamentos')}
                  className="odyssey-btn-outline h-8 px-3 text-xs"
                >
                  <Wallet className="w-3.5 h-3.5 text-emerald-400" />
                  Lançar pagamento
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

      {/* Aba 2: Calculadora */}
      {tab === 'calculadora' && (
        <ExcursionCalculatorPanel
          excursion={excursion}
          costs={costs}
          realMix={derivePassengerMixFromBookings(
            participantSummaries.map((s) => s.reservation),
            participantSummaries.map((s) => s.participant)
          )}
          onUpdatePricingConfig={async (pricingConfig) => {
            await defaultExcursionService.saveExcursion(
              { ...excursion, pricingConfig },
              { allowDraft: excursion.status === 'rascunho' }
            );
            onDataChanged();
            await loadDetail();
          }}
          onCostsChanged={async () => {
            onDataChanged();
            await loadDetail();
          }}
        />
      )}

      {/* Aba 3: Passageiros */}
      {tab === 'passageiros' && (
        <ExcursionPassengersPanel
          excursion={excursion}
          occupancy={occupancy}
          summaries={participantSummaries}
          onRefresh={async () => {
            onDataChanged();
            await loadDetail();
          }}
        />
      )}

      {/* Aba 4: Pagamentos */}
      {tab === 'pagamentos' && (
        <ExcursionPaymentsPanel
          financial={financial}
          summaries={participantSummaries}
          onRefresh={async () => {
            onDataChanged();
            await loadDetail();
          }}
        />
      )}

      <ConfirmDialog
        open={cancelDialogOpen}
        title="Cancelar esta excursão?"
        description="A excursão será marcada como cancelada e sairá da lista de viagens ativas, preservando todas as reservas, custos e pagamentos para auditoria."
        confirmLabel="Confirmar cancelamento"
        variant="warning"
        reasonFieldLabel="Motivo do cancelamento"
        reasonRequired
        onConfirm={handleCancelExcursion}
        onCancel={() => setCancelDialogOpen(false)}
      />

      <ConfirmDialog
        open={deleteDialogOpen}
        title="Excluir excursão permanentemente?"
        description="Esta ação só é permitida se a excursão não possuir reservas, pagamentos ou custos incorridos/pagos."
        confirmLabel="Excluir excursão"
        variant="danger"
        onConfirm={handleDeleteExcursion}
        onCancel={() => setDeleteDialogOpen(false)}
      />
    </div>
  );
};
