import { todayInTimezone } from "@teamspace/contracts";
import { CheckCircle2, ChevronDown } from "lucide-react";
import Link from "next/link";
import { LiveRefresh } from "@/components/live/live-refresh";
import { MyTaskRow } from "@/components/personal/task-row";
import { cn } from "@/components/ui/cn";
import { UnavailableState } from "@/components/ui/unavailable-state";
import { listMyTasks } from "@/lib/data/projects";
import { getWorkspaceContext } from "@/lib/data/workspace-context";
import { TASK_GROUPS, TASK_GROUP_LABELS, groupTasks, type TaskGroup } from "@/lib/personal/tasks";

export const metadata = { title: "Мои задачи" };

// Страница зависит от адреса и сессии: отключаем проверку мгновенной навигации.
export const instant = false;

const FILTERS = [
  ["all", "Все"],
  ["overdue", "Просроченные"],
  ["review", "На проверке"],
] as const;

export default async function MyTasksPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ show?: string | string[] }>;
}) {
  const [{ slug }, search] = await Promise.all([params, searchParams]);
  const context = await getWorkspaceContext(slug);
  if (!context) return <UnavailableState />;

  const show = FILTERS.find(([key]) => key === search.show)?.[0] ?? "all";
  const today = todayInTimezone(context.workspace.timezone);
  const all = await listMyTasks(context.workspace.id, context.userId);
  const groups = groupTasks(
    show === "review" ? all.filter((task) => task.status === "review") : all,
    today,
  );
  const visible = TASK_GROUPS.filter(
    (group) => groups[group].length > 0 && (show !== "overdue" || group === "overdue"),
  );
  const canWrite = !context.workspace.archived && context.role !== "viewer";

  const heading = (group: TaskGroup) => (
    <>
      {TASK_GROUP_LABELS[group]}
      <span className="text-muted tabular text-sm font-medium">{groups[group].length}</span>
    </>
  );
  const list = (group: TaskGroup) => (
    <ul className="divide-border border-border divide-y border-t">
      {groups[group].map((task) => (
        <MyTaskRow key={task.id} task={task} slug={slug} today={today} canWrite={canWrite} />
      ))}
    </ul>
  );
  const card = "border-border bg-surface overflow-hidden rounded-[var(--radius-card)] border";

  return (
    <div className="mx-auto flex w-full max-w-[1040px] flex-col gap-6">
      <LiveRefresh tables={["tasks", "projects"]} />
      <header className="flex flex-col gap-4">
        <h1 className="text-[28px] leading-9 font-semibold tracking-[-0.02em]">Мои задачи</h1>
        <nav aria-label="Фильтр задач" className="flex gap-1 overflow-x-auto">
          {FILTERS.map(([key, label]) => (
            <Link
              key={key}
              href={`/w/${slug}/my-tasks${key === "all" ? "" : `?show=${key}`}`}
              aria-current={show === key ? "page" : undefined}
              className={cn(
                "flex h-10 shrink-0 items-center rounded-[var(--radius-control)] px-3 text-sm font-medium pointer-coarse:h-11",
                show === key ? "bg-primary-soft text-primary" : "text-muted hover:bg-surface-muted",
              )}
            >
              {label}
            </Link>
          ))}
        </nav>
      </header>

      {visible.length === 0 ? (
        <div className={cn(card, "flex flex-col items-center gap-2 px-6 py-14 text-center")}>
          <CheckCircle2 className="text-success size-8" aria-hidden="true" />
          <h2 className="mt-2 text-xl font-semibold">
            {show === "overdue"
              ? "Просроченных задач нет"
              : show === "review"
                ? "На проверке ничего нет"
                : "У вас пока нет задач"}
          </h2>
          {show === "all" ? (
            <p className="text-muted max-w-sm text-sm">
              Здесь появятся задачи, где вы исполнитель, из всех проектов пространства.
            </p>
          ) : null}
        </div>
      ) : (
        visible.map((group) =>
          group === "done" ? (
            <details key={group} className={cn(card, "group")}>
              <summary className="hover:bg-surface-muted/60 flex min-h-12 cursor-pointer list-none items-center gap-2 px-5 text-base font-semibold [&::-webkit-details-marker]:hidden">
                {heading(group)}
                <ChevronDown
                  className="text-muted ml-auto size-4 transition-transform duration-150 group-open:rotate-180"
                  aria-hidden="true"
                />
              </summary>
              {list(group)}
              {groups.done.length === 50 ? (
                <p className="border-border text-muted border-t px-5 py-3 text-xs">
                  Показаны последние 50 завершённых задач.
                </p>
              ) : null}
            </details>
          ) : (
            <section key={group} aria-labelledby={`group-${group}`} className={card}>
              <h2
                id={`group-${group}`}
                className={cn(
                  "flex min-h-12 items-center gap-2 px-5 text-base font-semibold",
                  group === "overdue" && "text-danger",
                )}
              >
                {heading(group)}
              </h2>
              {list(group)}
            </section>
          ),
        )
      )}
    </div>
  );
}
