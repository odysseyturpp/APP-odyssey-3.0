import React, { useEffect, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Save, X } from 'lucide-react';
import {
  createEmptyExcursionDraft,
  defaultExcursionService,
  ExcursionDetailBundle,
} from '../../services/excursionService';
import {
  ExcursionDraftData,
  ExcursionGeneralStep,
} from './ExcursionGeneralStep';
import { ExcursionCalculatorPanel } from './ExcursionCalculatorPanel';
import { ExcursionPassengersPanel } from './ExcursionPassengersPanel';
import { derivePassengerMixFromBookings } from '../../domain/pricingEngine';
import { useToast } from '../ui/Feedback';

interface ExcursionWizardModalProps {
  open: boolean;
  editingExcursionId?: string | null;
  prefilledDate?: string;
  initialStep?: 1 | 2 | 3;
  onClose: () => void;
  onCompleted: (excursionId: string) => void;
  onDataChanged: () => void;
}

export const ExcursionWizardModal: React.FC<ExcursionWizardModalProps> = ({
  open,
  editingExcursionId,
  prefilledDate,
  initialStep = 1,
  onClose,
  onCompleted,
  onDataChanged,
}) => {
  const { showToast } = useToast();
  const [step, setStep] = useState<1 | 2 | 3>(initialStep);
  const [draft, setDraft] = useState<ExcursionDraftData>(() =>
    createEmptyExcursionDraft(prefilledDate)
  );
  const [bundle, setBundle] = useState<ExcursionDetailBundle | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const loadBundle = async (excursionId: string) => {
    const data = await defaultExcursionService.getExcursionDetail(excursionId);
    if (data) {
      setBundle(data);
      setDraft({ ...data.excursion });
    }
  };

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setStep(initialStep);
    if (editingExcursionId) {
      loadBundle(editingExcursionId);
    } else {
      setBundle(null);
      setDraft(createEmptyExcursionDraft(prefilledDate));
    }
  }, [open, editingExcursionId, prefilledDate, initialStep]);

  if (!open) return null;

  const persistStepOne = async (targetStatus: 'rascunho' | 'ativa', allowDraft: boolean) => {
    setSaving(true);
    setErrors({});
    const payload: ExcursionDraftData = {
      ...draft,
      status: draft.status === 'cancelada' ? 'cancelada' : targetStatus,
    };

    const res = await defaultExcursionService.saveExcursion(payload, { allowDraft });
    setSaving(false);

    if (res.errors) {
      setErrors(res.errors);
      showToast('error', 'Verifique os campos obrigatórios', 'Corrija os campos destacados.');
      return null;
    }

    if (res.excursion) {
      setDraft({ ...res.excursion });
      await loadBundle(res.excursion.id);
      onDataChanged();
      return res.excursion;
    }
    return null;
  };

  const handleSaveDraft = async () => {
    const targetStatus = draft.status === 'ativa' ? 'ativa' : 'rascunho';
    const saved = await persistStepOne(targetStatus, true);
    if (saved) {
      showToast(
        'success',
        targetStatus === 'rascunho' ? 'Rascunho salvo' : 'Alterações salvas',
        'Os dados da excursão foram armazenados com segurança.'
      );
      if (!editingExcursionId && step === 1) {
        onCompleted(saved.id);
      }
    }
  };

  const handleGoToStep = async (nextStep: 1 | 2 | 3) => {
    if (nextStep === step) return;
    if (step === 1 && nextStep > 1) {
      const targetStatus = draft.status === 'ativa' ? 'ativa' : 'rascunho';
      const saved = await persistStepOne(targetStatus, true);
      if (!saved) return;
    }
    setStep(nextStep);
  };

  const handleFinishAndPublish = async () => {
    const saved = await persistStepOne('ativa', false);
    if (!saved) {
      setStep(1);
      return;
    }
    showToast(
      'success',
      editingExcursionId ? 'Excursão atualizada' : 'Excursão publicada',
      `${saved.name} pronta para operação.`
    );
    onCompleted(saved.id);
  };

  const stepsMeta = [
    { num: 1 as const, title: 'Informações gerais' },
    { num: 2 as const, title: 'Calculadora' },
    { num: 3 as const, title: 'Passageiros e reservas' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="glass-modal w-full max-w-6xl h-full sm:h-[92vh] sm:rounded-2xl flex flex-col overflow-hidden">
        {/* Header do Wizard */}
        <div className="px-5 md:px-6 py-4 border-b border-white/10 flex items-center justify-between gap-4 bg-[#070d1d]/90 shrink-0">
          <div>
            <h2 className="font-display text-base md:text-lg font-bold text-white">
              {draft.id ? `Editar excursão: ${draft.name || 'Rascunho'}` : 'Nova excursão'}
            </h2>
            <p className="text-xs text-slate-400">
              Preencha as etapas abaixo ou salve como rascunho para continuar depois
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="Fechar painel"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Barra de Progresso em 3 Etapas */}
        <div className="px-5 md:px-6 py-3 bg-white/[0.03] border-b border-white/10 flex items-center gap-2 overflow-x-auto shrink-0">
          {stepsMeta.map((s, idx) => {
            const isActive = step === s.num;
            const isDone = step > s.num && Boolean(draft.id);
            return (
              <React.Fragment key={s.num}>
                {idx > 0 && <div className="h-px w-6 bg-white/15 shrink-0" />}
                <button
                  type="button"
                  onClick={() => handleGoToStep(s.num)}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors border ${
                    isActive
                      ? 'bg-blue-600 text-white border-sky-400/40 shadow-[0_4px_16px_rgba(37,99,235,0.3)]'
                      : isDone
                        ? 'bg-sky-500/15 text-sky-200 border-sky-400/30'
                        : 'bg-white/[0.04] border-white/10 text-slate-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-md font-mono text-[11px] font-bold flex items-center justify-center ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : isDone
                          ? 'bg-sky-500/30 text-sky-200'
                          : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {isDone ? <Check className="w-3 h-3" /> : s.num}
                  </span>
                  <span>{s.title}</span>
                </button>
              </React.Fragment>
            );
          })}
        </div>

        {/* Conteúdo Rolável da Etapa */}
        <div className="flex-1 overflow-y-auto p-5 md:p-6 bg-[#060b19]/75">
          {step === 1 && (
            <ExcursionGeneralStep
              draft={draft}
              onChange={setDraft}
              errors={errors}
            />
          )}

          {step === 2 && bundle && (
            <ExcursionCalculatorPanel
              excursion={bundle.excursion}
              costs={bundle.costs}
              realMix={derivePassengerMixFromBookings(
                bundle.participantSummaries.map((s) => s.reservation),
                bundle.participantSummaries.map((s) => s.participant)
              )}
              onUpdatePricingConfig={async (pricingConfig) => {
                const updated = { ...draft, pricingConfig };
                setDraft(updated);
                await defaultExcursionService.saveExcursion(updated, {
                  allowDraft: true,
                });
                await loadBundle(bundle.excursion.id);
                onDataChanged();
              }}
              onCostsChanged={async () => {
                await loadBundle(bundle.excursion.id);
                onDataChanged();
              }}
            />
          )}

          {step === 3 && bundle && (
            <ExcursionPassengersPanel
              excursion={bundle.excursion}
              occupancy={bundle.occupancy}
              summaries={bundle.participantSummaries}
              onRefresh={async () => {
                await loadBundle(bundle.excursion.id);
                onDataChanged();
              }}
            />
          )}
        </div>

        {/* Footer com Ações de Navegação */}
        <div className="px-5 py-3.5 border-t border-white/10 bg-[#070d1d]/90 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            {step > 1 && (
              <button
                type="button"
                onClick={() => handleGoToStep((step - 1) as 1 | 2 | 3)}
                className="odyssey-btn-outline h-9 px-3.5 text-xs"
              >
                <ChevronLeft className="w-4 h-4" />
                Voltar etapa
              </button>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveDraft}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-sky-200 bg-sky-500/15 border border-sky-400/25 hover:bg-sky-500/25 rounded-lg transition-colors"
            >
              <Save className="w-3.5 h-3.5" />
              {draft.status === 'ativa' ? 'Salvar alterações' : 'Salvar rascunho'}
            </button>
          </div>

          <div className="flex items-center gap-2">
            {step < 3 ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => handleGoToStep((step + 1) as 1 | 2 | 3)}
                className="odyssey-btn-primary h-9 px-4 text-xs"
              >
                Avançar etapa
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : null}

            <button
              type="button"
              disabled={saving}
              onClick={handleFinishAndPublish}
              className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-500 border border-emerald-400/30 rounded-lg transition-colors"
            >
              <Check className="w-4 h-4" />
              {draft.status === 'ativa' ? 'Concluir edição' : 'Concluir e ativar excursão'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
