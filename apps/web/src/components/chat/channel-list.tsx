"use client";

import { Archive, ChevronRight, Hash, Pin, PinOff, Search } from "@/components/ui/icons";
import { ShellTools } from "@/components/shell/shell-tools";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { DesktopAlertsOffer } from "@/components/personal/desktop-alerts";
import { RoomPicture } from "@/components/brand/room-picture";
import { ProjectTile } from "@/components/projects/color";
import { cn } from "@/components/ui/cn";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { Resizer } from "@/components/ui/resizer";
import { formatListTime, isRead, plural, previewText } from "@/lib/chat/format";
import type { ChatChannel } from "@/lib/chat/types";
import { useChat } from "./chat-provider";
import { CreateChannelDialog } from "./create-channel-dialog";
import { NewDirectDialog, PeerAvatar } from "./direct";
import { Receipt } from "./receipt";

/** Знак чата: фото или инициалы человека, буква проекта, решётка общего канала. */
export function ChannelAvatar({
  channel,
  className = "size-11 text-sm",
}: {
  channel: ChatChannel;
  className?: string;
}) {
  if (channel.kind === "direct") {
    return <PeerAvatar name={channel.name} userId={channel.peer_id} className={className} />;
  }
  if (channel.project_key && channel.project_color && !channel.archived) {
    return (
      <ProjectTile
        projectKey={channel.project_key}
        color={channel.project_color}
        className={cn("rounded-full!", className)}
      />
    );
  }
  const Icon = channel.archived ? Archive : Hash;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid shrink-0 place-items-center rounded-full",
        channel.archived ? "bg-surface-muted text-muted" : "bg-primary-soft text-primary",
        className,
      )}
    >
      <Icon className="size-[45%]" />
    </span>
  );
}

/** Рамка раздела: список чатов и открытая переписка рядом, на телефоне — по одному. */
export function ChatFrame({ children }: { children: ReactNode }) {
  const { slug } = useChat();
  const atRoot = usePathname() === `/w/${slug}/chat`;
  const [query, setQuery] = useState("");
  // Название раздела — заголовок страницы, пока чат не открыт.
  const Title = atRoot ? "h1" : "h2";
  return (
    <div
      data-bare=""
      className="flex h-[calc(100dvh-9.625rem-max(0.75rem,env(safe-area-inset-bottom)))] min-w-0 flex-col gap-3.5 md:h-[calc(100dvh-5.25rem)] lg:h-[calc(100dvh-2rem)]"
    >
      <header className="flex h-11 shrink-0 items-center justify-between gap-4 max-lg:hidden">
        <Title className="text-[28px] leading-9 font-semibold tracking-[-0.03em]">Чаты</Title>
        <div className="flex items-center gap-2.5">
          <ShellTools />
          <NewDirectDialog main className="h-11!" />
        </div>
      </header>
      <div className="flex min-h-0 flex-1 gap-3.5">
        <div
          className={cn(
            "glass relative flex w-full shrink-0 flex-col rounded-[var(--radius-panel)] md:w-[var(--panel-chats,280px)] md:max-w-[calc(100%-360px)] lg:w-[var(--panel-chats,320px)]",
            !atRoot && "max-md:hidden",
          )}
        >
          <ChannelList atRoot={atRoot} query={query} onQuery={setQuery} />
          {/* В узком списке поиска нет, поэтому и отбор снимается. */}
          <Resizer
            panel="chats"
            label="Ширина списка чатов"
            onSmall={() => setQuery("")}
            className="max-md:hidden"
          />
        </div>
        <div className={cn("min-w-0 flex-1 md:@container", atRoot && "max-md:hidden")}>
          {children}
        </div>
      </div>
    </div>
  );
}

const time = (iso: string | null) => (iso ? Date.parse(iso) : 0);

