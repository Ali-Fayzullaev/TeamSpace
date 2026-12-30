"use client";

import { DOCUMENT_LIMITS, type ProjectColor } from "@teamspace/contracts";
import { ChevronRight, FileText, Plus } from "lucide-react";
import Link from "next/link";
import { useState, type CSSProperties } from "react";
import { ProjectTile } from "@/components/projects/color";
import { cn } from "@/components/ui/cn";
import { formatTimestamp } from "@/lib/tasks/format";
import type { DocumentNode, ProjectOption, TreeItem } from "@/lib/docs/types";
import { CreateDocumentDialog } from "./place-dialogs";

type Props = {
  items: TreeItem[];
  slug: string;
  workspaceId: string;
  timezone: string;
  /** Все страницы и проекты: нужны форме создания вложенной страницы. */
  nodes: DocumentNode[];
  projects: ProjectOption[];
  /** Ключ и цвет проекта по его id. */
  projectMarks: Record<string, { key: string; color: ProjectColor }>;
  canWrite: boolean;
};

export function DocumentTree({ items, ...shared }: Props) {
  return (
    <ul className="border-border bg-surface overflow-hidden rounded-[var(--radius-card)] border py-1.5">
      {items.map((item) => (
        <Branch key={item.id} item={item} {...shared} />
      ))}
    </ul>
  );
}

function Branch({ item, ...shared }: Omit<Props, "items"> & { item: TreeItem }) {
  const [open, setOpen] = useState(true);
  const { slug, workspaceId, timezone, nodes, projects, projectMarks, canWrite } = shared;
  const mark = item.level === 1 && item.project_id ? projectMarks[item.project_id] : undefined;
  const canNest =
    canWrite &&
    !item.archived_at &&
    item.level < DOCUMENT_LIMITS.levels &&
    (!item.project_id || projects.some((project) => project.id === item.project_id));
  return (
    <li>
      <div
        className="hover:bg-surface-muted/70 group relative mx-1.5 flex min-h-10 items-center gap-1 rounded-lg pr-1.5 pl-[calc(var(--depth)*24px+4px)] transition-colors duration-150 max-sm:pl-[calc(var(--depth)*16px+10px)] pointer-coarse:min-h-11"
        style={{ "--depth": item.level - 1 } as CSSProperties}
      >
        {item.children.length > 0 ? (
          <button
            type="button"
            aria-expanded={open}
            aria-label={`Вложенные страницы: ${item.title}`}
            onClick={() => setOpen(!open)}
            className="text-muted hover:text-text relative z-10 grid size-7 shrink-0 place-items-center rounded-md max-sm:-mx-3.5 max-sm:size-11 pointer-coarse:size-11"
          >
            <ChevronRight
              className={cn("size-4 transition-transform duration-150", open && "rotate-90")}
              aria-hidden="true"
            />
          </button>
        ) : (
          <span className="w-7 shrink-0 max-sm:hidden pointer-coarse:w-11" />
        )}
        {/* На телефоне стрелка вложенных страниц стоит на месте значка: названию достаётся вся строка. */}
        <FileText
          className={cn("text-muted size-4 shrink-0", item.children.length > 0 && "max-sm:hidden")}
          aria-hidden="true"
        />
        <Link
          href={`/w/${slug}/docs/${item.id}`}
          className="ml-1.5 min-w-0 flex-1 text-sm font-medium after:absolute after:inset-0 after:rounded-lg max-sm:my-2 max-sm:line-clamp-2 sm:truncate sm:py-2"
        >
          {item.title}
        </Link>
        {mark ? (
          <span className="text-muted ml-2 flex shrink-0 items-center gap-1.5 text-xs font-medium">
            <ProjectTile projectKey={mark.key} color={mark.color} />
            {mark.key}
          </span>
        ) : null}
        <span className="text-muted ml-2 hidden shrink-0 text-xs sm:block">
          {formatTimestamp(item.updated_at, timezone)}
        </span>
        {canNest ? (
          <CreateDocumentDialog
            workspaceId={workspaceId}
            slug={slug}
            nodes={nodes}
            projects={projects}
            place={{ parentId: item.id, projectId: item.project_id }}
          >
            <button
              type="button"
              aria-label={`Добавить страницу в «${item.title}»`}
              title="Добавить вложенную страницу"
              className="text-muted hover:bg-surface hover:text-text relative z-10 ml-1 grid size-8 shrink-0 place-items-center rounded-md group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100 pointer-coarse:size-11 pointer-fine:opacity-0"
            >
              <Plus className="size-4" aria-hidden="true" />
            </button>
          </CreateDocumentDialog>
        ) : null}
      </div>
      {open && item.children.length > 0 ? (
        <ul>
          {item.children.map((child) => (
            <Branch key={child.id} item={child} {...shared} />
          ))}
        </ul>
      ) : null}
    </li>
  );
}
