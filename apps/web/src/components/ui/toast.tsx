"use client";

import { CheckCircle2, AlertTriangle, Info, X } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { cn } from "./cn";

export type ToastTone = "success" | "error" | "info";

type Toast = { id: number; tone: ToastTone; title: string; description?: string };

type ToastContextValue = {
  notify: (toast: Omit<Toast, "id">) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

const AUTO_DISMISS_MS = 5000;

const toneIcon = {
  success: <CheckCircle2 className="text-success size-5" aria-hidden="true" />,
  error: <AlertTriangle className="text-danger size-5" aria-hidden="true" />,
  info: <Info className="text-primary size-5" aria-hidden="true" />,
};

/** Уведомления о результате действия. Объявляются вспомогательным технологиям через live-регион. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const notify = useCallback(
    (toast: Omit<Toast, "id">) => {
      const id = nextId.current++;
      setToasts((current) => [...current.slice(-2), { ...toast, id }]);
      window.setTimeout(() => dismiss(id), AUTO_DISMISS_MS);
    },
    [dismiss],
  );

  const value = useMemo(() => ({ notify }), [notify]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex flex-col items-center gap-2 px-3 sm:top-4 sm:bottom-auto sm:items-end sm:px-6"
        role="region"
        aria-label="Уведомления"
      >
        <div aria-live="polite" className="flex w-full flex-col items-center gap-2 sm:items-end">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              role="status"
              className={cn(
                "border-border bg-surface shadow-menu animate-slide-up pointer-events-auto flex w-full max-w-[380px] items-start gap-3 rounded-[var(--radius-card)] border p-4",
              )}
            >
              {toneIcon[toast.tone]}
              <div className="min-w-0 flex-1">
                <p className="text-text text-sm font-medium">{toast.title}</p>
                {toast.description ? (
                  <p className="text-muted mt-0.5 text-sm">{toast.description}</p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => dismiss(toast.id)}
                aria-label="Скрыть уведомление"
                className="text-muted hover:bg-surface-muted hover:text-text -mt-1 -mr-1 grid size-8 place-items-center rounded-md"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast должен использоваться внутри ToastProvider");
  return context;
}
