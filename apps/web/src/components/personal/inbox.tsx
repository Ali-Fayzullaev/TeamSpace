"use client";

import { describeAppError, normalizeDbError } from "@teamspace/contracts";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCheck, Inbox as InboxIcon, Mail, MailOpen } from "lucide-react";
import Link from "next/link";
import { useLive } from "@/components/live/live-provider";
import { Button, buttonClass } from "@/components/ui/button";
import { EmptyState, PageHeader, TabBar, tabClass } from "@/components/ui/page";
import { Skeleton } from "@/components/ui/skeleton";
import { failure, useToast } from "@/components/ui/toast";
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
  const mutation = useMutation({
    mutationFn: ({ ids, read }: { ids: string[] | null; read: boolean }) =>
      markNotifications(workspaceId, ids, read),
    onError: (error, variables) =>
      notify(failure("Отметка не сохранена", error, () => mutation.mutate(variables))),
    onSettled: () => queryClient.invalidateQueries({ queryKey: notificationsKey(workspaceId) }),
  });
  return mutation;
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
    <div className="mx-auto flex w-full max-w-[1104px] flex-col gap-6">
      <div className="flex flex-col gap-5">
        <PageHeader
          title="Уведомления"
          actions={
            <Button
              variant="secondary"
              size="sm"
              className="pointer-coarse:h-11!"
              loading={mark.isPending && mark.variables.ids === null}
              disabled={!items.some((item) => !item.read)}
              onClick={() => mark.mutate({ ids: null, read: true })}
            >
              <CheckCheck className="size-4" aria-hidden="true" />
              Прочитать всё
            </Button>
          }
        />
        <TabBar label="Фильтр уведомлений">
          {INBOX_FILTERS.map((key) => (
            <Link
              key={key}
              href={`/w/${slug}/inbox${key === "all" ? "" : `?filter=${key}`}`}
              aria-current={filter === key ? "page" : undefined}
              className={tabClass(filter === key)}
            >
              {INBOX_FILTER_LABELS[key]}
            </Link>
          ))}
        </TabBar>
      </div>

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
        <EmptyState
          icon={<InboxIcon />}
          title="Новых уведомлений нет"
          action={
            <Link
              href={filter === "all" ? `/w/${slug}/chat` : `/w/${slug}/inbox`}
              className={buttonClass("secondary")}
            >
              {filter === "all" ? "Перейти в чаты" : "Показать все уведомления"}
            </Link>
          }
        >
          {EMPTY[filter]}
        </EmptyState>
      ) : (
        <>
          {days.map(({ day, items: rows }) => (
            <section key={day} aria-label={day} className="flex flex-col gap-2">
              <h2 className="text-muted text-[13px] font-medium">{day}</h2>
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
                        variant="quiet"
                        size="icon"
                        aria-label={item.read ? "Отметить непрочитанным" : "Отметить прочитанным"}
                        title={item.read ? "Отметить непрочитанным" : "Отметить прочитанным"}
                        onClick={() => mark.mutate({ ids: [item.id], read: !item.read })}
                        className="relative z-10 -my-1.5 size-8! shrink-0 pointer-coarse:size-11!"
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
