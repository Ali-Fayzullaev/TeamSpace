import { todayInTimezone } from "@teamspace/contracts";
import { CheckCircle2, ChevronDown } from "lucide-react";
import Link from "next/link";
import { LiveRefresh } from "@/components/live/live-refresh";
import { MyTaskRow } from "@/components/personal/task-row";
import { CreateOwnTask } from "@/components/tasks/create-own-task";
import { buttonClass } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { EmptyState, PageHeader, SECTION_TITLE, TabBar, tabClass } from "@/components/ui/page";
import { UnavailableState } from "@/components/ui/unavailable-state";
import { listMyTasks, listProjectOptions } from "@/lib/data/projects";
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
  const [all, options] = await Promise.all([
    listMyTasks(context.workspace.id, context.userId),
    listProjectOptions(context.workspace.id),
  ]);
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
      <span className="text-muted tabular font-medium">{groups[group].length}</span>
    </>
  );
  const list = (group: TaskGroup) => (
    <ul className="divide-border border-border divide-y overflow-hidden rounded-[var(--radius-card)] border">
      {groups[group].map((task) => (
        <MyTaskRow key={task.id} task={task} slug={slug} today={today} canWrite={canWrite} />
      ))}
    </ul>
  );

  return (
    <div className="mx-auto flex w-full max-w-[1104px] flex-col gap-7">
      <LiveRefresh tables={["tasks", "projects"]} />
      <div className="flex flex-col gap-5">
        <PageHeader title="Мои задачи" />
        <TabBar label="Фильтр задач">
          {FILTERS.map(([key, label]) => (
            <Link
              key={key}
              href={`/w/${slug}/my-tasks${key === "all" ? "" : `?show=${key}`}`}
              aria-current={show === key ? "page" : undefined}
              className={tabClass(show === key)}
            >
              {label}
            </Link>
          ))}
        </TabBar>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={<CheckCircle2 />}
          title={
            show === "overdue"
              ? "Просроченных задач нет"
              : show === "review"
                ? "На проверке ничего нет"
                : "У вас пока нет задач"
          }
          action={
            show === "all" ? (
              <CreateOwnTask projects={options} />
            ) : (
              <Link href={`/w/${slug}/my-tasks`} className={buttonClass("secondary")}>
                Показать все задачи
              </Link>
            )
          }
        >
          {show === "all"
            ? "Здесь появятся задачи, где вы исполнитель, из всех проектов пространства."
            : null}
        </EmptyState>
      ) : (
        visible.map((group) =>
          group === "done" ? (
            <details key={group} className="group">
              <summary
                className={cn(
                  SECTION_TITLE,
                  "mb-3 w-fit cursor-pointer list-none rounded-lg pointer-coarse:min-h-11 [&::-webkit-details-marker]:hidden",
                )}
              >
                {heading(group)}
                <ChevronDown
                  className="text-muted size-4 transition-transform duration-150 group-open:rotate-180"
                  aria-hidden="true"
                />
              </summary>
              {list(group)}
              {groups.done.length === 50 ? (
                <p className="text-muted px-4 py-3 text-xs">
                  Показаны последние 50 завершённых задач.
                </p>
              ) : null}
            </details>
          ) : (
            <section key={group} aria-labelledby={`group-${group}`} className="flex flex-col gap-3">
              <h2
                id={`group-${group}`}
                className={cn(SECTION_TITLE, group === "overdue" && "text-danger")}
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
