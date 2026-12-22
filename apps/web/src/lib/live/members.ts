import type { WorkspaceRole } from "@teamspace/contracts";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import type { MemberOption } from "@/lib/tasks/types";

export type MemberView = MemberOption & { joined_at: string; avatar_path: string | null };

export const membersKey = (workspaceId: string) => ["members", workspaceId];
export const channelsKey = (workspaceId: string) => ["channels", workspaceId];
export const notificationsKey = (workspaceId: string) => ["notifications", workspaceId];
export const projectsKey = (workspaceId: string) => ["projects", workspaceId];
export const myTasksKey = (workspaceId: string) => ["my-tasks", workspaceId];

export async function fetchMembers(workspaceId: string): Promise<MemberView[]> {
  const { data, error } = await createSupabaseBrowserClient().rpc("list_members", {
    p_workspace: workspaceId,
  });
  if (error) throw error;
  return data.map((member) => ({ ...member, role: member.role as WorkspaceRole }));
}

const AVATAR_LINK_SECONDS = 3600;

/** Закрытый бакет: ссылки на фото коллег выдаются на час по правам текущей сессии. */
export async function signAvatars(paths: string[]): Promise<Record<string, string>> {
  const { data, error } = await createSupabaseBrowserClient()
    .storage.from("avatars")
    .createSignedUrls(paths, AVATAR_LINK_SECONDS);
  if (error) throw error;
  return Object.fromEntries(
    data.flatMap((item) => (item.path && item.signedUrl ? [[item.path, item.signedUrl]] : [])),
  );
}