/** Сверху закреплённые, затем чаты со свежими сообщениями, пустые — в конце в том порядке, в каком их отдаёт база. */
const byActivity = (a: ChatChannel, b: ChatChannel) =>
  time(b.pinned_at) - time(a.pinned_at) || time(b.last_message_at) - time(a.last_message_at);

function ChannelList({
  atRoot,
  query,
  onQuery,
}: {
  atRoot: boolean;
  query: string;
  onQuery: (query: string) => void;
}) {
  const { channels, role, archived } = useChat();
  const canManage = !archived && (role === "owner" || role === "admin");
  const needle = query.trim().toLocaleLowerCase("ru");
  const found = channels
    .filter((item) => !item.dormant && item.name.toLocaleLowerCase("ru").includes(needle))
    .sort(byActivity);
  const active = found.filter((item) => !item.archived);
  const old = found.filter((item) => item.archived);
  // Название раздела — заголовок страницы, пока чат не открыт.
  const Title = atRoot ? "h1" : "h2";
  return (
    <>
      <div className="faces:justify-center faces:px-0 flex h-14 shrink-0 items-center justify-between gap-2 pt-1 pr-2 pl-4 lg:hidden">
        <Title className="faces:sr-only text-[22px] font-semibold tracking-[-0.03em]">Чаты</Title>
        <div className="flex">
          {canManage ? <CreateChannelDialog className="faces:hidden" /> : null}
          <NewDirectDialog />
        </div>
      </div>
      <div className="faces:hidden flex shrink-0 items-center gap-1.5 px-3 pb-2 lg:pt-3">
        <label className="bg-card field-focus flex h-10 min-w-0 flex-1 items-center gap-2 rounded-full border border-transparent px-3.5 pointer-coarse:h-11">
          <Search className="text-muted size-4 shrink-0" aria-hidden="true" />
          <span className="sr-only">Найти чат</span>
          <input
            type="search"
            value={query}
            onChange={(event) => onQuery(event.target.value)}
            placeholder="Найти чат"
            className="placeholder:text-muted min-w-0 flex-1 bg-transparent text-sm outline-none pointer-coarse:text-base"
          />
        </label>
        {canManage ? <CreateChannelDialog className="max-lg:hidden" /> : null}
      </div>
      <nav
        aria-label="Чаты"
        className="faces:lg:pt-3 min-h-0 flex-1 [scrollbar-width:thin] overflow-y-auto px-2 pb-4"
      >
        {found.length === 0 ? (
          <p className="text-muted px-3 py-8 text-center text-sm">Такого чата нет</p>
        ) : null}
        <ul className="flex flex-col gap-1">
          {active.map((channel) => (
            <ChannelRow key={channel.id} channel={channel} />
          ))}
        </ul>
        {old.length > 0 ? (
          <details className="group mt-2" open={needle !== "" || undefined}>
            <summary className="text-muted hover:text-text faces:justify-center faces:px-0 flex h-9 cursor-pointer list-none items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium pointer-coarse:h-11">
              <ChevronRight
                className="size-4 transition-transform duration-150 group-open:rotate-90"
                aria-hidden="true"
              />
              <span className="faces:sr-only">Архив</span>
              <span className="tabular font-normal">{old.length}</span>
            </summary>
            <ul className="flex flex-col gap-0.5">
              {old.map((channel) => (
                <ChannelRow key={channel.id} channel={channel} />
              ))}
            </ul>
          </details>
        ) : null}
      </nav>
      <DesktopAlertsOffer />
    </>
  );
}

