import { TASK_STATUSES, TASK_STATUS_LABELS } from "@teamspace/contracts";
import { ListChecks } from "lucide-react";
import Link from "next/link";
import { LabelChip } from "@/components/projects/color";
import { cn } from "@/components/ui/cn";
import { columnOf } from "@/lib/tasks/order";
import type { LabelOption, MemberOption, TaskRow } from "@/lib/tasks/types";
import { Avatar, DueBadge, PriorityBadge, StatusIcon } from "./bits";

/** Список той же выборки, что и доска. В обычном порядке задачи собраны по статусам. */
export function TaskList({
  tasks,
  slug,
  projectKey,
  members,
  labels,
  today,
  sorted,
}: {
  tasks: TaskRow[];
  slug: string;
  projectKey: string;
  members: MemberOption[];
  labels: LabelOption[];
  today: string;
  /** Выбрана сортировка: общий порядок важнее групп. */
  sorted: boolean;
}) {
  const memberNames = new Map(members.map((member) => [member.user_id, member.display_name]));
  const labelById = new Map(labels.map((label) => [label.id, label]));
  const groups = sorted
    ? [{ status: null, items: tasks }]
    : TASK_STATUSES.map((status) => ({ status, items: columnOf(tasks, status) }));
  return (
    <ul
      aria-label="Список задач"
      className="border-border overflow-hidden rounded-[var(--radius-card)] border"
    >
      {groups.flatMap(({ status, items }) =>
        items.map((task, index) => {
          const assignee = task.assignee_id
            ? (memberNames.get(task.assignee_id) ?? "Участник")
            : null;
          return (
            <li key={task.id} className="border-border not-first:border-t">
              {status && index === 0 ? (
                <div className="bg-background border-border flex h-9 items-center gap-2 border-b px-4 text-[13px] font-semibold">
                  <StatusIcon status={status} />
                  {TASK_STATUS_LABELS[status]}
                  <span className="text-muted tabular font-medium">{items.length}</span>
                </div>
              ) : null}
              <div className="hover:bg-surface-muted/60 relative flex min-h-11 flex-col justify-center gap-1.5 px-4 py-2.5 transition-colors duration-150 lg:flex-row lg:items-center lg:gap-4 lg:py-1.5">
                <div className="flex min-w-0 flex-1 items-start gap-3 lg:items-center">
                  <span className="flex h-[22px] items-center gap-2.5">
                    <StatusIcon status={task.status} />
                    <span className="sr-only">{TASK_STATUS_LABELS[task.status]}</span>
                    <span className="text-muted tabular w-16 truncate text-xs">
                      {projectKey}-{task.number}
                    </span>
                  </span>
                  <Link
                    href={`/w/${slug}/tasks/${task.id}`}
                    className={cn(
                      "min-w-0 text-sm leading-[22px] font-medium break-words after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-[-2px] focus-visible:after:outline-[var(--ts-focus)] lg:truncate",
                      task.status === "done" && "text-muted",
                    )}
                  >
                    {task.title}
                  </Link>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 max-lg:pl-[26px]">
                  {task.labelIds.length > 0 ? (
                    <span className="flex flex-wrap gap-1.5">
                      {task.labelIds.map((id) => {
                        const label = labelById.get(id);
                        return label ? (
                          <LabelChip key={id} name={label.name} color={label.color} />
                        ) : null;
                      })}
                    </span>
                  ) : null}
                  {task.checklist.total > 0 ? (
                    <span className="text-muted tabular inline-flex items-center gap-1 text-xs">
                      <ListChecks className="size-3.5" aria-hidden="true" />
                      <span className="sr-only">Чек-лист: </span>
                      {task.checklist.done}/{task.checklist.total}
                    </span>
                  ) : null}
                  <span className="flex lg:w-24">
                    <PriorityBadge priority={task.priority} compact />
                  </span>
                  <span className="flex empty:hidden lg:w-24 lg:empty:flex">
                    {task.due_date ? (
                      <DueBadge due={task.due_date} status={task.status} today={today} />
                    ) : null}
                  </span>
                  <span className="flex empty:hidden max-lg:ml-auto lg:w-6 lg:empty:flex">
                    {assignee ? <Avatar name={assignee} userId={task.assignee_id} /> : null}
                  </span>
                </div>
              </div>
            </li>
          );
        }),
      )}
    </ul>
  );
}
