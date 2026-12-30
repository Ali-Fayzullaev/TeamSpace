import { todayInTimezone } from "@teamspace/contracts";
import Link from "next/link";
import type { ReactNode } from "react";
import { RoomPicture } from "@/components/brand/room-picture";
import { LiveRefresh } from "@/components/live/live-refresh";
import { FirstRun } from "@/components/personal/first-run";
import { StatCard } from "@/components/personal/stat-card";
import { MyTaskRow, TaskCard } from "@/components/personal/task-row";
import { UnreadChats } from "@/components/personal/unread-chats";
import { UnreadMentions } from "@/components/personal/unread-mentions";
import { WeekChart } from "@/components/personal/week-chart";
import { ProjectTile } from "@/components/projects/color";
import { CreateOwnTask } from "@/components/tasks/create-own-task";
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  FileText,
  ListChecks,
} from "@/components/ui/icons";
import { cn } from "@/components/ui/cn";
import { PageHeader, SECTION_TITLE } from "@/components/ui/page";
import { UnavailableState } from "@/components/ui/unavailable-state";
import { plural } from "@/lib/chat/format";
import { listRecentDocuments } from "@/lib/data/docs";
import { listMyTasks, listProjectOptions, listProjects } from "@/lib/data/projects";
import { getWorkspaceContext } from "@/lib/data/workspace-context";
import { firstTasks, greeting, groupByDay, groupTasks, weekLoad } from "@/lib/personal/tasks";
import { formatDueDate, formatTimestamp, formatWeekday } from "@/lib/tasks/format";

export const metadata = { title: "Сегодня" };

// Страница не выводится, если пространство недоступно: отключаем проверку мгновенной навигации.
export const instant = false;

const WEEK_LIMIT = 4;
const FIRST_LIMIT = 8;
const PROJECTS_LIMIT = 5;
/** Одна задача занимает всю строку, дальше карточки делят её поровну. */
const COLUMNS = [
  "",
  "",
  "sm:grid-cols-2",
  "sm:grid-cols-2 xl:grid-cols-3",
  "sm:grid-cols-2 xl:grid-cols-4",
];
const PANEL = "glass flex min-w-0 flex-col rounded-[var(--radius-panel)] p-4 md:p-5";

function MoreLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="text-muted hover:text-text -my-1 flex shrink-0 items-center justify-end text-[13px] font-medium transition-colors duration-150 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
    >
      {children}
    </Link>
  );
}

function PanelTitle({ id, title, link }: { id: string; title: ReactNode; link?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 id={id} className={SECTION_TITLE}>
        {title}
      </h2>
      {link}
    </div>
  );
}

