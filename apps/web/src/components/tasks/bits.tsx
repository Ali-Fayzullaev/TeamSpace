import { TASK_PRIORITY_LABELS, type TaskPriority, type TaskStatus } from "@teamspace/contracts";
import { CalendarDays } from "@/components/ui/icons";
import { PersonAvatar } from "@/components/chat/person-avatar";
import { cn } from "@/components/ui/cn";
import { dueState, formatDueDate } from "@/lib/tasks/format";
import { PriorityIcon } from "./status-icon";

export { PriorityIcon, StatusIcon } from "./status-icon";

export function PriorityBadge({
  priority,
  compact = false,
}: {
  priority: TaskPriority;
  /** На узком экране остаётся значок, название слышит программа чтения. */
  compact?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs leading-[18px] whitespace-nowrap">
      <PriorityIcon priority={priority} />
      <span className={compact ? "max-lg:sr-only" : undefined}>
        {TASK_PRIORITY_LABELS[priority]}
      </span>
    </span>
  );
}

const DUE = {
  overdue: { className: "bg-danger-soft text-danger font-medium", prefix: "Просрочено: " },
  today: { className: "bg-warning-soft text-warning font-medium", prefix: "Сегодня: " },
  later: { className: "text-muted", prefix: "Срок: " },
} as const;

export function DueBadge({
  due,
  status,
  today,
}: {
  due: string;
  status: TaskStatus;
  today: string;
}) {
  const state = dueState(due, status, today);
  const { className, prefix } = DUE[state];
  return (
    <span
      className={cn(
        "tabular inline-flex h-[22px] items-center gap-1 rounded-full text-xs whitespace-nowrap",
        state === "later" ? "" : "px-2",
        className,
      )}
    >
      <CalendarDays className="size-3.5 shrink-0" aria-hidden="true" />
      <span className="sr-only">{prefix}</span>
      {formatDueDate(due, today)}
    </span>
  );
}

export function Avatar({ name, userId }: { name: string; userId?: string | null }) {
  return (
    <span role="img" aria-label={`Исполнитель: ${name}`} title={name} className="shrink-0">
      <PersonAvatar name={name} userId={userId} className="size-6 text-[10px]" />
    </span>
  );
}
