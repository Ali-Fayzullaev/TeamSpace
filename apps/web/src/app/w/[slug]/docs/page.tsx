import { FileText, Plus } from "lucide-react";
import Link from "next/link";
import { DocumentTree } from "@/components/docs/document-tree";
import { CreateDocumentDialog } from "@/components/docs/place-dialogs";
import { ProjectFilter } from "@/components/docs/project-filter";
import { LiveRefresh } from "@/components/live/live-refresh";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { UnavailableState } from "@/components/ui/unavailable-state";
import { listDocuments } from "@/lib/data/docs";
import { listMembers, listProjects } from "@/lib/data/projects";
import { getWorkspaceContext } from "@/lib/data/workspace-context";
import { buildTree } from "@/lib/docs/types";
import { formatTimestamp } from "@/lib/tasks/format";

export const metadata = { title: "Документы" };

// Страница зависит от адреса и сессии: отключаем проверку мгновенной навигации.
export const instant = false;

const RECENT = 6;

export default async function DocumentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ slug }, search] = await Promise.all([params, searchParams]);
  const context = await getWorkspaceContext(slug);
  if (!context) return <UnavailableState />;

  const [nodes, projects, archivedProjects, members] = await Promise.all([
    listDocuments(context.workspace.id),
    listProjects(context.workspace.id, false),
    listProjects(context.workspace.id, true),
    listMembers(context.workspace.id),
  ]);
  const archived = search.archived === "1";
  const allProjects = [...projects, ...archivedProjects];
  const project = allProjects.find((item) => item.key === search.project) ?? null;
  const visible = nodes.filter(
    (node) =>
      Boolean(node.archived_at) === archived && (!project || node.project_id === project.id),
  );
  const recent = [...visible]
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .slice(0, RECENT);
  const names = new Map(members.map((member) => [member.user_id, member.display_name]));
  const canWrite = context.role !== "viewer" && !context.workspace.archived;
  const options = projects.map(({ id, key, name }) => ({ id, key, name }));
  const placeProject = project && !project.archived_at ? project.id : null;
  const createButton = canWrite ? (
    <CreateDocumentDialog
      workspaceId={context.workspace.id}
      slug={slug}
      nodes={nodes}
      projects={options}
      place={{ parentId: null, projectId: placeProject }}
    >
      <Button>
        <Plus className="size-4" aria-hidden="true" />
        Создать документ
      </Button>
    </CreateDocumentDialog>
  ) : null;
  const tab = (target: boolean, label: string) => {
    const query = new URLSearchParams();
    if (project) query.set("project", project.key);
    if (target) query.set("archived", "1");
    const text = query.toString();
    return (
      <Link
        href={`/w/${slug}/docs${text ? `?${text}` : ""}`}
        aria-current={target === archived ? "page" : undefined}
        className={cn(
          "flex h-10 items-center rounded-[var(--radius-control)] px-3 text-sm font-medium pointer-coarse:h-11",
          target === archived
            ? "bg-primary-soft text-primary"
            : "text-muted hover:bg-surface-muted",
        )}
      >
        {label}
      </Link>
    );
  };

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6">
      <LiveRefresh tables={["projects"]} />
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[28px] leading-9 font-semibold tracking-[-0.02em]">Документы</h1>
        {visible.length > 0 ? createButton : null}
      </header>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <nav aria-label="Состояние документов" className="flex gap-1">
          {tab(false, "Активные")}
          {tab(true, "Архив")}
        </nav>
        {allProjects.length > 0 ? (
          <ProjectFilter
            slug={slug}
            projects={allProjects.map(({ id, key, name }) => ({ id, key, name }))}
            value={project?.key ?? ""}
            archived={archived}
          />
        ) : null}
      </div>

      {visible.length === 0 ? (
        <div className="border-border bg-surface flex flex-col items-center gap-4 rounded-[var(--radius-card)] border px-6 py-14 text-center">
          <FileText className="text-muted size-8" aria-hidden="true" />
          <div className="flex flex-col gap-1">
            <h2 className="text-xl font-semibold">
              {archived ? "В архиве пусто" : "Пока нет документов"}
            </h2>
            <p className="text-muted max-w-[420px] text-sm">
              {archived
                ? "Здесь появятся документы, отправленные в архив."
                : canWrite
                  ? "Соберите требования, планы и решения рядом с задачами."
                  : "Здесь появятся документы команды."}
            </p>
          </div>
          {archived ? null : createButton}
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <section aria-label="Страницы" className="min-w-0">
            <DocumentTree
              items={buildTree(visible)}
              slug={slug}
              workspaceId={context.workspace.id}
              timezone={context.userTimezone}
              nodes={nodes}
              projects={options}
              projectKeys={Object.fromEntries(allProjects.map((item) => [item.id, item.key]))}
              canWrite={canWrite}
            />
          </section>
          <section
            aria-labelledby="recent-title"
            className="border-border bg-surface rounded-[var(--radius-card)] border p-5"
          >
            <h2 id="recent-title" className="text-base font-semibold">
              Последние изменения
            </h2>
            <ul className="mt-3 flex flex-col gap-3">
              {recent.map((node) => (
                <li key={node.id} className="min-w-0 text-sm">
                  <Link
                    href={`/w/${slug}/docs/${node.id}`}
                    className="hover:text-primary block truncate font-medium pointer-coarse:py-2"
                  >
                    {node.title}
                  </Link>
                  <span className="text-muted block truncate text-xs leading-[18px]">
                    {node.updated_by
                      ? (names.get(node.updated_by) ?? "Бывший участник")
                      : "Удалённый пользователь"}{" "}
                    · {formatTimestamp(node.updated_at, context.userTimezone)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}
