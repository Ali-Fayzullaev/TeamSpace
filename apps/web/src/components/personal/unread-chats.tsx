"use client";

import { useQuery } from "@tanstack/react-query";
import { FolderKanban, Hash } from "lucide-react";
import Link from "next/link";
import { PeerAvatar } from "@/components/chat/direct";
import { useLive } from "@/components/live/live-provider";
import { SECTION_TITLE } from "@/components/ui/page";
import { useHydrated } from "@/components/ui/use-hydrated";
import { fetchChannels } from "@/lib/chat/api";
import { formatDay } from "@/lib/chat/format";
import { channelsKey } from "@/lib/live/members";

const LIMIT = 5;

/** Чаты с непрочитанным на «Сегодня». Когда всё прочитано, блока нет. */
export function UnreadChats() {
  const { workspaceId, slug, timezone } = useLive();
  const { data = [] } = useQuery({
    queryKey: channelsKey(workspaceId),
    queryFn: () => fetchChannels(workspaceId),
  });
  const unread = data.filter((channel) => !channel.archived && channel.unread > 0);
  // Список чатов может загрузиться раньше, чем оживёт эта часть страницы, а на сервере его нет.
  if (!useHydrated() || unread.length === 0) return null;
  return (
    <section aria-labelledby="unread-title" className="flex flex-col gap-2">
      <h2 id="unread-title" className={SECTION_TITLE}>
        Новое в чатах
      </h2>
      <ul className="-mx-2">
        {unread.slice(0, LIMIT).map((channel) => {
          const Icon = channel.kind === "project" ? FolderKanban : Hash;
          return (
            <li key={channel.id}>
              <Link
                href={`/w/${slug}/chat/${channel.id}`}
                className="hover:bg-surface-muted/60 flex min-h-11 items-center gap-3 rounded-lg px-2 transition-colors duration-150"
              >
                {channel.kind === "direct" ? (
                  <PeerAvatar
                    name={channel.name}
                    userId={channel.peer_id}
                    className="size-8 text-[11px]"
                  />
                ) : (
                  <span className="bg-surface-muted text-muted grid size-8 shrink-0 place-items-center rounded-lg">
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                )}
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{channel.name}</span>
                {channel.last_message_at ? (
                  <span className="text-muted text-xs">
                    {formatDay(channel.last_message_at, timezone)}
                  </span>
                ) : null}
                <span className="bg-primary text-on-primary tabular min-w-5 rounded-full px-1.5 text-center text-[11px] leading-5 font-semibold">
                  {channel.unread > 99 ? "99+" : channel.unread}
                  <span className="sr-only"> непрочитанных</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
