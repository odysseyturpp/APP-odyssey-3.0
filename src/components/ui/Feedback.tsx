import React, { createContext, useCallback, useContext, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
  XCircle,
} from 'lucide-react';
import {
  AgencyClientPaymentStatus,
  AgencyFunnelStage,
  AgencyOperationStatus,
  AgencyProductType,
  AgencyQuoteStatus,
  DirectPassengerBlockStatus,
  DirectPaymentStatus,
  ExcursionComputedStatus,
  ExcursionLifecycleStatus,
  PaymentObligationStatus,
  ReservationStatus,
  SupplierExpenseStatus,
  SupplierStatus,
} from '../../types/domain';
import {
  AGENCY_FUNNEL_STAGE_MAP,
  AGENCY_QUOTE_STATUS_MAP,
  AGENCY_STATUS_MAP,
  getAdaptiveSaleStatusLabel,
} from '../../domain/agencyEngine';
import { SUPPLIER_STATUS_MAP } from '../../domain/supplierEngine';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

interface ToastItem {
  id: string;
  type: ToastType;
  title: string;
  message?: string;
}

interface ToastContextValue {
  showToast: (type: ToastType, title: string, message?: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast deve ser usado dentro de ToastProvider');
  }
  return ctx;
}

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback((type: ToastType, title: string, message?: string) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, title, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] left-4 right-4 sm:left-auto sm:right-4 z-50 flex flex-col gap-2 sm:max-w-sm sm:w-full pointer-events-none md:bottom-5"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className="pointer-events-auto glass-modal rounded-xl p-3.5 flex items-start gap-3 transition-all"
          >
            {toast.type === 'success' && (
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            )}
            {toast.type === 'error' && (
              <XCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
            )}
            {toast.type === 'warning' && (
              <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            )}
            {toast.type === 'info' && (
              <Info className="w-5 h-5 text-sky-400 shrink-0 mt-0.5" />
            )}
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-white">{toast.title}</p>
              {toast.message && (
                <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">{toast.message}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              className="text-slate-400 hover:text-white p-1 rounded-md hover:bg-white/10 transition-colors"
              aria-label="Fechar aviso"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'warning' | 'primary';
  reasonFieldLabel?: string;
  reasonRequired?: boolean;
  onConfirm: (reason?: string) => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  description,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Voltar',
  variant = 'danger',
  reasonFieldLabel,
  reasonRequired = false,
  onConfirm,
  onCancel,
}) => {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  if (!open) return null;

  const handleConfirm = () => {
    if (reasonFieldLabel && reasonRequired && !reason.trim()) {
      setError('Informe o motivo para prosseguir.');
      return;
    }
    const submitted = reason.trim();
    setReason('');
    setError('');
    onConfirm(submitted);
  };

  const handleClose = () => {
    setReason('');
    setError('');
    onCancel();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="glass-modal rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <div
            className={`p-2 rounded-lg shrink-0 border ${
              variant === 'danger'
                ? 'bg-red-500/15 text-red-400 border-red-400/25'
                : variant === 'warning'
                  ? 'bg-amber-500/15 text-amber-400 border-amber-400/25'
                  : 'bg-sky-500/15 text-sky-400 border-sky-400/25'
            }`}
          >
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="font-display text-base font-semibold text-white">{title}</h3>
            <p className="text-sm text-slate-300 mt-1.5 leading-relaxed">{description}</p>
          </div>
        </div>

        {reasonFieldLabel && (
          <div className="mt-4">
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              {reasonFieldLabel}
              {reasonRequired && <span className="text-red-400"> *</span>}
            </label>
            <textarea
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (error) setError('');
              }}
              rows={2}
              className="odyssey-textarea"
              placeholder="Descreva brevemente o motivo..."
            />
            {error && <p className="text-xs text-red-400 mt-1">{error}</p>}
          </div>
        )}

        <div className="mt-6 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2">
          <button
            type="button"
            onClick={handleClose}
            className="odyssey-btn-outline w-full sm:w-auto min-h-10 sm:min-h-9 px-4 text-xs"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className={
              variant === 'danger'
                ? 'odyssey-btn-danger w-full sm:w-auto min-h-10 sm:min-h-9 px-4 text-xs'
                : variant === 'warning'
                  ? 'inline-flex items-center justify-center w-full sm:w-auto rounded-[0.55rem] bg-amber-600 hover:bg-amber-500 border border-amber-400/30 text-white font-medium min-h-10 sm:min-h-9 px-4 py-2 text-xs text-center transition-colors'
                  : 'odyssey-btn-primary w-full sm:w-auto min-h-10 sm:min-h-9 px-4 text-xs'
            }
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

