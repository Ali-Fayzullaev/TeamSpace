"use client";

import { describeAppError, normalizeDbError } from "@teamspace/contracts";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCheck, Inbox as InboxIcon, Mail, MailOpen } from "lucide-react";
import Link from "next/link";
import { useLive } from "@/components/live/live-provider";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { formatDay } from "@/lib/chat/format";
import { notificationsKey } from "@/lib/live/members";
import {
  INBOX_FILTERS,
  INBOX_FILTER_LABELS,
  INBOX_PAGE,
  fetchNotifications,
  markNotifications,
  type InboxCursor,
  type InboxFilter,
  type NotificationView,
} from "@/lib/personal/notifications";
import { NotificationItem } from "./notification-item";

const EMPTY: Record<InboxFilter, string> = {
  all: "Здесь появятся назначения, упоминания, ответы и напоминания о сроках.",
  unread: "Вы прочитали всё.",
  direct: "Вам ещё не писали лично.",
  mentions: "Вас ещё не упоминали в сообщениях.",
  assignments: "Вам ещё не назначали задачи.",
};

/** Отметка о прочтении. Остальные вкладки и устройства узнают о ней через Realtime. */
export function useMarkNotifications() {
  const { workspaceId } = useLive();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  return useMutation({
    mutationFn: ({ ids, read }: { ids: string[] | null; read: boolean }) =>
      markNotifications(workspaceId, ids, read),
    onError: (error) =>
      notify({
        tone: "error",
        title: "Отметка не сохранена",
        description: describeAppError(normalizeDbError(error)),
      }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: notificationsKey(workspaceId) }),
  });
}

export function Inbox({ filter }: { filter: InboxFilter }) {
  const { workspaceId, slug, timezone } = useLive();
  const mark = useMarkNotifications();
  const list = useInfiniteQuery({
    queryKey: [...notificationsKey(workspaceId), "list", filter],
    queryFn: ({ pageParam }) => fetchNotifications(workspaceId, filter, pageParam),
    initialPageParam: null as InboxCursor | null,
    getNextPageParam: (page) => {
      const last = page.at(-1);
      return page.length === INBOX_PAGE && last ? { createdAt: last.createdAt, id: last.id } : null;
    },
  });
  // Пока обновляются страницы, запись может оказаться на двух сразу.
  const items = [
    ...new Map(list.data?.pages.flat().map((item) => [item.id, item] as const)).values(),
  ];
  const days: { day: string; items: NotificationView[] }[] = [];
  for (const item of items) {
    const day = formatDay(item.createdAt, timezone);
    if (days.at(-1)?.day === day) days.at(-1)?.items.push(item);
    else days.push({ day, items: [item] });
  }

  return (
    <div className="mx-auto flex w-full max-w-[840px] flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[28px] leading-9 font-semibold tracking-[-0.02em]">Уведомления</h1>
        <Button
          variant="secondary"
          loading={mark.isPending && mark.variables.ids === null}
          disabled={!items.some((item) => !item.read)}
          onClick={() => mark.mutate({ ids: null, read: true })}
        >
          <CheckCheck className="size-4" aria-hidden="true" />
          Прочитать всё
        </Button>
        <nav aria-label="Фильтр уведомлений" className="flex w-full gap-1 overflow-x-auto">
          {INBOX_FILTERS.map((key) => (
            <Link
              key={key}
              href={`/w/${slug}/inbox${key === "all" ? "" : `?filter=${key}`}`}
              aria-current={filter === key ? "page" : undefined}
              className={cn(
                "flex h-10 shrink-0 items-center rounded-[var(--radius-control)] px-3 text-sm font-medium pointer-coarse:h-11",
                filter === key
                  ? "bg-primary-soft text-primary"
                  : "text-muted hover:bg-surface-muted",
              )}
            >
              {INBOX_FILTER_LABELS[key]}
            </Link>
          ))}
        </nav>
      </header>

      {list.isPending ? (
        <div aria-busy="true" className="flex flex-col gap-3">
          {[0, 1, 2, 3].map((row) => (
            <Skeleton key={row} className="h-[68px] rounded-[var(--radius-card)]" />
          ))}
        </div>
      ) : list.isError && items.length === 0 ? (
        <div role="alert" className="flex flex-col items-start gap-3">
          <p className="text-danger text-sm">{describeAppError(normalizeDbError(list.error))}</p>
          <Button variant="secondary" onClick={() => void list.refetch()}>
            Повторить
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div className="border-border bg-surface flex flex-col items-center gap-2 rounded-[var(--radius-card)] border px-6 py-14 text-center">
          <InboxIcon className="text-muted size-8" aria-hidden="true" />
          <h2 className="mt-2 text-xl font-semibold">Новых уведомлений нет</h2>
          <p className="text-muted max-w-sm text-sm">{EMPTY[filter]}</p>
        </div>
      ) : (
        <>
          {days.map(({ day, items: rows }) => (
            <section key={day} aria-label={day} className="flex flex-col gap-2">
              <h2 className="text-muted text-sm font-medium">{day}</h2>
              <ul className="border-border bg-surface divide-border divide-y overflow-hidden rounded-[var(--radius-card)] border">
                {rows.map((item) => (
                  <NotificationItem
                    key={item.id}
                    item={item}
                    onOpen={() => {
                      if (!item.read) mark.mutate({ ids: [item.id], read: true });
                    }}
                    action={
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={item.read ? "Отметить непрочитанным" : "Отметить прочитанным"}
                        title={item.read ? "Отметить непрочитанным" : "Отметить прочитанным"}
                        onClick={() => mark.mutate({ ids: [item.id], read: !item.read })}
                        className="text-muted relative z-10 -my-1.5 size-8 shrink-0 pointer-coarse:size-11"
                      >
                        {item.read ? (
                          <Mail className="size-4" aria-hidden="true" />
                        ) : (
                          <MailOpen className="size-4" aria-hidden="true" />
                        )}
                      </Button>
                    }
                  />
                ))}
              </ul>
            </section>
          ))}
          {list.hasNextPage ? (
            <Button
              variant="secondary"
              className="self-center"
              loading={list.isFetchingNextPage}
              onClick={() => void list.fetchNextPage()}
            >
              Показать ещё
            </Button>
          ) : null}
        </>
      )}
    </div>
  );
}
