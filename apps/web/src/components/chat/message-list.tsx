"use client";

import { ArrowDown } from "lucide-react";
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { dayKey, formatDay } from "@/lib/chat/format";
import type { FeedState, MessageFeed } from "@/lib/chat/feed";
import type { MessageView, OutboxItem } from "@/lib/chat/types";
import { useChat } from "./chat-provider";
import { PendingMessage } from "./pending-message";

const GROUP_MS = 5 * 60_000;
const NEAR = 48;

const distance = (box: HTMLElement) => box.scrollHeight - box.scrollTop - box.clientHeight;

type Props = {
  feed: MessageFeed;
  state: FeedState;
  outbox: OutboxItem[];
  label: string;
  highlightId?: string | null;
  /** Граница прочтения на момент открытия: после неё ставится разделитель. */
  unreadAfter?: string | null;
  header?: ReactNode;
  empty: ReactNode;
  onSeen?: (messageId: string) => void;
  renderMessage: (message: MessageView, compact: boolean) => ReactNode;
};

/**
 * Лента с устойчивой прокруткой. Внизу она следует за новыми сообщениями, а при чтении истории
 * удерживает на месте верхнее видимое сообщение, что бы ни изменилось вокруг.
 */
export function MessageList(props: Props) {
  const { feed, state, outbox, label, highlightId, unreadAfter, header, empty, onSeen } = props;
  const { timezone, userId } = useChat();
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const placed = useRef(false);
  const anchor = useRef<{ id: string; top: number } | null>(null);
  const [atBottom, setAtBottom] = useState(true);
  const [leftAt, setLeftAt] = useState("");

  const { items, status, hasOlder, hasNewer } = state;
  const newest = items.at(-1);
  const delivered = new Set(items.map((item) => item.client_id));
  const pending = outbox.filter((item) => !delivered.has(item.clientId));
  const firstUnread = unreadAfter
    ? items.find((item) => item.created_at > unreadAfter && item.author_id !== userId)?.id
    : undefined;
  const fresh = atBottom
    ? 0
    : state.missed +
      items.filter((item) => item.created_at > leftAt && item.author_id !== userId).length;

  // Собственная отправка всегда возвращает к концу ленты.
  const sentCount = useRef(outbox.length);
  useLayoutEffect(() => {
    if (outbox.length > sentCount.current) stick.current = true;
    sentCount.current = outbox.length;
  }, [outbox.length]);

  useLayoutEffect(() => {
    const element = box.current;
    if (!element || status !== "ready") return;
    if (!placed.current) {
      placed.current = true;
      const target =
        (highlightId && element.querySelector(`[data-message="${highlightId}"]`)) ||
        element.querySelector("[data-unread]");
      if (target) {
        target.scrollIntoView({ block: highlightId ? "center" : "start" });
        stick.current = distance(element) < NEAR && !hasNewer;
      }
    }
    if (stick.current) element.scrollTop = element.scrollHeight;
    else if (anchor.current) {
      const row = element.querySelector(`[data-message="${anchor.current.id}"]`);
      if (row) element.scrollTop += row.getBoundingClientRect().top - anchor.current.top;
    }
  }, [items, pending.length, status, hasNewer, highlightId]);

  // Высота меняется при появлении клавиатуры и росте поля ввода.
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      if (stick.current) element.scrollTop = element.scrollHeight;
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  function onScroll() {
    const element = box.current;
    if (!element || !placed.current) return;
    const bottom = distance(element) < NEAR && !hasNewer;
    stick.current = bottom;
    if (atBottom && !bottom) setLeftAt(newest?.created_at ?? "");
    if (atBottom !== bottom) setAtBottom(bottom);
    const top = element.getBoundingClientRect().top;
    anchor.current = null;
    for (const row of element.querySelectorAll<HTMLElement>("[data-message]")) {
      const rect = row.getBoundingClientRect();
      if (rect.bottom > top) {
        anchor.current = { id: row.dataset.message ?? "", top: rect.top };
        break;
      }
    }
    if (hasOlder && element.scrollTop < 400) void feed.loadOlder();
    if (hasNewer && distance(element) < 400) void feed.loadNewer();
  }

  // Прочитанным считается то, что действительно видно: вкладка активна и лента внизу.
  const newestId = newest?.id;
  useEffect(() => {
    if (!onSeen || !newestId || hasNewer) return;
    const check = () => {
      const element = box.current;
      if (element && document.visibilityState === "visible" && distance(element) < NEAR) {
        onSeen(newestId);
      }
    };
    check();
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, [onSeen, newestId, hasNewer, atBottom]);

  async function toLatest() {
    if (hasNewer) {
      anchor.current = null;
      stick.current = true;
      await feed.open();
    }
    const element = box.current;
    if (element) element.scrollTop = element.scrollHeight;
  }

  return (
    <div className="relative min-h-0 flex-1">
      <div
        ref={box}
        onScroll={onScroll}
        role="log"
        aria-label={label}
        aria-busy={status === "loading"}
        tabIndex={0}
        className="flex h-full flex-col overflow-x-hidden overflow-y-auto overscroll-contain py-3 [overflow-anchor:none]"
      >
        {header}
        {status === "loading" ? <FeedSkeleton /> : null}
        {status === "error" ? (
          <div className="m-auto flex flex-col items-center gap-3 px-6 text-center">
            <p className="text-sm">Не удалось загрузить сообщения.</p>
            <Button variant="secondary" size="sm" onClick={() => void feed.open()}>
              Повторить
            </Button>
          </div>
        ) : null}
        {status === "ready" && items.length === 0 && pending.length === 0 ? empty : null}
        {/* Короткая переписка прижата к полю ввода. */}
        {items.length > 0 && !header ? <div className="mt-auto" /> : null}
        {items.map((message, index) => {
          const previous = items[index - 1];
          const newDay =
            !previous ||
            dayKey(previous.created_at, timezone) !== dayKey(message.created_at, timezone);
          const unread = message.id === firstUnread;
          const compact =
            !newDay &&
            !unread &&
            !previous.deleted_at &&
            previous.author_id === message.author_id &&
            Date.parse(message.created_at) - Date.parse(previous.created_at) < GROUP_MS;
          return (
            <Fragment key={message.id}>
              {newDay && !(index === 0 && hasOlder) ? (
                <Divider>{formatDay(message.created_at, timezone)}</Divider>
              ) : null}
              {unread ? (
                <div
                  data-unread=""
                  className="text-danger flex items-center gap-3 px-4 py-2 text-xs font-medium md:px-5"
                >
                  Новые
                  <span className="bg-danger/40 h-px flex-1" />
                </div>
              ) : null}
              {props.renderMessage(message, compact)}
            </Fragment>
          );
        })}
        {pending.map((item) => (
          <PendingMessage key={item.clientId} item={item} />
        ))}
      </div>
      {!atBottom ? (
        <Button
          size="sm"
          variant={fresh > 0 ? "primary" : "secondary"}
          onClick={() => void toLatest()}
          className="shadow-menu animate-fade-in absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full active:translate-y-0 pointer-coarse:h-11"
        >
          <ArrowDown className="size-3.5" aria-hidden="true" />
          {fresh > 0 ? `Новые сообщения (${fresh})` : "К последним"}
        </Button>
      ) : null}
    </div>
  );
}

function Divider({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 px-4 py-2 md:px-5">
      <span className="bg-border h-px flex-1" />
      <span className="text-muted text-xs font-medium">{children}</span>
      <span className="bg-border h-px flex-1" />
    </div>
  );
}

function FeedSkeleton() {
  return (
    <div className="mt-auto flex flex-col gap-5 px-4 md:px-5">
      {["w-2/3", "w-1/2", "w-3/4", "w-2/5"].map((width) => (
        <div key={width} className="flex gap-3">
          <Skeleton className="size-9 shrink-0 rounded-full" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-3.5 w-28" />
            <Skeleton className={`h-3.5 ${width}`} />
          </div>
        </div>
      ))}
    </div>
  );
}
