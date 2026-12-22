import "server-only";
import type { WorkspaceRole } from "@teamspace/contracts";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type WorkspaceContext = {
  userId: string;
  userName: string;
  workspace: { id: string; slug: string; name: string; timezone: string; archived: boolean };
  role: WorkspaceRole;
};

/**
 * Загружает пространство по адресу под сессией пользователя.
 * Чужое или несуществующее пространство возвращает null: RLS не отдаёт строку (раздел 8.1 ТЗ).
 */
export async function getWorkspaceContext(slug: string): Promise<WorkspaceContext | null> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [{ data: workspace }, { data: profile }] = await Promise.all([
    supabase
      .from("workspaces")
      .select("id, slug, name, timezone, archived_at")
      .eq("slug", slug)
      .maybeSingle(),
    supabase.from("profiles").select("display_name").eq("user_id", user.id).maybeSingle(),
  ]);
  if (!workspace) return null;

  const { data: membership } = await supabase
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", workspace.id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!membership) return null;

  return {
    userId: user.id,
    userName: profile?.display_name ?? "Участник",
    workspace: {
      id: workspace.id,
      slug: workspace.slug,
      name: workspace.name,
      timezone: workspace.timezone,
      archived: Boolean(workspace.archived_at),
    },
    role: membership.role as WorkspaceRole,
  };
}
