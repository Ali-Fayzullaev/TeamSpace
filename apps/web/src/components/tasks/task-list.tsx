import { TASK_STATUS_LABELS } from "@teamspace/contracts";
import Link from "next/link";
import { LabelChip } from "@/components/projects/color";
import type { LabelOption, MemberOption, TaskRow } from "@/lib/tasks/types";
import { Avatar, DueBadge, PriorityBadge, StatusIcon } from "./bits";

/** Список той же выборки, что и доска. На телефоне строка таблицы складывается в карточку. */
export function TaskList({
  tasks,
  slug,
  projectKey,
  members,
  labels,
  today,
}: {
  tasks: TaskRow[];
  slug: string;
  projectKey: string;
  members: MemberOption[];
  labels: LabelOption[];
  today: string;
}) {
  const memberNames = new Map(members.map((member) => [member.user_id, member.display_name]));
  const labelById = new Map(labels.map((label) => [label.id, label]));
  return (
    <ul
      aria-label="Список задач"
      className="border-border bg-surface divide-border divide-y overflow-hidden rounded-[var(--radius-card)] border"
    >
      {tasks.map((task) => {
        const assignee = task.assignee_id
          ? (memberNames.get(task.assignee_id) ?? "Участник")
          : null;
        return (
          <li
            key={task.id}
            className="hover:bg-surface-muted/60 relative flex flex-col gap-2 px-4 py-3 transition-colors duration-150 lg:flex-row lg:items-center lg:gap-4"
          >
            <div className="flex min-w-0 flex-1 items-baseline gap-3">
              <span className="text-muted tabular w-16 shrink-0 truncate text-xs leading-[22px]">
                {projectKey}-{task.number}
              </span>
              <Link
                href={`/w/${slug}/tasks/${task.id}`}
                className="min-w-0 text-sm leading-[22px] font-medium break-words after:absolute after:inset-0 lg:truncate"
              >
                {task.title}
              </Link>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              {task.labelIds.map((id) => {
                const label = labelById.get(id);
                return label ? <LabelChip key={id} name={label.name} color={label.color} /> : null;
              })}
              <span className="inline-flex items-center gap-1.5 text-xs leading-[18px] lg:w-28">
                <StatusIcon status={task.status} />
                {TASK_STATUS_LABELS[task.status]}
              </span>
              <span className="lg:w-24">
                <PriorityBadge priority={task.priority} />
              </span>
              <span className="empty:hidden lg:w-24 lg:empty:block">
                {task.due_date ? (
                  <DueBadge due={task.due_date} status={task.status} today={today} />
                ) : null}
              </span>
              <span className="empty:hidden lg:w-6 lg:empty:block">
                {assignee ? <Avatar name={assignee} userId={task.assignee_id} /> : null}
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
