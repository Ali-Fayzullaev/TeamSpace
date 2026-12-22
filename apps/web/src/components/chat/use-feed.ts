"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { feedApi } from "@/lib/chat/api";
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
