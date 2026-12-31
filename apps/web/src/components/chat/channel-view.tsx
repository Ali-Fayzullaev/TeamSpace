"use client";

import { describeAppError, normalizeDbError } from "@teamspace/contracts";
import {
  Archive,
  ArchiveRestore,
  ArrowUpRight,
  ChevronLeft,
  MoreHorizontal,
  Pin,
  PinOff,
  Search,
  WifiOff,
  X,
} from "@/components/ui/icons";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { GlassPicture } from "@/components/brand/glass-picture";
import { useLive, useOnline } from "@/components/live/live-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/dialog";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { fetchMessages } from "@/lib/chat/api";
import type { FeedState } from "@/lib/chat/feed";
import type { ChatChannel, MessageView } from "@/lib/chat/types";
import { plural } from "@/lib/chat/format";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { ChannelAvatar } from "./channel-list";
import { useChat } from "./chat-provider";
import { Composer } from "./composer";
import { DirectCaption, DirectIntro, DirectTyping } from "./direct";
import { MessageItem } from "./message-item";
import { MessageList } from "./message-list";
import { overFeed } from "./over-feed";
import { PinnedBar } from "./pinned-bar";
import { Subtitle } from "./typing-line";
import { useFeed, useJump } from "./use-feed";

/** Стеклянная панель с лентой. Шапка и поле ввода лежат поверх неё, место под них измеряет over-feed. */
// Лента уходит под поле ввода и кончается за ним: ниже поля текст не выглядывает.
const FEED =
  "glass relative flex flex-col overflow-hidden rounded-[var(--radius-panel)] [--chat-bottom:80px] [--chat-top:64px] [&:has([data-composer])_[role=log]]:[clip-path:inset(0_0_36px)]";
const TOP = "frost border-border absolute inset-x-0 top-0 z-10 border-b";

/** Канал по адресу. Ключ пересоздаёт ленту при переходе в другой канал или по другой ссылке. */
export function ChannelRoute({ channelId, target }: { channelId: string; target: string | null }) {
  const { channels, refreshChannels } = useChat();
  const channel = channels.find((item) => item.id === channelId);
  const missing = !channel;
  useEffect(() => {
    if (missing) void refreshChannels();
  }, [missing, refreshChannels]);
  if (!channel) return <div className="h-full" aria-busy="true" />;
  const view = (
    <ChannelView key={`${channelId}:${target ?? ""}`} channel={channel} target={target} />
  );
  return channel.kind === "direct" ? (
    <DirectTyping channelId={channelId}>{view}</DirectTyping>
  ) : (
    view
  );
}

