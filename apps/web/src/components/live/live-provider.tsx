"use client";

import type { WorkspaceRole } from "@teamspace/contracts";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { clearDrafts } from "@/lib/chat/drafts";
import {
  channelsKey,
  fetchMembers,
  membersKey,
  myTasksKey,
  notificationsKey,
  projectsKey,
  signAvatars,
  type MemberView,
} from "@/lib/live/members";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { typingPlace, usePresence, type Typing } from "./use-presence";

export type Connection = "connecting" | "online" | "offline";

const TABLES = [
  "messages",
  "reactions",
  "message_tasks",
  "channel_reads",
  "channels",
  "tasks",
  "task_comments",
  "projects",
  "workspace_members",
] as const;
export type LiveTable = (typeof TABLES)[number] | "notifications" | "workspaces";

type Row = Record<string, string | null>;

/** Сигнал об изменении. Данные всегда перечитываются из базы под правами пользователя. */
export type LiveEvent =
  { type: "change"; table: LiveTable; row: Row; inserted: boolean } | { type: "resync" };

type LiveContextValue = {
  workspaceId: string;
  slug: string;
  userId: string;
  role: WorkspaceRole;
  /** Вход без регистрации: приглашений и загрузки файлов нет. */
  guest: boolean;
  archived: boolean;
  /** Зона профиля: в ней показывается время. */
  timezone: string;
  members: MemberView[];
  connection: Connection;
  nameOf: (userId: string | null) => string;
  avatarOf: (userId: string | null | undefined) => string | undefined;
  listen: (listener: (event: LiveEvent) => void) => () => void;
  /** Номер последнего сигнала: по нему скрытая страница узнаёт, что пропустила изменения. */
  signalCount: () => number;
};

const LiveContext = createContext<LiveContextValue | null>(null);
const OnlineContext = createContext<ReadonlySet<string>>(new Set());
/** Личная переписка подменяет этот контекст своей закрытой темой. */
export const TypingContext = createContext<{
  typing: Typing[];
  sendTyping: (place: string) => void;
}>({ typing: [], sendTyping: () => {} });

export function useLive(): LiveContextValue {
  const value = useContext(LiveContext);
  if (!value) throw new Error("useLive должен использоваться внутри LiveProvider");
  return value;
}

/** Ссылка на фото. Вне пространства (страница дизайн-системы) остаются инициалы. */
export function useAvatarUrl(userId: string | null | undefined): string | undefined {
  return useContext(LiveContext)?.avatarOf(userId);
}

export const useOnline = () => useContext(OnlineContext);
export const useTyping = () => useContext(TypingContext);

const POLL_MS = 30_000;
const COUNTS_MS = 200;
const AVATAR_REFRESH_MS = 50 * 60_000;

type Props = Pick<
  LiveContextValue,
  "workspaceId" | "slug" | "userId" | "role" | "guest" | "archived" | "timezone" | "members"
> & { presenceTopic: string; children: ReactNode };

