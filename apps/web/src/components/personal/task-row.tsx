"use client";

import {
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  addDays,
  describeAppError,
  normalizeDbError,
} from "@teamspace/contracts";
import { CalendarClock } from "@/components/ui/icons";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ProjectTile } from "@/components/projects/color";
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
  className,
}: {
  task: MyTask;
  today: string;
  className?: string;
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
          className={cn("relative z-10 size-8! shrink-0 pointer-coarse:size-11!", className)}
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
  card = false,
  className,
}: {
  task: MyTask;
  slug: string;
  today: string;
  canWrite: boolean;
  /** Не нужен, если срок уже назван в заголовке дня. */
  showDue?: boolean;
  /** Строка-карточка на стекле, а не строка внутри блока. */
  card?: boolean;
  className?: string;
}) {
  const done = task.status === "done";
  return (
    <li
      className={cn(
        "group relative flex items-center gap-3 pr-2 transition-colors duration-150",
        card
          ? "bg-card hover:bg-card-hover min-h-12 rounded-[16px] pl-4"
          : "hover:bg-surface-muted/60 min-h-10 rounded-xl pl-3",
        className,
      )}
    >
      <span className="flex items-center gap-2.5 max-sm:self-start max-sm:pt-[7px]">
        <StatusIcon status={task.status} />
        <span className="sr-only">{TASK_STATUS_LABELS[task.status]}</span>
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-x-4 gap-y-1 py-1 sm:flex-row sm:items-center">
        <Link
          href={`/w/${slug}/tasks/${task.id}`}
          className={cn(
            "min-w-0 flex-1 text-sm leading-[22px] font-medium break-words after:absolute after:inset-0 after:rounded-[inherit] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-[-2px] focus-visible:after:outline-[var(--ts-focus)]",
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

/** Задача карточкой для ряда «Сначала это»: проект, название, срок, приоритет и статус. */
export function TaskCard({
  task,
  slug,
  today,
  canWrite,
  alone = false,
  className,
}: {
  task: MyTask;
  slug: string;
  today: string;
  canWrite: boolean;
  /** Такая задача одна: карточка во всю ширину, строкой. */
  alone?: boolean;
  className?: string | null;
}) {
  return (
    <li
      className={cn(
        "bg-card hover:bg-card-hover relative flex min-w-0 flex-col gap-3 rounded-[18px] p-3.5 transition-colors duration-150",
        alone && "sm:flex-row sm:items-center sm:gap-6",
        className,
      )}
    >
      <div className={cn("flex items-start gap-3", alone && "min-w-0 flex-1 sm:items-center")}>
        <ProjectTile
          projectKey={task.project.key}
          color={task.project.color}
          className="size-9 text-sm"
        />
        <div className="min-w-0 flex-1">
          <Link
            href={`/w/${slug}/tasks/${task.id}`}
            className="line-clamp-2 text-sm leading-5 font-medium break-words after:absolute after:inset-0 after:rounded-[18px]"
          >
            {task.title}
          </Link>
          <p className="text-muted tabular truncate text-xs leading-[18px]">
            {task.project.name}, {task.project.key}-{task.number}
          </p>
        </div>
        {canWrite ? (
          <DueMenu
            task={task}
            today={today}
            className={cn("-mt-1 -mr-1", alone && "sm:order-last sm:mt-0")}
          />
        ) : null}
      </div>
      <p
        className={cn("flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs", !alone && "mt-auto")}
      >
        <span className="flex items-center gap-1.5 font-medium">
          <StatusIcon status={task.status} />
          {TASK_STATUS_LABELS[task.status]}
        </span>
        <span title={`Приоритет: ${TASK_PRIORITY_LABELS[task.priority]}`}>
          <PriorityIcon priority={task.priority} />
          <span className="sr-only">Приоритет: {TASK_PRIORITY_LABELS[task.priority]}</span>
        </span>
        {task.due_date ? (
          <span className="ml-auto">
            <DueBadge due={task.due_date} status={task.status} today={today} />
          </span>
        ) : null}
      </p>
    </li>
  );
}