function ChannelView({ channel, target }: { channel: ChatChannel; target: string | null }) {
  const { role, archived, connection, outbox, members, userId } = useChat();
  const { guest } = useLive();
  const { notify } = useToast();
  const { feed, state } = useFeed(channel.id, null);
  const [thread, setThread] = useState<{ rootId: string; replyTo: MessageView | null } | null>(
    null,
  );
  const [unreadAfter] = useState(() => (channel.unread > 0 ? channel.last_read_at : null));
  const { highlight, setHighlight, spot, jump } = useJump(feed, target);
  const [replyTo, setReplyTo] = useState<MessageView | null>(null);
  const direct = channel.kind === "direct";
  const peerLeft = direct && !members.some((member) => member.user_id === channel.peer_id);
  const writable = !archived && !channel.archived && role !== "viewer" && !peerLeft;
  const section = useRef<HTMLElement>(null);
  // Гость сразу видит первый шаг у последнего сообщения коллеги в чате проекта.
  const suggested =
    guest && channel.kind === "project"
      ? state.items.findLast((item) => item.author_id !== userId && !item.deleted_at)?.id
      : undefined;

  useEffect(() => {
    let active = true;
    if (feed.getState().status === "ready") {
      void feed.resync();
      return;
    }
    void (async () => {
      let row: MessageView | undefined;
      let parent: MessageView | undefined;
      if (target) {
        try {
          [row] = await fetchMessages([target]);
          if (row?.parent_id) [parent] = await fetchMessages([row.parent_id]);
        } catch {
          // Ниже откроются последние сообщения.
        }
        if (!active) return;
        if (row?.channel_id !== channel.id) {
          row = undefined;
          notify({ tone: "info", title: "Сообщение недоступно" });
        }
      }
      if (row && parent) {
        setHighlight(parent.id);
        setThread({ rootId: parent.id, replyTo: null });
      }
      await feed.open(row ? (parent ?? row) : null);
    })();
    return () => {
      active = false;
    };
  }, [feed, target, channel.id, notify, setHighlight]);

  const marked = useRef("");
  const markRead = useCallback(
    (messageId: string) => {
      if (marked.current === messageId) return;
      marked.current = messageId;
      void createSupabaseBrowserClient()
        .rpc("mark_channel_read", { p_channel: channel.id, p_message: messageId })
        .then(({ error }) => {
          if (error) marked.current = "";
        });
    },
    [channel.id],
  );

  const openThread = useCallback((message: MessageView) => {
    setThread({ rootId: message.id, replyTo: null });
  }, []);
  const reply = useCallback((message: MessageView) => {
    setReplyTo(message);
    focusComposer(section.current);
  }, []);
  function closeThread() {
    const rootId = thread?.rootId;
    setThread(null);
    // Панель убирается из DOM, фокус возвращаем к сообщению, от которого её открыли.
    requestAnimationFrame(() =>
      section.current
        ?.querySelector<HTMLElement>(`[data-message="${rootId}"] [data-actions]`)
        ?.focus({ preventScroll: true }),
    );
  }

  return (
    <div className="relative flex h-full min-w-0 gap-3.5">
      <section
        ref={section}
        aria-label={direct ? `Личная переписка: ${channel.name}` : `Канал ${channel.name}`}
        data-feed=""
        className={cn(FEED, "group/chat min-w-0 flex-1")}
      >
        <div ref={overFeed("--chat-top")} className={TOP}>
          <ChannelHeader channel={channel} />
          {connection === "offline" ? (
            <p
              role="status"
              className="bg-warning-soft text-warning flex items-center justify-center gap-2 px-4 py-1.5 text-xs font-medium"
            >
              <WifiOff className="size-3.5 shrink-0" aria-hidden="true" />
              Нет связи. Сообщения обновятся, когда она восстановится.
            </p>
          ) : null}
          <PinnedBar channelId={channel.id} writable={writable} onJump={jump} />
        </div>
        <MessageList
          feed={feed}
          state={state}
          spot={spot}
          outbox={outbox.filter((item) => item.channelId === channel.id && !item.rootId)}
          label={
            direct ? `Сообщения переписки: ${channel.name}` : `Сообщения канала ${channel.name}`
          }
          highlightId={highlight}
          unreadAfter={unreadAfter}
          onSeen={markRead}
          empty={
            direct ? (
              <DirectIntro name={channel.name} writable={writable} />
            ) : (
              <div className="m-auto flex flex-col items-center gap-2 px-6 py-4 text-center">
                <GlassPicture name="chat" className="mb-3" />
                <h2 className="text-xl font-semibold tracking-[-0.02em]">Здесь пока тихо</h2>
                <p className="text-muted text-sm">
                  {writable
                    ? "Напишите первое сообщение. Его увидят все участники пространства."
                    : "Сообщения появятся, когда участники начнут обсуждение."}
                </p>
                {writable ? (
                  <Button className="mt-2" onClick={() => focusComposer(section.current)}>
                    Написать сообщение
                  </Button>
                ) : null}
              </div>
            )
          }
          renderMessage={(message, compact) => (
            <MessageItem
              message={message}
              compact={compact}
              highlighted={message.id === highlight}
              writable={writable}
              suggestTask={message.id === suggested}
              onReply={reply}
              onThread={openThread}
              onJump={jump}
            />
          )}
        />
        {writable ? (
          <Composer
            channelId={channel.id}
            rootId={null}
            replyTo={current(state, replyTo)}
            onCancelReply={() => setReplyTo(null)}
            label={
              direct ? `Сообщение, получатель: ${channel.name}` : `Сообщение в «${channel.name}»`
            }
          />
        ) : (
          <ReadOnlyNote
            text={
              archived || channel.archived
                ? "В архиве, только чтение."
                : peerLeft
                  ? "Собеседник больше не состоит в пространстве. История остаётся у вас."
                  : direct
                    ? "Наблюдатель читает переписку, но не пишет."
                    : "Наблюдатель читает канал, но не пишет в него."
            }
          />
        )}
      </section>
      {thread ? (
        <ThreadPanel
          key={thread.rootId}
          channelId={channel.id}
          rootId={thread.rootId}
          highlightId={target}
          writable={writable}
          onClose={closeThread}
        />
      ) : null}
    </div>
  );
}

const focusComposer = (place: HTMLElement | null) =>
  place?.querySelector<HTMLElement>("[data-composer] textarea")?.focus();

