import Link from "next/link";
import type { AppIcon } from "@/components/ui/icons";
import { cn } from "@/components/ui/cn";

/** Число с подписью. Шкала показывает, какая это часть моих открытых задач. */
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
  return (
    <Link
      href={href}
      className="glass hover:bg-card flex min-w-0 flex-col gap-2.5 rounded-[22px] px-4 pt-3.5 pb-4 transition-colors duration-150"
    >
      <span className="flex items-center gap-2.5 text-[13px] leading-[18px] font-medium">
        <span className="bg-surface-muted grid size-7 shrink-0 place-items-center rounded-[9px] max-sm:hidden">
          <Icon className="size-4" aria-hidden="true" />
        </span>
        {label}
      </span>
      <span className="flex flex-wrap items-baseline gap-x-2">
        <span
          className={cn(
            "tabular text-[30px] leading-8 font-semibold tracking-[-0.03em]",
            alert && value > 0 && "text-danger",
          )}
        >
          {value}
        </span>
        <span className="text-muted text-[13px] leading-[18px]">{note}</span>
      </span>
      {total > 0 ? (
        <span
          aria-hidden="true"
          className="bg-surface-muted mt-auto block h-2 overflow-hidden rounded-full"
        >
          <span
            className={cn("block h-full rounded-full", alert ? "bg-danger" : "bg-primary")}
            style={{ width: `${(part / total) * 100}%` }}
          />
        </span>
      ) : null}
    </Link>
  );
}
