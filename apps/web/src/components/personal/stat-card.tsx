import Link from "next/link";
import type { AppIcon } from "@/components/ui/icons";
import { cn } from "@/components/ui/cn";

/** Больше штрихов в карточку не помещается: дальше они показывают долю, а не каждую задачу. */
const TICKS = 20;

/** Число с подписью. Штрихи — это открытые задачи человека, тёмные из них входят в число. */
export function StatCard({
  href,
  icon: Icon,
  label,
  value,
  note,
  part,
  total,
  alert = false,
}: {
  href: string;
  icon: AppIcon;
  label: string;
  value: number;
  note: string;
  /** Сколько из total закрашено. */
  part: number;
  total: number;
  alert?: boolean;
}) {
  const ticks = Math.min(total, TICKS);
  const filled = total > 0 ? Math.ceil((part / total) * ticks) : 0;
  return (
    <Link
      href={href}
      className="glass hover:bg-card flex flex-col gap-2.5 rounded-[22px] px-4 pt-3.5 pb-3 transition-colors duration-150"
    >
      <span className="flex items-center gap-2.5 text-[13px] leading-[18px] font-medium">
        <span className="bg-surface-muted grid size-7 shrink-0 place-items-center rounded-[9px] max-sm:hidden">
          <Icon className="size-4" aria-hidden="true" />
        </span>
        {label}
      </span>
      <span className="flex items-end justify-between gap-3">
        <span>
          <span
            className={cn(
              "tabular block text-[30px] leading-8 font-semibold tracking-[-0.03em]",
              alert && value > 0 && "text-danger",
            )}
          >
            {value}
          </span>
          <span className="text-muted block text-xs leading-4">{note}</span>
        </span>
        <span aria-hidden="true" className="flex h-8 items-end gap-[3px] max-sm:hidden">
          {Array.from({ length: ticks }, (_, index) => (
            <span
              key={index}
              className={cn(
                "w-[2px] rounded-full",
                index < filled
                  ? alert
                    ? "bg-danger h-full"
                    : "bg-primary h-full"
                  : "bg-border-strong h-3/5",
              )}
            />
          ))}
        </span>
      </span>
    </Link>
  );
}
