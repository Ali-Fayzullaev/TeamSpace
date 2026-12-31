"use client";

import { describeAppError, normalizeDbError } from "@teamspace/contracts";
import { CheckCircle2, AlertTriangle, Info, X } from "@/components/ui/icons";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Button } from "./button";
import { cn } from "./cn";

export type ToastTone = "success" | "error" | "info";

type Toast = {
  id: number;
  tone: ToastTone;
  title: string;
  description?: string;
  action?: { label: string; onClick: () => void };
};

export type ToastInput = Omit<Toast, "id">;

type ToastContextValue = {
  notify: (toast: ToastInput) => void;
};

/**
 * Ошибка команды. Кнопка «Повторить» появляется, только если сбой временный, то есть повтор может
 * помочь, а вызывающий код передал безопасный повтор: второе выполнение ничего не удвоит.
 */
export function failure(
  title: string,
  error: Parameters<typeof normalizeDbError>[0],
  retry?: () => void,
): ToastInput {
  const appError = normalizeDbError(error);
  return {
    tone: "error",
    title,
    description: describeAppError(appError),
    action:
      retry && appError.code === "TEMPORARY_FAILURE"
        ? { label: "Повторить", onClick: retry }
        : undefined,
  };
}

const ToastContext = createContext<ToastContextValue | null>(null);

const AUTO_DISMISS_MS = 5000;
/** С кнопкой времени нужно больше: до неё ещё надо дойти. */
const ACTION_DISMISS_MS = 10_000;

const toneIcon = {
  success: <CheckCircle2 className="text-success size-5" aria-hidden="true" />,
  error: <AlertTriangle className="text-danger size-5" aria-hidden="true" />,
  info: <Info className="text-review size-5" aria-hidden="true" />,
};

/** Уведомления о результате действия. Объявляются вспомогательным технологиям через live-регион. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const notify = useCallback(
    (toast: ToastInput) => {
      const id = nextId.current++;
      // Повторная ошибка заменяет прежнюю, а не копится рядом.
      setToasts((current) => [
        ...current.filter((item) => item.title !== toast.title).slice(-2),
        { ...toast, id },
      ]);
      // Ошибка ждёт человека: он мог отвлечься и не узнать, что действие не сохранилось.
      if (toast.tone === "error") return;
      window.setTimeout(() => dismiss(id), toast.action ? ACTION_DISMISS_MS : AUTO_DISMISS_MS);
    },
    [dismiss],
  );

  const value = useMemo(() => ({ notify }), [notify]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex flex-col items-center gap-2 px-3 sm:bottom-6 sm:items-end sm:px-6 sm:[html:has([data-composer])_&]:bottom-24"
        role="region"
        aria-label="Уведомления"
      >
        <div aria-live="polite" className="flex w-full flex-col items-center gap-2 sm:items-end">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              role="status"
              className={cn(
                "frost border-glass-line shadow-menu animate-slide-up pointer-events-auto flex w-full max-w-[380px] items-start gap-3 rounded-[var(--radius-card)] border p-4",
              )}
            >
              {toneIcon[toast.tone]}
              <div className="min-w-0 flex-1">
                <p className="text-text text-sm font-medium">{toast.title}</p>
                {toast.description ? (
                  <p className="text-muted mt-0.5 text-sm">{toast.description}</p>
                ) : null}
                {toast.action ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    className="mt-2.5"
                    onClick={() => {
                      dismiss(toast.id);
                      toast.action?.onClick();
                    }}
                  >
                    {toast.action.label}
                  </Button>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => dismiss(toast.id)}
                aria-label="Скрыть уведомление"
                className="text-muted hover:bg-surface-muted hover:text-text -mt-1 -mr-1 grid size-8 shrink-0 place-items-center rounded-full pointer-coarse:-m-2.5 pointer-coarse:size-11"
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
