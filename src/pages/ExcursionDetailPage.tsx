import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  Edit2,
  MapPin,
  RotateCcw,
  Trash2,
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
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
        Carregando dados da excursão...
      </div>
    );
  }

  if (!bundle) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
        <p className="text-sm font-medium text-slate-800">Excursão não encontrada.</p>
        <button
          type="button"
          onClick={onBack}
          className="mt-3 px-4 py-2 bg-[#0B3B60] text-white text-xs font-medium rounded-lg"
        >
          Voltar para Excursões
        </button>
      </div>
    );
  }

  const { excursion, computedStatus, costs, pricing, occupancy, financial, participantSummaries } =
    bundle;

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

  return (
    <div className="space-y-6">
      {/* Cabecalho da Excursao */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-[#0B3B60]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Voltar para Excursões
          </button>

          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-display text-xl font-bold text-[#0B1F33]">
              {excursion.name}
            </h2>
            <ExcursionStatusLabel status={computedStatus} />
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-[#0B3B60]" />
              {excursion.primaryDestination?.displayName || 'Destino não informado'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {formatDateBR(excursion.departureDate)} {excursion.departureTime} até{' '}
              {formatDateBR(excursion.returnDate)} {excursion.returnTime}
            </span>
            <span aria-hidden="true">·</span>
            <span>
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
            <p className="text-xs text-red-700 pt-1">
              Motivo do cancelamento: {excursion.cancellationReason}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onEditExcursion(excursion.id)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            <Edit2 className="w-3.5 h-3.5" />
            Editar excursão
          </button>

          {excursion.status === 'cancelada' ? (
            <button
              type="button"
              onClick={handleReactivate}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0B3B60] bg-[#E6F0F8] rounded-lg hover:bg-[#d7e8f5]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reativar
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setCancelDialogOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100"
            >
              <Ban className="w-3.5 h-3.5" />
              Cancelar excursão
            </button>
          )}

          <button
            type="button"
            onClick={() => setDeleteDialogOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Excluir
          </button>
        </div>
      </div>

      {/* Abas da Excursao */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl w-full sm:w-fit overflow-x-auto">
        {(
          [
            ['visao_geral', 'Visão geral'],
            ['calculadora', 'Calculadora'],
            ['passageiros', `Passageiros (${participantSummaries.length})`],
            ['pagamentos', 'Pagamentos'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-4 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              tab === key
                ? 'bg-white text-[#0B1F33] shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Aba 1: Visao Geral */}
      {tab === 'visao_geral' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs font-medium text-slate-500">Ocupação e vagas</p>
              <p className="mt-1 font-display text-xl font-bold text-slate-900 tabular-nums">
                {occupancy.confirmedPassengersCount} / {occupancy.operationalCapacity}
              </p>
              <p className="mt-1 text-xs text-slate-600 tabular-nums">
                {occupancy.availableSeatsCount} vagas disponíveis ·{' '}
                {occupancy.pendingSeatsCount} pendentes
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs font-medium text-slate-500">Receita contratada</p>
              <p className="mt-1 font-display text-xl font-bold text-[#0B3B60] tabular-nums">
                {formatBRL(financial.contractedRevenueCents)}
              </p>
              <p className="mt-1 text-xs text-slate-600 tabular-nums">
                Recebido: {formatBRL(financial.receivedCents)}
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs font-medium text-slate-500">Saldo pendente</p>
              <p className="mt-1 font-display text-xl font-bold text-amber-700 tabular-nums">
                {formatBRL(financial.pendingCents)}
              </p>
              <p className="mt-1 text-xs text-slate-600 tabular-nums">
                Devoluções: {formatBRL(financial.pendingRefundsCents)}
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs font-medium text-slate-500">Resultado econômico</p>
              <p
                className={`mt-1 font-display text-xl font-bold tabular-nums ${
                  pricing.projectedProfitCents >= 0
                    ? 'text-emerald-700'
                    : 'text-red-700'
                }`}
              >
                {formatBRL(pricing.projectedProfitCents)}
              </p>
              <p className="mt-1 text-xs text-slate-600 tabular-nums">
                Custos: {formatBRL(pricing.totalCostsCents)} · Margem:{' '}
                {pricing.marginPercent.toFixed(1)}%
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Dados Operacionais */}
            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Informações operacionais
              </h3>

              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <dt className="text-slate-500">Modalidade</dt>
                  <dd className="font-medium text-slate-900 mt-0.5">
                    {excursion.modality === 'pernoite'
                      ? `Com pernoite (${excursion.nightsCount} noites)`
                      : 'Bate e volta'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Transporte</dt>
                  <dd className="font-medium text-slate-900 mt-0.5">
                    {TRANSPORT_LABELS[excursion.transport.type] || 'Veículo'}
                    {excursion.transport.supplier && ` · ${excursion.transport.supplier}`}
                    {excursion.transport.vehicleId && ` (${excursion.transport.vehicleId})`}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Capacidade do veículo</dt>
                  <dd className="font-mono font-medium text-slate-900 mt-0.5 tabular-nums">
                    {excursion.transport.totalCapacity} lugares (
                    {occupancy.blockedSeatsCount} bloqueados)
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Tarifa vigente (Adulto)</dt>
                  <dd className="font-mono font-medium text-slate-900 mt-0.5 tabular-nums">
                    {formatBRL(excursion.pricingConfig.currentSalePriceCents)}
                  </dd>
                </div>
              </dl>

              {excursion.additionalDestinations.length > 0 && (
                <div className="pt-2 border-t border-slate-100 text-xs">
                  <span className="text-slate-500 block mb-1">Destinos adicionais</span>
                  <p className="text-slate-800">
                    {excursion.additionalDestinations
                      .map((d) => d.displayName)
                      .join(' · ')}
                  </p>
                </div>
              )}

              {excursion.modality === 'pernoite' &&
                (excursion.lodging.passengerLodging || excursion.lodging.teamLodging) && (
                  <div className="pt-2 border-t border-slate-100 text-xs space-y-1">
                    {excursion.lodging.passengerLodging && (
                      <p className="text-slate-700">
                        <span className="text-slate-500">Hospedagem passageiros: </span>
                        {excursion.lodging.passengerLodging}
                      </p>
                    )}
                    {excursion.lodging.teamLodging && (
                      <p className="text-slate-700">
                        <span className="text-slate-500">Hospedagem equipe: </span>
                        {excursion.lodging.teamLodging}
                      </p>
                    )}
                  </div>
                )}

              {excursion.description && (
                <div className="pt-2 border-t border-slate-100 text-xs">
                  <span className="text-slate-500 block mb-1">Descrição</span>
                  <p className="text-slate-700 leading-relaxed">{excursion.description}</p>
                </div>
              )}
            </section>

            {/* Embarques e Roteiro */}
            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Locais de embarque ({excursion.boardingPoints.length})
                </h3>
                {excursion.boardingPoints.length === 0 ? (
                  <p className="text-xs text-slate-500 mt-2">
                    Nenhum ponto de embarque cadastrado.
                  </p>
                ) : (
                  <ul className="mt-2.5 divide-y divide-slate-100 text-xs">
                    {excursion.boardingPoints.map((bp) => (
                      <li key={bp.id} className="py-2 flex items-start justify-between gap-3">
                        <div>
                          <p className="font-medium text-slate-900">
                            {bp.order}. {bp.name || bp.city}
                          </p>
                          <p className="text-slate-500">
                            {[bp.address, bp.city, bp.reference]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        </div>
                        <span className="font-mono font-semibold text-[#0B3B60] shrink-0">
                          {bp.boardingTime}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {excursion.itineraryStops.length > 0 && (
                <div className="pt-4 border-t border-slate-100">
                  <h3 className="font-display text-sm font-semibold text-slate-900">
                    Roteiro programado
                    {excursion.originCity && ` (Origem: ${excursion.originCity})`}
                  </h3>
                  <ul className="mt-2 divide-y divide-slate-100 text-xs">
                    {excursion.itineraryStops.map((stop) => (
                      <li key={stop.id} className="py-2 flex items-start justify-between gap-3">
                        <div>
                          <p className="font-medium text-slate-900">
                            {stop.order}. {stop.name}
                          </p>
                          {stop.location && (
                            <p className="text-slate-500">{stop.location}</p>
                          )}
                        </div>
                        {(stop.arrivalTime || stop.departureTime) && (
                          <span className="font-mono text-slate-600 shrink-0">
                            {stop.arrivalTime || '—'} → {stop.departureTime || '—'}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          </div>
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
