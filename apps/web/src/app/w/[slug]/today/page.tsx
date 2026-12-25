import { addDays, todayInTimezone } from "@teamspace/contracts";
import { CheckCircle2, FileText } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { LiveRefresh } from "@/components/live/live-refresh";
import { FirstRun } from "@/components/personal/first-run";
import { DueMenu, MyTaskRow } from "@/components/personal/task-row";
import { UnreadChats } from "@/components/personal/unread-chats";
import { UnreadMentions } from "@/components/personal/unread-mentions";
import { ProjectProgress, ProjectTile } from "@/components/projects/color";
import { DueBadge, PriorityBadge } from "@/components/tasks/bits";
import { CreateOwnTask } from "@/components/tasks/create-own-task";
import { cn } from "@/components/ui/cn";
import { PageHeader, SECTION_TITLE } from "@/components/ui/page";
import { UnavailableState } from "@/components/ui/unavailable-state";
import { listRecentDocuments } from "@/lib/data/docs";
import { listMyTasks, listProjectOptions, listProjects } from "@/lib/data/projects";
import { getWorkspaceContext } from "@/lib/data/workspace-context";
import { greeting, groupByDay, groupTasks, nextTask } from "@/lib/personal/tasks";
import { formatDueDate, formatTimestamp, formatWeekday } from "@/lib/tasks/format";

export const metadata = { title: "Сегодня" };

// Страница не выводится, если пространство недоступно: отключаем проверку мгновенной навигации.
export const instant = false;

const UPCOMING_DAYS = 7;
const UPCOMING_LIMIT = 14;
const PROJECTS_LIMIT = 5;

function MoreLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="text-muted hover:text-primary flex shrink-0 items-center justify-end text-[13px] font-medium transition-colors duration-150 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
    >
      {children}
    </Link>
  );
}

