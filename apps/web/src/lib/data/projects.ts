import "server-only";
import {
  addDays,
  type Database,
  type ProjectColor,
  type WorkspaceRole,
} from "@teamspace/contracts";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { TaskFilters } from "@/lib/tasks/filters";
import type { MemberView } from "@/lib/live/members";
import type { MyTask } from "@/lib/personal/tasks";
import type { LabelOption, TaskDetailView, TaskRow } from "@/lib/tasks/types";

export type ProjectRow = Database["public"]["Tables"]["projects"]["Row"];

export type ProjectSummary = {
  id: string;
  key: string;
  name: string;
  color: ProjectColor;
  description: string;
  lead_id: string | null;
  updated_at: string;
  revision: number;
  archived_at: string | null;
  progress: { done: number; total: number };
};

/** Участники с именами. Профили других людей читаются только через эту функцию. */
export async function listMembers(workspaceId: string): Promise<MemberView[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("list_members", { p_workspace: workspaceId });
  if (error) throw error;
  return data.map((member) => ({ ...member, role: member.role as WorkspaceRole }));
}

/** Проекты пространства с прогрессом: готовые задачи / все неархивные (раздел 5.2 ТЗ). */
export async function listProjects(
  workspaceId: string,
  archived: boolean,
): Promise<ProjectSummary[]> {
  const supabase = await createSupabaseServerClient();
  let projectQuery = supabase
    .from("projects")
    .select("id, key, name, color, description, lead_id, updated_at, revision, archived_at")
    .eq("workspace_id", workspaceId)
    .order("key");
  projectQuery = archived
    ? projectQuery.not("archived_at", "is", null)
    : projectQuery.is("archived_at", null);
  const { data: projects, error } = await projectQuery;
  if (error) throw error;

  const { data: counts, error: countsError } = await supabase
    .from("project_progress")
    .select("project_id, done_count, total_count")
    .eq("workspace_id", workspaceId);
  if (countsError) throw countsError;
  const progress = new Map(
    (counts ?? []).map((row) => [
      row.project_id,
      { done: row.done_count ?? 0, total: row.total_count ?? 0 },
    ]),
  );

  return (projects ?? []).map((project) => ({
    ...project,
    color: project.color as ProjectColor,
    progress: progress.get(project.id) ?? { done: 0, total: 0 },
  }));
}

export async function getProjectByKey(
  workspaceId: string,
  key: string,
): Promise<ProjectRow | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("projects")
    .select("*")
    .eq("workspace_id", workspaceId)
    .eq("key", key)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function listLabels(projectId: string): Promise<LabelOption[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("labels")
    .select("id, name, color")
    .eq("project_id", projectId)
    .order("name");
  if (error) throw error;
  return (data ?? []).map((label) => ({ ...label, color: label.color as ProjectColor }));
}

/** Предел PostgREST на один ответ (supabase/config.jsonc, max_rows). */
export const TASK_PAGE_LIMIT = 1000;

/**
 * Задачи проекта с фильтрами. Доска и список используют эту функцию,
 * поэтому при одинаковых фильтрах выборка совпадает (критерий A08).
 */
