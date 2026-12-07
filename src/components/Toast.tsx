import React from 'react';

export type ToastType = 'success' | 'info' | 'warning' | 'error';

export interface ToastItem {
  id: string;
  type: ToastType;
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  durationMs?: number;
}

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
  compactTop?: boolean;
}

export const ToastContainer: React.FC<ToastContainerProps> = ({
  toasts,
  onDismiss,
  compactTop = false,
}) => {
  if (toasts.length === 0) return null;

  if (compactTop) {
    const activeToast = toasts[0];
    const isError = activeToast.type === 'error';
    const isWarn = activeToast.type === 'warning';
    const iconColor = isError
      ? 'text-rose-300'
      : isWarn
        ? 'text-amber-300'
        : 'text-[#fde047]';
    const iconName = isError ? 'cancel' : isWarn ? 'warning' : 'check_circle';

    return (
      <div className="fixed top-2.5 left-1/2 -translate-x-1/2 z-[100] w-[calc(100%-192px)] max-w-[228px] pointer-events-none">
        <div
          key={activeToast.id}
          className="pointer-events-auto rounded-xl px-2.5 py-1.5 bg-[#240408]/92 backdrop-blur-md border border-[#d4af37]/80 shadow-[0_8px_22px_rgba(0,0,0,0.65)] flex items-center gap-2 animate-[fadeInDown_0.22s_ease-out]"
        >
          <span
            className={`material-symbols-outlined text-[16px] shrink-0 ${iconColor}`}
            style={{ fontVariationSettings: "'FILL' 1" }}
          >
            {iconName}
          </span>
          <div className="flex flex-col flex-1 min-w-0">
            <span className="font-sora text-[11px] font-bold text-[#fef3c7] leading-tight truncate">
              {activeToast.title}
            </span>
            <span className="font-space text-[10px] text-[#fde68a]/90 leading-tight truncate tabular-nums">
              {activeToast.message}
            </span>
          </div>
          <button
            onClick={() => onDismiss(activeToast.id)}
            className="text-[#fde68a]/70 hover:text-white p-0.5 rounded-md cursor-pointer shrink-0"
            title="Fechar"
          >
            <span className="material-symbols-outlined text-[14px]">close</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed top-18 inset-x-4 z-[100] max-w-sm mx-auto flex flex-col gap-2 pointer-events-none">
      {toasts.map((toast) => {
        let borderClass = 'border-primary-container/40 bg-surface-container/95';
        let glowClass = 'shadow-[0_12px_28px_rgba(225,29,72,0.3)]';
        let iconColor = 'text-primary-container';
        let iconName = 'check_circle';

        if (toast.type === 'error') {
          borderClass = 'border-error/40 bg-error-container/90 text-on-error-container';
          glowClass = 'shadow-[0_12px_28px_rgba(255,77,79,0.35)]';
          iconColor = 'text-error';
          iconName = 'cancel';
        } else if (toast.type === 'warning') {
          borderClass = 'border-tertiary-fixed-dim/40 bg-surface-container/95';
          glowClass = 'shadow-[0_12px_28px_rgba(245,158,11,0.3)]';
          iconColor = 'text-tertiary-fixed-dim';
          iconName = 'warning';
        } else if (toast.type === 'info') {
          borderClass = 'border-primary/30 bg-surface-container/95';
          glowClass = 'shadow-[0_12px_28px_rgba(245,158,11,0.25)]';
          iconColor = 'text-primary';
          iconName = 'bolt';
        }

        return (
          <div
            key={toast.id}
            className={`pointer-events-auto rounded-2xl p-3 backdrop-blur-xl border flex items-start gap-3 transition-all duration-300 animate-[fadeInDown_0.25s_ease-out] ${borderClass} ${glowClass}`}
          >
            <div className={`mt-0.5 shrink-0 ${iconColor}`}>
              <span
                className="material-symbols-outlined text-[20px]"
                style={{ fontVariationSettings: "'FILL' 1" }}
              >
                {iconName}
              </span>
            </div>

            <div className="flex flex-col flex-1 min-w-0">
              <span className="font-sora text-[13px] font-bold text-on-surface leading-tight">
                {toast.title}
              </span>
              <p className="font-space text-[11px] text-on-surface-variant leading-tight mt-0.5">
                {toast.message}
              </p>
              {toast.actionLabel && toast.onAction && (
                <button
                  onClick={() => {
                    toast.onAction?.();
                    onDismiss(toast.id);
                  }}
                  className="mt-2 self-start px-3 py-1 rounded-full bg-primary-container text-on-primary font-space text-[10px] font-bold uppercase tracking-wider shadow-[0_0_10px_rgba(225,29,72,0.4)] active:scale-95 transition-transform"
                >
                  {toast.actionLabel}
                </button>
              )}
            </div>

            <button
              onClick={() => onDismiss(toast.id)}
              className="text-on-surface-variant hover:text-on-surface p-0.5 rounded-full hover:bg-surface-container-high transition-colors cursor-pointer shrink-0"
              title="Fechar notificação"
            >
              <span className="material-symbols-outlined text-[16px]">close</span>
            </button>
          </div>
        );
      })}
    </div>
  );
};
