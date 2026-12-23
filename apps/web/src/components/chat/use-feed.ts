"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useToast } from "@/components/ui/toast";
import { feedApi, fetchMessages } from "@/lib/chat/api";
import { MessageFeed } from "@/lib/chat/feed";
import { useChat } from "./chat-provider";

/** Лента канала или ветки: создаётся один раз и слушает общие сигналы пространства. */
export function useFeed(channelId: string, parentId: string | null) {
  const { listen } = useChat();
  const [feed] = useState(() => new MessageFeed(feedApi(channelId, parentId), channelId, parentId));
  const state = useSyncExternalStore(feed.subscribe, feed.getState, feed.getState);
  useEffect(() => listen(feed.handle), [listen, feed]);
  return { feed, state };
}

const FLASH_MS = 2000;

/** Место, к которому лента прокручивается по просьбе. Новый объект — новая просьба. */
export type Spot = { id: string };

/** Переход к сообщению ленты: если оно не загружено, лента открывается вокруг него. */
export function useJump(feed: MessageFeed, initial: string | null) {
  const { notify } = useToast();
  const [highlight, setHighlight] = useState(initial);
  const [spot, setSpot] = useState<Spot | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const jump = useCallback(
    async (id: string) => {
      const { items, root } = feed.getState();
      if (root?.id !== id && !items.some((item) => item.id === id)) {
        const [row] = await fetchMessages([id]).catch(() => []);
        if (!row) {
          notify({ tone: "info", title: "Сообщение недоступно" });
          return;
        }
        await feed.open(row);
      }
      setSpot({ id });
      setHighlight(id);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setHighlight(null), FLASH_MS);
    },
    [feed, notify],
  );
  return { highlight, setHighlight, spot, jump };
}
