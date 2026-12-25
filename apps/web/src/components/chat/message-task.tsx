"use client";

import {
  TASK_STATUSES,
  TASK_STATUS_LABELS,
  describeAppError,
  normalizeDbError,
  type TaskStatus,
} from "@teamspace/contracts";
import { ChevronDown, ListPlus, Loader2, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { StatusIcon } from "@/components/tasks/bits";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import type { LinkedTask } from "@/lib/chat/types";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { nullable } from "@/lib/supabase/nullable";
import { useChat } from "./chat-provider";

const STATUS =
  "flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2 text-xs font-medium pointer-coarse:h-11";

/** Задача под сообщением. Статус меняется прямо здесь, название ведёт в карточку. */
export function MessageTask({
  task,
  writable,
  fresh,
  takeFocus,
}: {
  task: LinkedTask;
  writable: boolean;
  /** Задача появилась при человеке: карточка раскрывается, а не возникает рывком. */
  fresh: boolean;
  /** Задачу создал этот человек: фокус переходит на следующий шаг. */
  takeFocus: boolean;
}) {
  const { slug, emit } = useChat();
  const { notify } = useToast();
  const [pending, setPending] = useState<TaskStatus | null>(null);
  // Ответ сервера приходит раньше, чем лента перечитает задачу.
  const [saved, setSaved] = useState<{ status: TaskStatus; revision: number } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const known = saved && saved.revision > task.revision ? saved : task;
  const status = pending ?? known.status;

  useEffect(() => {
    if (takeFocus) trigger.current?.focus({ preventScroll: true });
  }, [takeFocus]);

  async function move(next: TaskStatus, revision: number) {
    if (next === known.status) return;
    setPending(next);
    const { data, error } = await createSupabaseBrowserClient().rpc("move_task", {
      p_task: task.id,
      p_status: next,
      p_before: nullable<string>(null),
      p_expected_revision: revision,
    });
    setPending(null);
    emit({ type: "task", taskId: task.id });
    if (!error) {
      setSaved({ status: next, revision: data?.[0]?.new_revision ?? revision + 1 });
      return;
    }
    const appError = normalizeDbError(error);
    notify({
      tone: "error",
      title: "Статус не изменён",
      description: describeAppError(appError),
      // Повтор с прежней ревизией безопасен: если первый запрос дошёл, база ответит конфликтом.
      action:
        appError.code === "TEMPORARY_FAILURE"
          ? { label: "Повторить", onClick: () => void move(next, revision) }
          : undefined,
    });
  }

  const key = `${task.projectKey}-${task.number}`;
  const label = (
    <>
      <StatusIcon status={status} />
      {TASK_STATUS_LABELS[status]}
    </>
  );
  return (
    <div className={cn("grid grid-cols-1", fresh && "animate-unfold")}>
      <div className="min-h-0 min-w-0">
        <div className="border-border bg-surface my-1 flex w-fit max-w-full items-center rounded-lg border p-0.5 max-sm:flex-col max-sm:items-stretch">
          <Link
            href={`/w/${slug}/tasks/${task.id}`}
            className="hover:bg-surface-muted flex min-h-8 min-w-0 items-center gap-2 rounded-lg px-2 text-xs max-sm:py-1.5 pointer-coarse:min-h-11"
          >
            <span className="tabular shrink-0 font-semibold">{key}</span>
            <span className="truncate max-sm:line-clamp-2 max-sm:whitespace-normal">
              {task.title}
            </span>
          </Link>
          {writable ? (
            <Menu>
              <MenuTrigger asChild>
                <button
                  ref={trigger}
                  type="button"
                  disabled={pending !== null}
                  aria-label={`Статус ${key}: ${TASK_STATUS_LABELS[status]}`}
                  className={cn(
                    STATUS,
                    "hover:bg-surface-muted data-[state=open]:bg-surface-muted transition-colors duration-150",
                    status === "done" && "text-success",
                  )}
                >
                  {label}
                  {pending ? (
                    <Loader2
                      className="text-muted ml-auto size-3.5 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <ChevronDown className="text-muted ml-auto size-3.5" aria-hidden="true" />
                  )}
                </button>
              </MenuTrigger>
              <MenuContent label="Статус задачи">
                {TASK_STATUSES.map((item) => (
                  <MenuItem
                    key={item}
                    icon={<StatusIcon status={item} />}
                    selected={item === status}
                    onSelect={() => void move(item, known.revision)}
                  >
                    {TASK_STATUS_LABELS[item]}
                  </MenuItem>
                ))}
              </MenuContent>
            </Menu>
          ) : (
            <span className={STATUS}>{label}</span>
          )}
        </div>
      </div>
    </div>
  );
}

/** Подсказка гостю закрыта или уже не нужна. */
export function useTaskHint(userId: string) {
  const key = `teamspace:task-hint:${userId}`;
  const [visible, setVisible] = useState(() => {
    try {
      return localStorage.getItem(key) === null;
    } catch {
      return true;
    }
  });
  function close() {
    setVisible(false);
    try {
      localStorage.setItem(key, "closed");
    } catch {
      // Хранилище закрыто: подсказка вернётся при следующем открытии.
    }
  }
  return [visible, close] as const;
}

/** Первый шаг гостя виден сразу, без наведения. Подсказку можно закрыть, кнопка остаётся. */
export function TaskSuggestion({
  hint,
  onCloseHint,
  onCreate,
}: {
  hint: boolean;
  onCloseHint: () => void;
  onCreate: () => void;
}) {
  return (
    <div className="mt-1.5 mb-1 flex flex-col gap-2">
      {hint ? (
        <div className="bg-primary-soft flex items-center gap-1 rounded-lg pl-3">
          <p className="min-w-0 flex-1 py-1.5 text-[13px] leading-[18px]">
            Превратите это сообщение в задачу
          </p>
          <button
            type="button"
            aria-label="Закрыть подсказку"
            onClick={onCloseHint}
            className="text-muted hover:text-text grid size-8 shrink-0 place-items-center rounded-lg pointer-coarse:size-11"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}
      <Button onClick={onCreate} className="w-fit max-sm:w-full pointer-coarse:h-11">
        <ListPlus className="size-4" aria-hidden="true" />
        Создать задачу
      </Button>
    </div>
  );
}
