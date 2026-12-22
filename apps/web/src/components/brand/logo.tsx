import { cn } from "@/components/ui/cn";

/**
 * Знак TeamSpace: две рамки со скруглениями, пересекающиеся в общей точке.
 * Монохромный: цвет задаётся через currentColor.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={cn("size-8 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
    >
      <rect x="2" y="2" width="16" height="16" rx="5" fill="currentColor" />
      <rect
        x="14"
        y="14"
        width="16"
        height="16"
        rx="5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
      />
      <circle cx="16" cy="16" r="2.4" className="fill-surface" />
    </svg>
  );
}

export function Logo({
  className,
  showWordmark = true,
}: {
  className?: string;
  showWordmark?: boolean;
}) {
  return (
    <span className={cn("text-text inline-flex items-center gap-2.5", className)}>
      <LogoMark className="text-primary" />
      {showWordmark ? (
        <span className="text-[17px] leading-6 font-semibold tracking-[-0.02em]">TeamSpace</span>
      ) : null}
    </span>
  );
}
