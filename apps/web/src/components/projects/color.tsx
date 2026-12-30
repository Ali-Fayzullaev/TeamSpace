import type { ProjectColor } from "@teamspace/contracts";
import { Initials } from "@/components/chat/person-avatar";
import { cn } from "@/components/ui/cn";

const DOT: Record<ProjectColor, string> = {
  blue: "bg-blue-500",
  green: "bg-emerald-500",
  amber: "bg-amber-500",
  rose: "bg-rose-500",
  violet: "bg-violet-500",
  slate: "bg-slate-500",
};

const TILE: Record<ProjectColor, string> = {
  blue: "bg-[#9dccf0] text-ink",
  green: "bg-[#a9d6af] text-ink",
  amber: "bg-[#f4b62e] text-ink",
  rose: "bg-[#f9a48d] text-ink",
  violet: "bg-[#cfb6ea] text-ink",
  slate: "bg-[#c6d2e2] text-ink",
};

/** Знак проекта: первая буква ключа на его цвете. */
export function ProjectTile({
  projectKey,
  color,
  className,
}: {
  projectKey: string;
  color: ProjectColor;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid shrink-0 place-items-center rounded-md font-semibold select-none",
        TILE[color],
        className ?? "size-5 text-[11px]",
      )}
    >
      <Initials text={projectKey.slice(0, 1)} />
    </span>
  );
}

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
    <span className="border-text/20 text-text inline-flex h-[22px] max-w-[140px] items-center gap-1.5 rounded-full border px-2 text-xs leading-[18px]">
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
        <div
          className="bg-done dark:bg-success h-full rounded-full"
          style={{ width: `${percent}%` }}
        />
      </div>
      <span className="text-muted tabular shrink-0 text-xs leading-[18px]">
        {done} из {total}
      </span>
    </div>
  );
}
