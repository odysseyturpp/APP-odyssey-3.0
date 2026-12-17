import React, { useEffect, useState } from 'react';
import { AlertTriangle, ShieldCheck, Trash2, X } from 'lucide-react';
import { formatBRL } from '../../domain/money';
import { formatCPF } from '../../domain/rules';
import {
  ClientDeletionImpact,
  defaultAgencyService,
  DeleteClientResult,
} from '../../services/agencyService';
import { useToast } from '../ui/Feedback';

interface DeleteClientModalProps {
  open: boolean;
  clientId: string | null;
  onClose: () => void;
  onDeleted: (result: DeleteClientResult) => void;
}

export const DeleteClientModal: React.FC<DeleteClientModalProps> = ({
  open,
  clientId,
  onClose,
  onDeleted,
}) => {
  const { showToast } = useToast();
  const [impact, setImpact] = useState<ClientDeletionImpact | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [removeAgencyHistory, setRemoveAgencyHistory] = useState(false);
  const [removeExcursionDirect, setRemoveExcursionDirect] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!open || !clientId) return;
    let active = true;
    setLoading(true);
    setLoadError(null);
    setImpact(null);
    setRemoveAgencyHistory(false);
    setRemoveExcursionDirect(false);
    setDeleting(false);

    defaultAgencyService
      .inspectClientDeletionImpact(clientId)
      .then((res) => {
        if (!active) return;
        if (res.error || !res.impact) {
          setLoadError(res.error || 'Não foi possível carregar os dados do cliente.');
        } else {
          setImpact(res.impact);
        }
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setLoadError('Erro ao verificar vínculos do cliente.');
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [open, clientId]);

  if (!open || !clientId) return null;

  const handleConfirmDelete = async () => {
    if (!impact || deleting) return;
    setDeleting(true);
    const res = await defaultAgencyService.deleteClient(impact.client.id, {
      removeAgencyHistory: impact.hasAgencyLinks ? removeAgencyHistory : false,
      removeExcursionDirect: impact.excursionRecordsCount > 0 ? removeExcursionDirect : false,
    });
    setDeleting(false);

    if (!res.deleted) {
      showToast('error', 'Não foi possível excluir o cliente', res.error);
      return;
    }

    if (res.mode === 'completo') {
      showToast(
        'success',
        'Cliente e histórico da Agência removidos',
        `${impact.client.fullName}: ${res.removedOperationsCount || 0} operação(ões) e ${res.removedClientPaymentsCount || 0} pagamento(s) excluídos.`
      );
    } else {
      showToast(
        'success',
        'Cadastro do cliente removido do CRM',
        impact.hasFinancialHistory
          ? `${impact.client.fullName} foi removido do CRM. Histórico financeiro preservado.`
          : impact.client.fullName
      );
    }

    onDeleted(res);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Excluir cliente do CRM"
    >
      <div className="glass-modal rounded-t-2xl sm:rounded-2xl max-w-lg w-full max-h-[92dvh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-4 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-red-500/15 border border-red-400/30 flex items-center justify-center text-red-400 shrink-0">
              <Trash2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-semibold text-white truncate">
                Excluir cliente do CRM
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                Verificação de vínculos e histórico financeiro antes da remoção
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-white/10 transition-colors"
            aria-label="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5 space-y-4">
          {loading ? (
            <div className="py-8 text-center text-xs text-slate-400">
              Verificando atendimentos, vendas e pagamentos do cliente...
            </div>
          ) : loadError || !impact ? (
            <div className="rounded-xl border border-red-400/30 bg-red-500/10 p-3.5 text-xs text-red-200">
              {loadError || 'Cliente não encontrado.'}
            </div>
          ) : (
            <>
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-1">
                <div className="text-sm font-semibold text-white">
                  {impact.client.fullName}
                </div>
                <div className="text-xs text-slate-300 font-mono">
                  {impact.client.whatsapp || impact.client.phone || 'Sem telefone'}
                  {impact.client.cpf ? ` · CPF ${formatCPF(impact.client.cpf)}` : ''}
                  {impact.client.email ? ` · ${impact.client.email}` : ''}
                </div>
              </div>

              {impact.hasAgencyLinks ? (
                <div className="space-y-3">
                  <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3.5 space-y-2">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      <div className="text-xs text-amber-100 space-y-1">
                        <div className="font-semibold">
                          Registros vinculados na Agência encontrados
                        </div>
                        <p className="text-amber-200/90 leading-relaxed">
                          Este cliente possui{' '}
                          <strong>{impact.inquiriesCount}</strong> atendimento(s),{' '}
                          <strong>{impact.quotesCount}</strong> cotação(ões) e{' '}
                          <strong>{impact.operationsCount}</strong> venda(s)/operação(ões)
                          {impact.clientPaymentsCount > 0 && (
                            <>
                              {' '}
                              com{' '}
                              <strong>
                                {impact.clientPaymentsCount} lançamento(s) de pagamento
                              </strong>{' '}
                              (líquido de{' '}
                              <span className="font-mono">
                                {formatBRL(impact.clientNetReceivedCents)}
                              </span>
                              )
                            </>
                          )}
                          . Escolha abaixo o que fazer com esse histórico:
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <label
                      className={`flex items-start gap-3 rounded-xl border p-3.5 cursor-pointer transition-colors ${
                        !removeAgencyHistory
                          ? 'border-sky-400/50 bg-sky-500/10'
                          : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.04]'
                      }`}
                    >
                      <input
                        type="radio"
                        name="delete-client-mode"
                        checked={!removeAgencyHistory}
                        onChange={() => setRemoveAgencyHistory(false)}
                        className="mt-1 accent-sky-400"
                      />
                      <div className="space-y-1 text-xs">
                        <div className="font-semibold text-white flex items-center gap-1.5">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          Remover apenas o cadastro do CRM (preservar pagamentos)
                        </div>
                        <p className="text-slate-300 leading-relaxed">
                          Apaga o cliente da lista de CRM, mas mantém vendas, recibos e
                          pagamentos intactos na Agência e no Financeiro Central.
                        </p>
                      </div>
                    </label>

                    <label
                      className={`flex items-start gap-3 rounded-xl border p-3.5 cursor-pointer transition-colors ${
                        removeAgencyHistory
                          ? 'border-red-400/55 bg-red-500/10'
                          : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.04]'
                      }`}
                    >
                      <input
                        type="radio"
                        name="delete-client-mode"
                        checked={removeAgencyHistory}
                        onChange={() => setRemoveAgencyHistory(true)}
                        className="mt-1 accent-red-400"
                      />
                      <div className="space-y-1 text-xs">
                        <div className="font-semibold text-red-200 flex items-center gap-1.5">
                          <Trash2 className="w-3.5 h-3.5 text-red-400 shrink-0" />
                          Apagar cliente e remover todo o histórico de pagamentos
                        </div>
                        <p className="text-red-200/85 leading-relaxed">
                          Remove o cliente e exclui definitivamente seus atendimentos,
                          cotações, vendas e pagamentos vinculados da Agência e do
                          Financeiro Central.
                        </p>
                      </div>
                    </label>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-300 leading-relaxed">
                  Este cliente não possui atendimentos, cotações, vendas ou pagamentos
                  vinculados na Agência. Ao confirmar, o cadastro será removido
                  permanentemente do CRM.
                </p>
              )}

              {impact.excursionRecordsCount > 0 && (
                <div className="rounded-xl border border-sky-400/25 bg-sky-500/10 p-3 space-y-2 text-[11px] text-sky-200 leading-relaxed">
                  <div>
                    <strong>Participações em Excursões ({impact.excursionRecordsCount}):</strong>{' '}
                    por padrão, a exclusão pelo CRM mantém os assentos e lançamentos de excursões intactos.
                  </div>
                  <label className="flex items-start gap-2 text-red-200 cursor-pointer font-medium">
                    <input
                      type="checkbox"
                      checked={removeExcursionDirect}
                      onChange={(e) => setRemoveExcursionDirect(e.target.checked)}
                      className="mt-0.5 accent-red-400"
                    />
                    <span>
                      Excluir também os registros deste cliente como passageiro direto nas Excursões e apagar os pagamentos dele
                    </span>
                  </label>
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 px-4 py-3.5 sm:px-6 border-t border-white/10 shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={deleting}
            className="odyssey-btn-outline w-full sm:w-auto min-h-10 sm:min-h-9 px-4 text-xs"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={loading || !impact || deleting}
            onClick={handleConfirmDelete}
            className="odyssey-btn-danger w-full sm:w-auto min-h-10 sm:min-h-9 px-4 text-xs"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {deleting
              ? 'Excluindo...'
              : removeAgencyHistory && impact?.hasAgencyLinks
                ? 'Apagar cliente e histórico'
                : 'Confirmar exclusão'}
          </button>
        </div>
      </div>
    </div>
  );
};
