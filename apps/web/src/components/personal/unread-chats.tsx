"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { ChannelAvatar } from "@/components/chat/channel-list";
import { useLive } from "@/components/live/live-provider";
import { SECTION_TITLE } from "@/components/ui/page";
import { useHydrated } from "@/components/ui/use-hydrated";
import { fetchChannels } from "@/lib/chat/api";
import { formatDay } from "@/lib/chat/format";
import { channelsKey } from "@/lib/live/members";

const LIMIT = 5;
const RECENT = 3;

/** Чаты с непрочитанным на «Сегодня». Когда всё прочитано, вместо них последние разговоры. */
export function UnreadChats() {
  const { workspaceId, slug, timezone } = useLive();
  const { data = [] } = useQuery({
    queryKey: channelsKey(workspaceId),
    queryFn: () => fetchChannels(workspaceId),
  });
  const unread = data.filter((channel) => !channel.archived && channel.unread > 0);
  // Список чатов может загрузиться раньше, чем оживёт эта часть страницы, а на сервере его нет.
  const hydrated = useHydrated();
  const recent = data
    .filter((channel) => !channel.archived && channel.last_message_at)
    .sort((a, b) => b.last_message_at!.localeCompare(a.last_message_at!));
  const shown = unread.length > 0 ? unread.slice(0, LIMIT) : recent.slice(0, RECENT);
  if (!hydrated || shown.length === 0) return null;
  return (
    <section aria-labelledby="unread-title" className="flex flex-col gap-2">
      <h2 id="unread-title" className={SECTION_TITLE}>
        {unread.length > 0 ? "Новое в чатах" : "Недавние чаты"}
        {unread.length > 0 ? null : (
          <span className="text-muted text-[13px] font-normal">всё прочитано</span>
        )}
      </h2>
      <ul className="-mx-2">
        {shown.map((channel) => {
          return (
            <li key={channel.id}>
              <Link
                href={`/w/${slug}/chat/${channel.id}`}
                className="hover:bg-surface-muted/60 flex min-h-11 items-center gap-3 rounded-xl px-2 transition-colors duration-150"
              >
                <ChannelAvatar channel={channel} className="size-8 text-xs" />
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{channel.name}</span>
                {channel.last_message_at ? (
                  <span className="text-muted text-xs">
                    {formatDay(channel.last_message_at, timezone)}
                  </span>
                ) : null}
                {channel.unread > 0 ? (
                  <span className="bg-primary text-on-primary tabular min-w-5 rounded-full px-1.5 text-center text-[11px] leading-5 font-semibold">
                    {channel.unread > 99 ? "99+" : channel.unread}
                    <span className="sr-only"> непрочитанных</span>
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
