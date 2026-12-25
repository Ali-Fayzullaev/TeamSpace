import {
  APP_ERROR_CODES,
  type AppError,
  type AppErrorCode,
  type TaskStatus,
} from "@teamspace/contracts";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { getSupabaseEnv } from "@/lib/supabase/env";
import type { FeedApi, FeedCursor } from "./feed";
import type { AttachmentView, ChatChannel, MessageView, QuoteView } from "./types";

const MESSAGE_SELECT =
  "id, channel_id, parent_id, author_id, reply_to_user_id, body, client_id, reply_count, revision, edited_at, deleted_at, moderated, created_at, pinned_at, quote:quote_id(id, author_id, body, deleted_at, attachments(mime)), reactions(user_id, emoji, active, updated_at), attachments(id, name, mime, byte_size), message_tasks(tasks(id, number, title, status, revision, projects(key)))" as const;

function selectMessages() {
  return createSupabaseBrowserClient().from("messages").select(MESSAGE_SELECT);
}

type MessageRow = NonNullable<Awaited<ReturnType<typeof selectMessages>>["data"]>[number];

function toView({ message_tasks, reactions, quote, ...row }: MessageRow): MessageView {
  const task = message_tasks[0]?.tasks;
  return {
    ...row,
    reactions: reactions
      .filter((reaction) => reaction.active)
      .sort((a, b) => (a.updated_at < b.updated_at ? -1 : 1))
      .map(({ user_id, emoji }) => ({ user_id, emoji })),
    task: task
      ? {
          id: task.id,
          number: task.number,
          title: task.title,
          status: task.status as TaskStatus,
          revision: task.revision,
          projectKey: task.projects.key,
        }
      : null,
    quote: quote
      ? {
          id: quote.id,
          author_id: quote.author_id,
          body: quote.body,
          deleted: quote.deleted_at !== null,
          file: quote.attachments[0]?.mime ?? null,
        }
      : null,
  };
}

export const quoteOf = (message: MessageView): QuoteView => ({
  id: message.id,
  author_id: message.author_id,
  body: message.body,
  deleted: message.deleted_at !== null,
  file: message.attachments[0]?.mime ?? null,
});

const PINS_MAX = 50;

/** Закреплённые сообщения чата, последнее закреплённое первым. */
export async function fetchPins(channelId: string): Promise<MessageView[]> {
  const { data, error } = await selectMessages()
    .eq("channel_id", channelId)
    .not("pinned_at", "is", null)
    .order("pinned_at", { ascending: false })
    .limit(PINS_MAX);
  if (error) throw error;
  return data.map(toView);
}

export async function fetchMessages(ids: string[]): Promise<MessageView[]> {
  if (ids.length === 0) return [];
  const { data, error } = await selectMessages().in("id", ids);
  if (error) throw error;
  return data.map(toView);
}

const beyond = (side: "lt" | "gt", { created_at, id }: FeedCursor) =>
  `created_at.${side}."${created_at}",and(created_at.eq."${created_at}",id.${side}.${id})`;

/** Доступ ленты к данным: страница до или после курсора и точечное обновление по id. */
export function feedApi(channelId: string, parentId: string | null): FeedApi {
  return {
    byIds: fetchMessages,
    async page({ before, after, limit }) {
      let query = selectMessages().eq("channel_id", channelId);
      query = parentId ? query.eq("parent_id", parentId) : query.is("parent_id", null);
      if (before) query = query.or(beyond("lt", before));
      if (after) query = query.or(beyond("gt", after));
      const ascending = Boolean(after);
      const { data, error } = await query
        .order("created_at", { ascending })
        .order("id", { ascending })
        .limit(limit);
      if (error) throw error;
      const rows = data.map(toView);
      return ascending ? rows : rows.reverse();
    },
  };
}