/** Сообщение, на которое отвечают, в его нынешнем виде. На удалённое уже не ответить. */
function current(state: FeedState, message: MessageView | null): MessageView | null {
  const latest = state.items.find((item) => item.id === message?.id) ?? message;
  return latest?.deleted_at ? null : latest;
}

function ReadOnlyNote({ text }: { text: string }) {
  return (
    <p
      ref={overFeed("--chat-bottom")}
      className="frost border-border text-muted absolute inset-x-0 bottom-0 z-10 border-t px-4 py-4 text-center text-sm"
    >
      {text}
    </p>
  );
}

function ChannelHeader({ channel }: { channel: ChatChannel }) {
  const { slug, role, archived, refreshChannels, pinChannel } = useChat();
  const { notify } = useToast();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const canManage =
    channel.kind === "custom" && !archived && (role === "owner" || role === "admin");

  async function setArchived(next: boolean) {
    setPending(true);
    const { error } = await createSupabaseBrowserClient().rpc("set_channel_archived", {
      p_channel: channel.id,
      p_archived: next,
    });
    setPending(false);
    setConfirming(false);
    notify(
      error
        ? {
            tone: "error",
            title: "Канал не изменён",
            description: describeAppError(normalizeDbError(error)),
          }
        : { tone: "success", title: next ? "Канал в архиве" : "Канал восстановлен" },
    );
    void refreshChannels();
  }

  return (
    <header className="flex h-14 shrink-0 items-center gap-2 px-1 md:h-16 md:gap-3 md:pr-3 md:pl-4">
      <Link
        href={`/w/${slug}/chat`}
        aria-label="К списку чатов"
        className="text-muted hover:bg-surface-muted grid size-11 shrink-0 place-items-center rounded-full md:hidden"
      >
        <ChevronLeft className="size-5" aria-hidden="true" />
      </Link>
      <ChannelAvatar channel={channel} className="size-8 text-sm md:size-10" />
      <div className="min-w-0">
        <h1 className="truncate text-base leading-5 font-semibold tracking-[-0.01em] md:text-[17px] md:leading-[22px]">
          {channel.name}
        </h1>
        <Subtitle channelId={channel.id} rootId={null}>
          {channel.kind === "direct" ? <DirectCaption peerId={channel.peer_id} /> : <Audience />}
        </Subtitle>
      </div>
      {channel.archived ? <Badge tone="warning">В архиве</Badge> : null}
      <div className="ml-auto flex shrink-0 items-center md:gap-1">
        <Link
          href={`/w/${slug}/search?channel=${channel.id}`}
          aria-label={channel.kind === "direct" ? "Поиск в переписке" : "Поиск в канале"}
          title={channel.kind === "direct" ? "Поиск в переписке" : "Поиск в канале"}
          className="text-muted hover:bg-surface-muted hover:text-text grid size-9 place-items-center rounded-full pointer-coarse:size-11"
        >
          <Search className="size-4" aria-hidden="true" />
        </Link>
        {channel.project_key ? (
          <Link
            href={`/w/${slug}/projects/${channel.project_key}`}
            className="text-muted hover:bg-surface-muted hover:text-text flex h-9 items-center justify-center gap-1 rounded-full px-3 text-sm font-medium pointer-coarse:h-11 pointer-coarse:min-w-11"
          >
            <span className="max-sm:sr-only">Проект</span>
            <ArrowUpRight className="size-3.5 max-sm:size-4" aria-hidden="true" />
          </Link>
        ) : null}
        {canManage || !channel.archived ? (
          <Menu>
            <MenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label={
                  channel.kind === "direct" ? "Действия с перепиской" : "Действия с каналом"
                }
                className="pointer-coarse:size-11"
              >
                <MoreHorizontal className="size-4" aria-hidden="true" />
              </Button>
            </MenuTrigger>
            <MenuContent label="Действия с чатом">
              {channel.archived ? null : (
                <MenuItem
                  icon={
                    channel.pinned_at ? <PinOff className="size-4" /> : <Pin className="size-4" />
                  }
                  onSelect={() => void pinChannel(channel)}
                >
                  {channel.pinned_at ? "Открепить чат" : "Закрепить чат"}
                </MenuItem>
              )}
              {!canManage ? null : channel.archived ? (
                <MenuItem
                  icon={<ArchiveRestore className="size-4" />}
                  onSelect={() => void setArchived(false)}
                >
                  Восстановить канал
                </MenuItem>
              ) : (
                <MenuItem
                  icon={<Archive className="size-4" />}
                  onSelect={() => setConfirming(true)}
                >
                  Архивировать канал
                </MenuItem>
              )}
            </MenuContent>
          </Menu>
        ) : null}
      </div>
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent
          size="sm"
          title="Архивировать канал?"
          description="Историю можно будет читать, но новые сообщения станут недоступны. Канал можно восстановить."
          footer={
            <>
              <DialogClose asChild>
                <Button variant="secondary">Отмена</Button>
              </DialogClose>
              <Button loading={pending} onClick={() => void setArchived(true)}>
                В архив
              </Button>
            </>
          }
        />
      </Dialog>
    </header>
  );
}

