import { normalizeDbError, type AppError, type TaskStatus } from "@teamspace/contracts";
import type { JSONContent } from "@tiptap/core";
import { readDraft, writeDraft } from "@/lib/chat/drafts";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { nullable } from "@/lib/supabase/nullable";
import type { DocumentDraft, SaveResult } from "./saver";
import type { LinkedTaskView } from "./types";

export type ServerDocument = DocumentDraft & {
  revision: number;
  savedAt: string;
  authorId: string | null;
};

export async function saveDocument(
  id: string,
  draft: DocumentDraft,
  revision: number,
  explicit: boolean,
): Promise<SaveResult> {
  const title = draft.title.trim();
  if (!title) return { error: { code: "INVALID_INPUT", detail: "title" } };
  const { data, error } = await createSupabaseBrowserClient().rpc("save_document", {
    p_document: id,
    p_expected_revision: revision,
    p_title: title,
    p_content: draft.content,
    p_explicit: explicit,
  });
  if (error) return { error: normalizeDbError(error) };
  const row = data[0];
  return row
    ? { revision: row.revision, savedAt: row.saved_at }
    : { error: { code: "TEMPORARY_FAILURE", detail: null } };
}

export async function fetchRevision(id: string): Promise<number | null> {
  const { data, error } = await createSupabaseBrowserClient()
    .from("documents")
    .select("revision")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data?.revision ?? null;
}

export async function fetchDocument(id: string): Promise<ServerDocument | null> {
  const { data, error } = await createSupabaseBrowserClient()
    .from("documents")
    .select("title, content_json, revision, updated_at, updated_by")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    title: data.title,
    content: data.content_json as JSONContent,
    revision: data.revision,
    savedAt: data.updated_at,
    authorId: data.updated_by,
  };
}

type NewDocument = {
  workspaceId: string;
  projectId: string | null;
  parentId: string | null;
  title: string;
  content?: JSONContent;
  /** Повтор с тем же ключом вернёт уже созданную страницу. */
  commandKey: string;
};

export async function createDocument(
  input: NewDocument,
): Promise<{ id: string } | { error: AppError }> {
  const { data, error } = await createSupabaseBrowserClient().rpc("create_document", {
    p_workspace: input.workspaceId,
    p_project: nullable(input.projectId),
    p_parent: nullable(input.parentId),
    p_title: input.title,
    p_content: nullable(input.content ?? null),
    p_command_key: input.commandKey,
  });
  return error ? { error: normalizeDbError(error) } : { id: data };
}

export type VersionRow = {
  id: string;
  revision: number;
  title: string;
  created_at: string;
  author_id: string | null;
};

export async function fetchVersions(documentId: string): Promise<VersionRow[]> {
  const { data, error } = await createSupabaseBrowserClient()
    .from("document_versions")
    .select("id, revision, title, created_at, author_id")
    .eq("document_id", documentId)
    .order("revision", { ascending: false });
  if (error) throw error;
  return data;
}

export async function fetchVersionContent(versionId: string): Promise<JSONContent> {
  const { data, error } = await createSupabaseBrowserClient()
    .from("document_versions")
    .select("content_json")
    .eq("id", versionId)
    .single();
  if (error) throw error;
  return data.content_json as JSONContent;
}

// ---------------------------------------------------------------------------
// Выбор задач и документов для связи
// ---------------------------------------------------------------------------

const pattern = (query: string) => `%${query.replace(/[\\%_]/g, "\\$&")}%`;

export async function findTasks(workspaceId: string, query: string): Promise<LinkedTaskView[]> {
  const select = createSupabaseBrowserClient()
    .from("tasks")
    .select("id, number, title, status, projects!inner(key, archived_at)")
    .eq("workspace_id", workspaceId)
    .is("projects.archived_at", null)
    .order("updated_at", { ascending: false })
    .limit(20);
  // «WEB-24» ищется по ключу проекта и номеру, остальное — по заголовку.
  const byNumber = /^([a-z][a-z0-9]{1,7})-(\d{1,9})$/i.exec(query);
  const { data, error } = await (byNumber
    ? select.eq("projects.key", (byNumber[1] ?? "").toUpperCase()).eq("number", Number(byNumber[2]))
    : query
      ? select.ilike("title", pattern(query))
      : select);
  if (error) throw error;
  return data.map(({ projects, ...task }) => ({
    ...task,
    status: task.status as TaskStatus,
    projectKey: projects.key,
  }));
}

export async function findDocuments(workspaceId: string, query: string) {
  const select = createSupabaseBrowserClient()
    .from("documents")
    .select("id, title, projects(key)")
    .eq("workspace_id", workspaceId)
    .is("archived_at", null)
    .order("updated_at", { ascending: false })
    .limit(20);
  const { data, error } = await (query ? select.ilike("title", pattern(query)) : select);
  if (error) throw error;
  return data.map((row) => ({
    id: row.id,
    title: row.title,
    projectKey: row.projects?.key ?? null,
  }));
}

// ---------------------------------------------------------------------------
// Несохранённый текст в пределах вкладки
// ---------------------------------------------------------------------------

export type LocalCopy = DocumentDraft & { revision: number };

const copyKey = (userId: string, documentId: string) => `document:${userId}:${documentId}`;

export function writeLocalCopy(
  userId: string,
  documentId: string,
  draft: DocumentDraft | null,
  revision: number,
) {
  writeDraft(copyKey(userId, documentId), draft ? JSON.stringify({ ...draft, revision }) : "");
}

export function readLocalCopy(userId: string, documentId: string): LocalCopy | null {
  const raw = readDraft(copyKey(userId, documentId));
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<LocalCopy>;
    return typeof value.title === "string" &&
      typeof value.revision === "number" &&
      value.content?.type === "doc"
      ? { title: value.title, content: value.content, revision: value.revision }
      : null;
  } catch {
    return null;
  }
}
