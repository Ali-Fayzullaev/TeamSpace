import "server-only";
import type { ProjectColor, TaskStatus } from "@teamspace/contracts";
import type { JSONContent } from "@tiptap/core";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { DocumentNode } from "@/lib/docs/types";

/** Страницы пространства без содержимого, для дерева и выбора родителя. */
export async function listDocuments(workspaceId: string): Promise<DocumentNode[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("documents")
    .select("id, title, parent_id, project_id, archived_at, updated_at, updated_by")
    .eq("workspace_id", workspaceId)
    .order("title")
    .order("id")
    .limit(1000);
  if (error) throw error;
  return data;
}

export async function getDocument(workspaceId: string, id: string) {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("documents")
    .select(
      "id, title, content_json, revision, updated_at, updated_by, archived_at, project_id, parent_id, projects(key, name, color, archived_at)",
    )
    .eq("workspace_id", workspaceId)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const { projects, content_json, ...document } = data;
  return {
    ...document,
    content: content_json as JSONContent,
    project: projects ? { ...projects, color: projects.color as ProjectColor } : null,
  };
}

/** Задачи, связанные с документом. */
export async function listDocumentTasks(documentId: string) {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("task_documents")
    .select("tasks(id, number, title, status, projects(key))")
    .eq("document_id", documentId)
    .order("created_at");
  if (error) throw error;
  return data.map(({ tasks: { projects, ...task } }) => ({
    ...task,
    status: task.status as TaskStatus,
    projectKey: projects.key,
  }));
}

/** Документы, связанные с задачей. */
export async function listTaskDocuments(taskId: string) {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("task_documents")
    .select("documents(id, title, archived_at)")
    .eq("task_id", taskId)
    .order("created_at");
  if (error) throw error;
  return data.map((row) => row.documents);
}

export async function listTaskFiles(taskId: string) {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("attachments")
    .select("id, name, mime, byte_size, uploader_id")
    .eq("task_id", taskId)
    .order("created_at");
  if (error) throw error;
  return data;
}

/** Документы, которые человек открывал, а за ними недавно изменённые командой. */
export async function listRecentDocuments(workspaceId: string, limit = 12) {
  const supabase = await createSupabaseServerClient();
  const [visits, changes] = await Promise.all([
    supabase
      .from("document_visits")
      .select("visited_at, documents!inner(id, title, archived_at)")
      .eq("workspace_id", workspaceId)
      .is("documents.archived_at", null)
      .order("visited_at", { ascending: false })
      .limit(limit),
    supabase
      .from("documents")
      .select("id, title, updated_at")
      .eq("workspace_id", workspaceId)
      .is("archived_at", null)
      .order("updated_at", { ascending: false })
      .limit(limit),
  ]);
  if (visits.error) throw visits.error;
  if (changes.error) throw changes.error;
  const opened = visits.data.map(({ visited_at, documents }) => ({
    id: documents.id,
    title: documents.title,
    at: visited_at,
    opened: true,
  }));
  const seen = new Set(opened.map((document) => document.id));
  const changed = changes.data
    .filter((document) => !seen.has(document.id))
    .map(({ id, title, updated_at }) => ({ id, title, at: updated_at, opened: false }));
  return [...opened, ...changed].slice(0, limit);
}
