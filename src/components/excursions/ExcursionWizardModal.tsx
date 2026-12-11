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
      // Salva rascunho automaticamente para habilitar calculadora e reservas com ID real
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white w-full max-w-6xl h-full sm:h-[92vh] sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-slate-200">
        {/* Header do Wizard */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4 bg-white shrink-0">
          <div>
            <h2 className="font-display text-base md:text-lg font-semibold text-[#0B1F33]">
              {draft.id ? `Editar excursão: ${draft.name || 'Rascunho'}` : 'Nova excursão'}
            </h2>
            <p className="text-xs text-slate-500">
              Preencha as etapas abaixo ou salve como rascunho para continuar depois
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            aria-label="Fechar painel"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Barra de Progresso em 3 Etapas */}
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-center gap-2 overflow-x-auto shrink-0">
          {stepsMeta.map((s, idx) => {
            const isActive = step === s.num;
            const isDone = step > s.num && Boolean(draft.id);
            return (
              <React.Fragment key={s.num}>
                {idx > 0 && <div className="h-px w-6 bg-slate-300 shrink-0" />}
                <button
                  type="button"
                  onClick={() => handleGoToStep(s.num)}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                    isActive
                      ? 'bg-[#0B3B60] text-white'
                      : isDone
                        ? 'bg-[#E6F0F8] text-[#0B3B60]'
                        : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span className="font-mono font-semibold">
                    {isDone ? <Check className="w-3.5 h-3.5" /> : `0${s.num}`}
                  </span>
                  <span>{s.title}</span>
                </button>
              </React.Fragment>
            );
          })}
        </div>

        {/* Conteudo Rolavel da Etapa */}
        <div className="flex-1 overflow-y-auto p-5 md:p-6 bg-[#F8FAFC]">
          {step === 1 && (
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <ExcursionGeneralStep
                draft={draft}
                onChange={setDraft}
                errors={errors}
              />
            </div>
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

        {/* Footer com Acoes de Navegacao */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            {step > 1 && (
              <button
                type="button"
                onClick={() => handleGoToStep((step - 1) as 1 | 2 | 3)}
                className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                <ChevronLeft className="w-4 h-4" />
                Voltar etapa
              </button>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveDraft}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0B3B60] bg-[#E6F0F8] hover:bg-[#d7e8f5] rounded-lg transition-colors"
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
                className="inline-flex items-center gap-1 px-4 py-2 text-xs font-medium text-white bg-[#0B3B60] hover:bg-[#082F4F] rounded-lg transition-colors"
              >
                Avançar etapa
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : null}

            <button
              type="button"
              disabled={saving}
              onClick={handleFinishAndPublish}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors"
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
