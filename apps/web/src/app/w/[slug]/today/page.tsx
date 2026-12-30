import { TASK_STATUS_LABELS, todayInTimezone } from "@teamspace/contracts";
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
import { StatusIcon } from "@/components/tasks/bits";
import { CreateOwnTask } from "@/components/tasks/create-own-task";
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  FileText,
  ListChecks,
} from "@/components/ui/icons";
import { cn } from "@/components/ui/cn";
import { PageHeader, PANEL, SECTION_TITLE } from "@/components/ui/page";
import { UnavailableState } from "@/components/ui/unavailable-state";
import { plural } from "@/lib/chat/format";
import { listRecentDocuments } from "@/lib/data/docs";
import { listMyTasks, listProjectOptions, listProjects } from "@/lib/data/projects";
import { getWorkspaceContext } from "@/lib/data/workspace-context";
import { stretchUpTo, visibleFrom } from "@/lib/personal/fit";
import {
  firstTasks,
  greeting,
  groupByDay,
  groupTasks,
  hasWeekShape,
  laterTasks,
  weekLoad,
  type MyTask,
} from "@/lib/personal/tasks";
import { formatDueDate, formatTimestamp, formatWeekday } from "@/lib/tasks/format";

export const metadata = { title: "Сегодня" };

// Страница не выводится, если пространство недоступно: отключаем проверку мгновенной навигации.
export const instant = false;

