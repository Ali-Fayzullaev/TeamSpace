"use client";

import { addDays, describeAppError, normalizeDbError } from "@teamspace/contracts";
import { CalendarClock } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ColorDot } from "@/components/projects/color";
import { DueBadge, PriorityBadge, StatusIcon } from "@/components/tasks/bits";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import type { MyTask } from "@/lib/personal/tasks";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { formatDueDate } from "@/lib/tasks/format";

/** Быстрый перенос срока. Дни считаются по дате пространства. */
export function DueMenu({ task, today }: { task: MyTask; today: string }) {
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
          variant="ghost"
          size="icon"
          disabled={sending || refreshing}
          aria-label={`Перенести срок ${label}`}
          title="Перенести срок"
          className="text-muted relative z-10 size-8 shrink-0 pointer-coarse:size-11"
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
}: {
  task: MyTask;
  slug: string;
  today: string;
  canWrite: boolean;
}) {
  const done = task.status === "done";
  const notable = !done && (task.priority === "urgent" || task.priority === "high");
  return (
    <li className="hover:bg-surface-muted/60 relative flex items-center gap-3 py-2 pr-3 pl-5 transition-colors duration-150">
      <StatusIcon status={task.status} />
      <div className="flex min-w-0 flex-1 flex-col gap-x-4 gap-y-1 py-1 sm:flex-row sm:items-center">
        <Link
          href={`/w/${slug}/tasks/${task.id}`}
          className={cn(
            "min-w-0 flex-1 text-sm leading-[22px] font-medium break-words after:absolute after:inset-0",
            done && "text-muted line-through decoration-1",
          )}
        >
          {task.title}
        </Link>
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-muted tabular flex items-center gap-1.5 text-xs">
            <ColorDot color={task.project.color} className="size-2" />
            {task.project.key}-{task.number}
          </span>
          {notable ? <PriorityBadge priority={task.priority} /> : null}
          {task.due_date && !done ? (
            <DueBadge due={task.due_date} status={task.status} today={today} />
          ) : null}
        </span>
      </div>
      {canWrite && !done ? <DueMenu task={task} today={today} /> : null}
    </li>
  );
}
