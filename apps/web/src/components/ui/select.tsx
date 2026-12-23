import { ChevronDown } from "lucide-react";
import { forwardRef, useId, type ReactNode, type SelectHTMLAttributes } from "react";
import { cn } from "./cn";

export type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  /** Подпись остаётся для программ чтения с экрана, но не видна. */
  hideLabel?: boolean;
  /** Строка свойства: подпись слева, рамка появляется при наведении. */
  inline?: boolean;
  leading?: ReactNode;
  error?: string;
};

/** Сетка строки свойств: подписи выровнены в один столбец. */
export const PROPERTY_ROW = "grid grid-cols-[88px_minmax(0,1fr)] items-center gap-2";

/** Нативный список: на телефоне открывает системный выбор, с клавиатуры работает без доработок. */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, hideLabel, inline, leading, error, id, className, children, ...rest },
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
      <div className="relative min-w-0">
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
            "text-text w-full appearance-none truncate border text-sm",
            inline
              ? "enabled:hover:bg-surface-muted h-9 rounded-lg bg-transparent pr-7"
              : "bg-surface h-10 rounded-[var(--radius-control)] pr-9",
            leading ? "pl-9" : inline ? "pl-2" : "pl-3",
            "transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60 in-data-hydrating:opacity-100! pointer-coarse:h-11",
            error
              ? "border-danger"
              : inline
                ? "border-transparent"
                : "border-border hover:border-border-strong",
          )}
          {...rest}
        >
          {children}
        </select>
        <ChevronDown
          className={cn(
            "text-muted pointer-events-none absolute top-1/2 size-4 -translate-y-1/2",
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
