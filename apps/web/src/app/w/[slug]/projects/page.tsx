import { FolderKanban, Plus, Search } from "lucide-react";
import Link from "next/link";
import { LiveRefresh } from "@/components/live/live-refresh";
import { PersonAvatar } from "@/components/chat/person-avatar";
import { ProjectProgress, ProjectTile } from "@/components/projects/color";
import { ProjectDialog } from "@/components/projects/project-dialog";
import { Button, buttonClass } from "@/components/ui/button";
import { EmptyState, PageHeader, TabBar, tabClass } from "@/components/ui/page";
import { UnavailableState } from "@/components/ui/unavailable-state";
import { listMembers, listProjects } from "@/lib/data/projects";
import { getWorkspaceContext } from "@/lib/data/workspace-context";
import { formatTimestamp } from "@/lib/tasks/format";

export const metadata = { title: "Проекты" };

// Страница зависит от адреса и сессии: отключаем проверку мгновенной навигации.
export const instant = false;

export default async function ProjectsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ q?: string | string[]; archived?: string }>;
}) {
  const [{ slug }, search] = await Promise.all([params, searchParams]);
  const context = await getWorkspaceContext(slug);
  if (!context) return <UnavailableState />;

  const archived = search.archived === "1";
  const query = (typeof search.q === "string" ? search.q : "").trim();
  const [projects, members] = await Promise.all([
    listProjects(context.workspace.id, archived),
    listMembers(context.workspace.id),
  ]);
  const needle = query.toLocaleLowerCase("ru");
  const visible = projects.filter(
    (project) =>
      project.name.toLocaleLowerCase("ru").includes(needle) ||
      project.key.toLowerCase().includes(needle),
  );
  const names = new Map(members.map((member) => [member.user_id, member.display_name]));
  const canManage =
    (context.role === "owner" || context.role === "admin") && !context.workspace.archived;
  const createButton = canManage ? (
    <ProjectDialog workspaceId={context.workspace.id} slug={slug} members={members}>
      <Button>
        <Plus className="size-4" aria-hidden="true" />
        Создать проект
      </Button>
    </ProjectDialog>
  ) : null;

  return (
    <div className="mx-auto flex w-full max-w-[1104px] flex-col gap-6">
      <LiveRefresh tables={["projects", "tasks"]} />
      <PageHeader title="Проекты" actions={projects.length > 0 ? createButton : null} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <TabBar label="Состояние проектов">
          <Link
            href={`/w/${slug}/projects`}
            aria-current={archived ? undefined : "page"}
            className={tabClass(!archived)}
          >
            Активные
          </Link>
          <Link
            href={`/w/${slug}/projects?archived=1`}
            aria-current={archived ? "page" : undefined}
            className={tabClass(archived)}
          >
            Архив
          </Link>
        </TabBar>
        <form role="search" className="min-w-0 flex-1 sm:max-w-[280px]">
          {archived ? <input type="hidden" name="archived" value="1" /> : null}
          <label className="border-border bg-surface field-focus flex h-10 items-center gap-2 rounded-[var(--radius-control)] border px-3 pointer-coarse:h-11">
            <Search className="text-muted size-4 shrink-0" aria-hidden="true" />
            <span className="sr-only">Поиск проекта</span>
            <input
              key={query}
              type="search"
              name="q"
              defaultValue={query}
              placeholder="Название или ключ"
              className="min-w-0 flex-1 bg-transparent text-sm outline-none"
            />
          </label>
        </form>
      </div>

      {visible.length > 0 ? (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((project) => (
            <li
              key={project.id}
              className="border-border hover:border-border-strong relative flex flex-col gap-5 rounded-[var(--radius-card)] border p-5 transition-colors duration-150"
            >
              <div className="flex flex-col gap-3">
                <div className="flex items-center gap-3">
                  <ProjectTile
                    projectKey={project.key}
                    color={project.color}
                    className="size-10 rounded-[10px]! text-lg"
                  />
                  <div className="min-w-0">
                    <h2 className="text-[15px] leading-[22px] font-semibold break-words">
                      <Link
                        href={`/w/${slug}/projects/${project.key}`}
                        className="after:absolute after:inset-0 after:rounded-[var(--radius-card)]"
                      >
                        {project.name}
                      </Link>
                    </h2>
                    <p className="text-muted text-xs leading-[18px]">{project.key}</p>
                  </div>
                </div>
                {project.description ? (
                  <p className="text-muted line-clamp-2 text-sm">{project.description}</p>
                ) : null}
              </div>
              <div className="mt-auto flex flex-col gap-3">
                <ProjectProgress {...project.progress} />
                <p className="text-muted flex items-center justify-between gap-3 text-xs leading-[18px]">
                  <span className="flex min-w-0 items-center gap-2 truncate">
                    {project.lead_id ? (
                      <PersonAvatar
                        name={names.get(project.lead_id) ?? "Участник"}
                        userId={project.lead_id}
                        className="size-5 text-[9px]"
                      />
                    ) : null}
                    {project.lead_id
                      ? (names.get(project.lead_id) ?? "Участник")
                      : "Без ответственного"}
                  </span>
                  <span className="shrink-0">
                    {formatTimestamp(project.updated_at, context.userTimezone)}
                  </span>
                </p>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={<FolderKanban />}
          title={query ? "Ничего не найдено" : archived ? "В архиве пусто" : "Пока нет проектов"}
          action={
            query || archived ? (
              <Link href={`/w/${slug}/projects`} className={buttonClass("secondary")}>
                Показать активные проекты
              </Link>
            ) : (
              createButton
            )
          }
        >
          {query
            ? `По запросу «${query}» нет проектов в этом разделе.`
            : archived
              ? "Здесь появятся проекты, отправленные в архив."
              : canManage
                ? "Проект объединяет задачи и канал команды."
                : "Проекты создают владелец и администраторы пространства."}
        </EmptyState>
      )}
    </div>
  );
}
