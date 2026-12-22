import { todayInTimezone, type ProjectColor } from "@teamspace/contracts";
import { Columns3, FileText, List, ListTodo, MessageSquare, Plus, Settings2 } from "lucide-react";
import Link from "next/link";
import { LiveRefresh } from "@/components/live/live-refresh";
import { ArchiveProjectButton } from "@/components/projects/archive-project-button";
import { ColorDot } from "@/components/projects/color";
import { FavoriteButton } from "@/components/projects/favorite-button";
import { ProjectDialog } from "@/components/projects/project-dialog";
import { TaskBoard } from "@/components/tasks/board";
import { CreateTaskDialog } from "@/components/tasks/create-task-dialog";
import { FiltersBar } from "@/components/tasks/filters-bar";
import { TaskList } from "@/components/tasks/task-list";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { UnavailableState } from "@/components/ui/unavailable-state";
import {
  TASK_PAGE_LIMIT,
  getProjectByKey,
  listLabels,
  listMembers,
  listProjectTasks,
} from "@/lib/data/projects";
import { getProjectChannelId } from "@/lib/data/chat";
import { getWorkspaceContext } from "@/lib/data/workspace-context";
import { hasActiveFilters, parseTaskFilters, taskFilterSearch } from "@/lib/tasks/filters";

export const metadata = { title: "Проект" };

// Страница зависит от адреса и сессии: отключаем проверку мгновенной навигации.
export const instant = false;

export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; key: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ slug, key }, search] = await Promise.all([params, searchParams]);
  const context = await getWorkspaceContext(slug);
  const project = context ? await getProjectByKey(context.workspace.id, key) : null;
  if (!context || !project) return <UnavailableState />;

  const filters = parseTaskFilters(search);
  const view = search.view === "board" || search.view === "list" ? search.view : null;
  const today = todayInTimezone(context.workspace.timezone);
  const [{ tasks, truncated }, members, labels, channelId] = await Promise.all([
    listProjectTasks(project.id, filters, { userId: context.userId, today }),
    listMembers(context.workspace.id),
    listLabels(project.id),
    getProjectChannelId(project.id),
  ]);

  const archived = project.archived_at !== null;
  const writable = !archived && !context.workspace.archived;
  const canWrite = writable && context.role !== "viewer";
  const canManage =
    !context.workspace.archived && (context.role === "owner" || context.role === "admin");
  const filtered = hasActiveFilters(filters);
  const shared = { tasks, slug, projectKey: project.key, members, labels, today };

  const viewHref = (target: "board" | "list") => {
    const query = new URLSearchParams(taskFilterSearch(filters));
    query.set("view", target);
    return `/w/${slug}/projects/${project.key}?${query}`;
  };
  const tabs = (current: "board" | "list", className?: string) => (
    <nav aria-label="Вид проекта" className={cn("flex gap-1 overflow-x-auto", className)}>
      {(
        [
          ["board", "Доска", Columns3],
          ["list", "Список", List],
        ] as const
      ).map(([target, label, Icon]) => (
        <Link
          key={target}
          href={viewHref(target)}
          aria-current={current === target ? "page" : undefined}
          className={cn(
            "flex h-10 items-center gap-2 rounded-[var(--radius-control)] px-3 text-sm font-medium pointer-coarse:h-11",
            current === target
              ? "bg-primary-soft text-primary"
              : "text-muted hover:bg-surface-muted",
          )}
        >
          <Icon className="size-4" aria-hidden="true" />
          {label}
        </Link>
      ))}
      <Link
        href={`/w/${slug}/docs?project=${project.key}`}
        className="text-muted hover:bg-surface-muted flex h-10 items-center gap-2 rounded-[var(--radius-control)] px-3 text-sm font-medium pointer-coarse:h-11"
      >
        <FileText className="size-4" aria-hidden="true" />
        Документы
      </Link>
      {channelId ? (
        <Link
          href={`/w/${slug}/chat/${channelId}`}
          className="text-muted hover:bg-surface-muted flex h-10 items-center gap-2 rounded-[var(--radius-control)] px-3 text-sm font-medium pointer-coarse:h-11"
        >
          <MessageSquare className="size-4" aria-hidden="true" />
          Чат
        </Link>
      ) : null}
    </nav>
  );
  const createButton = canWrite ? (
    <CreateTaskDialog slug={slug} projects={[project]} members={members}>
      <Button>
        <Plus className="size-4" aria-hidden="true" />
        Добавить задачу
      </Button>
    </CreateTaskDialog>
  ) : null;

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <LiveRefresh tables={["tasks"]} column="project_id" value={project.id} />
      <LiveRefresh tables={["projects"]} column="id" value={project.id} />
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-muted flex items-center gap-2 text-xs leading-[18px] font-medium">
            <ColorDot color={project.color as ProjectColor} />
            {project.key}
            {archived ? <Badge tone="warning">В архиве, только чтение</Badge> : null}
          </p>
          <h1 className="text-[28px] leading-9 font-semibold tracking-[-0.02em] break-words">
            {project.name}
          </h1>
          {project.description ? (
            <p className="text-muted max-w-[720px] text-sm whitespace-pre-line">
              {project.description}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {archived ? null : <FavoriteButton projectId={project.id} />}
          {canManage && !archived ? (
            <ProjectDialog
              workspaceId={context.workspace.id}
              slug={slug}
              members={members}
              project={project}
            >
              <Button variant="secondary">
                <Settings2 className="size-4" aria-hidden="true" />
                Настроить
              </Button>
            </ProjectDialog>
          ) : null}
          {canManage ? (
            <ArchiveProjectButton projectId={project.id} name={project.name} archived={archived} />
          ) : null}
          {createButton}
        </div>
      </header>

      {/* Без явного выбора телефон открывает список, широкий экран — доску (раздел 4.2 ТЗ). */}
      {view ? (
        tabs(view)
      ) : (
        <>
          {tabs("list", "md:hidden")}
          {tabs("board", "max-md:hidden")}
        </>
      )}

      <FiltersBar filters={filters} view={view} members={members} labels={labels} />

      {truncated ? (
        <p className="text-warning text-sm">
          Показаны первые {TASK_PAGE_LIMIT} задач. Уточните фильтры, чтобы увидеть остальные.
        </p>
      ) : null}

      {tasks.length === 0 ? (
        <div className="border-border bg-surface flex flex-col items-center gap-4 rounded-[var(--radius-card)] border px-6 py-14 text-center">
          <ListTodo className="text-muted size-8" aria-hidden="true" />
          <div className="flex flex-col gap-1">
            <h2 className="text-xl font-semibold">
              {filtered ? "Нет задач по этим фильтрам" : "Пока нет задач"}
            </h2>
            <p className="text-muted text-sm">
              {filtered
                ? "Измените условия или сбросьте фильтры."
                : canWrite
                  ? "Добавьте первую задачу, она появится на доске и в списке."
                  : "Здесь появятся задачи проекта."}
            </p>
          </div>
        </div>
      ) : (
        <>
          {view !== "list" ? (
            <div className={view ? undefined : "max-md:hidden"}>
              <TaskBoard {...shared} canWrite={canWrite} orderVisible={!filtered} />
            </div>
          ) : null}
          {view !== "board" ? (
            <div className={view ? undefined : "md:hidden"}>
              <TaskList {...shared} />
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
