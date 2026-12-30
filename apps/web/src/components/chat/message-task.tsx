"use client";

import { TASK_STATUSES, TASK_STATUS_LABELS, type TaskStatus } from "@teamspace/contracts";
import { Check, ChevronDown, ListPlus, Loader2, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { StatusIcon } from "@/components/tasks/bits";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { failure, useToast } from "@/components/ui/toast";
import type { LinkedTask } from "@/lib/chat/types";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { nullable } from "@/lib/supabase/nullable";
import { useChat } from "./chat-provider";

/** Место на нижнем краю сообщения. Здесь сначала кнопка «Создать задачу», потом отметка статуса. */
const HANGS =
  "absolute right-3 bottom-0 flex h-8 translate-y-1/2 items-center gap-1.5 rounded-full text-[13px] font-semibold pointer-coarse:h-11";

const MARK: Record<TaskStatus, string> = {
  todo: "bg-raised text-text shadow-[0_0_0_1px_var(--color-border-strong),0_2px_0_var(--color-border-strong)]",
  in_progress: "bg-mustard text-ink shadow-[0_2px_0_#b97f0a]",
  review: "bg-board text-white shadow-[0_2px_0_#1b3285]",
  done: "bg-done text-white shadow-[0_2px_0_#0e5836]",
};

/** Задача под сообщением. Статус меняется прямо здесь, название ведёт в карточку. */
export function MessageTask({
  task,
  writable,
  own,
  fresh,
  takeFocus,
}: {
  task: LinkedTask;
  writable: boolean;
  own: boolean;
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
  const [first] = useState(status);
  // Отметка «ставится» только при человеке: старые сообщения открываются спокойно.
  const [stamped, setStamped] = useState(fresh);
  if (!stamped && status !== first) setStamped(true);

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
    // Повтор с прежней ревизией безопасен: если первый запрос дошёл, база ответит конфликтом.
    notify(failure("Статус не изменён", error, () => void move(next, revision)));
  }

  const key = `${task.projectKey}-${task.number}`;
  const label = (
    <span key={status} className={cn("flex items-center gap-1.5", stamped && "animate-stamp")}>
      {status === "done" ? (
        <Check className="size-4" aria-hidden="true" strokeWidth={3.25} />
      ) : (
        <StatusIcon status={status} className="text-current!" />
      )}
      {TASK_STATUS_LABELS[status]}
    </span>
  );
  const mark = cn(HANGS, MARK[status], "transition-colors duration-200");
  return (
    <>
      <div className={cn("grid grid-cols-1", fresh && "animate-unfold")}>
        <div className="min-h-0 min-w-0">
          <Link
            href={`/w/${slug}/tasks/${task.id}`}
            className={cn(
              "mt-1.5 mb-1 flex items-baseline gap-2 rounded-xl px-3 py-2 text-sm leading-5 transition-colors duration-150 pointer-coarse:min-h-11",
              own ? "bg-surface/65 hover:bg-surface" : "bg-surface-muted hover:bg-primary-soft",
            )}
          >
            <span className="text-muted tabular shrink-0 text-xs font-medium">{key}</span>
            <span className="line-clamp-2 font-medium">{task.title}</span>
          </Link>
        </div>
      </div>
      {writable ? (
        <Menu>
          <MenuTrigger asChild>
            <button
              ref={trigger}
              type="button"
              disabled={pending !== null}
              aria-label={`Статус ${key}: ${TASK_STATUS_LABELS[status]}`}
              className={cn(mark, "touch-manipulation pr-2 pl-3 select-none")}
            >
              {label}
              {pending ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <ChevronDown className="size-4 opacity-80" aria-hidden="true" />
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
        <span className={cn(mark, "px-3")}>{label}</span>
      )}
    </>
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
    <>
      {hint ? (
        <div className="text-muted -mr-1.5 flex items-center gap-1">
          <p className="min-w-0 flex-1 text-[13px] leading-[18px]">
            Превратите это сообщение в задачу
          </p>
          <button
            type="button"
            aria-label="Закрыть подсказку"
            onClick={onCloseHint}
            className="hover:bg-surface-muted hover:text-text grid size-8 shrink-0 place-items-center rounded-lg pointer-coarse:size-11"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}
      {/* Человек начал писать ответ: главным становится «Отправить», а эта кнопка уступает ему красный. */}
      <Button
        onClick={onCreate}
        className={cn(
          HANGS,
          "group-has-data-ready/chat:bg-board h-9 rounded-full! px-4 group-has-data-ready/chat:shadow-[0_2px_0_#1b3285]",
        )}
      >
        <ListPlus className="size-4" aria-hidden="true" />
        Создать задачу
      </Button>
    </>
  );
}
