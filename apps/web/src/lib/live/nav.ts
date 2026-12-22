import type { ProjectColor } from "@teamspace/contracts";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

export type NavProject = {
  id: string;
  key: string;
  name: string;
  color: ProjectColor;
  favorite: boolean;
};

/** Активные проекты с отметкой избранного. */
export async function fetchNavProjects(workspaceId: string): Promise<NavProject[]> {
  const supabase = createSupabaseBrowserClient();
  const [projects, favorites] = await Promise.all([
    supabase
      .from("projects")
      .select("id, key, name, color")
      .eq("workspace_id", workspaceId)
      .is("archived_at", null)
      .order("name"),
    supabase.from("project_favorites").select("project_id").eq("workspace_id", workspaceId),
  ]);
  if (projects.error) throw projects.error;
  if (favorites.error) throw favorites.error;
  const chosen = new Set(favorites.data.map((row) => row.project_id));
  return projects.data.map((project) => ({
    ...project,
    color: project.color as ProjectColor,
    favorite: chosen.has(project.id),
  }));
}

export async function countUnread(workspaceId: string): Promise<number> {
  const { count, error } = await createSupabaseBrowserClient()
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId)
    .is("read_at", null);
  if (error) throw error;
  return count ?? 0;
}

/** Незавершённые задачи человека в активных проектах. */
export async function countMyTasks(workspaceId: string, userId: string): Promise<number> {
  const { count, error } = await createSupabaseBrowserClient()
    .from("tasks")
    .select("id, projects!inner(archived_at)", { count: "exact", head: true })
    .eq("workspace_id", workspaceId)
    .eq("assignee_id", userId)
    .neq("status", "done")
    .is("projects.archived_at", null);
  if (error) throw error;
  return count ?? 0;
}
