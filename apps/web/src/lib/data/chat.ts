import "server-only";
import type { ChatChannel } from "@/lib/chat/types";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function listChannels(workspaceId: string): Promise<ChatChannel[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("list_channels", { p_workspace: workspaceId });
  if (error) throw error;
  return data as ChatChannel[];
}

export async function channelExists(workspaceId: string, channelId: string): Promise<boolean> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("channels")
    .select("id")
    .eq("workspace_id", workspaceId)
    .eq("id", channelId)
    .maybeSingle();
  if (error) throw error;
  return data !== null;
}

/** Канал проекта для вкладки «Чат». */
export async function getProjectChannelId(projectId: string): Promise<string | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("channels")
    .select("id")
    .eq("project_id", projectId)
    .maybeSingle();
  if (error) throw error;
  return data?.id ?? null;
}

/** Исходное сообщение задачи. У скрытого сообщения текста нет, остаётся только отметка. */
export async function getTaskSource(taskId: string) {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("message_tasks")
    .select("messages(id, channel_id, author_id, body, deleted_at, channels(name, kind))")
    .eq("task_id", taskId)
    .maybeSingle();
  if (error) throw error;
  // Источник из чужой личной переписки база не отдаёт: для остальных его просто нет.
  if (!data) return null;
  const { channels, ...message } = data.messages;
  return { ...message, channelName: channels.name, direct: channels.kind === "direct" };
}

/** Комментарии задачи в порядке появления. */
export async function listTaskComments(taskId: string) {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("task_comments")
    .select("id, author_id, body, deleted_at, created_at")
    .eq("task_id", taskId)
    .order("created_at")
    .order("id");
  if (error) throw error;
  return data;
}

export type TaskComment = Awaited<ReturnType<typeof listTaskComments>>[number];
