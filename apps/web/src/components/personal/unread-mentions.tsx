"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useLive } from "@/components/live/live-provider";
import { Skeleton } from "@/components/ui/skeleton";
import { notificationsKey } from "@/lib/live/members";
import { fetchUnreadMentions } from "@/lib/personal/notifications";
import { useMarkNotifications } from "./inbox";
import { NotificationItem } from "./notification-item";

/** Непрочитанные упоминания на «Сегодня». Обновляются вместе со счётчиком. */
export function UnreadMentions() {
  const { workspaceId, slug } = useLive();
  const mark = useMarkNotifications();
  const { data, isError } = useQuery({
    queryKey: [...notificationsKey(workspaceId), "mentions"],
    queryFn: () => fetchUnreadMentions(workspaceId),
  });
  return (
    <section
      aria-labelledby="mentions-title"
      className="border-border bg-surface overflow-hidden rounded-[var(--radius-card)] border"
    >
      <div className="flex min-h-12 items-center justify-between gap-3 px-5">
        <h2 id="mentions-title" className="text-base font-semibold">
          Упоминания
        </h2>
        <Link
          href={`/w/${slug}/inbox?filter=mentions`}
          className="text-primary flex items-center text-sm font-medium underline-offset-4 hover:underline pointer-coarse:min-h-11"
        >
          Все
        </Link>
      </div>
      <div className="border-border border-t">
        {data === undefined && !isError ? (
          <div className="flex flex-col gap-3 p-5" aria-busy="true">
            <Skeleton className="h-10" />
          </div>
        ) : data?.length ? (
          <ul className="divide-border divide-y">
            {data.map((item) => (
              <NotificationItem
                key={item.id}
                item={item}
                compact
                onOpen={() => mark.mutate({ ids: [item.id], read: true })}
              />
            ))}
          </ul>
        ) : (
          <p className="text-muted px-5 py-6 text-sm">
            {isError ? "Не удалось загрузить упоминания." : "Непрочитанных упоминаний нет."}
          </p>
        )}
      </div>
    </section>
  );
}
