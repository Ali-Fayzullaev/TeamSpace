"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useLive } from "@/components/live/live-provider";
import { SECTION_TITLE } from "@/components/ui/page";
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
  // Нет упоминаний — нет и блока: пустая рамка только отвлекает.
  if (!isError && data?.length === 0) return null;
  return (
    <section aria-labelledby="mentions-title" className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <h2 id="mentions-title" className={SECTION_TITLE}>
          Упоминания
        </h2>
        <Link
          href={`/w/${slug}/inbox?filter=mentions`}
          className="text-muted hover:text-primary flex items-center justify-end text-[13px] font-medium transition-colors duration-150 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
        >
          Все
        </Link>
      </div>
      {data ? (
        <ul className="-mx-2">
          {data.map((item) => (
            <NotificationItem
              key={item.id}
              item={item}
              compact
              onOpen={() => mark.mutate({ ids: [item.id], read: true })}
            />
          ))}
        </ul>
      ) : isError ? (
        <p className="text-muted text-sm">Не удалось загрузить упоминания.</p>
      ) : (
        <Skeleton className="h-12" />
      )}
    </section>
  );
}
