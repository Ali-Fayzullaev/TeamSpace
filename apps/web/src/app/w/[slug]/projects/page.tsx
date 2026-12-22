import { FolderKanban, Plus, Search } from "lucide-react";
import Link from "next/link";
import { LiveRefresh } from "@/components/live/live-refresh";
import { ColorDot, ProjectProgress } from "@/components/projects/color";
import { ProjectDialog } from "@/components/projects/project-dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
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

  const tab = (active: boolean) =>
    cn(
      "flex h-10 items-center rounded-[var(--radius-control)] px-3 text-sm font-medium pointer-coarse:h-11",
      active ? "bg-primary-soft text-primary" : "text-muted hover:bg-surface-muted",
    );

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6">
      <LiveRefresh tables={["projects", "tasks"]} />
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[28px] leading-9 font-semibold tracking-[-0.02em]">Проекты</h1>
        {projects.length > 0 ? createButton : null}
      </header>

      <div className="flex flex-wrap items-center gap-3">
        <nav aria-label="Состояние проектов" className="flex gap-1">
          <Link
            href={`/w/${slug}/projects`}
            aria-current={archived ? undefined : "page"}
            className={tab(!archived)}
          >
            Активные
          </Link>
          <Link
            href={`/w/${slug}/projects?archived=1`}
            aria-current={archived ? "page" : undefined}
            className={tab(archived)}
          >
            Архив
          </Link>
        </nav>
        <form role="search" className="min-w-0 flex-1 sm:max-w-[320px]">
          {archived ? <input type="hidden" name="archived" value="1" /> : null}
          <label className="border-border bg-surface focus-within:border-primary flex h-10 items-center gap-2 rounded-[var(--radius-control)] border px-3 pointer-coarse:h-11">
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
              className="border-border bg-surface hover:border-muted relative flex flex-col gap-4 rounded-[var(--radius-card)] border p-5 transition-colors duration-150"
            >
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center gap-2">
                  <ColorDot color={project.color} />
                  <span className="text-muted text-xs leading-[18px] font-medium">
                    {project.key}
                  </span>
                </div>
                <h2 className="text-base leading-6 font-semibold break-words">
                  <Link
                    href={`/w/${slug}/projects/${project.key}`}
                    className="after:absolute after:inset-0 after:rounded-[var(--radius-card)]"
                  >
                    {project.name}
                  </Link>
                </h2>
                {project.description ? (
                  <p className="text-muted line-clamp-2 text-sm">{project.description}</p>
                ) : null}
              </div>
              <div className="mt-auto flex flex-col gap-3">
                <ProjectProgress {...project.progress} />
                <p className="text-muted flex justify-between gap-3 text-xs leading-[18px]">
                  <span className="truncate">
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
        <div className="border-border bg-surface flex flex-col items-center gap-4 rounded-[var(--radius-card)] border px-6 py-14 text-center">
          <FolderKanban className="text-muted size-8" aria-hidden="true" />
          <div className="flex flex-col gap-1">
            <h2 className="text-xl font-semibold">
              {query ? "Ничего не найдено" : archived ? "В архиве пусто" : "Пока нет проектов"}
            </h2>
            <p className="text-muted max-w-[420px] text-sm">
              {query
                ? `По запросу «${query}» нет проектов в этом разделе.`
                : archived
                  ? "Здесь появятся проекты, отправленные в архив."
                  : canManage
                    ? "Проект объединяет задачи и канал команды."
                    : "Проекты создают владелец и администраторы пространства."}
            </p>
          </div>
          {!query && !archived ? createButton : null}
        </div>
      )}
    </div>
  );
}
