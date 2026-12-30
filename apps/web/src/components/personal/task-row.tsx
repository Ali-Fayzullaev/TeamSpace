"use client";

import {
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  addDays,
  describeAppError,
  normalizeDbError,
} from "@teamspace/contracts";
import { CalendarClock } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { DueBadge, PriorityIcon, StatusIcon } from "@/components/tasks/bits";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import type { MyTask } from "@/lib/personal/tasks";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { formatDueDate } from "@/lib/tasks/format";

/** Быстрый перенос срока. Дни считаются по дате пространства. */
export function DueMenu({
  task,
  today,
  light = false,
}: {
  task: MyTask;
  today: string;
  /** Кнопка стоит на синем поле. */
  light?: boolean;
}) {
  const router = useRouter();
  const { notify } = useToast();
  const [sending, setSending] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const label = `${task.project.key}-${task.number}`;
  const options = [
    ["Сегодня", today],
    ["Завтра", addDays(today, 1)],
    ["Через неделю", addDays(today, 7)],
    ["Без срока", null],
  ] as const;

  async function move(due: string | null) {
    setSending(true);
    const { error } = await createSupabaseBrowserClient().rpc("update_task", {
      p_task: task.id,
      p_expected_revision: task.revision,
      p_patch: { due_date: due },
    });
    setSending(false);
    if (error) {
      const appError = normalizeDbError(error);
      notify({
        tone: "error",
        title: `Срок ${label} не изменён`,
        description:
          appError.code === "CONFLICT"
            ? "Задачу уже изменили в другой вкладке. Показаны свежие данные, повторите действие."
            : describeAppError(appError),
        action:
          appError.code === "TEMPORARY_FAILURE"
            ? { label: "Повторить", onClick: () => void move(due) }
            : undefined,
      });
    } else {
      notify({
        tone: "success",
        title: due ? `${label}: срок ${formatDueDate(due, today)}` : `${label}: срок снят`,
      });
    }
    startRefresh(() => router.refresh());
  }

  return (
    <Menu>
      <MenuTrigger asChild>
        <Button
          variant="quiet"
          size="icon"
          disabled={sending || refreshing}
          aria-label={`Перенести срок ${label}`}
          title="Перенести срок"
          className={cn(
            "relative z-10 size-8! shrink-0 pointer-coarse:size-11!",
            light && "text-white! hover:bg-white/15!",
          )}
        >
          <CalendarClock className="size-4" aria-hidden="true" />
        </Button>
      </MenuTrigger>
      <MenuContent label="Перенести срок">
        <MenuLabel>Перенести срок</MenuLabel>
        {options.map(([name, due]) => (
          <MenuItem
            key={name}
            disabled={task.due_date === due}
            shortcut={due ? formatDueDate(due, today) : undefined}
            onSelect={() => void move(due)}
          >
            {name}
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  );
}

export function MyTaskRow({
  task,
  slug,
  today,
  canWrite,
  showDue = true,
}: {
  task: MyTask;
  slug: string;
  today: string;
  canWrite: boolean;
  /** Не нужен, если срок уже назван в заголовке дня. */
  showDue?: boolean;
}) {
  const done = task.status === "done";
  return (
    <li className="hover:bg-surface-muted/60 group relative flex min-h-12 items-center gap-3 py-1.5 pr-2 pl-4 transition-colors duration-150">
      <span className="flex items-center gap-2.5 max-sm:self-start max-sm:pt-[7px]">
        <StatusIcon status={task.status} />
        <span className="sr-only">{TASK_STATUS_LABELS[task.status]}</span>
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-x-4 gap-y-1 py-1 sm:flex-row sm:items-center">
        <Link
          href={`/w/${slug}/tasks/${task.id}`}
          className={cn(
            "min-w-0 flex-1 text-sm leading-[22px] font-medium break-words after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-[-2px] focus-visible:after:outline-[var(--ts-focus)]",
            done && "text-muted",
          )}
        >
          {task.title}
        </Link>
        <span className="flex flex-wrap items-center gap-3">
          <span
            className="text-muted tabular flex items-center gap-1.5 text-xs sm:w-20"
            title={task.project.name}
          >
            {task.project.key}-{task.number}
          </span>
          <span title={`Приоритет: ${TASK_PRIORITY_LABELS[task.priority]}`}>
            <PriorityIcon priority={task.priority} />
            <span className="sr-only">Приоритет: {TASK_PRIORITY_LABELS[task.priority]}</span>
          </span>
          {showDue ? (
            <span className="flex empty:hidden sm:w-[74px] sm:empty:flex">
              {task.due_date && !done ? (
                <DueBadge due={task.due_date} status={task.status} today={today} />
              ) : null}
            </span>
          ) : null}
        </span>
      </div>
      {canWrite && !done ? <DueMenu task={task} today={today} /> : null}
    </li>
  );
}