export async function listProjectTasks(
  projectId: string,
  filters: TaskFilters,
  context: { userId: string; today: string },
): Promise<{ tasks: TaskRow[]; truncated: boolean }> {
  const supabase = await createSupabaseServerClient();
  let query = supabase
    .from("tasks")
    .select(
      "id, number, title, status, position, priority, assignee_id, due_date, revision, updated_at, task_labels(label_id), checklist_items(done)",
    )
    .eq("project_id", projectId);

  if (filters.status) query = query.eq("status", filters.status);
  if (filters.priority) query = query.eq("priority", filters.priority);
  if (filters.mine) query = query.eq("assignee_id", context.userId);
  else if (filters.assignee === "none") query = query.is("assignee_id", null);
  else if (filters.assignee) query = query.eq("assignee_id", filters.assignee);

  const { today } = context;
  if (filters.due === "overdue") query = query.lt("due_date", today).neq("status", "done");
  else if (filters.due === "today") query = query.eq("due_date", today);
  else if (filters.due === "week")
    query = query.gte("due_date", today).lte("due_date", addDays(today, 7));
  else if (filters.due === "none") query = query.is("due_date", null);

  const ascending = filters.dir === "asc";
  if (filters.sort === "due") query = query.order("due_date", { ascending, nullsFirst: false });
  if (filters.sort === "updated") query = query.order("updated_at", { ascending });

  const { data, error } = await query.order("number").limit(TASK_PAGE_LIMIT);
  if (error) throw error;

  const tasks = data.map(({ task_labels, checklist_items, ...row }) => ({
    ...row,
    labelIds: task_labels.map((link) => link.label_id),
    checklist: {
      done: checklist_items.filter((item) => item.done).length,
      total: checklist_items.length,
    },
  }));
  const { label } = filters;
  return {
    tasks: label ? tasks.filter((task) => task.labelIds.includes(label)) : tasks,
    truncated: data.length === TASK_PAGE_LIMIT,
  };
}

/** Карточка по стабильному ID. Чужая и отсутствующая задача неразличимы: обе дают null. */
export async function getTaskDetail(workspaceId: string, taskId: string) {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("tasks")
    .select(
      "*, projects!inner(id, key, name, color, archived_at), task_labels(label_id), checklist_items(id, title, done, position)",
    )
    .eq("workspace_id", workspaceId)
    .eq("id", taskId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  const { data: events, error: eventsError } = await supabase
    .from("task_events")
    .select("id, event_type, previous_value, next_value, created_at, actor_id")
    .eq("task_id", taskId)
    .order("created_at", { ascending: false })
    .order("task_revision", { ascending: false })
    .limit(200);
  if (eventsError) throw eventsError;

  const { projects: project, task_labels, checklist_items, ...task } = data;
  return {
    project: { ...project, color: project.color as ProjectColor },
    task: {
      id: task.id,
      number: task.number,
      title: task.title,
      description: task.description,
      status: task.status,
      priority: task.priority,
      assignee_id: task.assignee_id,
      due_date: task.due_date,
      revision: task.revision,
      labelIds: task_labels.map((link) => link.label_id),
      checklist: checklist_items
        .sort((a, b) => a.position - b.position)
        .map(({ id, title, done }) => ({ id, title, done })),
    } satisfies TaskDetailView,
    completed: task.completed_at ? { at: task.completed_at, by: task.completed_by } : null,
    events,
  };
}

/** Задачи пользователя из активных проектов: все незавершённые и последние 50 завершённых. */
export async function listMyTasks(workspaceId: string, userId: string): Promise<MyTask[]> {
  const supabase = await createSupabaseServerClient();
  const mine = () =>
    supabase
      .from("tasks")
      .select(
        "id, number, title, status, priority, due_date, revision, projects!inner(key, name, color, archived_at)",
      )
      .eq("workspace_id", workspaceId)
      .eq("assignee_id", userId)
      .is("projects.archived_at", null);
  const [open, done] = await Promise.all([
    mine()
      .neq("status", "done")
      .order("due_date", { nullsFirst: false })
      .order("priority", { ascending: false })
      .order("number")
      .limit(TASK_PAGE_LIMIT),
    mine().eq("status", "done").order("completed_at", { ascending: false }).limit(50),
  ]);
  if (open.error) throw open.error;
  if (done.error) throw done.error;
  return [...open.data, ...done.data].map(({ projects, ...task }) => ({
    ...task,
    project: { key: projects.key, name: projects.name, color: projects.color as ProjectColor },
  }));
}

/** Все проекты пространства для фильтров, включая архивные. */
export async function listProjectOptions(workspaceId: string) {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("projects")
    .select("id, key, name, archived_at")
    .eq("workspace_id", workspaceId)
    .order("name");
  if (error) throw error;
  return data.map(({ archived_at, ...project }) => ({
    ...project,
    archived: archived_at !== null,
  }));
}
