import type { NotificationKind } from "@teamspace/contracts";
import { decodeMentions, plural } from "@/lib/chat/format";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

export const INBOX_FILTERS = ["all", "unread", "direct", "mentions", "assignments"] as const;
export type InboxFilter = (typeof INBOX_FILTERS)[number];
export const INBOX_FILTER_LABELS: Record<InboxFilter, string> = {
  all: "Все",
  unread: "Непрочитанные",
  direct: "Личные",
  mentions: "Упоминания",
  assignments: "Назначения",
};

export const INBOX_PAGE = 25;

const SELECT =
  "id, kind, amount, read_at, created_at, actor_id, tasks(id, number, title, projects(key)), messages(id, channel_id, body, deleted_at, channels(name, kind))" as const;

export type NotificationView = {
  id: string;
  kind: NotificationKind;
  amount: number | null;
  read: boolean;
  createdAt: string;
  actorId: string | null;
  task: { id: string; label: string; title: string } | null;
  message: {
    id: string;
    channelId: string;
    channelName: string;
    direct: boolean;
    body: string;
    hidden: boolean;
  } | null;
};

export type InboxCursor = { createdAt: string; id: string };

function selectNotifications() {
  return createSupabaseBrowserClient().from("notifications").select(SELECT);
}

type NotificationRow = NonNullable<Awaited<ReturnType<typeof selectNotifications>>["data"]>[number];

function toView({ tasks, messages, ...row }: NotificationRow): NotificationView {
  return {
    id: row.id,
    kind: row.kind as NotificationKind,
    amount: row.amount,
    read: row.read_at !== null,
    createdAt: row.created_at,
    actorId: row.actor_id,
    task: tasks
      ? { id: tasks.id, label: `${tasks.projects.key}-${tasks.number}`, title: tasks.title }
      : null,
    message: messages
      ? {
          id: messages.id,
          channelId: messages.channel_id,
          channelName: messages.channels.name,
          direct: messages.channels.kind === "direct",
          body: messages.body,
          hidden: messages.deleted_at !== null,
        }
      : null,
  };
}

export async function fetchNotifications(
  workspaceId: string,
  filter: InboxFilter,
  cursor: InboxCursor | null,
): Promise<NotificationView[]> {
  let query = selectNotifications().eq("workspace_id", workspaceId);
  if (filter === "unread") query = query.is("read_at", null);
  if (filter === "direct") query = query.eq("kind", "direct");
  if (filter === "mentions") query = query.eq("kind", "mention");
  if (filter === "assignments") query = query.eq("kind", "assignment");
  if (cursor) {
    const { createdAt, id } = cursor;
    query = query.or(`created_at.lt."${createdAt}",and(created_at.eq."${createdAt}",id.lt.${id})`);
  }
  const { data, error } = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(INBOX_PAGE);
  if (error) throw error;
  return data.map(toView);
}

export async function fetchNotification(id: string): Promise<NotificationView | null> {
  const { data, error } = await selectNotifications().eq("id", id).maybeSingle();
  if (error) throw error;
  return data && toView(data);
}

export async function fetchUnreadMentions(workspaceId: string): Promise<NotificationView[]> {
  const { data, error } = await selectNotifications()
    .eq("workspace_id", workspaceId)
    .eq("kind", "mention")
    .is("read_at", null)
    .order("created_at", { ascending: false })
    .limit(5);
  if (error) throw error;
  return data.map(toView);
}

/** Без списка отмечаются все уведомления пространства. */
export async function markNotifications(
  workspaceId: string,
  ids: string[] | null,
  read: boolean,
): Promise<void> {
  const { error } = await createSupabaseBrowserClient().rpc("mark_notifications", {
    p_workspace: workspaceId,
    p_read: read,
    ...(ids ? { p_ids: ids } : {}),
  });
  if (error) throw error;
}

export function notificationHref(slug: string, item: NotificationView): string {
  if (item.task) return `/w/${slug}/tasks/${item.task.id}`;
  // Переписка сама открывается на первом непрочитанном.
  if (item.message && item.kind === "direct") return `/w/${slug}/chat/${item.message.channelId}`;
  if (item.message) {
    return `/w/${slug}/chat/${item.message.channelId}?message=${item.message.id}`;
  }
  return `/w/${slug}/projects`;
}

export function headline(item: NotificationView, nameOf: (id: string | null) => string): string {
  switch (item.kind) {
    case "assignment":
      return `${nameOf(item.actorId)} назначает вас исполнителем`;
    case "mention":
      return `${nameOf(item.actorId)} упоминает вас в «${item.message?.channelName ?? ""}»`;
    case "reply":
      return item.message?.direct
        ? `${nameOf(item.actorId)} отвечает вам в личной переписке`
        : `${nameOf(item.actorId)} отвечает вам в «${item.message?.channelName ?? ""}»`;
    case "direct":
      return (item.amount ?? 1) > 1
        ? `${nameOf(item.actorId)} пишет вам лично, ${plural(item.amount ?? 0, "сообщение", "сообщения", "сообщений")}`
        : `${nameOf(item.actorId)} пишет вам лично`;
    case "due":
      return "Сегодня срок задачи";
    case "unassigned":
      return "После изменения состава нужны новые исполнители";
  }
}

/** О чём уведомление: задача, текст сообщения или число задач. */
export function subjectOf(item: NotificationView, nameOf: (id: string | null) => string): string {
  if (item.task) return `${item.task.label} · ${item.task.title}`;
  if (item.message?.hidden) return "Сообщение удалено";
  if (item.message) return decodeMentions(item.message.body, nameOf) || "Вложение";
  return `Без исполнителя: ${plural(item.amount ?? 0, "задача", "задачи", "задач")}`;
}
