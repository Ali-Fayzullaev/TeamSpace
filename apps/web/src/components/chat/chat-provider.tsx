"use client";

import { describeAppError, normalizeDbError, type WorkspaceRole } from "@teamspace/contracts";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { fetchChannels } from "@/lib/chat/api";
import type { ChatChannel, ChatSignal, OutboxItem } from "@/lib/chat/types";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { nullable } from "@/lib/supabase/nullable";
import type { MemberOption } from "@/lib/tasks/types";

type Connection = "connecting" | "online" | "offline";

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
  listen: (listener: (signal: ChatSignal) => void) => () => void;
  emit: (signal: ChatSignal) => void;
  refreshChannels: () => Promise<void>;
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

const POLL_MS = 30_000;
const SEND_TIMEOUT_MS = 15_000;

type Props = Pick<
  ChatContextValue,
  "workspaceId" | "slug" | "timezone" | "userId" | "role" | "archived" | "members" | "channels"
> & { children: ReactNode };

/** Одна подписка Realtime на пространство, счётчики каналов и очередь отправки. */
export function ChatProvider({
  children,
  members: initialMembers,
  channels: initialChannels,
  ...props
}: Props) {
  const { workspaceId, userId } = props;
  const [channels, setChannels] = useState(initialChannels);
  const [members, setMembers] = useState(initialMembers);
  const [connection, setConnection] = useState<Connection>("connecting");
  const [outbox, setOutbox] = useState<OutboxItem[]>([]);
  const listeners = useRef(new Set<(signal: ChatSignal) => void>());
  const knownMembers = useRef(new Set(initialMembers.map((member) => member.user_id)));

  const listen = useCallback((listener: (signal: ChatSignal) => void) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);
  const emit = useCallback((signal: ChatSignal) => {
    for (const listener of listeners.current) listener(signal);
  }, []);

  const channelRequest = useRef(0);
  const refreshChannels = useCallback(async () => {
    const request = ++channelRequest.current;
    try {
      const next = await fetchChannels(workspaceId);
      if (request === channelRequest.current) setChannels(next);
    } catch {
      // Счётчики обновит следующее событие или опрос.
    }
  }, [workspaceId]);

  const refreshMembers = useCallback(async () => {
    const { data } = await createSupabaseBrowserClient().rpc("list_members", {
      p_workspace: workspaceId,
    });
    if (!data) return;
    for (const member of data) knownMembers.current.add(member.user_id);
    setMembers(data.map((member) => ({ ...member, role: member.role as WorkspaceRole })));
  }, [workspaceId]);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    let active = true;
    let countsTimer: ReturnType<typeof setTimeout> | undefined;
    let online = false;

    const updateCounts = () => {
      countsTimer ??= setTimeout(() => {
        countsTimer = undefined;
        void refreshChannels();
      }, 200);
    };
    const resync = () => {
      updateCounts();
      emit({ type: "resync" });
    };
    const setOnline = (next: boolean) => {
      if (!active) return;
      online = next;
      setConnection(next ? "online" : "offline");
    };

    type Row = Record<string, string | null>;
    const watch = (table: string, onRow: (row: Row, event: string) => void) => {
      realtime.on(
        "postgres_changes",
        { event: "*", schema: "public", table, filter: `workspace_id=eq.${workspaceId}` },
        (payload) => {
          // DELETE не проходит через RLS и строк не содержит: физических удалений в чате нет.
          if (payload.eventType !== "DELETE") onRow(payload.new as Row, payload.eventType);
        },
      );
    };
    const realtime = supabase.channel(`workspace:${workspaceId}:chat`);
    watch("messages", (row, event) => {
      if (row.author_id && !knownMembers.current.has(row.author_id)) {
        knownMembers.current.add(row.author_id);
        void refreshMembers();
      }
      emit({
        type: "message",
        id: String(row.id),
        channelId: String(row.channel_id),
        parentId: row.parent_id ?? null,
        inserted: event === "INSERT",
      });
      if (!row.parent_id) updateCounts();
    });
    watch("reactions", (row) => emit({ type: "related", messageId: String(row.message_id) }));
    watch("message_tasks", (row) => emit({ type: "related", messageId: String(row.message_id) }));
    watch("tasks", (row) => emit({ type: "task", taskId: String(row.id) }));
    watch("channel_reads", updateCounts);
    watch("channels", updateCounts);
    // Подписка на базу готова позже, чем канал: события между ними закрывает повторная сверка.
    realtime.on("system", {}, (payload: { extension?: string; status?: string }) => {
      if (payload.extension !== "postgres_changes") return;
      setOnline(payload.status === "ok");
      if (payload.status === "ok") resync();
    });

    void (async () => {
      // Без токена пользователя RLS отфильтрует все события.
      await supabase.auth.getSession();
      await supabase.realtime.setAuth();
      if (!active) return;
      realtime.subscribe((status) => {
        if (status !== "SUBSCRIBED") setOnline(false);
      });
    })();

    const onOffline = () => setOnline(false);
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", resync);
    const poll = setInterval(() => {
      if (!online) resync();
    }, POLL_MS);
    return () => {
      active = false;
      clearTimeout(countsTimer);
      clearInterval(poll);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", resync);
      void supabase.removeChannel(realtime);
    };
  }, [workspaceId, emit, refreshChannels, refreshMembers]);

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
          })
          .abortSignal(AbortSignal.timeout(SEND_TIMEOUT_MS));
        if (error) {
          patch({ state: "failed", error: describeAppError(normalizeDbError(error)) });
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
  const discard = useCallback((clientId: string) => {
    setOutbox((current) => current.filter((entry) => entry.clientId !== clientId));
  }, []);

  const nameOf = useMemo(() => {
    const names = new Map(members.map((member) => [member.user_id, member.display_name]));
    return (id: string | null) =>
      id ? (names.get(id) ?? "Бывший участник") : "Удалённый пользователь";
  }, [members]);

  const value: ChatContextValue = {
    ...props,
    userId,
    members,
    channels,
    connection,
    outbox,
    nameOf,
    listen,
    emit,
    refreshChannels,
    send,
    retry,
    discard,
  };
  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}
