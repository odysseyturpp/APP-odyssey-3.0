import React, { useState } from 'react';
import {
  CheckCircle2,
  Landmark,
  Receipt,
  Save,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import {
  Excursion,
  ExcursionClosingSummary,
  ExcursionLifecycleStatus,
} from '../../types/domain';
import { defaultExcursionService } from '../../services/excursionService';
import { normalizeExcursionStatus } from '../../domain/dates';
import { formatBRL } from '../../domain/money';
import { ExcursionLifecycleBadge, useToast } from '../ui/Feedback';

interface ExcursionClosingPanelProps {
  excursion: Excursion;
  lifecycleStatus: ExcursionLifecycleStatus;
  closing: ExcursionClosingSummary;
  onRefresh: () => Promise<void>;
}

export const ExcursionClosingPanel: React.FC<ExcursionClosingPanelProps> = ({
  excursion,
  lifecycleStatus,
  closing,
  onRefresh,
}) => {
  const { showToast } = useToast();
  const [status, setStatus] = useState<ExcursionLifecycleStatus>(() =>
    normalizeExcursionStatus(excursion.status)
  );
  const [closingNotes, setClosingNotes] = useState(excursion.closingNotes || '');
  const [saving, setSaving] = useState(false);

  const marginPercent =
    closing.consolidatedRevenueCents > 0
      ? (closing.estimatedResultCents / closing.consolidatedRevenueCents) * 100
      : 0;

  const handleSaveClosing = async (targetStatus: ExcursionLifecycleStatus) => {
    setSaving(true);
    const res = await defaultExcursionService.updateExcursionClosing({
      excursionId: excursion.id,
      status: targetStatus,
      closingNotes,
    });
    setSaving(false);

    if (res.error) {
      showToast('error', 'Erro ao atualizar fechamento', res.error);
      return;
    }

    setStatus(targetStatus);
    showToast(
      'success',
      targetStatus === 'realizada'
        ? 'Excursão marcada como realizada'
        : 'Fechamento atualizado',
      'Todo o histórico financeiro e operacional foi preservado.'
    );
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      {/* Indicadores Principais do Fechamento */}
      <div className="metrics metrics-4 mb-0">
        <div className="metric">
          <div className="metric-label">
            <span>Receita consolidada</span>
            <Wallet />
          </div>
          <div className="metric-value money-value tabular-nums">
            {formatBRL(closing.consolidatedRevenueCents)}
          </div>
          <div className="metric-caption">
            Diretos contratados + repasses Caravanas
          </div>
        </div>

        <div className="metric">
          <div className="metric-label">
            <span>Custos totais</span>
            <Receipt />
          </div>
          <div className="metric-value money-value tabular-nums">
            {formatBRL(closing.expensesContractedCents)}
          </div>
          <div className="metric-caption">
            {closing.expensesCount} despesa(s) de fornecedores
          </div>
        </div>

        <div className="metric">
          <div className="metric-label">
            <span>Resultado estimado</span>
            {closing.estimatedResultCents >= 0 ? <TrendingUp /> : <TrendingDown />}
          </div>
          <div
            className={`metric-value money-value tabular-nums ${
              closing.estimatedResultCents >= 0 ? 'positive' : 'danger-text'
            }`}
          >
            {formatBRL(closing.estimatedResultCents)}
          </div>
          <div className="metric-caption">
            Margem: {marginPercent.toFixed(1)}% sobre a receita
          </div>
        </div>

        <div className="metric">
          <div className="metric-label">
            <span>Saldo de caixa real</span>
            <Landmark />
          </div>
          <div
            className={`metric-value money-value tabular-nums ${
              closing.cashBalanceCents >= 0 ? 'positive' : 'danger-text'
            }`}
          >
            {formatBRL(closing.cashBalanceCents)}
          </div>
          <div className="metric-caption">Dinheiro recebido − pago</div>
        </div>
      </div>

      {/* Blocos Separados: Resultado Econômico vs Fluxo de Caixa Real */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Bloco 1: Resultado Econômico Consolidado */}
        <section className="content-band space-y-4">
          <div className="border-b border-white/10 pb-3 flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-semibold text-white">
                Resultado Econômico Consolidado
              </h3>
              <p className="text-xs text-slate-400">
                Receita contratada total comparada ao total de despesas contratadas.
              </p>
            </div>
            <ExcursionLifecycleBadge status={lifecycleStatus} />
          </div>

          <div className="space-y-3 text-xs">
            <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-300 inline-flex items-center gap-1.5 min-w-0">
                  <Users className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  Vendas diretas ({closing.activeDirectPassengersCount} bloqueio(s) ativo(s))
                </span>
                <span className="font-mono font-semibold text-white tabular-nums shrink-0">
                  {formatBRL(closing.directContractedCents)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-300 inline-flex items-center gap-1.5 min-w-0">
                  <Landmark className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  Repasses líquidos Caravanas ({closing.caravanasTransferCount} lançamento(s))
                </span>
                <span className="font-mono font-semibold text-white tabular-nums shrink-0">
                  {formatBRL(closing.caravanasNetTotalCents)}
                </span>
              </div>
              <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
                <span className="font-semibold text-white">Receita consolidada</span>
                <span className="font-mono font-bold text-sky-300 tabular-nums shrink-0">
                  {formatBRL(closing.consolidatedRevenueCents)}
                </span>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-300 inline-flex items-center gap-1.5 min-w-0">
                  <Receipt className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  Custos e fornecedores contratados
                </span>
                <span className="font-mono font-semibold text-amber-300 tabular-nums shrink-0">
                  − {formatBRL(closing.expensesContractedCents)}
                </span>
              </div>
              <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2 text-sm">
                <span className="font-semibold text-white">
                  Resultado financeiro estimado
                </span>
                <span
                  className={`font-mono font-bold tabular-nums shrink-0 ${
                    closing.estimatedResultCents >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {formatBRL(closing.estimatedResultCents)}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Bloco 2: Fluxo de Caixa Real (Separado!) */}
        <section className="content-band space-y-4">
          <div className="border-b border-white/10 pb-3">
            <h3 className="font-display text-base font-semibold text-white">
              Fluxo de Caixa Real (Entradas e Saídas)
            </h3>
            <p className="text-xs text-slate-400">
              Considera apenas valores efetivamente recebidos e efetivamente pagos até o momento.
            </p>
          </div>

          <div className="space-y-3 text-xs">
            <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-300">Recebido de passageiros diretos</span>
                <span className="font-mono font-semibold text-emerald-400 tabular-nums shrink-0">
                  {formatBRL(closing.directReceivedCents)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-300">Repasses líquidos Caravanas</span>
                <span className="font-mono font-semibold text-emerald-400 tabular-nums shrink-0">
                  {formatBRL(closing.caravanasNetTotalCents)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-300">Pago aos fornecedores</span>
                <span className="font-mono font-semibold text-red-300 tabular-nums shrink-0">
                  − {formatBRL(closing.cashPaidCents)}
                </span>
              </div>
              <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2 text-sm">
                <span className="font-semibold text-white">Saldo de caixa atual</span>
                <span
                  className={`font-mono font-bold tabular-nums shrink-0 ${
                    closing.cashBalanceCents >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {formatBRL(closing.cashBalanceCents)}
                </span>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-300">
                  Saldo pendente a receber (passageiros)
                </span>
                <span className="font-mono font-semibold text-amber-300 tabular-nums shrink-0">
                  {formatBRL(closing.directPendingCents)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-300">
                  Saldo pendente a pagar (fornecedores)
                </span>
                <span className="font-mono font-semibold text-amber-300 tabular-nums shrink-0">
                  {formatBRL(closing.expensesPendingCents)}
                </span>
              </div>
              {closing.directPendingRefundsCents > 0 && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-red-300">
                    Devoluções pendentes (bloqueios liberados/cancelados)
                  </span>
                  <span className="font-mono font-semibold text-red-400 tabular-nums shrink-0">
                    {formatBRL(closing.directPendingRefundsCents)}
                  </span>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Evolução Operacional e Observações Finais (Seção 10) */}
      <section className="content-band space-y-4">
        <div className="border-b border-white/10 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-white">
              Encerramento Operacional e Histórico
            </h3>
            <p className="text-xs text-slate-400">
              Ao marcar a excursão como realizada, todos os dados e resultados ficam preservados para consulta futura.
            </p>
          </div>
          {status !== 'realizada' && (
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSaveClosing('realizada')}
              className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-500 border border-emerald-400/30 rounded-lg transition-colors shrink-0"
            >
              <CheckCircle2 className="w-4 h-4" />
              Concluir excursão (Realizada)
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Situação da excursão
            </label>
            <select
              value={status}
              onChange={(e) =>
                setStatus(e.target.value as ExcursionLifecycleStatus)
              }
              className="odyssey-select"
            >
              <option value="planejamento">Planejamento</option>
              <option value="vendas_abertas">Vendas abertas</option>
              <option value="confirmada">Confirmada</option>
              <option value="em_andamento">Em andamento</option>
              <option value="realizada">Realizada</option>
              <option value="cancelada">Cancelada</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Observações finais de fechamento
            </label>
            <textarea
              rows={3}
              value={closingNotes}
              onChange={(e) => setClosingNotes(e.target.value)}
              placeholder="Registre ocorrências da viagem, conciliação final com Caravanas e conferência dos pagamentos..."
              className="odyssey-textarea"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSaveClosing(status)}
            className="odyssey-btn-primary h-9 px-4 text-xs"
          >
            <Save className="w-3.5 h-3.5" />
            Salvar fechamento e situação
          </button>
        </div>
      </section>
    </div>
  );
};
