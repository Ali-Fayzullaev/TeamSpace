import { forwardRef, type ButtonHTMLAttributes } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "./cn";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "quiet" | "danger";
export type ButtonSize = "sm" | "md" | "icon";

const variantClass: Record<ButtonVariant, string> = {
  primary:
    "bg-action text-white hover:bg-action-hover shadow-[0_2px_0_var(--color-action-low)] active:shadow-[0_1px_0_var(--color-action-low)]",
  secondary: "bg-surface text-text border border-border hover:bg-surface-muted",
  ghost: "text-text hover:bg-surface-muted",
  // Вспомогательное действие рядом с содержимым: не спорит с ним, пока не наведут курсор.
  quiet: "text-muted hover:bg-surface-muted hover:text-text",
  danger: "bg-danger text-on-primary hover:opacity-90",
};

const sizeClass: Record<ButtonSize, string> = {
  sm: "h-8 pointer-coarse:h-11 px-3 text-[13px] gap-1.5 rounded-lg",
  md: "h-10 pointer-coarse:h-11 px-4 text-sm gap-2 rounded-[var(--radius-control)]",
  icon: "size-10 pointer-coarse:size-11 rounded-[var(--radius-control)] justify-center",
};

const BASE =
  "inline-flex items-center justify-center font-medium whitespace-nowrap select-none transition-colors duration-150 ease-[var(--ease-standard)] active:translate-y-px touch-manipulation";

/** Вид кнопки для ссылки: переход остаётся ссылкой, а не кнопкой со скриптом. */
export const buttonClass = (variant: ButtonVariant = "primary", size: ButtonSize = "md") =>
  cn(BASE, variantClass[variant], sizeClass[size]);

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = "primary",
    size = "md",
    loading = false,
    disabled,
    className,
    children,
    type = "button",
    ...rest
  },
  ref,
) {
  const isDisabled = disabled || loading;
  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={cn(
        buttonClass(variant, size),
        "disabled:pointer-events-none disabled:opacity-50",
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
      {children}
    </button>
  );
});