function ChannelRow({ channel }: { channel: ChatChannel }) {
  const { slug, timezone, userId, nameOf, pinChannel } = useChat();
  const href = `/w/${slug}/chat/${channel.id}`;
  const current = usePathname() === href;
  const preview = previewText(channel, userId, nameOf);
  const link = useRef<HTMLAnchorElement>(null);
  // Место, где нажали правую кнопку: там и открывается меню.
  const [menuAt, setMenuAt] = useState({ left: 0, top: 0 });
  const [menuOpen, setMenuOpen] = useState(false);
  const sent =
    channel.kind === "direct" && channel.last_author_id === userId && !channel.last_deleted;
  return (
    <li
      className="relative"
      onContextMenu={(event) => {
        if (channel.archived) return;
        event.preventDefault();
        const box = event.currentTarget.getBoundingClientRect();
        setMenuAt({ left: event.clientX - box.left, top: event.clientY - box.top });
        setMenuOpen(true);
      }}
    >
      <Link
        ref={link}
        href={href}
        aria-current={current ? "page" : undefined}
        title={channel.name}
        className={cn(
          "faces:justify-center faces:gap-0 faces:px-0 relative flex h-16 items-center gap-3 rounded-[18px] px-2.5 transition-colors duration-150",
          current ? "bg-raised shadow-raised" : "hover:bg-surface-muted",
        )}
      >
        <ChannelAvatar channel={channel} />
        <span className="faces:flex-none min-w-0 flex-1">
          <span className="faces:sr-only flex items-baseline gap-2">
            <span className="min-w-0 flex-1 truncate text-sm leading-5 font-semibold">
              {channel.name}
            </span>
            {sent && channel.last_message_at && channel.last_message_id ? (
              <span className="-mr-1 self-center">
                <Receipt
                  read={isRead(channel, {
                    created_at: channel.last_message_at,
                    id: channel.last_message_id,
                  })}
                />
              </span>
            ) : null}
            {channel.last_message_at ? (
              <time
                dateTime={channel.last_message_at}
                className="text-muted tabular shrink-0 text-xs"
              >
                {formatListTime(channel.last_message_at, timezone)}
              </time>
            ) : null}
          </span>
          <span className="faces:h-0 flex h-5 items-center gap-2">
            <span className="text-muted faces:sr-only min-w-0 flex-1 truncate text-[13px] leading-5">
              {preview || "Сообщений пока нет"}
            </span>
            {channel.unread > 0 ? (
              <span
                aria-label={plural(
                  channel.unread,
                  "непрочитанное",
                  "непрочитанных",
                  "непрочитанных",
                )}
                role="img"
                className={cn(
                  "bg-primary text-on-primary tabular faces:absolute faces:top-1.5 faces:right-1 min-w-5 shrink-0 rounded-full px-1.5 text-center text-[11px] leading-5 font-semibold",
                )}
              >
                {channel.unread > 99 ? "99+" : channel.unread}
              </span>
            ) : channel.pinned_at && !channel.archived ? (
              <Pin role="img" aria-label="Закреплён" className="text-muted faces:hidden size-3.5" />
            ) : null}
          </span>
        </span>
      </Link>
      <Menu open={menuOpen} onOpenChange={setMenuOpen}>
        <MenuTrigger asChild>
          <span
            aria-hidden="true"
            tabIndex={-1}
            className="pointer-events-none absolute size-px"
            style={menuAt}
          />
        </MenuTrigger>
        <MenuContent
          label={`Действия с чатом ${channel.name}`}
          align="start"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            link.current?.focus();
          }}
        >
          <MenuItem
            icon={channel.pinned_at ? <PinOff className="size-4" /> : <Pin className="size-4" />}
            onSelect={() => void pinChannel(channel)}
          >
            {channel.pinned_at ? "Открепить чат" : "Закрепить чат"}
          </MenuItem>
        </MenuContent>
      </Menu>
    </li>
  );
}

/** Чат ещё не выбран. Сам не открывается, иначе его сообщения сразу стали бы прочитанными. */
export function ChatIndex() {
  return (
    <div className="glass flex h-full flex-col items-center justify-center gap-6 rounded-[var(--radius-panel)] px-6">
      <RoomPicture name="table" size="large" />
      <p className="max-w-[16em] text-center text-xl leading-7 font-semibold text-balance">
        Выберите чат, чтобы начать переписку
      </p>
    </div>
  );
}