/** «Сегодня»: ближайшее действие, свои задачи на неделю, новое в чатах и ход проектов. */
export default async function TodayPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const context = await getWorkspaceContext(slug);
  if (!context) return <UnavailableState />;

  const { workspace, role } = context;
  const [all, options, projects, documents] = await Promise.all([
    listMyTasks(workspace.id, context.userId),
    listProjectOptions(workspace.id),
    listProjects(workspace.id, false),
    listRecentDocuments(workspace.id),
  ]);
  // «Сегодня» считается по времени пространства, как и сроки задач.
  const today = todayInTimezone(workspace.timezone);
  const groups = groupTasks(all, today);
  const next = nextTask(all);
  // Ближайшая задача показана крупно, ниже она не повторяется.
  const tasks = [...groups.overdue, ...groups.today].filter((task) => task.id !== next?.id);
  const nextIsNow = Boolean(next?.due_date && next.due_date <= today);
  // Если на сегодня есть только она, второй раздел ничего бы не добавил.
  const showToday = tasks.length > 0 || !nextIsNow;
  const horizon = addDays(today, UPCOMING_DAYS);
  const upcoming = groups.later.filter(
    (task) => task.id !== next?.id && task.due_date && task.due_date <= horizon,
  );
  const canWrite = !workspace.archived && role !== "viewer";
  const date = new Intl.DateTimeFormat("ru-RU", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: workspace.timezone,
  }).format(new Date());
  const firstRun =
    options.length === 0 && !workspace.archived && (role === "owner" || role === "admin");

  const counters = [
    ["На сегодня", groups.today.length, "", ""],
    ["Просрочено", groups.overdue.length, "?show=overdue", "text-danger"],
    [
      "На проверке",
      all.filter((task) => task.status === "review").length,
      "?show=review",
      "text-warning",
    ],
    ["Всего открыто", all.filter((task) => task.status !== "done").length, "", ""],
  ] as const;

  return (
    <div className="mx-auto flex w-full max-w-[1104px] flex-col gap-7">
      <LiveRefresh tables={["tasks", "projects"]} />
      <PageHeader
        title="Сегодня"
        description={`${greeting(context.userTimezone)}, ${context.userName}. Сейчас ${date}.`}
      />

      {firstRun ? <FirstRun /> : null}

      <div className="grid grid-cols-1 items-start gap-x-12 gap-y-8 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-8">
          <ul className="bg-border border-border grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-card)] border sm:grid-cols-4">
            {counters.map(([label, count, query, tone]) => (
              <li key={label} className="bg-surface">
                <Link
                  href={`/w/${slug}/my-tasks${query}`}
                  className="hover:bg-surface-muted/60 flex h-full flex-col gap-0.5 px-4 py-3 transition-colors duration-150 focus-visible:outline-offset-[-2px]"
                >
                  <span className="text-muted text-[13px] leading-[18px]">{label}</span>
                  <span
                    className={cn(
                      "tabular text-2xl leading-8 font-semibold tracking-[-0.02em]",
                      count > 0 ? tone : "text-muted",
                    )}
                  >
                    {count}
                  </span>
                </Link>
              </li>
            ))}
          </ul>

          {next ? (
            <section
              aria-labelledby="next-title"
              className="bg-primary-soft relative flex items-center gap-4 rounded-[var(--radius-card)] py-5 pr-4 pl-5"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <h2
                  id="next-title"
                  className="text-primary text-[13px] leading-[18px] font-semibold"
                >
                  Ближайшая задача
                </h2>
                <Link
                  href={`/w/${slug}/tasks/${next.id}`}
                  className="text-xl leading-7 font-semibold tracking-[-0.015em] break-words after:absolute after:inset-0 after:rounded-[var(--radius-card)]"
                >
                  {next.title}
                </Link>
                <p className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
                  <span className="flex items-center gap-2">
                    <ProjectTile projectKey={next.project.key} color={next.project.color} />
                    {next.project.name}
                    <span className="text-muted tabular">
                      {next.project.key}-{next.number}
                    </span>
                  </span>
                  <PriorityBadge priority={next.priority} />
                  {next.due_date ? (
                    <DueBadge due={next.due_date} status={next.status} today={today} />
                  ) : null}
                </p>
              </div>
              {canWrite ? <DueMenu task={next} today={today} /> : null}
            </section>
          ) : null}

          {showToday ? (
            <section aria-labelledby="my-tasks-title" className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3">
                <h2 id="my-tasks-title" className={SECTION_TITLE}>
                  {nextIsNow ? "Ещё на сегодня" : "Мои задачи на сегодня"}
                  <span className="text-muted tabular font-medium">{tasks.length}</span>
                </h2>
                <MoreLink href={`/w/${slug}/my-tasks`}>Все мои</MoreLink>
              </div>
              {tasks.length === 0 ? (
                <div className="border-border flex flex-wrap items-center gap-4 rounded-[var(--radius-card)] border border-dashed px-5 py-6">
                  <CheckCircle2 className="text-success size-7 shrink-0" aria-hidden="true" />
                  <div className="min-w-0 flex-1 basis-[200px]">
                    <p className="text-sm font-medium">На сегодня задач нет</p>
                    <p className="text-muted text-sm">
                      Здесь появятся назначенные вам задачи со сроком на сегодня и просроченные.
                    </p>
                  </div>
                  <CreateOwnTask projects={options} />
                </div>
              ) : (
                <ul className="divide-border border-border divide-y overflow-hidden rounded-[var(--radius-card)] border">
                  {tasks.map((task) => (
                    <MyTaskRow
                      key={task.id}
                      task={task}
                      slug={slug}
                      today={today}
                      canWrite={canWrite}
                    />
                  ))}
                </ul>
              )}
            </section>
          ) : null}

          {upcoming.length > 0 ? (
            <section aria-labelledby="upcoming-title" className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3">
                <h2 id="upcoming-title" className={SECTION_TITLE}>
                  Ближайшие 7 дней
                  <span className="text-muted tabular font-medium">{upcoming.length}</span>
                </h2>
                {showToday ? null : <MoreLink href={`/w/${slug}/my-tasks`}>Все мои</MoreLink>}
              </div>
              <ol className="divide-border border-border divide-y overflow-hidden rounded-[var(--radius-card)] border">
                {groupByDay(upcoming.slice(0, UPCOMING_LIMIT)).map(([day, items]) => (
                  <li key={day} className="grid sm:grid-cols-[148px_minmax(0,1fr)]">
                    <h3 className="flex items-baseline gap-2 px-4 pt-3 text-sm font-medium sm:flex-col sm:gap-0 sm:py-3">
                      {formatWeekday(day, today)}
                      <span className="text-muted tabular text-xs font-normal">
                        {formatDueDate(day, today)}
                      </span>
                    </h3>
                    <ul className="divide-border divide-y">
                      {items.map((task) => (
                        <MyTaskRow
                          key={task.id}
                          task={task}
                          slug={slug}
                          today={today}
                          canWrite={canWrite}
                          showDue={false}
                        />
                      ))}
                    </ul>
                  </li>
                ))}
              </ol>
            </section>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-col gap-8">
          <UnreadChats />
          <UnreadMentions />
          {projects.length > 0 ? (
            <section aria-labelledby="projects-title" className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-3">
                <h2 id="projects-title" className={SECTION_TITLE}>
                  Ход проектов
                </h2>
                <MoreLink href={`/w/${slug}/projects`}>Все</MoreLink>
              </div>
              <ul className="-mx-2 flex flex-col">
                {projects.slice(0, PROJECTS_LIMIT).map((project) => (
                  <li
                    key={project.id}
                    className="hover:bg-surface-muted/60 relative flex items-center gap-3 rounded-lg px-2 py-2 transition-colors duration-150"
                  >
                    <ProjectTile
                      projectKey={project.key}
                      color={project.color}
                      className="size-8 rounded-lg! text-sm"
                    />
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/w/${slug}/projects/${project.key}`}
                        className="block truncate text-sm leading-5 font-medium after:absolute after:inset-0 after:rounded-lg"
                      >
                        {project.name}
                      </Link>
                      <ProjectProgress {...project.progress} />
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <section aria-labelledby="recent-title" className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3">
              <h2 id="recent-title" className={SECTION_TITLE}>
                Недавние документы
              </h2>
              <MoreLink href={`/w/${slug}/docs`}>Все</MoreLink>
            </div>
            {documents.length === 0 ? (
              <p className="text-muted text-sm">Здесь появятся документы, которые вы открывали.</p>
            ) : (
              <ul className="-mx-2">
                {documents.map((document) => (
                  <li key={document.id}>
                    <Link
                      href={`/w/${slug}/docs/${document.id}`}
                      className="hover:bg-surface-muted/60 flex min-h-9 items-center gap-2.5 rounded-lg px-2 transition-colors duration-150 pointer-coarse:min-h-11"
                    >
                      <FileText className="text-muted size-4 shrink-0" aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate text-sm">{document.title}</span>
                      <span className="text-muted tabular shrink-0 text-xs">
                        {formatTimestamp(document.visitedAt, context.userTimezone)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
