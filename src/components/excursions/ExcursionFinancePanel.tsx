import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Edit2,
  ExternalLink,
  Info,
  Landmark,
  Plus,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  CaravanasTransfer,
  Excursion,
  ExcursionClosingSummary,
} from '../../types/domain';
import { defaultExcursionManagementService } from '../../services/excursionManagementService';
import { defaultExcursionService } from '../../services/excursionService';
import { isSafeHttpUrl } from '../../domain/closingEngine';
import { formatDateBR, todayISO } from '../../domain/dates';
import { formatBRL } from '../../domain/money';
import { ConfirmDialog, useToast } from '../ui/Feedback';
import { MoneyInput } from '../ui/MoneyInput';

interface ExcursionFinancePanelProps {
  excursion: Excursion;
  transfers: CaravanasTransfer[];
  closing: ExcursionClosingSummary;
  onRefresh: () => Promise<void>;
}

interface TransferFormState {
  id?: string;
  description: string;
  netAmountCents: number;
  receivedDate: string;
  receiptReference: string;
  notes: string;
}

export const ExcursionFinancePanel: React.FC<ExcursionFinancePanelProps> = ({
  excursion,
  transfers,
  closing,
  onRefresh,
}) => {
  const { showToast } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<TransferFormState | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [activatingCaravanas, setActivatingCaravanas] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CaravanasTransfer | null>(null);

  const safeCaravanasUrl = isSafeHttpUrl(excursion.caravanasUrl)
    ? excursion.caravanasUrl
    : '';
  const isCaravanasEnabled = excursion.caravanasRegistered === true;

  const handleEnableCaravanas = async () => {
    setActivatingCaravanas(true);
    const res = await defaultExcursionService.saveExcursion(
      { ...excursion, caravanasRegistered: true },
      { allowDraft: true }
    );
    setActivatingCaravanas(false);
    if (res.errors) {
      showToast('error', 'Não foi possível ativar vínculo', Object.values(res.errors)[0]);
      return;
    }
    showToast('success', 'Vínculo com a Caravanas ativado');
    await onRefresh();
  };

  const openNewModal = () => {
    if (!isCaravanasEnabled) {
      showToast(
        'warning',
        'Vínculo Caravanas inativo',
        'Ative o vínculo com a Caravanas antes de registrar repasses.'
      );
      return;
    }
    setErrors({});
    setForm({
      description: `Repasse Caravanas — ${excursion.name}`,
      netAmountCents: 0,
      receivedDate: todayISO(),
      receiptReference: '',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (t: CaravanasTransfer) => {
    setErrors({});
    setForm({
      id: t.id,
      description: t.description,
      netAmountCents: t.netAmountCents,
      receivedDate: t.receivedDate,
      receiptReference: t.receiptReference || '',
      notes: t.notes,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    setErrors({});

    const res = await defaultExcursionManagementService.saveCaravanasTransfer({
      ...form,
      excursionId: excursion.id,
    });
    setSaving(false);

    if (res.errors) {
      setErrors(res.errors);
      showToast(
        'error',
        'Verifique os dados do repasse',
        res.errors.general || undefined
      );
      return;
    }

    showToast(
      'success',
      form.id ? 'Repasse atualizado' : 'Repasse da Caravanas registrado'
    );
    setModalOpen(false);
    setForm(null);
    await onRefresh();
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    setDeleteTarget(null);
    const res = await defaultExcursionManagementService.deleteCaravanasTransfer(id);
    if (!res.deleted) {
      showToast('error', 'Não foi possível excluir repasse', res.error);
      return;
    }
    showToast('success', 'Repasse excluído');
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      {/* KPIs Financeiros da Excursão */}
      <div className="metrics metrics-4 mb-0">
        <div className="metric">
          <div className="metric-label">
            <span>Repasses Caravanas</span>
            <Landmark />
          </div>
          <div className="metric-value money-value positive tabular-nums">
            {formatBRL(closing.caravanasNetTotalCents)}
          </div>
          <div className="metric-caption">
            {closing.caravanasTransferCount} repasse(s) líquido(s) registrado(s)
          </div>
        </div>

        <div className="metric">
          <div className="metric-label">
            <span>Vendas diretas recebidas</span>
            <Wallet />
          </div>
          <div className="metric-value money-value positive tabular-nums">
            {formatBRL(closing.directReceivedCents)}
          </div>
          <div className="metric-caption">
            A receber: {formatBRL(closing.directPendingCents)}
          </div>
        </div>

        <div className="metric">
          <div className="metric-label">
            <span>Total recebido (caixa)</span>
            <CheckCircle2 />
          </div>
          <div className="metric-value money-value tabular-nums">
            {formatBRL(closing.cashReceivedCents)}
          </div>
          <div className="metric-caption">Diretos + repasses Caravanas</div>
        </div>

        <div className="metric">
          <div className="metric-label">
            <span>Receita consolidada</span>
            <Wallet />
          </div>
          <div className="metric-value money-value tabular-nums">
            {formatBRL(closing.consolidatedRevenueCents)}
          </div>
          <div className="metric-caption">Contratado direto + Caravanas</div>
        </div>
      </div>

      {/* Explicação clara sobre o conceito de repasse líquido */}
      <div className="p-4 rounded-xl bg-sky-500/[0.07] border border-sky-400/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 text-xs text-slate-200">
          <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            Registre aqui apenas o <strong>valor líquido efetivamente depositado</strong> pela plataforma Caravanas (já descontadas as taxas da plataforma). Esse valor entra como receita da excursão sem ser confundido com lucro final antes do pagamento dos fornecedores.
          </p>
        </div>
        {safeCaravanasUrl && (
          <a
            href={safeCaravanasUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="odyssey-btn-outline h-8 px-3 text-xs shrink-0"
          >
            Abrir na Caravanas
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        )}
      </div>

      {!isCaravanasEnabled && (
        <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-400/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-2.5 text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Esta excursão ainda não está marcada como cadastrada na plataforma Caravanas. Ative o vínculo para liberar novos registros de repasses.
            </p>
          </div>
          <button
            type="button"
            disabled={activatingCaravanas}
            onClick={handleEnableCaravanas}
            className="odyssey-btn-primary h-8 px-3 text-xs shrink-0"
          >
            {activatingCaravanas ? 'Ativando...' : 'Ativar vínculo Caravanas'}
          </button>
        </div>
      )}

      {/* Gestão de Repasses */}
      <section className="content-band space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-white">
              Repasses da Plataforma Caravanas
            </h3>
            <p className="text-xs text-slate-400">
              Histórico completo de transferências recebidas referente às vendas online na Caravanas.
            </p>
          </div>
          <button
            type="button"
            disabled={!isCaravanasEnabled}
            onClick={openNewModal}
            className="odyssey-btn-primary h-9 px-4 text-xs shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Plus className="w-4 h-4" />
            Registrar repasse Caravanas
          </button>
        </div>

        {transfers.length === 0 ? (
          <div className="empty-state">
            <Landmark className="w-9 h-9" />
            <h3>Nenhum repasse da Caravanas registrado</h3>
            <p>
              Quando a Caravanas efetuar o depósito das vendas online, registre o valor líquido para compor a receita e o fechamento desta excursão.
            </p>
            <button
              type="button"
              disabled={!isCaravanasEnabled}
              onClick={openNewModal}
              className="odyssey-btn-primary h-9 px-4 text-xs mt-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Plus className="w-4 h-4" />
              Registrar primeiro repasse
            </button>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="occupancy-table">
                <thead>
                  <tr>
                    <th>Descrição / Identificação</th>
                    <th>Data recebimento</th>
                    <th>Referência</th>
                    <th className="text-right">Valor líquido</th>
                    <th className="text-right">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {transfers.map((t) => (
                    <tr key={t.id}>
                      <td>
                        {t.description}
                        {t.notes && <small>{t.notes}</small>}
                      </td>
                      <td className="font-mono whitespace-nowrap tabular-nums">
                        {formatDateBR(t.receivedDate)}
                      </td>
                      <td className="font-mono text-xs text-slate-300">
                        {t.receiptReference || '—'}
                      </td>
                      <td className="text-right font-mono font-semibold text-emerald-400 tabular-nums whitespace-nowrap">
                        {formatBRL(t.netAmountCents)}
                      </td>
                      <td className="text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(t)}
                            className="p-1.5 rounded-lg bg-white/[0.04] border border-white/10 text-slate-300 hover:text-white"
                            title="Editar repasse"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(t)}
                            className="p-1.5 rounded-lg bg-red-500/10 border border-red-400/25 text-red-300 hover:bg-red-500/20"
                            title="Excluir repasse"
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
              {transfers.map((t) => (
                <div key={t.id} className="occupancy-mobile-card">
                  <div className="occupancy-mobile-head">
                    <div className="min-w-0">
                      <span className="block truncate font-semibold text-sm text-white">
                        {t.description}
                      </span>
                      <span className="block text-xs font-mono text-slate-400 mt-0.5 tabular-nums">
                        {formatDateBR(t.receivedDate)}
                        {t.receiptReference ? ` · Ref: ${t.receiptReference}` : ''}
                      </span>
                    </div>
                    <strong className="shrink-0 font-mono text-sm font-semibold text-emerald-400 tabular-nums">
                      {formatBRL(t.netAmountCents)}
                    </strong>
                  </div>

                  {t.notes && (
                    <p className="text-xs text-slate-300 leading-relaxed">{t.notes}</p>
                  )}

                  <div className="flex items-center gap-2 pt-2 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => openEditModal(t)}
                      className="odyssey-btn-outline flex-1 min-h-10 px-3 text-xs"
                    >
                      <Edit2 className="w-3.5 h-3.5 text-sky-400" />
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(t)}
                      className="inline-flex items-center justify-center gap-1.5 min-h-10 px-3 rounded-lg bg-red-500/15 border border-red-400/25 text-xs font-medium text-red-300 hover:bg-red-500/25 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Excluir
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      {/* Modal Adicionar / Editar Repasse */}
      {modalOpen && form && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSave}
            className="glass-modal rounded-t-2xl sm:rounded-2xl max-w-lg w-full max-h-[94dvh] sm:max-h-[90dvh] flex flex-col overflow-hidden"
          >
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-white/10 flex items-center justify-between shrink-0">
              <h3 className="font-display text-base font-bold text-white">
                {form.id ? 'Editar repasse da Caravanas' : 'Registrar repasse da Caravanas'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-w-11 min-h-11 sm:min-w-9 sm:min-h-9 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Descrição / identificação <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Ex: Repasse lote 1 — Caravanas"
                  className={`odyssey-input ${
                    errors.description ? 'border-red-400/70' : ''
                  }`}
                />
                {errors.description && (
                  <p className="mt-1 text-xs text-red-400">{errors.description}</p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Valor líquido depositado (R$) <span className="text-red-400">*</span>
                  </label>
                  <MoneyInput
                    valueCents={form.netAmountCents}
                    onChangeCents={(cents) =>
                      setForm({ ...form, netAmountCents: cents })
                    }
                  />
                  {errors.netAmountCents && (
                    <p className="mt-1 text-xs text-red-400">{errors.netAmountCents}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Data do recebimento <span className="text-red-400">*</span>
                  </label>
                  <input
                    type="date"
                    value={form.receivedDate}
                    onChange={(e) => setForm({ ...form, receivedDate: e.target.value })}
                    className={`odyssey-input font-mono ${
                      errors.receivedDate ? 'border-red-400/70' : ''
                    }`}
                  />
                  {errors.receivedDate && (
                    <p className="mt-1 text-xs text-red-400">{errors.receivedDate}</p>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Referência / comprovante (opcional)
                </label>
                <input
                  type="text"
                  value={form.receiptReference}
                  onChange={(e) =>
                    setForm({ ...form, receiptReference: e.target.value })
                  }
                  placeholder="Nº da transferência, lote ou protocolo"
                  className="odyssey-input font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Observações
                </label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Detalhes do extrato da Caravanas..."
                  className="odyssey-textarea"
                />
              </div>
            </div>

            <div className="px-4 sm:px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] border-t border-white/10 flex flex-col-reverse sm:flex-row items-stretch sm:items-center sm:justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="odyssey-btn-outline min-h-10 sm:min-h-9 px-4 text-xs"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="odyssey-btn-primary min-h-10 sm:min-h-9 px-4 text-xs"
              >
                {form.id ? 'Salvar alterações' : 'Registrar repasse'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Excluir repasse da Caravanas?"
        description={`O repasse "${deleteTarget?.description}" no valor de ${formatBRL(
          deleteTarget?.netAmountCents || 0
        )} será removido do cálculo consolidado desta excursão.`}
        confirmLabel="Excluir repasse"
        variant="danger"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
