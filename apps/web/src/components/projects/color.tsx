import type { ProjectColor } from "@teamspace/contracts";
import { cn } from "@/components/ui/cn";

const DOT: Record<ProjectColor, string> = {
  blue: "bg-blue-500",
  green: "bg-emerald-500",
  amber: "bg-amber-500",
  rose: "bg-rose-500",
  violet: "bg-violet-500",
  slate: "bg-slate-500",
};

export function ColorDot({ color, className }: { color: ProjectColor; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("size-2.5 shrink-0 rounded-full", DOT[color], className)}
    />
  );
}

/** Метка: цвет только дополняет название, поэтому контраст текста не зависит от палитры. */
export function LabelChip({ name, color }: { name: string; color: ProjectColor }) {
  return (
    <span className="border-border text-text inline-flex max-w-[140px] items-center gap-1.5 rounded-md border px-1.5 py-0.5 text-xs leading-[18px]">
      <ColorDot color={color} className="size-2" />
      <span className="truncate">{name}</span>
    </span>
  );
}

export function ProjectProgress({ done, total }: { done: number; total: number }) {
  if (total === 0) return <p className="text-muted text-xs leading-[18px]">Пока нет задач</p>;
  const percent = Math.round((done / total) * 100);
  return (
    <div className="flex items-center gap-3">
      <div
        role="progressbar"
        aria-label="Готово задач"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className="bg-surface-muted h-1.5 min-w-16 flex-1 overflow-hidden rounded-full"
      >
        <div className="bg-success h-full rounded-full" style={{ width: `${percent}%` }} />
      </div>
      <span className="text-muted tabular shrink-0 text-xs leading-[18px]">
        {done} из {total}
      </span>
    </div>
  );
}
