"use client";

import { Archive, FolderKanban, Hash } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { cn } from "@/components/ui/cn";
import { formatDay, plural } from "@/lib/chat/format";
import type { ChatChannel } from "@/lib/chat/types";
import { useChat } from "./chat-provider";
import { CreateChannelDialog } from "./create-channel-dialog";
import { NewDirectDialog, PeerAvatar } from "./direct";

export function ChannelIcon({ channel, className }: { channel: ChatChannel; className?: string }) {
  if (channel.kind === "direct") {
    return (
      <PeerAvatar name={channel.name} userId={channel.peer_id} className="size-6 text-[10px]" />
    );
  }
  const Icon = channel.archived ? Archive : channel.kind === "project" ? FolderKanban : Hash;
  return <Icon className={cn("size-4 shrink-0", className)} aria-hidden="true" />;
}

/**
 * Рамка раздела. Рядом с широкой боковой панелью второй список каналов не нужен: он открывается
 * целой страницей «Чаты». При узкой панели список стоит рядом с каналом, на телефоне — по одному.
 */
export function ChatFrame({ children }: { children: ReactNode }) {
  const { slug } = useChat();
  const pathname = usePathname();
  const atRoot = pathname === `/w/${slug}/chat`;
  return (
    <div className="-mx-4 -mt-5 -mb-24 flex h-[calc(100dvh-7rem-env(safe-area-inset-bottom))] min-w-0 md:-mx-8 md:-mt-6 md:-mb-10 md:h-[calc(100dvh-3.5rem)] lg:h-[calc(100dvh-1rem)]">
      <div
        className={cn(
          "border-border w-full shrink-0 flex-col md:max-xl:flex md:max-xl:w-[240px] md:max-xl:border-r",
          atRoot ? "flex" : "hidden",
        )}
      >
        <ChannelList wide={atRoot} />
      </div>
      <div className={cn("min-w-0 flex-1", atRoot && "max-md:hidden xl:hidden")}>{children}</div>
    </div>
  );
}

function ChannelList({ wide }: { wide: boolean }) {
  const { slug, channels, role, archived, timezone } = useChat();
  const pathname = usePathname();
  const canManage = !archived && (role === "owner" || role === "admin");
  const Title = wide ? "h1" : "h2";
  const Section = wide ? "h2" : "h3";
  const groups = [
    [
      "Каналы",
      channels.filter((item) => !item.archived && ["general", "custom"].includes(item.kind)),
    ],
    ["Проекты", channels.filter((item) => !item.archived && item.kind === "project")],
    ["Личные", channels.filter((item) => item.kind === "direct" && !item.dormant)],
    ["Архив", channels.filter((item) => item.archived)],
  ] as const;
  // Широкая страница показывает больше, узкая колонка — только имя и счётчик.
  const page = wide ? "xl:mx-auto xl:w-full xl:max-w-[1168px] xl:px-8" : "";
  return (
    <>
      <div
        className={cn(
          "flex h-14 shrink-0 items-center justify-between gap-2 pr-2 pl-4",
          wide && "max-md:pt-2 xl:h-auto xl:pt-6 xl:pb-2",
          page,
        )}
      >
        <Title
          className={cn(
            "font-semibold",
            wide
              ? "text-2xl tracking-[-0.02em] md:max-xl:text-[15px] xl:text-[28px] xl:leading-9 xl:tracking-[-0.025em]"
              : "text-[15px]",
          )}
        >
          Чаты
        </Title>
        {canManage ? <CreateChannelDialog className="pointer-coarse:size-11" /> : null}
      </div>
      <nav aria-label="Каналы" className="min-h-0 flex-1 overflow-y-auto">
        <div className={cn("flex flex-col gap-5 px-2 pt-1 pb-6", page)}>
          {groups.map(([title, items]) =>
            items.length === 0 && title !== "Личные" ? null : (
              <section key={title} aria-label={title}>
                <div className="flex min-h-8 items-center justify-between pl-2">
                  <Section className="text-muted text-xs font-medium">{title}</Section>
                  {title === "Личные" ? (
                    <NewDirectDialog className="text-muted size-7! rounded-lg pointer-coarse:size-11!" />
                  ) : null}
                </div>
                {items.length === 0 ? (
                  <p className="text-muted px-2 text-sm">Напишите коллеге: чат увидите вы двое.</p>
                ) : null}
                <ul className="flex flex-col gap-px">
                  {items.map((channel) => {
                    const href = `/w/${slug}/chat/${channel.id}`;
                    const current = pathname === href;
                    return (
                      <li key={channel.id}>
                        <Link
                          href={href}
                          aria-current={current ? "page" : undefined}
                          className={cn(
                            "flex h-9 items-center gap-2.5 rounded-lg px-2 text-sm transition-colors duration-150 pointer-coarse:h-12",
                            wide && "xl:h-12 xl:gap-3",
                            current ? "bg-surface-muted" : "hover:bg-surface-muted/70",
                            channel.unread > 0 ? "font-semibold" : "font-medium",
                          )}
                        >
                          {channel.kind === "direct" ? (
                            <ChannelIcon channel={channel} />
                          ) : (
                            <span
                              className={cn(
                                "text-muted grid size-6 shrink-0 place-items-center",
                                wide && "bg-surface-muted rounded-md md:max-xl:bg-transparent",
                              )}
                            >
                              <ChannelIcon channel={channel} />
                            </span>
                          )}
                          <span className="min-w-0 flex-1 truncate">{channel.name}</span>
                          {wide && channel.last_message_at ? (
                            <span className="text-muted shrink-0 text-xs font-normal md:max-xl:hidden">
                              {formatDay(channel.last_message_at, timezone)}
                            </span>
                          ) : null}
                          {channel.unread > 0 ? (
                            <span
                              aria-label={plural(
                                channel.unread,
                                "непрочитанное",
                                "непрочитанных",
                                "непрочитанных",
                              )}
                              role="img"
                              className="bg-primary text-on-primary tabular min-w-5 rounded-full px-1.5 text-center text-[11px] leading-5 font-semibold"
                            >
                              {channel.unread > 99 ? "99+" : channel.unread}
                            </span>
                          ) : null}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ),
          )}
        </div>
      </nav>
    </>
  );
}

/** Со списком сбоку раздел сразу открывает общий канал. Иначе список и есть страница. */
export function ChatIndex() {
  const { slug, channels } = useChat();
  const router = useRouter();
  const general = channels.find((channel) => channel.kind === "general")?.id;
  useEffect(() => {
    if (general && window.matchMedia("(min-width: 768px) and (max-width: 1279.98px)").matches) {
      router.replace(`/w/${slug}/chat/${general}`);
    }
  }, [general, router, slug]);
  return null;
}