export const ExcursionStatusLabel: React.FC<{ status: ExcursionComputedStatus }> = ({
  status,
}) => {
  switch (status) {
    case 'proxima':
      return (
        <span className="status-badge status-scheduled">
          <span className="dot" />
          Próxima
        </span>
      );
    case 'em_andamento':
      return (
        <span className="status-badge status-confirmed">
          <span className="dot" />
          Em andamento
        </span>
      );
    case 'realizada':
      return (
        <span className="status-badge status-neutral">
          <span className="dot" />
          Realizada
        </span>
      );
    case 'cancelada':
      return (
        <span className="status-badge status-cancelled">
          <span className="dot" />
          Cancelada
        </span>
      );
    case 'rascunho':
    default:
      return (
        <span className="status-badge status-attention">
          <span className="dot" />
          Rascunho
        </span>
      );
  }
};

export const ReservationStatusLabel: React.FC<{ status: ReservationStatus }> = ({ status }) => {
  switch (status) {
    case 'confirmada':
      return (
        <span className="status-badge status-confirmed">
          <span className="dot" />
          Confirmada
        </span>
      );
    case 'pendente':
      return (
        <span className="status-badge status-attention">
          <span className="dot" />
          Pendente
        </span>
      );
    case 'lista_espera':
      return (
        <span className="status-badge status-scheduled">
          <span className="dot" />
          Lista de espera
        </span>
      );
    case 'cancelada':
    default:
      return (
        <span className="status-badge status-cancelled">
          <span className="dot" />
          Cancelada
        </span>
      );
  }
};

export const PaymentStatusLabel: React.FC<{ status: PaymentObligationStatus }> = ({ status }) => {
  switch (status) {
    case 'pago_integralmente':
      return (
        <span className="status-badge status-confirmed">
          <span className="dot" />
          Pago integralmente
        </span>
      );
    case 'parcialmente_pago':
      return (
        <span className="status-badge status-scheduled">
          <span className="dot" />
          Parcialmente pago
        </span>
      );
    case 'devolucao_pendente':
      return (
        <span className="status-badge status-cancelled">
          <span className="dot" />
          Devolução pendente
        </span>
      );
    case 'cancelado':
      return (
        <span className="status-badge status-neutral">
          <span className="dot" />
          Cancelado
        </span>
      );
    case 'pendente':
    default:
      return (
        <span className="status-badge status-attention">
          <span className="dot" />
          Pendente
        </span>
      );
  }
};

export const ExcursionLifecycleBadge: React.FC<{ status: ExcursionLifecycleStatus }> = ({
  status,
}) => {
  switch (status) {
    case 'vendas_abertas':
      return (
        <span className="status-badge status-scheduled">
          <span className="dot" />
          Vendas abertas
        </span>
      );
    case 'confirmada':
      return (
        <span className="status-badge status-confirmed">
          <span className="dot" />
          Confirmada
        </span>
      );
    case 'em_andamento':
      return (
        <span className="status-badge status-confirmed">
          <span className="dot" />
          Em andamento
        </span>
      );
    case 'realizada':
      return (
        <span className="status-badge status-neutral">
          <span className="dot" />
          Realizada
        </span>
      );
    case 'cancelada':
      return (
        <span className="status-badge status-cancelled">
          <span className="dot" />
          Cancelada
        </span>
      );
    case 'planejamento':
    default:
      return (
        <span className="status-badge status-attention">
          <span className="dot" />
          Planejamento
        </span>
      );
  }
};

export const DirectBlockStatusLabel: React.FC<{ status: DirectPassengerBlockStatus }> = ({
  status,
}) => {
  switch (status) {
    case 'ativo':
      return (
        <span className="status-badge status-confirmed">
          <span className="dot" />
          Bloqueio ativo
        </span>
      );
    case 'liberado':
      return (
        <span className="status-badge status-attention">
          <span className="dot" />
          Bloqueio liberado
        </span>
      );
    case 'cancelado':
    default:
      return (
        <span className="status-badge status-cancelled">
          <span className="dot" />
          Cancelado
        </span>
      );
  }
};

export const DirectPaymentStatusLabel: React.FC<{ status: DirectPaymentStatus }> = ({
  status,
}) => {
  switch (status) {
    case 'pagamento_completo':
      return (
        <span className="status-badge status-confirmed">
          <span className="dot" />
          Pagamento completo
        </span>
      );
    case 'pagamento_parcial':
      return (
        <span className="status-badge status-scheduled">
          <span className="dot" />
          Pagamento parcial
        </span>
      );
    case 'devolucao_pendente':
      return (
        <span className="status-badge status-cancelled">
          <span className="dot" />
          Devolução pendente
        </span>
      );
    case 'bloqueio_liberado':
      return (
        <span className="status-badge status-neutral">
          <span className="dot" />
          Bloqueio liberado
        </span>
      );
    case 'cancelado':
      return (
        <span className="status-badge status-neutral">
          <span className="dot" />
          Cancelado
        </span>
      );
    case 'nao_pagou':
    default:
      return (
        <span className="status-badge status-attention">
          <span className="dot" />
          Não pagou
        </span>
      );
  }
};