/** «Сегодня»: счёт своих задач, неделя столбиками, ход проектов, новое и то, с чего начать. */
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
  const open = all.filter((task) => task.status !== "done");
  const inStatus = (status: string) => open.filter((task) => task.status === status).length;
  const first = firstTasks(all, today);
  const days = weekLoad(all, today);
  // Список продолжает «Сначала это»: сегодняшние задачи показаны там и здесь не повторяются.
  const firstIds = new Set(first.map((task) => task.id));
  const upcoming = days.flatMap((item) => item.tasks).filter((task) => !firstIds.has(task.id));
  const shown = upcoming.slice(0, WEEK_LIMIT);
  const weekTotal = days.reduce((sum, item) => sum + item.tasks.length, 0);
  const canWrite = !workspace.archived && role !== "viewer";
  const date = new Intl.DateTimeFormat("ru-RU", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: workspace.timezone,
  }).format(new Date());
  const firstRun =
    options.length === 0 && !workspace.archived && (role === "owner" || role === "admin");
  const myTasks = `/w/${slug}/my-tasks`;
  const ofOpen = open.length > 0 ? `из ${open.length} открытых` : "открытых задач нет";

  return (
    <div data-bare="" className="flex w-full flex-1 flex-col gap-3.5">
      <LiveRefresh tables={["tasks", "projects"]} />
      <PageHeader
        title="Сегодня"
        description={`${greeting(context.userTimezone)}, ${context.userName}. Сейчас ${date}.`}
        wideActions
        actions={<CreateOwnTask projects={options} className="h-11!" />}
      />

      {firstRun ? <FirstRun /> : null}

      {/* Пока проектов нет, считать нечего: видны только первые шаги. */}
      {firstRun ? null : (
        <>
          <ul className="grid grid-cols-2 gap-3.5 lg:grid-cols-4 [&>li]:grid">
            <li>
              <StatCard
                href={myTasks}
                icon={CalendarDays}
                label="На сегодня"
                value={groups.today.length}
                note={ofOpen}
                part={groups.today.length}
                total={open.length}
              />
            </li>
            <li>
              <StatCard
                href={`${myTasks}?show=overdue`}
                icon={AlertTriangle}
                label="Просрочено"
                value={groups.overdue.length}
                note={ofOpen}
                part={groups.overdue.length}
                total={open.length}
                alert
              />
            </li>
            <li>
              <StatCard
                href={`${myTasks}?show=review`}
                icon={CheckCircle2}
                label="На проверке"
                value={inStatus("review")}
                note={ofOpen}
                part={inStatus("review")}
                total={open.length}
              />
            </li>
            <li>
              <StatCard
                href={myTasks}
                icon={ListChecks}
                label="Всего открыто"
                value={open.length}
                note={`${inStatus("in_progress")} в работе`}
                part={inStatus("in_progress")}
                total={open.length}
              />
            </li>
          </ul>

          <div className="grid grid-cols-1 gap-3.5 max-lg:order-2 lg:grid-cols-2 xl:grid-cols-[minmax(0,2fr)_minmax(0,1.05fr)_minmax(0,1.05fr)]">
            <section aria-labelledby="week-title" className={`${PANEL} gap-4 lg:max-xl:col-span-2`}>
              <PanelTitle
                id="week-title"
                title={
                  <>
                    Ближайшие 7 дней
                    <span className="text-muted tabular text-[13px] font-normal">
                      {weekTotal > 0
                        ? plural(weekTotal, "задача", "задачи", "задач")
                        : "сроков нет"}
                    </span>
                  </>
                }
                link={<MoreLink href={myTasks}>Все мои</MoreLink>}
              />
              <WeekChart days={days} today={today} />
              {shown.length > 0 ? (
                <ol className="-mx-2 flex flex-col">
                  {groupByDay(shown).map(([day, items]) => (
                    <li
                      key={day}
                      className="border-border grid border-t py-1 first:border-t-0 sm:grid-cols-[116px_minmax(0,1fr)]"
                    >
                      <h3 className="flex items-baseline gap-2 px-2 pt-2 text-[13px] leading-[18px] font-medium sm:flex-col sm:gap-0 sm:pb-2">
                        {day === today ? "Сегодня" : formatWeekday(day, today)}
                        <span className="text-muted tabular text-xs font-normal">
                          {formatDueDate(day, today)}
                        </span>
                      </h3>
                      <ul>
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
              ) : (
                <p className="text-muted text-sm">
                  {weekTotal > 0
                    ? "До конца недели других сроков нет."
                    : "Здесь появятся ваши задачи со сроком на эту неделю."}
                </p>
              )}
              {upcoming.length > shown.length ? (
                <p className="text-muted -mt-2 text-[13px]">
                  И ещё {upcoming.length - shown.length} до конца недели
                </p>
              ) : null}
            </section>

            <section aria-labelledby="projects-title" className={`${PANEL} gap-3`}>
              <PanelTitle
                id="projects-title"
                title="Ход проектов"
                link={<MoreLink href={`/w/${slug}/projects`}>Все</MoreLink>}
              />
              {projects.length === 0 ? (
                <p className="text-muted text-sm">
                  Здесь появится, сколько задач в проектах готово.
                </p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {projects.slice(0, PROJECTS_LIMIT).map((project) => (
                    <ProjectLine key={project.id} slug={slug} project={project} />
                  ))}
                </ul>
              )}
            </section>

            <div className={`${PANEL} gap-6`}>
              <div className="group flex flex-col gap-5">
                <UnreadChats />
                <UnreadMentions />
                <div className="flex flex-col gap-2 group-has-[section]:hidden">
                  <h2 className={SECTION_TITLE}>Новое в чатах</h2>
                  <p className="text-muted text-sm">
                    Всё прочитано. Новые сообщения и упоминания появятся здесь.
                  </p>
                </div>
              </div>
              <section aria-labelledby="recent-title" className="flex flex-col gap-2">
                <PanelTitle
                  id="recent-title"
                  title="Недавние документы"
                  link={<MoreLink href={`/w/${slug}/docs`}>Все</MoreLink>}
                />
                {documents.length === 0 ? (
                  <p className="text-muted text-sm">
                    Здесь появятся документы, которые вы открывали.
                  </p>
                ) : (
                  <ul className="-mx-2">
                    {documents.map((document) => (
                      <li key={document.id}>
                        <Link
                          href={`/w/${slug}/docs/${document.id}`}
                          className="hover:bg-surface-muted flex min-h-9 items-center gap-2.5 rounded-xl px-2 transition-colors duration-150 pointer-coarse:min-h-11"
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

          <section
            aria-labelledby="first-title"
            // На телефоне это главное: стоит сразу под числами.
            className={`${PANEL} gap-3 max-lg:order-1`}
          >
            <PanelTitle
              id="first-title"
              title={
                <>
                  Сначала это
                  {first.length > 0 ? (
                    <span className="text-muted tabular text-[13px] font-normal">
                      {plural(first.length, "задача", "задачи", "задач")}
                    </span>
                  ) : null}
                </>
              }
              link={
                first.length > FIRST_LIMIT ? <MoreLink href={myTasks}>Показать все</MoreLink> : null
              }
            />
            {first.length > 0 ? (
              <ul className={cn("grid gap-3", COLUMNS[Math.min(first.length, 4)])}>
                {first.slice(0, FIRST_LIMIT).map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    slug={slug}
                    today={today}
                    canWrite={canWrite}
                    alone={first.length === 1}
                  />
                ))}
              </ul>
            ) : (
              <div className="flex items-center gap-5 max-sm:flex-col max-sm:items-start">
                <RoomPicture name="cat" size="small" />
                <div className="flex min-w-0 flex-1 flex-col items-start gap-3">
                  <div>
                    <p className="text-lg leading-6 font-semibold">Открытых задач нет</p>
                    <p className="text-muted mt-1 max-w-[46ch] text-sm">
                      Здесь появятся назначенные вам задачи: сначала просроченные, затем на сегодня.
                    </p>
                  </div>
                  <CreateOwnTask projects={options} className="lg:hidden" />
                </div>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function ProjectLine({
  slug,
  project,
}: {
  slug: string;
  project: Awaited<ReturnType<typeof listProjects>>[number];
}) {
  const { done, total } = project.progress;
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;
  return (
    <li className="hover:bg-surface-muted relative -mx-2 rounded-2xl px-2 py-2 transition-colors duration-150">
      <div className="flex items-center gap-2.5 text-sm leading-5">
        <ProjectTile
          projectKey={project.key}
          color={project.color}
          className="size-6 rounded-full! text-[11px]"
        />
        <Link
          href={`/w/${slug}/projects/${project.key}`}
          className="min-w-0 flex-1 truncate font-medium after:absolute after:inset-0 after:rounded-2xl"
        >
          {project.name}
        </Link>
        <span className="tabular shrink-0 font-semibold">{total > 0 ? `${percent}%` : ""}</span>
      </div>
      {total > 0 ? (
        <div className="mt-2 flex items-center gap-3">
          <div
            role="progressbar"
            aria-label={`Готово задач: ${project.name}`}
            aria-valuenow={percent}
            aria-valuemin={0}
            aria-valuemax={100}
            className="bg-surface-muted h-2 min-w-0 flex-1 overflow-hidden rounded-full"
          >
            <div className="bg-primary h-full rounded-full" style={{ width: `${percent}%` }} />
          </div>
          <span className="text-muted tabular shrink-0 text-xs leading-4">
            {done} из {total}
          </span>
        </div>
      ) : (
        <p className="text-muted mt-1 text-xs leading-4">Пока нет задач</p>
      )}
    </li>
  );
}
