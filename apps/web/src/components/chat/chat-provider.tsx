"use client";

import { describeAppError, normalizeDbError, type WorkspaceRole } from "@teamspace/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLive, type Connection } from "@/components/live/live-provider";
import { useToast } from "@/components/ui/toast";
import { useUnsavedWarning } from "@/components/ui/use-unsaved-warning";
import { fetchChannels } from "@/lib/chat/api";
import type { ChatChannel, ChatSignal, MessageView, OutboxItem } from "@/lib/chat/types";
import { channelsKey } from "@/lib/live/members";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { nullable } from "@/lib/supabase/nullable";
import type { MemberOption } from "@/lib/tasks/types";

type ChatContextValue = {
  workspaceId: string;
  slug: string;
  timezone: string;
  userId: string;
  role: WorkspaceRole;
  archived: boolean;
  members: MemberOption[];
  channels: ChatChannel[];
  connection: Connection;
  outbox: OutboxItem[];
  nameOf: (userId: string | null) => string;
  /** Кого можно упомянуть: в личной переписке только двух её участников. */
  audienceOf: (channelId: string) => MemberOption[];
  isDirect: (channelId: string) => boolean;
  listen: (listener: (signal: ChatSignal) => void) => () => void;
  emit: (signal: ChatSignal) => void;
  refreshChannels: () => Promise<void>;
  /** Закрепляет чат у себя наверху списка или возвращает на место. */
  pinChannel: (channel: ChatChannel) => Promise<void>;
  /** Закрепляет сообщение для всех, кто видит чат, или открепляет его. */
  pinMessage: (message: MessageView) => Promise<void>;
  send: (item: Omit<OutboxItem, "clientId" | "state" | "error">) => void;
  retry: (clientId: string) => void;
  discard: (clientId: string) => void;
};

const ChatContext = createContext<ChatContextValue | null>(null);

export function useChat(): ChatContextValue {
  const value = useContext(ChatContext);
  if (!value) throw new Error("useChat должен использоваться внутри ChatProvider");
  return value;
}

const SEND_TIMEOUT_MS = 15_000;

