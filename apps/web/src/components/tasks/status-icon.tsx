import type { TaskPriority, TaskStatus } from "@teamspace/contracts";
import { cn } from "@/components/ui/cn";

/** Те же цвета, что у отметки статуса: жёлтый в работе, синий на проверке, зелёный готово. */
const STATUS_TONE: Record<TaskStatus, string> = {
  todo: "text-muted",
  in_progress: "text-warning",
  review: "text-board dark:text-[#a3b6ff]",
  done: "text-success",
};

/** Круг заполняется по ходу работы: пусто, половина, три четверти, готово. */
export function StatusIcon({ status, className }: { status: TaskStatus; className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={cn("size-4 shrink-0", STATUS_TONE[status], className)}
      aria-hidden="true"
      focusable="false"
    >
      {status === "done" ? (
        <>
          <circle cx="8" cy="8" r="7" fill="currentColor" />
          <path
            d="m5 8.3 2.1 2.1L11 6.3"
            fill="none"
            // Галочка «вырезана»: на доске она синяя, на листе белая.
            className="stroke-[var(--status-tick,var(--ts-surface))]"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : (
        <>
          <circle
            cx="8"
            cy="8"
            r="6.2"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeDasharray={status === "todo" ? "2.4 2.47" : undefined}
          />
          {status === "in_progress" ? (
            <path d="M8 4.2a3.8 3.8 0 0 1 0 7.6Z" fill="currentColor" />
          ) : null}
          {status === "review" ? (
            <path d="M8 4.2A3.8 3.8 0 1 1 4.2 8H8Z" fill="currentColor" />
          ) : null}
        </>
      )}
    </svg>
  );
}

const BARS: Record<Exclude<TaskPriority, "urgent">, number> = { low: 1, normal: 2, high: 3 };

/** Столбики по силе приоритета, у срочного — отдельный знак. */
export function PriorityIcon({ priority }: { priority: TaskPriority }) {
  if (priority === "urgent") {
    return (
      <svg
        viewBox="0 0 16 16"
        className="text-danger size-4 shrink-0"
        aria-hidden="true"
        focusable="false"
      >
        <rect x="1.5" y="1.5" width="13" height="13" rx="3.5" fill="currentColor" />
        <path
          d="M8 4.6v3.9M8 11.2v.1"
          className="stroke-surface"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  const filled = BARS[priority];
  return (
    <svg
      viewBox="0 0 16 16"
      className={cn("size-4 shrink-0", priority === "high" ? "text-warning" : "text-muted")}
      aria-hidden="true"
      focusable="false"
    >
      {[
        [2, 9.5, 4],
        [6.5, 6.5, 7],
        [11, 3, 10.5],
      ].map(([x, y, height], index) => (
        <rect
          key={x}
          x={x}
          y={y}
          width="3"
          height={height}
          rx="1"
          fill="currentColor"
          opacity={index < filled ? 1 : 0.28}
        />
      ))}
    </svg>
  );
}
