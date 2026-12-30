"use client";

import { ArrowDown } from "@/components/ui/icons";
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { dayKey, formatDay } from "@/lib/chat/format";
import type { FeedState, MessageFeed } from "@/lib/chat/feed";
import type { MessageView, OutboxItem } from "@/lib/chat/types";
import { useChat } from "./chat-provider";
import { PendingMessage } from "./pending-message";
import type { Spot } from "./use-feed";

const GROUP_MS = 5 * 60_000;
const NEAR = 48;

const distance = (box: HTMLElement) => box.scrollHeight - box.scrollTop - box.clientHeight;

type Props = {
  feed: MessageFeed;
  state: FeedState;
  outbox: OutboxItem[];
  label: string;
  highlightId?: string | null;
  /** Сообщение, к которому нужно перейти сейчас. */
  spot?: Spot | null;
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
  const { feed, state, outbox, label, highlightId, spot, unreadAfter, header, empty, onSeen } =
    props;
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

  useLayoutEffect(() => {
    const row = spot && box.current?.querySelector(`[data-message="${spot.id}"]`);
    if (!row) return;
    // Лента перестаёт следовать за концом, иначе она тут же вернулась бы вниз.
    stick.current = false;
    row.scrollIntoView({ block: "center" });
    anchor.current = { id: spot.id, top: row.getBoundingClientRect().top };
  }, [spot]);

  // Высота меняется, когда открывается клавиатура, растёт поле ввода, загружается снимок
  // или под сообщением появляется ошибка отправки.
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      if (stick.current) element.scrollTop = element.scrollHeight;
    });
    observer.observe(element);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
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
        className="h-full scroll-pt-(--chat-top) scroll-pb-(--chat-bottom) [scrollbar-width:thin] overflow-x-hidden overflow-y-auto overscroll-contain rounded-[inherit] [overflow-anchor:none]"
      >
        <div className="mx-auto flex min-h-full w-full max-w-[860px] flex-col pt-[calc(var(--chat-top)+8px)] pb-[calc(var(--chat-bottom)+8px)]">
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
                  <p
                    data-unread=""
                    className="before:bg-border after:bg-border mx-3 my-2 flex items-center gap-3 py-1 text-xs font-semibold before:h-px before:flex-1 after:h-px after:flex-1 md:mx-4"
                  >
                    Новые
                  </p>
                ) : null}
                {props.renderMessage(message, compact)}
              </Fragment>
            );
          })}
          {pending.map((item) => (
            <PendingMessage key={item.clientId} item={item} />
          ))}
        </div>
      </div>
      {!atBottom ? (
        <Button
          size="icon"
          variant="secondary"
          aria-label={fresh > 0 ? `К последним, новых: ${fresh}` : "К последним"}
          title="К последним"
          onClick={() => void toLatest()}
          className="frost shadow-menu animate-fade-in absolute right-4 bottom-[calc(var(--chat-bottom)+12px)] pointer-coarse:size-11!"
        >
          <ArrowDown className="size-4" aria-hidden="true" />
          {fresh > 0 ? (
            <span className="bg-primary text-on-primary tabular absolute -top-1.5 min-w-5 rounded-full px-1.5 text-[11px] leading-5 font-semibold">
              {fresh > 99 ? "99+" : fresh}
            </span>
          ) : null}
        </Button>
      ) : null}
    </div>
  );
}

function Divider({ children }: { children: ReactNode }) {
  return (
    <p className="bg-card text-muted mx-auto mt-4 mb-1 rounded-full px-3 py-1 text-xs font-medium">
      {children}
    </p>
  );
}

function FeedSkeleton() {
  return (
    <div className="mt-auto flex flex-col gap-2 px-3 md:px-4">
      {["w-1/2", "w-2/5 self-end", "w-3/5", "w-1/3", "w-1/2 self-end"].map((shape) => (
        <Skeleton key={shape} className={`h-10 rounded-2xl ${shape}`} />
      ))}
    </div>
  );
}
