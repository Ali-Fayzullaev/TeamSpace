import { SEARCH_LIMITS, type Json, type SearchType, type TaskStatus } from "@teamspace/contracts";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

export type SearchResult = {
  id: string;
  kind: SearchType;
  title: string | null;
  snippet: string | null;
  projectKey: string | null;
  number: number | null;
  status: TaskStatus | null;
  authorId: string | null;
  channelId: string | null;
  channelName: string | null;
  /** Собеседник, если сообщение из личной переписки. */
  peerId: string | null;
  updatedAt: string;
  archived: boolean;
  cursor: Json;
};

export type SearchFilters = {
  type: SearchType | null;
  project: string | null;
  author: string | null;
  channel: string | null;
};

export const NO_FILTERS: SearchFilters = {
  type: null,
  project: null,
  author: null,
  channel: null,
};

/** Можно ли отправить запрос: две буквы либо номер задачи. */
export function isSearchable(query: string): boolean {
  const text = query.trim();
  return text.length >= SEARCH_LIMITS.minLength || /^\d$/.test(text);
}

export async function searchWorkspace(
  workspaceId: string,
  query: string,
  options: { filters?: SearchFilters; cursor?: Json; limit?: number; signal?: AbortSignal } = {},
): Promise<SearchResult[]> {
  const { filters = NO_FILTERS, cursor, limit = SEARCH_LIMITS.page, signal } = options;
  let request = createSupabaseBrowserClient().rpc("search_workspace", {
    p_workspace: workspaceId,
    p_query: query.slice(0, SEARCH_LIMITS.queryMax),
    p_limit: limit,
    ...(filters.type ? { p_types: [filters.type] } : {}),
    ...(filters.project ? { p_project: filters.project } : {}),
    ...(filters.author ? { p_author: filters.author } : {}),
    ...(filters.channel ? { p_channel: filters.channel } : {}),
    ...(cursor ? { p_cursor: cursor } : {}),
  });
  if (signal) request = request.abortSignal(signal);
  const { data, error } = await request;
  if (error) throw error;
  return data.map((row) => ({
    id: row.object_id,
    kind: row.kind as SearchType,
    title: row.title,
    snippet: row.snippet,
    projectKey: row.project_key,
    number: row.number,
    status: row.status as TaskStatus | null,
    authorId: row.author_id,
    channelId: row.channel_id,
    channelName: row.channel_name,
    peerId: row.peer_id,
    updatedAt: row.updated_at,
    archived: row.archived,
    cursor: row.cursor,
  }));
}

export function resultHref(slug: string, result: SearchResult): string {
  switch (result.kind) {
    case "task":
      return `/w/${slug}/tasks/${result.id}`;
    case "document":
      return `/w/${slug}/docs/${result.id}`;
    case "message":
      return `/w/${slug}/chat/${result.channelId}?message=${result.id}`;
  }
}

/** Делит выдержку по управляющим символам. HTML не создаётся: части выводит React как текст. */
export function splitSnippet(snippet: string): { text: string; match: boolean }[] {
  return snippet
    .split(/(\u0002[^\u0003]*\u0003)/)
    .filter(Boolean)
    .map((part) =>
      part.startsWith("\u0002")
        ? { text: part.slice(1, -1), match: true }
        : { text: part, match: false },
    );
}
