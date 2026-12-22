import { cn } from "@/components/ui/cn";

const TONES = [
  "bg-primary-soft text-primary",
  "bg-success-soft text-success",
  "bg-warning-soft text-warning",
  "bg-danger-soft text-danger",
] as const;

/** Инициалы автора. Имя написано рядом, поэтому для чтения с экрана аватар скрыт. */
export function PersonAvatar({ name, className }: { name: string; className?: string }) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
  const hash = [...name].reduce((sum, char) => sum + (char.codePointAt(0) ?? 0), 0);
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-9 shrink-0 place-items-center rounded-full text-xs font-semibold select-none",
        TONES[hash % TONES.length],
        className,
      )}
    >
      {initials}
    </span>
  );
}