/** Единственная подписка Realtime на пространство: сигналы таблиц, связь, присутствие и состав. */
export function LiveProvider({
  children,
  members: initialMembers,
  presenceTopic,
  ...props
}: Props) {
  const { workspaceId, userId, role } = props;
  const router = useRouter();
  const queryClient = useQueryClient();
  const [connection, setConnection] = useState<Connection>("connecting");
  const [topic, setTopic] = useState(presenceTopic);

  const { data: members } = useQuery({
    queryKey: membersKey(workspaceId),
    queryFn: () => fetchMembers(workspaceId),
    initialData: initialMembers,
  });

  const paths = members.flatMap((member) => member.avatar_path ?? []).sort();
  const { data: avatars } = useQuery({
    queryKey: ["avatars", workspaceId, paths],
    queryFn: () => signAvatars(paths),
    enabled: paths.length > 0,
    staleTime: AVATAR_REFRESH_MS,
    refetchInterval: AVATAR_REFRESH_MS,
    placeholderData: keepPreviousData,
  });

  const listeners = useRef(new Set<(event: LiveEvent) => void>());
  const signals = useRef(0);
  const signalCount = useCallback(() => signals.current, []);
  const listen = useCallback((listener: (event: LiveEvent) => void) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);

  /** Проверяет членство и тему присутствия. Доступ закрыт — кэш команды очищает полная загрузка. */
  async function checkAccess() {
    const { data, error } = await createSupabaseBrowserClient()
      .from("workspace_members")
      .select("role, workspaces(presence_topic)")
      .eq("workspace_id", workspaceId)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) return;
    if (!data?.workspaces) {
      queryClient.clear();
      clearDrafts();
      window.location.replace("/workspaces?closed=1");
      return;
    }
    setTopic(data.workspaces.presence_topic);
    if (data.role !== role) router.refresh();
  }
  const recheck = useEffectEvent(checkAccess);
  const { online, typing, sendTyping, stopTyping } = usePresence(
    `presence:${workspaceId}:${topic}`,
    userId,
    () => void checkAccess(),
  );
  const [known] = useState(() => new Set(initialMembers.map((member) => member.user_id)));

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    let active = true;
    let connected = false;
    let countsTimer: ReturnType<typeof setTimeout> | undefined;

    const invalidate = (queryKey: string[]) => void queryClient.invalidateQueries({ queryKey });
    const emit = (event: LiveEvent) => {
      signals.current += 1;
      for (const listener of listeners.current) listener(event);
    };
    const updateChannels = () => {
      countsTimer ??= setTimeout(() => {
        countsTimer = undefined;
        invalidate(channelsKey(workspaceId));
      }, COUNTS_MS);
    };
    const resync = () => {
      void recheck();
      void queryClient.invalidateQueries();
      emit({ type: "resync" });
    };
    const setOnline = (next: boolean) => {
      if (!active) return;
      connected = next;
      setConnection(next ? "online" : "offline");
    };

    const realtime = supabase.channel(`workspace:${workspaceId}`);
    const watch = (table: LiveTable, filter: string) => {
      realtime.on(
        "postgres_changes",
        { event: "*", schema: "public", table, filter },
        (payload) => {
          // DELETE не проходит через RLS и строк не содержит: об уходе участника сообщает тема присутствия.
          if (payload.eventType === "DELETE") return;
          const row = payload.new as Row;
          if (table === "messages") {
            if (row.author_id && !known.has(row.author_id)) {
              known.add(row.author_id);
              invalidate(membersKey(workspaceId));
            }
            if (row.author_id && row.channel_id) {
              stopTyping(row.author_id, typingPlace(row.channel_id, row.parent_id ?? null));
            }
            if (!row.parent_id) updateChannels();
          } else if (table === "channel_reads" || table === "channels") updateChannels();
          else if (table === "notifications") invalidate(notificationsKey(workspaceId));
          else if (table === "tasks") invalidate(myTasksKey(workspaceId));
          else if (table === "projects") invalidate(projectsKey(workspaceId));
          else if (table === "workspace_members") {
            invalidate(membersKey(workspaceId));
            if (row.user_id === userId) void recheck();
          } else if (table === "workspaces") {
            if (row.presence_topic) setTopic(row.presence_topic);
            invalidate(membersKey(workspaceId));
          }
          emit({ type: "change", table, row, inserted: payload.eventType === "INSERT" });
        },
      );
    };
    for (const table of TABLES) watch(table, `workspace_id=eq.${workspaceId}`);
    watch("notifications", `recipient_id=eq.${userId}`);
    watch("workspaces", `id=eq.${workspaceId}`);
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
    // Сеть вернулась: не ждём очередной паузы между попытками, она могла вырасти до 30 секунд.
    const onOnline = () => {
      const { realtime: socket } = supabase;
      if (socket.isConnected() && realtime.state === "joined") setOnline(true);
      else {
        socket.reconnectTimer?.reset();
        socket.reconnectTimer?.scheduleTimeout();
      }
      resync();
    };
    window.addEventListener("online", onOnline);
    const poll = setInterval(() => {
      if (!connected) resync();
    }, POLL_MS);
    return () => {
      active = false;
      clearTimeout(countsTimer);
      clearInterval(poll);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
      void supabase.removeChannel(realtime);
    };
  }, [workspaceId, userId, known, queryClient, stopTyping]);

  const people = useMemo(
    () => new Map(members.map((member) => [member.user_id, member])),
    [members],
  );
  const value = useMemo<LiveContextValue>(
    () => ({
      workspaceId: props.workspaceId,
      slug: props.slug,
      userId: props.userId,
      role: props.role,
      guest: props.guest,
      archived: props.archived,
      timezone: props.timezone,
      members,
      connection,
      listen,
      signalCount,
      nameOf: (id) =>
        id ? (people.get(id)?.display_name ?? "Бывший участник") : "Удалённый пользователь",
      avatarOf: (id) => {
        const path = id ? people.get(id)?.avatar_path : null;
        return path ? avatars?.[path] : undefined;
      },
    }),
    [
      props.workspaceId,
      props.slug,
      props.userId,
      props.role,
      props.guest,
      props.archived,
      props.timezone,
      members,
      connection,
      listen,
      signalCount,
      people,
      avatars,
    ],
  );

  const typingValue = useMemo(() => ({ typing, sendTyping }), [typing, sendTyping]);

  return (
    <LiveContext.Provider value={value}>
      <OnlineContext.Provider value={online}>
        <TypingContext.Provider value={typingValue}>{children}</TypingContext.Provider>
      </OnlineContext.Provider>
    </LiveContext.Provider>
  );
}