const FIRST_LIMIT = 8;
const CARDS_IN_ROW = 4;
/** На широком экране в ряд встаёт больше карточек. */
const CARDS_IN_WIDE_ROW = 6;
/** Столько строк видно всегда, остальные добавляет высокое окно. */
const ALWAYS = { week: 4, projects: 4, later: 2, documents: 4 };
/** Высоты частей экрана на компьютере. По ним считается, сколько строк поместится. */
const SIZE = {
  // Шапка, четыре числа, отступы между блоками и поля экрана.
  frame: 60 + 14 + 120 + 14 + 14 + 17,
  panel: 40,
  title: 24,
  chart: 168,
  row: 40,
  project: 68,
  document: 36,
  chats: 164,
  cards: 114,
};
/** Одна задача занимает всю строку, дальше карточки делят её поровну. */
const COLUMNS = [
  "",
  "",
  "sm:grid-cols-2",
  "sm:grid-cols-2 xl:grid-cols-3",
  "sm:grid-cols-2 xl:grid-cols-4",
  "sm:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-5",
  "sm:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-6",
];
/** Строка-ссылка внутри панели. */
const LINE =
  "hover:bg-surface-muted flex min-h-9 items-center gap-2.5 rounded-xl px-2 transition-colors duration-150 pointer-coarse:min-h-11";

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
  const firstIds = new Set(first.map((task) => task.id));
  const chart = hasWeekShape(days);
  const weekTotal = days.reduce((sum, item) => sum + item.tasks.length, 0);
  // Под столбиками список продолжает «Сначала это» и не повторяет его. Без столбиков он показывает
  // всю неделю, вместе с сегодняшним днём.
  const week = days
    .flatMap((item) => item.tasks)
    .filter((task) => !chart || !firstIds.has(task.id));
  const later = laterTasks(all, today).filter((task) => !firstIds.has(task.id));

  // Дальше решаем, с какой высоты окна видна каждая строка.
  const fit = (always: number, index: number, height: number) =>
    index < always ? "" : visibleFrom(height);
  // Место под рядом «Сначала это»: одна задача ниже карточек, стоящих в ряд.
  const firstPanel = SIZE.panel + SIZE.title + 12 + (first.length > 1 ? SIZE.cards : 68);
  const chartPart = chart ? SIZE.chart + 16 : 0;
  const laterAlways =
    later.length > 0
      ? 24 + SIZE.title + 8 + Math.min(later.length, ALWAYS.later) * SIZE.document
      : 0;
  // Самая низкая возможная середина экрана: её задаёт либо неделя, либо проекты.
  const middle = Math.max(
    16 + chartPart + Math.min(week.length, ALWAYS.week) * SIZE.row + 18,
    12 + Math.min(projects.length, ALWAYS.projects) * SIZE.project + laterAlways,
  );
  const base = SIZE.frame + firstPanel + SIZE.panel + SIZE.title;
  // Второй ряд срочных карточек важнее лишних строк в середине, поэтому место ему отдаём первым.
  const secondRowTop = base + middle + SIZE.cards;
  const secondRow = visibleFrom(secondRowTop);
  const others = base + (first.length > CARDS_IN_WIDE_ROW ? SIZE.cards : 0);
  let filled = others + 16 + chartPart;
  let position = 0;
  const weekDays: { day: string; rows: { task: MyTask; fit: string | null }[] }[] = [];
  for (const [day, tasks] of groupByDay(week)) {
    const top = filled + 9;
    const rows = tasks.map((task, index) => ({
      task,
      fit: fit(ALWAYS.week, position + index, top + Math.max(50, (index + 1) * SIZE.row)),
    }));
    weekDays.push({ day, rows });
    filled = top + Math.max(50, tasks.length * SIZE.row);
    position += tasks.length;
  }
  const shownProjects = projects
    .map((project, index) => ({
      project,
      fit: fit(ALWAYS.projects, index, others + 12 + (index + 1) * SIZE.project + laterAlways),
    }))
    .filter((item) => item.fit !== null);
  const laterTop = 12 + Math.min(projects.length, 8) * SIZE.project + 24 + SIZE.title + 8;
  const shownLater = later
    .map((task, index) => ({
      task,
      fit: fit(ALWAYS.later, index, others + laterTop + (index + 1) * SIZE.document),
    }))
    .filter((item) => item.fit !== null);
  const documentsTop = SIZE.chats + 24 + 8;
  const documentsAlways = Math.max(
    ALWAYS.documents,
    Math.floor((middle - documentsTop) / SIZE.document),
  );
  const shownDocuments = documents
    .map((document, index) => ({
      document,
      fit: fit(documentsAlways, index, others + documentsTop + (index + 1) * SIZE.document),
    }))
    .filter((item) => item.fit !== null);
  // Дел мало: рядом со срочной задачей появляется уголок комнаты и занимает свободную высоту.
  const calm = !chart && first.length < 3 && week.length <= ALWAYS.week;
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
                label="Мои на сегодня"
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
                label="Мои просроченные"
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
                label="Мои на проверке"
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
                label="Мои открытые"
                value={open.length}
                note={`${inStatus("in_progress")} в работе`}
                part={inStatus("in_progress")}
                total={open.length}
              />
            </li>
          </ul>

          <div
            className={cn(
              "grid grid-cols-1 gap-3.5 max-lg:order-2 lg:grid-cols-2 xl:grid-cols-[minmax(0,2fr)_minmax(0,1.05fr)_minmax(0,1.05fr)]",
              // Одна короткая неделя не растягивается: пустая панель хуже свободного фона.
              chart && stretchUpTo(filled + 120),
            )}
          >
            <section aria-labelledby="week-title" className={`${PANEL} gap-4 lg:max-xl:col-span-2`}>
              <PanelTitle
                id="week-title"
                title={
                  <>
                    Ближайшие 7 дней
                    <span className="text-muted tabular text-[13px] font-normal">
                      {weekTotal > 0
                        ? plural(weekTotal, "моя задача", "мои задачи", "моих задач")
                        : "сроков нет"}
                    </span>
                  </>
                }
                link={<MoreLink href={myTasks}>Все мои</MoreLink>}
              />
              {chart ? <WeekChart days={days} today={today} others={filled - SIZE.chart} /> : null}
              {weekDays.length > 0 ? (
                <ol className="-mx-2 flex flex-col">
                  {weekDays.map(({ day, rows }) =>
                    rows[0]!.fit === null ? null : (
                      <li
                        key={day}
                        className={cn(
                          "border-border grid border-t py-1 first:border-t-0 sm:grid-cols-[116px_minmax(0,1fr)]",
                          rows[0]!.fit,
                        )}
                      >
                        <h3 className="flex items-baseline gap-2 px-2 pt-2 text-[13px] leading-[18px] font-medium sm:flex-col sm:gap-0 sm:pb-2">
                          {day === today ? "Сегодня" : formatWeekday(day, today)}
                          <span className="text-muted tabular text-xs font-normal">
                            {formatDueDate(day, today)}
                          </span>
                        </h3>
                        <ul>
                          {rows.map(({ task, fit: visible }) =>
                            visible === null ? null : (
                              <MyTaskRow
                                key={task.id}
                                task={task}
                                slug={slug}
                                today={today}
                                canWrite={canWrite}
                                showDue={false}
                                className={visible}
                              />
                            ),
                          )}
                        </ul>
                      </li>
                    ),
                  )}
                </ol>
              ) : (
                <p className="text-muted text-sm">
                  {weekTotal > 0
                    ? "До конца недели других сроков нет."
                    : "Здесь появятся ваши задачи со сроком на эту неделю."}
                </p>
              )}
            </section>

            <div className={`${PANEL} gap-6`}>
              <section aria-labelledby="projects-title" className="flex flex-col gap-3">
                <PanelTitle
                  id="projects-title"
                  title={
                    <>
                      Ход проектов
                      <span className="text-muted text-[13px] font-normal">вся команда</span>
                    </>
                  }
                  link={<MoreLink href={`/w/${slug}/projects`}>Все</MoreLink>}
                />
                {projects.length === 0 ? (
                  <p className="text-muted text-sm">
                    Здесь появится, сколько задач в проектах готово.
                  </p>
                ) : (
                  <ul className="flex flex-col gap-1">
                    {shownProjects.map(({ project, fit: visible }) => (
                      <ProjectLine
                        key={project.id}
                        slug={slug}
                        project={project}
                        className={visible}
                      />
                    ))}
                  </ul>
                )}
              </section>
              {shownLater.length > 0 ? (
                <section
                  aria-labelledby="later-title"
                  className={cn("flex flex-col gap-2", projects.length > 5 && shownLater[0]!.fit)}
                >
                  <PanelTitle
                    id="later-title"
                    title={
                      <>
                        Мои позже и без срока
                        <span className="text-muted tabular text-[13px] font-normal">
                          {later.length}
                        </span>
                      </>
                    }
                    link={<MoreLink href={myTasks}>Все</MoreLink>}
                  />
                  <ul className="-mx-2">
                    {shownLater.map(({ task, fit: visible }) => (
                      <li key={task.id} className={cn(visible)}>
                        <Link href={`/w/${slug}/tasks/${task.id}`} className={LINE}>
                          <StatusIcon status={task.status} />
                          <span className="sr-only">{TASK_STATUS_LABELS[task.status]}</span>
                          <span className="min-w-0 flex-1 truncate text-sm">{task.title}</span>
                          <span className="text-muted tabular shrink-0 text-xs">
                            {task.due_date ? formatDueDate(task.due_date, today) : "без срока"}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </div>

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
                {shownDocuments.length === 0 ? (
                  <p className="text-muted text-sm">
                    Здесь появятся документы, которые открывали вы или меняла команда.
                  </p>
                ) : (
                  <ul className="-mx-2">
                    {shownDocuments.map(({ document, fit: visible }) => (
                      <li key={document.id} className={cn(visible)}>
                        <Link
                          href={`/w/${slug}/docs/${document.id}`}
                          title={document.opened ? "Вы открывали" : "Изменён"}
                          className={LINE}
                        >
                          <FileText className="text-muted size-4 shrink-0" aria-hidden="true" />
                          <span className="min-w-0 flex-1 truncate text-sm">{document.title}</span>
                          <span className="text-muted tabular shrink-0 text-xs">
                            {formatTimestamp(document.at, context.userTimezone)}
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
            className={cn(
              PANEL,
              "max-lg:order-1",
              calm &&
                "gap-6 lg:max-h-[660px] lg:flex-row lg:items-center lg:[@media(min-height:800px)]:flex-1",
            )}
          >
            {calm ? (
              <div className="relative min-h-[200px] w-[min(620px,36vw)] shrink-0 self-stretch max-lg:hidden [@media(max-height:799px)]:hidden">
                <RoomPicture name={first.length > 0 ? "table" : "cat"} size="fluid" />
              </div>
            ) : null}
            <div className="flex min-w-0 flex-1 flex-col gap-3">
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
                  first.length > CARDS_IN_ROW ? (
                    <MoreLink href={myTasks}>Показать все</MoreLink>
                  ) : null
                }
              />
              {first.length > 0 ? (
                <ul
                  className={cn("grid gap-3", COLUMNS[Math.min(first.length, CARDS_IN_WIDE_ROW)])}
                >
                  {first
                    .slice(0, FIRST_LIMIT)
                    .map((task, index) =>
                      index >= CARDS_IN_ROW && secondRow === null ? null : (
                        <TaskCard
                          key={task.id}
                          task={task}
                          slug={slug}
                          today={today}
                          canWrite={canWrite}
                          alone={first.length === 1}
                          className={
                            index < CARDS_IN_ROW
                              ? ""
                              : index < CARDS_IN_WIDE_ROW
                                ? visibleFrom(secondRowTop, true)
                                : secondRow
                          }
                        />
                      ),
                    )}
                </ul>
              ) : (
                <div>
                  <p className="text-lg leading-6 font-semibold">Открытых задач нет</p>
                  <p className="text-muted mt-1 max-w-[46ch] text-sm">
                    Здесь появятся назначенные вам задачи: сначала просроченные, затем на сегодня.
                  </p>
                </div>
              )}
              {calm && first.length > 0 ? (
                <p className="text-muted text-sm">
                  {open.length > first.length
                    ? "Остальные ваши задачи стоят в списках выше."
                    : "Других открытых задач у вас нет."}
                </p>
              ) : null}
              {first.length === 0 ? (
                <CreateOwnTask projects={options} className="self-start lg:hidden" />
              ) : null}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function ProjectLine({
  slug,
  project,
  className,
}: {
  slug: string;
  project: Awaited<ReturnType<typeof listProjects>>[number];
  className?: string | null;
}) {
  const { done, total } = project.progress;
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;
  return (
    <li
      className={cn(
        "hover:bg-surface-muted relative -mx-2 rounded-2xl px-2 py-2 transition-colors duration-150",
        className,
      )}
    >
      <div className="flex items-center gap-2.5 text-sm leading-5">
        <ProjectTile
          projectKey={project.key}
          color={project.color}
          className="size-6 text-[11px]"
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
