import { ChevronDown } from "lucide-react";
import { forwardRef, useId, type SelectHTMLAttributes } from "react";
import { cn } from "./cn";

export type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  /** Подпись остаётся для программ чтения с экрана, но не видна. */
  hideLabel?: boolean;
  error?: string;
};

/** Нативный список: на телефоне открывает системный выбор, с клавиатуры работает без доработок. */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, hideLabel, error, id, className, children, ...rest },
  ref,
) {
  const generatedId = useId();
  const selectId = id ?? generatedId;
  const messageId = `${selectId}-message`;
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <label
        htmlFor={selectId}
        className={hideLabel ? "sr-only" : "text-[13px] leading-[18px] font-medium"}
      >
        {label}
      </label>
      <div className="relative">
        <select
          ref={ref}
          id={selectId}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? messageId : undefined}
          className={cn(
            "bg-surface text-text h-10 w-full appearance-none truncate rounded-[var(--radius-control)] border pr-9 pl-3 text-sm",
            "transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60 in-data-hydrating:opacity-100! pointer-coarse:h-11",
            error ? "border-danger" : "border-border hover:border-muted",
          )}
          {...rest}
        >
          {children}
        </select>
        <ChevronDown
          className="text-muted pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2"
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
