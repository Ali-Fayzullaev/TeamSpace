import { todayInTimezone } from "@teamspace/contracts";
import { CalendarDays, CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { DueBadge, StatusIcon } from "@/components/tasks/bits";
import { UnavailableState } from "@/components/ui/unavailable-state";
import { listMyDueTasks } from "@/lib/data/projects";
import { getWorkspaceContext } from "@/lib/data/workspace-context";

export const metadata = { title: "Сегодня" };

// Страница не выводится, если пространство недоступно: отключаем проверку мгновенной навигации.
export const instant = false;

/** Раздел «Сегодня»: мои незавершённые задачи со сроком сегодня и просроченные. */
export default async function TodayPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const context = await getWorkspaceContext(slug);
  if (!context) return <UnavailableState />;

  // «Сегодня» считается по времени пространства, как и сроки задач.
  const { timezone } = context.workspace;
  const today = todayInTimezone(timezone);
  const tasks = await listMyDueTasks(context.workspace.id, context.userId, today);
  const heading = new Intl.DateTimeFormat("ru-RU", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: timezone,
  }).format(new Date());

  return (
    <div className="mx-auto flex w-full max-w-[1040px] flex-col gap-6">
      <header className="flex flex-col gap-1">
        <p className="text-muted flex items-center gap-1.5 text-sm">
          <CalendarDays className="size-4" aria-hidden="true" />
          <span className="inline-block first-letter:uppercase">{heading}</span>
        </p>
        <h1 className="text-[28px] leading-9 font-semibold tracking-[-0.02em]">Сегодня</h1>
      </header>

      <section
        aria-labelledby="my-tasks-title"
        className="border-border bg-surface overflow-hidden rounded-[var(--radius-card)] border"
      >
        <div className="border-border flex items-center justify-between border-b px-5 py-3.5">
          <h2 id="my-tasks-title" className="text-base font-semibold">
            Мои задачи на сегодня
          </h2>
          <span className="text-muted tabular text-sm">{tasks.length}</span>
        </div>
        {tasks.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
            <span className="bg-success-soft text-success grid size-10 place-items-center rounded-full">
              <CheckCircle2 className="size-5" aria-hidden="true" />
            </span>
            <p className="mt-2 text-sm font-medium">На сегодня задач нет</p>
            <p className="text-muted max-w-xs text-sm">
              Здесь появятся назначенные вам задачи со сроком на сегодня и просроченные.
            </p>
          </div>
        ) : (
          <ul className="divide-border divide-y">
            {tasks.map((task) => (
              <li
                key={task.id}
                className="hover:bg-surface-muted/60 relative flex items-center gap-3 px-5 py-3 transition-colors duration-150"
              >
                <StatusIcon status={task.status} />
                <Link
                  href={`/w/${slug}/tasks/${task.id}`}
                  className="min-w-0 flex-1 text-sm leading-[22px] font-medium break-words after:absolute after:inset-0"
                >
                  <span className="text-muted tabular mr-2 text-xs font-normal">
                    {task.projectKey}-{task.number}
                  </span>
                  {task.title}
                </Link>
                {task.due_date ? (
                  <DueBadge due={task.due_date} status={task.status} today={today} />
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