export async function fetchChannels(workspaceId: string): Promise<ChatChannel[]> {
  const { data, error } = await createSupabaseBrowserClient().rpc("list_channels", {
    p_workspace: workspaceId,
  });
  if (error) throw error;
  return data as ChatChannel[];
}

// ---------------------------------------------------------------------------
// Вложения
// ---------------------------------------------------------------------------

const functionUrl = (path: string) => `${getSupabaseEnv().url}/functions/v1/attachments/${path}`;

async function sessionHeaders(): Promise<Record<string, string> | null> {
  const { data } = await createSupabaseBrowserClient().auth.getSession();
  if (!data.session) return null;
  return {
    apikey: getSupabaseEnv().publishableKey,
    authorization: `Bearer ${data.session.access_token}`,
  };
}

function toAppError(body: unknown): AppError {
  const { code, detail } = (body ?? {}) as { code?: string; detail?: string | null };
  return APP_ERROR_CODES.includes(code as AppErrorCode)
    ? { code: code as AppErrorCode, detail: detail ?? null }
    : { code: "TEMPORARY_FAILURE", detail: null };
}

/** Вызов обработчика вложений под сессией пользователя. */
export async function callAttachments(
  path: string,
  init: { headers?: Record<string, string>; body?: BodyInit },
): Promise<{ body: unknown } | { error: AppError }> {
  const headers = await sessionHeaders();
  if (!headers) return { error: { code: "SESSION_EXPIRED", detail: null } };
  try {
    const response = await fetch(functionUrl(path), {
      method: "POST",
      headers: { ...headers, ...init.headers },
      body: init.body,
    });
    const body: unknown = await response.json();
    return response.ok ? { body } : { error: toAppError(body) };
  } catch {
    return { error: { code: "TEMPORARY_FAILURE", detail: null } };
  }
}

/** Объект, которому принадлежит файл. */
export type UploadTarget = { kind: "channel" | "task" | "document"; id: string };

export type UploadResult = { file: AttachmentView } | { error: AppError } | { aborted: true };

/** XMLHttpRequest, а не fetch: только он сообщает прогресс отправки. */
export async function uploadFile(
  target: UploadTarget,
  file: File,
  signal: AbortSignal,
  onProgress: (share: number) => void,
): Promise<UploadResult> {
  const headers = await sessionHeaders();
  if (!headers) return { error: { code: "SESSION_EXPIRED", detail: null } };
  if (signal.aborted) return { aborted: true };
  return new Promise((resolve) => {
    const request = new XMLHttpRequest();
    request.open("POST", functionUrl(`upload?${target.kind}=${target.id}`));
    for (const [name, value] of Object.entries(headers)) request.setRequestHeader(name, value);
    request.setRequestHeader("content-type", "application/octet-stream");
    request.setRequestHeader("x-file-name", encodeURIComponent(file.name));
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    request.onload = () => {
      let body: unknown = null;
      try {
        body = JSON.parse(request.responseText);
      } catch {
        // Ответ шлюза без JSON: считаем временным сбоем.
      }
      if (request.status === 200 && body) {
        const { id, name, mime, size } = body as {
          id: string;
          name: string;
          mime: string;
          size: number;
        };
        resolve({ file: { id, name, mime, byte_size: size } });
      } else resolve({ error: toAppError(body) });
    };
    request.onerror = () => resolve({ error: { code: "TEMPORARY_FAILURE", detail: null } });
    request.onabort = () => resolve({ aborted: true });
    signal.addEventListener("abort", () => request.abort(), { once: true });
    request.send(file);
  });
}

/** Ссылка на файл живёт 60 секунд, поэтому запрашивается перед каждым показом. */
export async function signAttachment(
  id: string,
  download = false,
): Promise<{ url: string } | { error: AppError }> {
  const result = await callAttachments("sign", {
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id, download }),
  });
  if ("error" in result) return result;
  return { url: getSupabaseEnv().url + (result.body as { path: string }).path };
}