/** Сигналы и счётчики каналов из общей подписки, очередь отправки сообщений. */
export function ChatProvider({
  children,
  channels: initialChannels,
}: {
  channels: ChatChannel[];
  children: ReactNode;
}) {
  const live = useLive();
  const { workspaceId, listen: listenLive } = live;
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const { data: channels } = useQuery({
    queryKey: channelsKey(workspaceId),
    queryFn: () => fetchChannels(workspaceId),
    initialData: initialChannels,
  });
  const [outbox, setOutbox] = useState<OutboxItem[]>([]);
  const listeners = useRef(new Set<(signal: ChatSignal) => void>());

  const listen = useCallback((listener: (signal: ChatSignal) => void) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);
  const emit = useCallback((signal: ChatSignal) => {
    for (const listener of listeners.current) listener(signal);
  }, []);

  const refreshChannels = useCallback(
    () => queryClient.invalidateQueries({ queryKey: channelsKey(workspaceId) }),
    [queryClient, workspaceId],
  );

  useEffect(
    () =>
      listenLive((event) => {
        if (event.type === "resync") {
          emit(event);
          return;
        }
        const { table, row, inserted } = event;
        if (table === "messages") {
          emit({
            type: "message",
            id: String(row.id),
            channelId: String(row.channel_id),
            parentId: row.parent_id ?? null,
            inserted,
            pinned: Boolean(row.pinned_at),
          });
        } else if (table === "reactions" || table === "message_tasks") {
          emit({ type: "related", messageId: String(row.message_id) });
        } else if (table === "tasks") emit({ type: "task", taskId: String(row.id) });
      }),
    [listenLive, emit],
  );

  // Сообщения уходят по одному, иначе при плохой связи второе может обогнать первое.
  const chain = useRef<Promise<void>>(Promise.resolve());
  const deliver = useCallback(
    (item: OutboxItem) => {
      const patch = (next: Partial<OutboxItem>) =>
        setOutbox((current) =>
          current.map((entry) =>
            entry.clientId === item.clientId ? { ...entry, ...next } : entry,
          ),
        );
      chain.current = chain.current.then(async () => {
        const { data, error } = await createSupabaseBrowserClient()
          .rpc("send_message", {
            p_channel: item.channelId,
            p_parent: nullable(item.parentId),
            p_body: item.body,
            p_client_id: item.clientId,
            p_uploads: item.files.map((file) => file.id),
            ...(item.quote ? { p_quote: item.quote.id } : {}),
          })
          .abortSignal(AbortSignal.timeout(SEND_TIMEOUT_MS));
        if (error) {
          const appError = normalizeDbError(error);
          patch({
            state: "failed",
            error: describeAppError(appError),
            unconfirmed: appError.code === "TEMPORARY_FAILURE",
          });
          return;
        }
        patch({ state: "sent", error: undefined });
        emit({
          type: "message",
          id: data,
          channelId: item.channelId,
          parentId: item.rootId,
          inserted: false,
        });
        // К этому времени строка из базы уже в ленте; до неё показывается эта копия.
        setTimeout(
          () => setOutbox((current) => current.filter((entry) => entry.clientId !== item.clientId)),
          10_000,
        );
      });
    },
    [emit],
  );

  const send = useCallback<ChatContextValue["send"]>(
    (draft) => {
      const item: OutboxItem = { ...draft, clientId: crypto.randomUUID(), state: "sending" };
      setOutbox((current) => [...current, item]);
      deliver(item);
    },
    [deliver],
  );
  const retry = useCallback(
    (clientId: string) => {
      const item = outbox.find((entry) => entry.clientId === clientId && entry.state === "failed");
      if (!item) return;
      setOutbox((current) =>
        current.map((entry) =>
          entry.clientId === clientId ? { ...entry, state: "sending", error: undefined } : entry,
        ),
      );
      // Тот же clientId: если первый запрос всё же дошёл, база вернёт уже созданное сообщение.
      deliver(item);
    },
    [deliver, outbox],
  );

  // Связь вернулась: сверяем отправки без ответа сервера по прежнему clientId.
  const reconcile = useEffectEvent(() => {
    for (const item of outbox)
      if (item.state === "failed" && item.unconfirmed) retry(item.clientId);
  });
  useEffect(
    () =>
      listenLive((event) => {
        if (event.type === "resync" && navigator.onLine) reconcile();
      }),
    [listenLive],
  );

  useUnsavedWarning(outbox.some((item) => item.state !== "sent"));

  const discard = useCallback((clientId: string) => {
    setOutbox((current) => current.filter((entry) => entry.clientId !== clientId));
  }, []);

  const pinChannel = async (channel: ChatChannel) => {
    const { error } = await createSupabaseBrowserClient().rpc("set_channel_pin", {
      p_channel: channel.id,
      p_pinned: !channel.pinned_at,
    });
    if (error) {
      notify({
        tone: "error",
        title: channel.pinned_at ? "Чат не откреплён" : "Чат не закреплён",
        description: describeAppError(normalizeDbError(error)),
      });
    }
    await refreshChannels();
  };

  const pinMessage = async (message: MessageView) => {
    const pinned = !message.pinned_at;
    const { error } = await createSupabaseBrowserClient().rpc("set_message_pin", {
      p_message: message.id,
      p_pinned: pinned,
    });
    // Об успехе скажет сама строка закреплённых.
    if (error) {
      notify({
        tone: "error",
        title: pinned ? "Сообщение не закреплено" : "Сообщение не откреплено",
        description: describeAppError(normalizeDbError(error)),
      });
    }
    emit({
      type: "message",
      id: message.id,
      channelId: message.channel_id,
      parentId: message.parent_id,
      inserted: false,
      pinned,
    });
  };

  const isDirect = (channelId: string) =>
    channels.some((channel) => channel.id === channelId && channel.kind === "direct");
  const audienceOf = (channelId: string) => {
    const channel = channels.find((item) => item.id === channelId);
    return channel?.kind === "direct"
      ? live.members.filter((member) => [channel.peer_id, live.userId].includes(member.user_id))
      : live.members;
  };

  const value: ChatContextValue = {
    workspaceId,
    slug: live.slug,
    timezone: live.timezone,
    userId: live.userId,
    role: live.role,
    archived: live.archived,
    members: live.members,
    connection: live.connection,
    nameOf: live.nameOf,
    audienceOf,
    isDirect,
    channels,
    outbox,
    listen,
    emit,
    refreshChannels,
    pinChannel,
    pinMessage,
    send,
    retry,
    discard,
  };
  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}
