"use client";

import { describeAppError, normalizeDbError } from "@teamspace/contracts";
import {
  Archive,
  ArchiveRestore,
  ArrowUpRight,
  ChevronLeft,
  MessagesSquare,
  MoreHorizontal,
  Search,
  WifiOff,
  X,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useOnline } from "@/components/live/live-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/dialog";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { fetchMessages } from "@/lib/chat/api";
import type { ChatChannel, MessageView } from "@/lib/chat/types";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { ChannelIcon } from "./channel-list";
import { useChat } from "./chat-provider";
import { Composer } from "./composer";
import { DirectCaption, DirectIntro, DirectTyping } from "./direct";
import { MessageItem } from "./message-item";
import { MessageList } from "./message-list";
import { PersonAvatar } from "./person-avatar";
import { useFeed } from "./use-feed";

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
  const { role, archived, connection, outbox, members } = useChat();
  const { notify } = useToast();
  const { feed, state } = useFeed(channel.id, null);
  const [thread, setThread] = useState<{ rootId: string; replyTo: MessageView | null } | null>(
    null,
  );
  const [unreadAfter] = useState(() => (channel.unread > 0 ? channel.last_read_at : null));
  const [highlight, setHighlight] = useState(target);
  const direct = channel.kind === "direct";
  const peerLeft = direct && !members.some((member) => member.user_id === channel.peer_id);
  const writable = !archived && !channel.archived && role !== "viewer" && !peerLeft;
  const section = useRef<HTMLElement>(null);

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
  }, [feed, target, channel.id, notify]);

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
  function closeThread() {
    const rootId = thread?.rootId;
    setThread(null);
    // Панель убирается из DOM, фокус возвращаем к сообщению, от которого её открыли.
    requestAnimationFrame(() =>
      section.current
        ?.querySelector<HTMLElement>(`[data-message="${rootId}"] [aria-haspopup="menu"]:last-child`)
        ?.focus({ preventScroll: true }),
    );
  }

  return (
    <div className="relative flex h-full min-w-0">
      <section
        ref={section}
        aria-label={direct ? `Личная переписка: ${channel.name}` : `Канал ${channel.name}`}
        className="flex min-w-0 flex-1 flex-col"
      >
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
        <MessageList
          feed={feed}
          state={state}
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
              <div className="m-auto flex flex-col items-center gap-2 px-6 text-center">
                <MessagesSquare className="text-muted size-8" aria-hidden="true" />
                <h2 className="text-base font-semibold">Здесь пока тихо</h2>
                <p className="text-muted text-sm">
                  {writable
                    ? "Напишите первое сообщение. Его увидят все участники пространства."
                    : "Сообщения появятся, когда участники начнут обсуждение."}
                </p>
              </div>
            )
          }
          renderMessage={(message, compact) => (
            <MessageItem
              message={message}
              compact={compact}
              highlighted={message.id === highlight}
              writable={writable}
              onReply={openThread}
            />
          )}
        />
        {writable ? (
          <Composer
            channelId={channel.id}
            rootId={null}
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

function ReadOnlyNote({ text }: { text: string }) {
  return <p className="border-border text-muted border-t px-4 py-4 text-center text-sm">{text}</p>;
}

function ChannelHeader({ channel }: { channel: ChatChannel }) {
  const { slug, role, archived, refreshChannels } = useChat();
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
    <header className="border-border bg-surface flex h-14 shrink-0 items-center gap-2 border-b px-2 md:px-5">
      <Link
        href={`/w/${slug}/chat`}
        aria-label="К списку каналов"
        className="text-muted hover:bg-surface-muted grid size-11 shrink-0 place-items-center rounded-lg md:hidden"
      >
        <ChevronLeft className="size-5" aria-hidden="true" />
      </Link>
      <ChannelIcon channel={channel} className="text-muted" />
      <div className="min-w-0">
        <h2 className="truncate text-base leading-5 font-semibold">{channel.name}</h2>
        {channel.kind === "direct" ? <DirectCaption peerId={channel.peer_id} /> : null}
      </div>
      {channel.archived ? <Badge tone="warning">В архиве</Badge> : null}
      <div className="ml-auto flex shrink-0 items-center gap-1">
        {channel.kind === "direct" ? null : <OnlinePeople />}
        <Link
          href={`/w/${slug}/search?channel=${channel.id}`}
          aria-label={channel.kind === "direct" ? "Поиск в переписке" : "Поиск в канале"}
          title={channel.kind === "direct" ? "Поиск в переписке" : "Поиск в канале"}
          className="text-muted hover:bg-surface-muted hover:text-text grid size-9 place-items-center rounded-lg pointer-coarse:size-11"
        >
          <Search className="size-4" aria-hidden="true" />
        </Link>
        {channel.project_key ? (
          <Link
            href={`/w/${slug}/projects/${channel.project_key}`}
            className="text-muted hover:bg-surface-muted hover:text-text flex h-9 items-center gap-1 rounded-lg px-2.5 text-sm font-medium pointer-coarse:h-11"
          >
            Проект
            <ArrowUpRight className="size-3.5" aria-hidden="true" />
          </Link>
        ) : null}
        {canManage ? (
          <Menu>
            <MenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Действия с каналом"
                className="pointer-coarse:size-11"
              >
                <MoreHorizontal className="size-4" aria-hidden="true" />
              </Button>
            </MenuTrigger>
            <MenuContent label="Действия с каналом">
              {channel.archived ? (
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

const FACES = 4;

/** Кто сейчас в пространстве. Две вкладки одного человека дают один аватар. */
function OnlinePeople() {
  const { members } = useChat();
  const online = useOnline();
  const people = members.filter((member) => online.has(member.user_id));
  if (people.length === 0) return null;
  const names = people.map((member) => member.display_name).join(", ");
  return (
    <div
      role="img"
      aria-label={`Сейчас в сети: ${names}`}
      title={`Сейчас в сети: ${names}`}
      className="mr-1 flex items-center max-sm:hidden"
    >
      {people.slice(0, FACES).map((member) => (
        <PersonAvatar
          key={member.user_id}
          name={member.display_name}
          userId={member.user_id}
          className="ring-surface -ml-1.5 size-7 text-[10px] ring-2"
        />
      ))}
      {people.length > FACES ? (
        <span className="text-muted tabular ml-1.5 text-xs">+{people.length - FACES}</span>
      ) : null}
    </div>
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
    panel.current?.querySelector("textarea")?.focus();
  };

  return (
    <aside
      ref={panel}
      tabIndex={-1}
      aria-label="Ветка"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.defaultPrevented) onClose();
      }}
      className="border-border bg-background animate-fade-in md:max-xl:shadow-menu flex min-w-0 flex-col outline-none max-md:fixed max-md:inset-0 max-md:z-40 md:border-l md:max-xl:absolute md:max-xl:inset-y-0 md:max-xl:right-0 md:max-xl:z-10 md:max-xl:w-[400px] xl:w-[380px] xl:shrink-0"
    >
      <header className="border-border bg-surface flex h-14 shrink-0 items-center justify-between border-b pr-2 pl-4">
        <h2 className="text-base font-semibold">Ветка</h2>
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
        highlightId={highlightId}
        header={
          state.root ? (
            <div className="border-border mb-2 border-b pb-3">
              <MessageItem message={state.root} writable={writable} inThread onReply={reply} />
            </div>
          ) : null
        }
        empty={<p className="text-muted px-5 py-4 text-sm">Ответов пока нет.</p>}
        renderMessage={(message, compact) => (
          <MessageItem
            message={message}
            compact={compact && !message.reply_to_user_id}
            highlighted={message.id === highlightId}
            writable={writable}
            inThread
            onReply={reply}
          />
        )}
      />
      {writable ? (
        <Composer
          channelId={channelId}
          rootId={rootId}
          replyTo={replyTo}
          onCancelReply={() => setReplyTo(null)}
          label="Ответить в ветке"
          autoFocus
        />
      ) : null}
    </aside>
  );
}
