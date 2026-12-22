import { todayInTimezone } from "@teamspace/contracts";
import { ArrowRight, CheckCircle2, FileText } from "lucide-react";
import Link from "next/link";
import { LiveRefresh } from "@/components/live/live-refresh";
import { FirstRun } from "@/components/personal/first-run";
import { DueMenu, MyTaskRow } from "@/components/personal/task-row";
import { UnreadMentions } from "@/components/personal/unread-mentions";
import { ColorDot } from "@/components/projects/color";
import { DueBadge, PriorityBadge } from "@/components/tasks/bits";
import { cn } from "@/components/ui/cn";
import { UnavailableState } from "@/components/ui/unavailable-state";
import { listRecentDocuments } from "@/lib/data/docs";
import { listMyTasks, listProjectOptions } from "@/lib/data/projects";
import { getWorkspaceContext } from "@/lib/data/workspace-context";
import { greeting, groupTasks, nextTask } from "@/lib/personal/tasks";
import { formatTimestamp } from "@/lib/tasks/format";

export const metadata = { title: "Сегодня" };

// Страница не выводится, если пространство недоступно: отключаем проверку мгновенной навигации.
export const instant = false;

const CARD = "border-border bg-surface overflow-hidden rounded-[var(--radius-card)] border";

/** «Сегодня»: ближайшее действие, личный список, упоминания и недавние документы. */
export default async function TodayPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const context = await getWorkspaceContext(slug);
  if (!context) return <UnavailableState />;

  const { workspace, role } = context;
  const [all, projects, documents] = await Promise.all([
    listMyTasks(workspace.id, context.userId),
    listProjectOptions(workspace.id),
    listRecentDocuments(workspace.id),
  ]);
  // «Сегодня» считается по времени пространства, как и сроки задач.
  const today = todayInTimezone(workspace.timezone);
  const groups = groupTasks(all, today);
  const tasks = [...groups.overdue, ...groups.today];
  const review = all.filter((task) => task.status === "review").length;
  const next = nextTask(all);
  const canWrite = !workspace.archived && role !== "viewer";
  const date = new Intl.DateTimeFormat("ru-RU", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: workspace.timezone,
  }).format(new Date());
  const firstRun =
    projects.length === 0 && !workspace.archived && (role === "owner" || role === "admin");

  const counters = [
    ["Просрочено", groups.overdue.length, "overdue", "text-danger"],
    ["На проверке", review, "review", "text-warning"],
  ] as const;

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6">
      <LiveRefresh tables={["tasks", "projects"]} />
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-[28px] leading-9 font-semibold tracking-[-0.02em]">Сегодня</h1>
          <p className="text-muted text-sm">
            {greeting(context.userTimezone)}, {context.userName}. Сейчас {date}.
          </p>
        </div>
        <ul className="flex gap-3 max-sm:w-full">
          {counters.map(([label, count, show, tone]) => (
            <li key={show} className="max-sm:flex-1">
              <Link
                href={`/w/${slug}/my-tasks?show=${show}`}
                className="border-border bg-surface hover:border-muted flex min-h-11 items-center gap-2.5 rounded-[var(--radius-control)] border px-4 text-sm transition-colors duration-150"
              >
                <span className={cn("tabular text-lg font-semibold", count > 0 ? tone : "")}>
                  {count}
                </span>
                <span className="text-muted">{label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </header>

      {firstRun ? <FirstRun /> : null}

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          {next ? (
            <section
              aria-labelledby="next-title"
              className="border-primary/30 bg-primary-soft relative flex items-center gap-4 rounded-[var(--radius-card)] border p-5"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <h2 id="next-title" className="text-primary text-xs font-semibold">
                  Ближайшая задача
                </h2>
                <Link
                  href={`/w/${slug}/tasks/${next.id}`}
                  className="text-lg leading-7 font-semibold break-words after:absolute after:inset-0 after:rounded-[var(--radius-card)]"
                >
                  {next.title}
                </Link>
                <p className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="tabular flex items-center gap-1.5">
                    <ColorDot color={next.project.color} className="size-2" />
                    {next.project.key}-{next.number}
                  </span>
                  {next.priority === "urgent" || next.priority === "high" ? (
                    <PriorityBadge priority={next.priority} />
                  ) : null}
                  {next.due_date ? (
                    <DueBadge due={next.due_date} status={next.status} today={today} />
                  ) : null}
                </p>
              </div>
              {canWrite ? <DueMenu task={next} today={today} /> : null}
              <ArrowRight
                className="text-primary size-5 shrink-0 max-sm:hidden"
                aria-hidden="true"
              />
            </section>
          ) : null}

          <section aria-labelledby="my-tasks-title" className={CARD}>
            <div className="flex min-h-12 items-center justify-between gap-3 px-5">
              <h2 id="my-tasks-title" className="flex items-center gap-2 text-base font-semibold">
                Мои задачи на сегодня
                <span className="text-muted tabular text-sm font-medium">{tasks.length}</span>
              </h2>
              <Link
                href={`/w/${slug}/my-tasks`}
                className="text-primary flex shrink-0 items-center text-sm font-medium underline-offset-4 hover:underline pointer-coarse:min-h-11"
              >
                Все мои
              </Link>
            </div>
            {tasks.length === 0 ? (
              <div className="border-border flex flex-col items-center gap-2 border-t px-6 py-12 text-center">
                <CheckCircle2 className="text-success size-8" aria-hidden="true" />
                <p className="mt-2 text-sm font-medium">На сегодня задач нет</p>
                <p className="text-muted max-w-xs text-sm">
                  Здесь появятся назначенные вам задачи со сроком на сегодня и просроченные.
                </p>
              </div>
            ) : (
              <ul className="divide-border border-border divide-y border-t">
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
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <UnreadMentions />
          <section aria-labelledby="recent-title" className={CARD}>
            <div className="flex min-h-12 items-center justify-between gap-3 px-5">
              <h2 id="recent-title" className="text-base font-semibold">
                Недавние документы
              </h2>
              <Link
                href={`/w/${slug}/docs`}
                className="text-primary flex items-center text-sm font-medium underline-offset-4 hover:underline pointer-coarse:min-h-11"
              >
                Все
              </Link>
            </div>
            {documents.length === 0 ? (
              <p className="border-border text-muted border-t px-5 py-6 text-sm">
                Здесь появятся документы, которые вы открывали.
              </p>
            ) : (
              <ul className="border-border border-t py-1.5">
                {documents.map((document) => (
                  <li key={document.id}>
                    <Link
                      href={`/w/${slug}/docs/${document.id}`}
                      className="hover:bg-surface-muted/60 flex min-h-11 items-center gap-3 px-5 py-1.5"
                    >
                      <FileText className="text-muted size-4 shrink-0" aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">
                        {document.title}
                      </span>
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
