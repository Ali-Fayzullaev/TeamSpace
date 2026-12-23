import { todayInTimezone } from "@teamspace/contracts";
import { ChevronLeft, MessageSquare } from "lucide-react";
import Link from "next/link";
import { LinkedDocuments } from "@/components/docs/linked-items";
import { LiveRefresh } from "@/components/live/live-refresh";
import { ColorDot } from "@/components/projects/color";
import { TaskComments } from "@/components/tasks/task-comments";
import { TaskEditor } from "@/components/tasks/task-editor";
import { TaskFiles } from "@/components/tasks/task-files";
import { Badge } from "@/components/ui/badge";
import { UnavailableState } from "@/components/ui/unavailable-state";
import { decodeMentions, suggestTaskTitle } from "@/lib/chat/format";
import { getTaskSource, listTaskComments } from "@/lib/data/chat";
import { listTaskDocuments, listTaskFiles } from "@/lib/data/docs";
import { getTaskDetail, listLabels, listMembers } from "@/lib/data/projects";
import { getWorkspaceContext } from "@/lib/data/workspace-context";
import { describeTaskEvent, formatTimestamp } from "@/lib/tasks/format";

export const metadata = { title: "Задача" };

// Страница зависит от адреса и сессии: отключаем проверку мгновенной навигации.
export const instant = false;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function TaskPage({
  params,
}: {
  params: Promise<{ slug: string; id: string }>;
}) {
  const { slug, id } = await params;
  const context = await getWorkspaceContext(slug);
  const detail = context && UUID.test(id) ? await getTaskDetail(context.workspace.id, id) : null;
  if (!context || !detail) return <UnavailableState />;

  const { task, project, events, completed } = detail;
  const [members, labels, source, comments, documents, files] = await Promise.all([
    listMembers(context.workspace.id),
    listLabels(project.id),
    getTaskSource(task.id),
    listTaskComments(task.id),
    listTaskDocuments(task.id),
    listTaskFiles(task.id),
  ]);
  const names = new Map(members.map((member) => [member.user_id, member.display_name]));
  const nameOf = (userId: string | null) =>
    userId ? (names.get(userId) ?? "Бывший участник") : "Удалённый пользователь";
  const today = todayInTimezone(context.workspace.timezone);
  const archived = project.archived_at !== null || context.workspace.archived;
  const canWrite = !archived && context.role !== "viewer";

  return (
    <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-5">
      <LiveRefresh tables={["tasks"]} column="id" value={task.id} />
      <LiveRefresh tables={["task_comments"]} column="task_id" value={task.id} />
      <LiveRefresh tables={["projects"]} column="id" value={project.id} />
      <header className="flex flex-col gap-2">
        <Link
          href={`/w/${slug}/projects/${project.key}`}
          className="text-muted hover:text-text -ml-1 flex min-h-6 w-fit items-center gap-1.5 text-sm pointer-coarse:min-h-11"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          <ColorDot color={project.color} />
          {project.name}
        </Link>
        <h1 className="text-[28px] leading-9 font-semibold tracking-[-0.02em] break-words">
          <span className="text-muted tabular mr-2 font-medium">
            {project.key}-{task.number}
          </span>
          {task.title}
        </h1>
        <div className="flex flex-wrap gap-2 empty:hidden">
          {archived ? <Badge tone="warning">В архиве, только чтение</Badge> : null}
          {completed ? (
            <Badge tone="success">
              Завершил(а) {nameOf(completed.by)},{" "}
              {formatTimestamp(completed.at, context.userTimezone)}
            </Badge>
          ) : null}
        </div>
      </header>

      {source ? (
        <Link
          href={`/w/${slug}/chat/${source.channel_id}?message=${source.id}`}
          aria-label="Открыть исходное сообщение"
          className="border-border bg-surface hover:border-primary/50 flex items-center gap-3 rounded-[var(--radius-card)] border px-5 py-3"
        >
          <MessageSquare className="text-muted size-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="text-muted block truncate text-xs leading-[18px]">
              {source.direct ? "Из личной переписки" : `Из канала «${source.channelName}»`} ·{" "}
              {nameOf(source.author_id)}
            </span>
            {source.deleted_at ? (
              <span className="text-muted block text-sm italic">Сообщение удалено</span>
            ) : (
              <span className="block truncate text-sm">
                {suggestTaskTitle(decodeMentions(source.body, nameOf)) || "Вложение"}
              </span>
            )}
          </span>
        </Link>
      ) : null}

      <TaskEditor
        key={task.id}
        task={task}
        projectId={project.id}
        members={members}
        labels={labels}
        canWrite={canWrite}
      />

      <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-2">
        <LinkedDocuments
          taskId={task.id}
          workspaceId={context.workspace.id}
          slug={slug}
          documents={documents}
          canWrite={canWrite}
        />
        <TaskFiles taskId={task.id} files={files} canWrite={canWrite} />
      </div>

      <TaskComments
        taskId={task.id}
        comments={comments}
        members={members}
        userId={context.userId}
        timezone={context.userTimezone}
        canWrite={canWrite}
      />

      <section
        aria-labelledby="history-title"
        className="border-border bg-surface flex flex-col gap-4 rounded-[var(--radius-card)] border p-5"
      >
        <h2 id="history-title" className="text-base font-semibold">
          История
        </h2>
        <ol className="flex flex-col gap-3">
          {events.map((event) => (
            <li key={event.id} className="flex flex-col gap-0.5 text-sm">
              <span className="break-words">{describeTaskEvent(event, nameOf, today)}</span>
              <span className="text-muted text-xs leading-[18px]">
                {nameOf(event.actor_id)} · {formatTimestamp(event.created_at, context.userTimezone)}
              </span>
            </li>
          ))}
        </ol>
        {events.length === 200 ? (
          <p className="text-muted text-xs">Показаны последние 200 изменений.</p>
        ) : null}
      </section>
    </div>
  );
}
