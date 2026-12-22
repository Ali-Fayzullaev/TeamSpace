import type { RealtimeChannel } from "@supabase/supabase-js";
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

const TYPING_SEND_MS = 2_000;
const TYPING_SHOW_MS = 5_000;

export type Typing = { userId: string; place: string };

/** Место набора: канал или ветка. Текст сообщения в сигнал не попадает. */
export const typingPlace = (channelId: string, rootId: string | null) =>
  `${channelId}:${rootId ?? ""}`;

/**
 * Присутствие и «Печатает…» в приватной теме. Она отделена от подписки на данные:
 * сбой присутствия не мешает доставке сообщений.
 */
export function usePresence(topic: string, userId: string, onMembersChanged: () => void) {
  const [online, setOnline] = useState<ReadonlySet<string>>(new Set());
  const [typing, setTyping] = useState<Typing[]>([]);
  const channel = useRef<RealtimeChannel | null>(null);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const lastSent = useRef({ place: "", at: 0 });
  const membersChanged = useEffectEvent(onMembersChanged);

  const stopTyping = useCallback((person: string, place: string) => {
    const key = `${person}|${place}`;
    clearTimeout(timers.current.get(key));
    if (!timers.current.delete(key)) return;
    setTyping((current) =>
      current.filter((item) => item.userId !== person || item.place !== place),
    );
  }, []);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    const pending = timers.current;
    let active = true;
    // Ключ — человек, поэтому две вкладки дают одну запись.
    const presence = supabase.channel(topic, {
      config: { private: true, presence: { key: userId } },
    });
    channel.current = presence;
    presence.on("presence", { event: "sync" }, () => {
      setOnline(new Set(Object.keys(presence.presenceState())));
    });
    presence.on("broadcast", { event: "typing" }, ({ payload }) => {
      const { user, place } = (payload ?? {}) as { user?: unknown; place?: unknown };
      if (typeof user !== "string" || typeof place !== "string" || user === userId) return;
      const key = `${user}|${place}`;
      if (!pending.has(key)) setTyping((current) => [...current, { userId: user, place }]);
      clearTimeout(pending.get(key));
      pending.set(
        key,
        setTimeout(() => stopTyping(user, place), TYPING_SHOW_MS),
      );
    });
    // База сообщает в закрытую тему, что состав изменился: проверяем свой доступ и берём новую.
    presence.on("broadcast", { event: "members" }, () => membersChanged());
    void (async () => {
      await supabase.auth.getSession();
      await supabase.realtime.setAuth();
      if (!active) return;
      presence.subscribe((status) => {
        if (status === "SUBSCRIBED") void presence.track({});
        else if (active) setOnline(new Set());
      });
    })();
    return () => {
      active = false;
      channel.current = null;
      for (const timer of pending.values()) clearTimeout(timer);
      pending.clear();
      setTyping([]);
      void supabase.removeChannel(presence);
    };
  }, [topic, userId, stopTyping]);

  const sendTyping = useCallback(
    (place: string) => {
      const now = Date.now();
      const { current } = lastSent;
      // Вне подписки сигнал ушёл бы обычным запросом: он не настолько важен.
      if (channel.current?.state !== "joined") return;
      if (current.place === place && now - current.at < TYPING_SEND_MS) return;
      lastSent.current = { place, at: now };
      void channel.current.send({
        type: "broadcast",
        event: "typing",
        payload: { user: userId, place },
      });
    },
    [userId],
  );

  return { online, typing, sendTyping, stopTyping };
}
