import { ChevronDown } from "@/components/ui/icons";
import { forwardRef, useId, type ReactNode, type SelectHTMLAttributes } from "react";
import { cn } from "./cn";

export type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  /** Подпись остаётся для программ чтения с экрана, но не видна. */
  hideLabel?: boolean;
  /** Строка свойства: подпись слева, рамка появляется при наведении. */
  inline?: boolean;
  leading?: ReactNode;
  /** Цвет самого поля, когда значение — отметка (статус задачи). */
  mark?: string;
  error?: string;
};

/** Сетка строки свойств: подписи выровнены в один столбец. */
export const PROPERTY_ROW = "grid grid-cols-[88px_minmax(0,1fr)] items-center gap-2";

/** Нативный список: на телефоне открывает системный выбор, с клавиатуры работает без доработок. */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, hideLabel, inline, leading, mark, error, id, className, children, ...rest },
  ref,
) {
  const generatedId = useId();
  const selectId = id ?? generatedId;
  const messageId = `${selectId}-message`;
  return (
    <div className={cn(inline ? PROPERTY_ROW : "flex min-w-0 flex-col gap-1.5", className)}>
      <label
        htmlFor={selectId}
        className={
          hideLabel
            ? "sr-only"
            : inline
              ? "text-muted text-[13px]"
              : "text-[13px] leading-[18px] font-medium"
        }
      >
        {label}
      </label>
      <div className={cn("relative min-w-0", mark && "rounded-full", mark)}>
        {leading ? (
          <span className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2">
            {leading}
          </span>
        ) : null}
        <select
          ref={ref}
          id={selectId}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? messageId : undefined}
          className={cn(
            "w-full appearance-none truncate border text-sm",
            mark
              ? "[&>option]:bg-surface [&>option]:text-text h-9 rounded-full bg-transparent pr-8 font-semibold text-inherit"
              : inline
                ? "text-text enabled:hover:bg-surface-muted h-9 rounded-lg bg-transparent pr-7"
                : "text-text bg-card [&>option]:bg-surface h-10 rounded-[var(--radius-control)] pr-9",
            leading ? "pl-9" : inline ? "pl-2" : "pl-3",
            "transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60 in-data-hydrating:opacity-100! pointer-coarse:h-11",
            error
              ? "border-danger"
              : inline || mark
                ? "border-transparent"
                : "border-border hover:border-border-strong",
          )}
          {...rest}
        >
          {children}
        </select>
        <ChevronDown
          className={cn(
            "pointer-events-none absolute top-1/2 size-4 -translate-y-1/2",
            mark ? "" : "text-muted",
            inline ? "right-2 opacity-60" : "right-3",
          )}
          aria-hidden="true"
        />
      </div>
      {error ? (
        <p id={messageId} className="text-danger text-xs leading-[18px]">
          {error}
        </p>
      ) : null}
    </div>
  );
});
