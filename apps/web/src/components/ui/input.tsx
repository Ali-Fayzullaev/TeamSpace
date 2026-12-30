import { forwardRef, type InputHTMLAttributes, type ReactNode, useId } from "react";
import { cn } from "./cn";

export type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hint?: string;
  error?: string;
  leading?: ReactNode;
};

/** Поле с видимой подписью. Ошибка связана через aria-describedby и aria-invalid. */
export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, hint, error, leading, id, className, ...rest },
  ref,
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const messageId = `${inputId}-message`;
  const message = error ?? hint;

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={inputId} className="text-text text-[13px] leading-[18px] font-medium">
        {label}
      </label>
      <div
        className={cn(
          "bg-card flex h-10 items-center gap-2 rounded-[var(--radius-control)] border px-3 pointer-coarse:h-11",
          "field-focus transition-colors duration-150",
          error ? "border-danger" : "border-border",
        )}
      >
        {leading ? <span className="text-muted">{leading}</span> : null}
        <input
          ref={ref}
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={message ? messageId : undefined}
          className={cn(
            "text-text placeholder:text-muted/70 h-full min-w-0 flex-1 bg-transparent text-sm outline-none",
            "disabled:cursor-not-allowed",
            className,
          )}
          {...rest}
        />
      </div>
      {message ? (
        <p
          id={messageId}
          className={cn("text-xs leading-[18px]", error ? "text-danger" : "text-muted")}
        >
          {message}
        </p>
      ) : null}
    </div>
  );
});
