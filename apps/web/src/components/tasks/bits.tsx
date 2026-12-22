import { TASK_PRIORITY_LABELS, type TaskPriority, type TaskStatus } from "@teamspace/contracts";
import {
  ArrowDown,
  ArrowUp,
  CalendarClock,
  Circle,
  CircleCheck,
  CircleDashed,
  CircleDot,
  Minus,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { PersonAvatar } from "@/components/chat/person-avatar";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { cn } from "@/components/ui/cn";
import { dueState, formatDueDate } from "@/lib/tasks/format";

const STATUS_ICON: Record<TaskStatus, { icon: LucideIcon; className: string }> = {
  todo: { icon: CircleDashed, className: "text-muted" },
  in_progress: { icon: CircleDot, className: "text-primary" },
  review: { icon: Circle, className: "text-warning" },
  done: { icon: CircleCheck, className: "text-success" },
};

export function StatusIcon({ status }: { status: TaskStatus }) {
  const { icon: Icon, className } = STATUS_ICON[status];
  return <Icon className={cn("size-4 shrink-0", className)} aria-hidden="true" />;
}

const PRIORITY: Record<TaskPriority, { icon: LucideIcon; tone: BadgeTone }> = {
  low: { icon: ArrowDown, tone: "neutral" },
  normal: { icon: Minus, tone: "neutral" },
  high: { icon: ArrowUp, tone: "warning" },
  urgent: { icon: TriangleAlert, tone: "danger" },
};

export function PriorityBadge({ priority }: { priority: TaskPriority }) {
  const { icon: Icon, tone } = PRIORITY[priority];
  return (
    <Badge tone={tone}>
      <Icon className="size-3.5" aria-hidden="true" />
      {TASK_PRIORITY_LABELS[priority]}
    </Badge>
  );
}

const DUE = {
  overdue: { tone: "danger", prefix: "Просрочено: " },
  today: { tone: "warning", prefix: "Сегодня: " },
  later: { tone: "neutral", prefix: "Срок: " },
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
  const { tone, prefix } = DUE[dueState(due, status, today)];
  return (
    <Badge tone={tone} className="whitespace-nowrap">
      <CalendarClock className="size-3.5 shrink-0" aria-hidden="true" />
      <span className="sr-only">{prefix}</span>
      {formatDueDate(due, today)}
    </Badge>
  );
}

export function Avatar({ name, userId }: { name: string; userId?: string | null }) {
  return (
    <span role="img" aria-label={`Исполнитель: ${name}`} title={name} className="shrink-0">
      <PersonAvatar name={name} userId={userId} className="size-6 text-[10px]" />
    </span>
  );
}