export const SupplierExpenseStatusLabel: React.FC<{ status: SupplierExpenseStatus }> = ({
  status,
}) => {
  switch (status) {
    case 'pago':
      return (
        <span className="status-badge status-confirmed">
          <span className="dot" />
          Pago
        </span>
      );
    case 'vencido':
      return (
        <span className="status-badge status-cancelled">
          <span className="dot" />
          Vencido
        </span>
      );
    case 'parcialmente_pago':
      return (
        <span className="status-badge status-scheduled">
          <span className="dot" />
          Parcialmente pago
        </span>
      );
    case 'cancelado':
      return (
        <span className="status-badge status-neutral">
          <span className="dot" />
          Cancelado
        </span>
      );
    case 'pendente':
    default:
      return (
        <span className="status-badge status-attention">
          <span className="dot" />
          Pendente
        </span>
      );
  }
};

export const AgencyOperationStatusLabel: React.FC<{
  status: AgencyOperationStatus;
  productType?: AgencyProductType;
}> = ({ status, productType }) => {
  const meta = AGENCY_STATUS_MAP[status];
  const toneClass =
    meta?.tone === 'confirmed'
      ? 'status-confirmed'
      : meta?.tone === 'scheduled'
        ? 'status-scheduled'
        : meta?.tone === 'attention'
          ? 'status-attention'
          : meta?.tone === 'cancelled'
            ? 'status-cancelled'
            : 'status-neutral';
  const label = productType
    ? getAdaptiveSaleStatusLabel(status, productType)
    : meta?.label ?? status;
  return (
    <span className={`status-badge ${toneClass}`}>
      <span className="dot" />
      {label}
    </span>
  );
};

export const AgencyFunnelStageLabel: React.FC<{
  stage: AgencyFunnelStage;
}> = ({ stage }) => {
  const meta = AGENCY_FUNNEL_STAGE_MAP[stage];
  const toneClass =
    meta.tone === 'confirmed'
      ? 'status-confirmed'
      : meta.tone === 'scheduled'
        ? 'status-scheduled'
        : meta.tone === 'attention'
          ? 'status-attention'
          : meta.tone === 'cancelled'
            ? 'status-cancelled'
            : 'status-neutral';
  return (
    <span className={`status-badge ${toneClass}`}>
      <span className="dot" />
      {meta.label}
    </span>
  );
};

export const AgencyQuoteStatusLabel: React.FC<{
  status: AgencyQuoteStatus;
}> = ({ status }) => {
  const meta = AGENCY_QUOTE_STATUS_MAP[status];
  const toneClass =
    meta.tone === 'confirmed'
      ? 'status-confirmed'
      : meta.tone === 'scheduled'
        ? 'status-scheduled'
        : meta.tone === 'attention'
          ? 'status-attention'
          : meta.tone === 'cancelled'
            ? 'status-cancelled'
            : 'status-neutral';
  return (
    <span className={`status-badge ${toneClass}`}>
      <span className="dot" />
      {meta.label}
    </span>
  );
};

export const AgencyClientPaymentStatusLabel: React.FC<{
  status: AgencyClientPaymentStatus;
}> = ({ status }) => {
  switch (status) {
    case 'pago_integralmente':
      return (
        <span className="status-badge status-confirmed">
          <span className="dot" />
          Pago integralmente
        </span>
      );
    case 'parcialmente_pago':
      return (
        <span className="status-badge status-scheduled">
          <span className="dot" />
          Pago parcial
        </span>
      );
    case 'devolucao_pendente':
      return (
        <span className="status-badge status-cancelled">
          <span className="dot" />
          Devolução pendente
        </span>
      );
    case 'cancelado':
      return (
        <span className="status-badge status-neutral">
          <span className="dot" />
          Cancelado
        </span>
      );
    case 'cotacao':
      return (
        <span className="status-badge status-neutral">
          <span className="dot" />
          Em cotação
        </span>
      );
    case 'nao_pagou':
    default:
      return (
        <span className="status-badge status-attention">
          <span className="dot" />
          Pendente
        </span>
      );
  }
};

export const SupplierStatusLabel: React.FC<{
  status: SupplierStatus;
}> = ({ status }) => {
  const meta = SUPPLIER_STATUS_MAP[status];
  const toneClass =
    meta?.tone === 'confirmed'
      ? 'status-confirmed'
      : meta?.tone === 'attention'
        ? 'status-attention'
        : meta?.tone === 'cancelled'
          ? 'status-cancelled'
          : 'status-neutral';
  return (
    <span className={`status-badge ${toneClass}`}>
      <span className="dot" />
      {meta?.label ?? status}
    </span>
  );
};


