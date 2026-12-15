import React, { useEffect, useRef, useState } from 'react';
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
import { derivePassengerMixFromBookings } from '../../domain/pricingEngine';
import { normalizeExcursionStatus } from '../../domain/dates';
import { useToast } from '../ui/Feedback';

interface ExcursionWizardModalProps {
  open: boolean;
  editingExcursionId?: string | null;
  prefilledDate?: string;
  initialStep?: 1 | 2;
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
  const [step, setStep] = useState<1 | 2>(initialStep);
  const [draft, setDraft] = useState<ExcursionDraftData>(() =>
    createEmptyExcursionDraft(prefilledDate)
  );
  const draftRef = useRef<ExcursionDraftData>(draft);
  const [bundle, setBundle] = useState<ExcursionDetailBundle | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const updateDraft = (
    updater:
      | ExcursionDraftData
      | ((prev: ExcursionDraftData) => ExcursionDraftData)
  ) => {
    setDraft((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      draftRef.current = next;
      return next;
    });
  };

  const loadBundle = async (excursionId: string) => {
    const data = await defaultExcursionService.getExcursionDetail(excursionId);
    if (data) {
      setBundle(data);
      updateDraft({ ...data.excursion });
    }
  };

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setStep(initialStep);
    if (editingExcursionId) {
      void loadBundle(editingExcursionId);
    } else {
      setBundle(null);
      updateDraft(createEmptyExcursionDraft(prefilledDate));
    }
  }, [open, editingExcursionId, prefilledDate, initialStep]);

  if (!open) return null;

  const persistExcursion = async (allowDraft: boolean, forceStatus?: ExcursionDraftData['status']) => {
    setSaving(true);
    setErrors({});
    const currentDraft = draftRef.current;
    const payload: ExcursionDraftData = {
      ...currentDraft,
      status: forceStatus ?? currentDraft.status,
    };

    const res = await defaultExcursionService.saveExcursion(payload, { allowDraft });
    setSaving(false);

    if (res.errors) {
      setErrors(res.errors);
      showToast('error', 'Verifique os campos obrigatórios', 'Corrija os campos destacados.');
      return null;
    }

    if (res.excursion) {
      updateDraft({ ...res.excursion });
      await loadBundle(res.excursion.id);
      onDataChanged();
      return res.excursion;
    }
    return null;
  };

  const handleSavePlanning = async () => {
    const currentDraft = draftRef.current;
    const lifecycle = normalizeExcursionStatus(currentDraft.status);
    const saved = await persistExcursion(
      true,
      lifecycle === 'planejamento' ? 'planejamento' : currentDraft.status
    );
    if (saved) {
      showToast(
        'success',
        lifecycle === 'planejamento' ? 'Planejamento salvo' : 'Alterações salvas',
        'Os dados da excursão foram armazenados com segurança.'
      );
      if (!editingExcursionId && step === 1) {
        onCompleted(saved.id);
      }
    }
  };

  const handleGoToStep = async (nextStep: 1 | 2) => {
    if (nextStep === step) return;
    if (step === 1 && nextStep === 2) {
      const saved = await persistExcursion(true);
      if (!saved) return;
    } else if (step === 2 && nextStep === 1) {
      await persistExcursion(true);
    }
    setStep(nextStep);
  };

  const handleFinishAndPublish = async () => {
    const currentDraft = draftRef.current;
    const lifecycle = normalizeExcursionStatus(currentDraft.status);
    const targetStatus =
      lifecycle === 'planejamento' ? 'vendas_abertas' : currentDraft.status;
    const saved = await persistExcursion(false, targetStatus);
    if (!saved) {
      setStep(1);
      return;
    }
    showToast(
      'success',
      editingExcursionId ? 'Excursão atualizada' : 'Excursão cadastrada',
      `${saved.name} pronta para gerenciamento operacional e financeiro.`
    );
    onCompleted(saved.id);
  };

  const stepsMeta = [
    { num: 1 as const, title: 'Dados da excursão e Caravanas' },
    { num: 2 as const, title: 'Calculadora de preços (opcional)' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="glass-modal w-full max-w-6xl h-[100dvh] sm:h-[92dvh] sm:rounded-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-white/10 flex items-center justify-between gap-3 bg-[#070d1d]/90 shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-base md:text-lg font-bold text-white truncate">
              {draft.id ? `Editar excursão: ${draft.name || 'Planejamento'}` : 'Nova excursão'}
            </h2>
            <p className="text-xs text-slate-400 hidden sm:block">
              Cadastre destino, datas, preço por passageiro, capacidade do veículo e vínculo com a plataforma Caravanas.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-11 min-h-11 sm:min-w-9 sm:min-h-9 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
            aria-label="Fechar painel"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Barra de Etapas */}
        <div className="px-4 sm:px-6 py-2.5 sm:py-3 bg-white/[0.03] border-b border-white/10 flex items-center gap-2 overflow-x-auto shrink-0">
          {stepsMeta.map((s, idx) => {
            const isActive = step === s.num;
            const isDone = step > s.num && Boolean(draft.id);
            return (
              <React.Fragment key={s.num}>
                {idx > 0 && <div className="h-px w-4 sm:w-6 bg-white/15 shrink-0" />}
                <button
                  type="button"
                  onClick={() => handleGoToStep(s.num)}
                  className={`flex items-center gap-2 px-3 sm:px-3.5 py-2 min-h-10 rounded-lg text-xs font-medium whitespace-nowrap transition-colors border shrink-0 ${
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

        {/* Conteúdo Rolável */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-[#060b19]/75">
          {step === 1 && (
            <ExcursionGeneralStep
              draft={draft}
              onChange={updateDraft}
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
              onConfigDraftSync={(pricingConfig) => {
                draftRef.current = { ...draftRef.current, pricingConfig };
                setDraft((prev) => ({ ...prev, pricingConfig }));
              }}
              onUpdatePricingConfig={async (pricingConfig) => {
                const payload = { ...draftRef.current, pricingConfig };
                draftRef.current = payload;
                const res = await defaultExcursionService.saveExcursion(payload, {
                  allowDraft: true,
                });
                if (res.excursion) {
                  setBundle((prev) =>
                    prev ? { ...prev, excursion: res.excursion! } : prev
                  );
                  onDataChanged();
                }
              }}
              onCostsChanged={async () => {
                await loadBundle(bundle.excursion.id);
                onDataChanged();
              }}
            />
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] border-t border-white/10 bg-[#070d1d]/90 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            {step > 1 && (
              <button
                type="button"
                onClick={() => handleGoToStep(1)}
                className="odyssey-btn-outline min-h-10 sm:min-h-9 px-3.5 text-xs"
              >
                <ChevronLeft className="w-4 h-4" />
                Voltar aos dados gerais
              </button>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={handleSavePlanning}
              className="inline-flex items-center gap-1.5 min-h-10 sm:min-h-9 px-3.5 text-xs font-medium text-sky-200 bg-sky-500/15 border border-sky-400/25 hover:bg-sky-500/25 rounded-lg transition-colors"
            >
              <Save className="w-3.5 h-3.5" />
              Salvar planejamento
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 ml-auto">
            {step === 1 && (
              <button
                type="button"
                disabled={saving}
                onClick={() => handleGoToStep(2)}
                className="odyssey-btn-outline min-h-10 sm:min-h-9 px-3.5 text-xs"
              >
                Simular custos
                <ChevronRight className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              disabled={saving}
              onClick={handleFinishAndPublish}
              className="inline-flex items-center gap-1.5 min-h-10 sm:min-h-9 px-4 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-500 border border-emerald-400/30 rounded-lg transition-colors"
            >
              <Check className="w-4 h-4" />
              {editingExcursionId ? 'Salvar alterações' : 'Salvar e abrir excursão'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
