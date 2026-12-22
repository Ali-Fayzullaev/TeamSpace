"use client";

import { TASK_STATUS_LABELS, describeAppError, normalizeDbError } from "@teamspace/contracts";
import { FileText, Link2, Unlink } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useState, type ReactNode } from "react";
import { StatusIcon } from "@/components/tasks/bits";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { findDocuments, findTasks } from "@/lib/docs/api";
import type { LinkedTaskView } from "@/lib/docs/types";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { LinkPicker } from "./link-picker";

function useTaskLinks() {
  const router = useRouter();
  const { notify } = useToast();
  return {
    async link(task: string, document: string) {
      const { error } = await createSupabaseBrowserClient().rpc("link_task_document", {
        p_task: task,
        p_document: document,
      });
      if (error) return normalizeDbError(error);
      router.refresh();
      return null;
    },
    async unlink(task: string, document: string) {
      const { error } = await createSupabaseBrowserClient().rpc("unlink_task_document", {
        p_task: task,
        p_document: document,
      });
      if (error) {
        notify({
          tone: "error",
          title: "Связь не удалена",
          description: describeAppError(normalizeDbError(error)),
        });
      }
      router.refresh();
    },
  };
}

function LinksSection({
  id,
  title,
  empty,
  action,
  picker,
  children,
}: {
  id: string;
  title: string;
  empty: string | null;
  action: ReactNode;
  /** Диалог выбора: открывается и тогда, когда список пуст. */
  picker: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="border-border bg-surface flex flex-col gap-3 rounded-[var(--radius-card)] border p-5"
    >
      <div className="flex min-h-8 items-center justify-between gap-3">
        <h2 id={id} className="text-base font-semibold">
          {title}
        </h2>
        {action}
      </div>
      {empty ? (
        <p className="text-muted text-sm">{empty}</p>
      ) : (
        <ul className="-mx-2">{children}</ul>
      )}
      {picker}
    </section>
  );
}

function LinkRow({
  href,
  label,
  onRemove,
  children,
}: {
  href: string;
  label: string;
  onRemove: (() => void) | null;
  children: ReactNode;
}) {
  return (
    <li className="hover:bg-surface-muted flex items-center gap-1 rounded-lg pr-1">
      <Link
        href={href}
        className="flex min-h-10 min-w-0 flex-1 items-center gap-2.5 px-2 py-2 text-sm pointer-coarse:min-h-11"
      >
        {children}
      </Link>
      {onRemove ? (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Убрать связь: ${label}`}
          title="Убрать связь"
          className="text-muted hover:text-danger grid size-8 shrink-0 place-items-center rounded-md pointer-coarse:size-11"
        >
          <Unlink className="size-4" aria-hidden="true" />
        </button>
      ) : null}
    </li>
  );
}

const addButton = (onClick: () => void, label: string) => (
  <Button size="sm" variant="secondary" className="pointer-coarse:h-11" onClick={onClick}>
    <Link2 className="size-3.5" aria-hidden="true" />
    {label}
  </Button>
);

function TaskLabel({ task }: { task: LinkedTaskView }) {
  return (
    <>
      <StatusIcon status={task.status} />
      <span className="sr-only">{TASK_STATUS_LABELS[task.status]}:</span>
      <span className="text-muted tabular shrink-0 text-xs font-medium">
        {task.projectKey}-{task.number}
      </span>
      <span className="min-w-0 truncate">{task.title}</span>
    </>
  );
}

/** Обратные ссылки в документе. */
export function LinkedTasks({
  documentId,
  workspaceId,
  slug,
  tasks,
  canWrite,
}: {
  documentId: string;
  workspaceId: string;
  slug: string;
  tasks: LinkedTaskView[];
  canWrite: boolean;
}) {
  const [picking, setPicking] = useState(false);
  const { link, unlink } = useTaskLinks();
  const find = useCallback((query: string) => findTasks(workspaceId, query), [workspaceId]);
  return (
    <LinksSection
      id="linked-tasks-title"
      title="Связанные задачи"
      empty={tasks.length === 0 ? "Документ пока не связан с задачами." : null}
      action={canWrite ? addButton(() => setPicking(true), "Связать") : null}
      picker={
        picking ? (
          <LinkPicker
            title="Связать с задачей"
            placeholder="Номер или название задачи"
            linked={tasks.map((task) => task.id)}
            find={find}
            row={(task) => <TaskLabel task={task} />}
            onPick={(task) => link(task, documentId)}
            onClose={() => setPicking(false)}
          />
        ) : null
      }
    >
      {tasks.map((task) => (
        <LinkRow
          key={task.id}
          href={`/w/${slug}/tasks/${task.id}`}
          label={task.title}
          onRemove={canWrite ? () => void unlink(task.id, documentId) : null}
        >
          <TaskLabel task={task} />
        </LinkRow>
      ))}
    </LinksSection>
  );
}

export function LinkedDocuments({
  taskId,
  workspaceId,
  slug,
  documents,
  canWrite,
}: {
  taskId: string;
  workspaceId: string;
  slug: string;
  documents: { id: string; title: string; archived_at: string | null }[];
  canWrite: boolean;
}) {
  const [picking, setPicking] = useState(false);
  const { link, unlink } = useTaskLinks();
  const find = useCallback((query: string) => findDocuments(workspaceId, query), [workspaceId]);
  return (
    <LinksSection
      id="linked-documents-title"
      title="Документы"
      empty={documents.length === 0 ? "Связанных документов пока нет." : null}
      action={canWrite ? addButton(() => setPicking(true), "Связать") : null}
      picker={
        picking ? (
          <LinkPicker
            title="Связать с документом"
            placeholder="Название документа"
            linked={documents.map((document) => document.id)}
            find={find}
            row={(document) => (
              <>
                <FileText className="text-muted size-4 shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{document.title}</span>
                {document.projectKey ? <Badge>{document.projectKey}</Badge> : null}
              </>
            )}
            onPick={(document) => link(taskId, document)}
            onClose={() => setPicking(false)}
          />
        ) : null
      }
    >
      {documents.map((document) => (
        <LinkRow
          key={document.id}
          href={`/w/${slug}/docs/${document.id}`}
          label={document.title}
          onRemove={canWrite ? () => void unlink(taskId, document.id) : null}
        >
          <FileText className="text-muted size-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 truncate">{document.title}</span>
          {document.archived_at ? <Badge>В архиве</Badge> : null}
        </LinkRow>
      ))}
    </LinksSection>
  );
}