/** Кто читает канал и сколько людей сейчас в сети. Две вкладки одного человека считаются раз. */
function Audience() {
  const { members } = useChat();
  const online = useOnline();
  const people = members.filter((member) => online.has(member.user_id));
  const total = plural(members.length, "участник", "участника", "участников");
  return (
    <p
      title={people.map((member) => member.display_name).join(", ")}
      className="text-muted truncate"
    >
      {people.length > 0 ? `${total}, ${people.length} в сети` : total}
    </p>
  );
}

/** Ветка: рядом с лентой на широком экране, поверх неё на планшете, весь экран на телефоне. */
function ThreadPanel({
  channelId,
  rootId,
  highlightId,
  writable,
  onClose,
}: {
  channelId: string;
  rootId: string;
  highlightId: string | null;
  writable: boolean;
  onClose: () => void;
}) {
  const { outbox } = useChat();
  const { feed, state } = useFeed(channelId, rootId);
  const { highlight, spot, jump } = useJump(feed, highlightId);
  const [replyTo, setReplyTo] = useState<MessageView | null>(null);
  const panel = useRef<HTMLElement>(null);

  useEffect(() => {
    void (feed.getState().status === "ready" ? feed.resync() : feed.open());
  }, [feed]);
  useEffect(() => {
    // Без права записи поля ввода нет: фокус получает сама панель.
    if (!panel.current?.contains(document.activeElement)) panel.current?.focus();
  }, []);

  const reply = (message: MessageView) => {
    setReplyTo(message.id === rootId ? null : message);
    focusComposer(panel.current);
  };

  return (
    <aside
      ref={panel}
      tabIndex={-1}
      aria-label="Ветка"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.defaultPrevented) onClose();
      }}
      data-feed=""
      className={cn(
        FEED,
        "animate-fade-in outline-none max-md:fixed! max-md:inset-0 max-md:z-40 max-md:rounded-none md:w-[380px] md:max-w-full md:shrink-0 md:@max-[52rem]:absolute! md:@max-[52rem]:inset-y-0 md:@max-[52rem]:right-0 md:@max-[52rem]:z-20",
        // Поверх переписки панель сплошная: под ней чужой текст.
        "md:@max-[52rem]:shadow-menu max-md:bg-(--ts-sheet) md:@max-[52rem]:bg-(--ts-sheet)",
      )}
    >
      <header
        ref={overFeed("--chat-top")}
        className={cn(TOP, "flex h-14 items-center justify-between pr-2 pl-4 md:h-16")}
      >
        <div className="min-w-0">
          <h2 className="text-[17px] leading-[22px] font-semibold tracking-[-0.01em]">Ветка</h2>
          <Subtitle channelId={channelId} rootId={rootId} />
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Закрыть ветку"
          className="pointer-coarse:size-11"
          onClick={onClose}
        >
          <X className="size-4" aria-hidden="true" />
        </Button>
      </header>
      <MessageList
        feed={feed}
        state={state}
        outbox={outbox.filter((item) => item.rootId === rootId)}
        label="Ответы в ветке"
        highlightId={highlight}
        spot={spot}
        header={
          state.root ? (
            <div className="border-border mb-1 border-b pb-3">
              <MessageItem
                message={state.root}
                highlighted={state.root.id === highlight}
                writable={writable}
                inThread
                onReply={reply}
                onJump={jump}
              />
            </div>
          ) : null
        }
        empty={<p className="text-muted px-5 py-4 text-sm">Ответов пока нет.</p>}
        renderMessage={(message, compact) => (
          <MessageItem
            message={message}
            compact={compact && !message.reply_to_user_id}
            highlighted={message.id === highlight}
            writable={writable}
            inThread
            onReply={reply}
            onJump={jump}
          />
        )}
      />
      {writable ? (
        <Composer
          channelId={channelId}
          rootId={rootId}
          replyTo={current(state, replyTo)}
          onCancelReply={() => setReplyTo(null)}
          label="Ответить в ветке"
          autoFocus
        />
      ) : null}
    </aside>
  );
}
