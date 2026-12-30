import { cn } from "@/components/ui/cn";

/**
 * Знак TeamSpace: сообщение с отметкой «Готово» внутри. Острый угол снизу слева, как у реплики в чате.
 * Монохромный: цвет задаётся через currentColor, отметка вырезана насквозь.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={cn("size-8 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
    >
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="M12 1h8a11 11 0 0 1 11 11v8a11 11 0 0 1-11 11H1V12A11 11 0 0 1 12 1Zm12.9 10.6-3-2.8-7.6 8.4-4-3.9-2.9 2.9 7.1 6.9Z"
      />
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
