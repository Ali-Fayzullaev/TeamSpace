import { todayInTimezone, type ProjectColor } from "@teamspace/contracts";
import { Columns3, FileText, List, MessageSquare, Plus, Settings2 } from "@/components/ui/icons";
import Link from "next/link";
import { LiveRefresh } from "@/components/live/live-refresh";
import { ArchiveProjectButton } from "@/components/projects/archive-project-button";
import { ProjectTile } from "@/components/projects/color";
import { FavoriteButton } from "@/components/projects/favorite-button";
import { ProjectDialog } from "@/components/projects/project-dialog";
import { ShellTools } from "@/components/shell/shell-tools";
import { TaskBoard } from "@/components/tasks/board";
import { CreateTaskDialog } from "@/components/tasks/create-task-dialog";
import { FiltersBar } from "@/components/tasks/filters-bar";
import { TaskList } from "@/components/tasks/task-list";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClass } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { EmptyState, TabBar, tabClass } from "@/components/ui/page";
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
  const shared = { tasks, slug, members, labels, today };
  const option = { id: project.id, key: project.key, name: project.name };

  const viewHref = (target: "board" | "list") => {
    const query = new URLSearchParams(taskFilterSearch(filters));
    query.set("view", target);
    return `/w/${slug}/projects/${project.key}?${query}`;
  };
  const linkTab = (href: string, label: string, Icon: typeof List) => (
    <Link href={href} className={tabClass(false)}>
      <Icon className="size-4" aria-hidden="true" />
      {label}
    </Link>
  );
  const tabs = (current: "board" | "list", className?: string) => (
    <TabBar label="Вид проекта" className={className}>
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
          className={tabClass(current === target)}
        >
          <Icon className="size-4" aria-hidden="true" />
          {label}
        </Link>
      ))}
      {linkTab(`/w/${slug}/docs?project=${project.key}`, "Документы", FileText)}
      {channelId ? linkTab(`/w/${slug}/chat/${channelId}`, "Чат", MessageSquare) : null}
    </TabBar>
  );
  const board = view !== "list" && tasks.length > 0;

  return (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-4 max-md:gap-3",
        // Доска занимает всю высоту листа, прокручиваются только колонки.
        board && "md:-mb-4 md:h-[calc(100dvh-6.5rem)] lg:h-[calc(100dvh-4rem)]",
      )}
    >
      <LiveRefresh tables={["tasks"]} column="project_id" value={project.id} />
      <LiveRefresh tables={["projects"]} column="id" value={project.id} />
      <header className="flex items-center justify-between gap-x-1 gap-y-3 sm:flex-wrap sm:gap-x-6">
        <div className="flex min-w-0 flex-1 items-center gap-3 sm:basis-[280px]">
          <ProjectTile
            projectKey={project.key}
            color={project.color as ProjectColor}
            className="size-10 rounded-[10px]! text-lg"
          />
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-1">
              <h1 className="text-[22px] leading-7 font-semibold tracking-[-0.02em] max-sm:line-clamp-2 max-sm:text-xl sm:truncate">
                {project.name}
              </h1>
              {archived ? null : <FavoriteButton projectId={project.id} />}
            </div>
            {project.description ? (
              <p
                className="text-muted truncate text-[13px] leading-[18px] max-sm:hidden"
                title={project.description}
              >
                {project.description}
              </p>
            ) : null}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 max-sm:gap-0">
          <ShellTools compact />
          {archived ? <Badge tone="warning">В архиве, только чтение</Badge> : null}
          {canManage && !archived ? (
            <ProjectDialog
              workspaceId={context.workspace.id}
              slug={slug}
              members={members}
              project={project}
            >
              <Button
                variant="ghost"
                size="icon"
                aria-label="Настроить"
                title="Настроить проект"
                className="text-muted size-9! pointer-coarse:size-11!"
              >
                <Settings2 className="size-[18px]" aria-hidden="true" />
              </Button>
            </ProjectDialog>
          ) : null}
          {canManage ? (
            <ArchiveProjectButton projectId={project.id} name={project.name} archived={archived} />
          ) : null}
          {canWrite ? (
            <CreateTaskDialog slug={slug} projects={[option]} members={members}>
              <Button className="ml-1.5 h-9! pl-3! max-sm:hidden pointer-coarse:h-11!">
                <Plus className="size-4" aria-hidden="true" />
                Добавить задачу
              </Button>
            </CreateTaskDialog>
          ) : null}
        </div>
      </header>

      <FiltersBar
        filters={filters}
        view={view}
        members={members}
        labels={labels}
        // На телефоне главное действие стоит в одной строке с фильтрами: доска начинается выше.
        action={
          canWrite ? (
            <CreateTaskDialog slug={slug} projects={[option]} members={members}>
              <Button className="mr-auto pl-3! sm:hidden pointer-coarse:h-11!">
                <Plus className="size-4" aria-hidden="true" />
                Добавить задачу
              </Button>
            </CreateTaskDialog>
          ) : null
        }
      >
        {/* Без явного выбора телефон открывает список, широкий экран — доску (раздел 4.2 ТЗ). */}
        {view ? (
          tabs(view)
        ) : (
          <>
            {tabs("list", "md:hidden")}
            {tabs("board", "max-md:hidden")}
          </>
        )}
      </FiltersBar>

      {truncated ? (
        <p className="text-warning text-sm">
          Показаны первые {TASK_PAGE_LIMIT} задач. Уточните фильтры, чтобы увидеть остальные.
        </p>
      ) : null}

      {tasks.length === 0 ? (
        <EmptyState
          picture="table"
          title={filtered ? "Нет задач по этим фильтрам" : "Пока нет задач"}
          action={
            filtered ? (
              <Link
                href={`/w/${slug}/projects/${project.key}${view ? `?view=${view}` : ""}`}
                className={buttonClass("secondary")}
              >
                Сбросить фильтры
              </Link>
            ) : canWrite ? (
              <CreateTaskDialog slug={slug} projects={[option]} members={members}>
                <Button>
                  <Plus className="size-4" aria-hidden="true" />
                  Создать первую задачу
                </Button>
              </CreateTaskDialog>
            ) : null
          }
        >
          {filtered
            ? "Измените условия или сбросьте фильтры."
            : canWrite
              ? "Добавьте первую задачу, она появится на доске и в списке."
              : "Здесь появятся задачи проекта."}
        </EmptyState>
      ) : (
        <>
          {view !== "list" ? (
            <div className={cn("flex min-h-0 flex-1 flex-col", !view && "max-md:hidden")}>
              <TaskBoard
                {...shared}
                project={option}
                canWrite={canWrite}
                orderVisible={!filtered}
              />
            </div>
          ) : null}
          {view !== "board" ? (
            <div className={view ? undefined : "md:hidden"}>
              <TaskList {...shared} projectKey={project.key} sorted={filters.sort !== null} />
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
