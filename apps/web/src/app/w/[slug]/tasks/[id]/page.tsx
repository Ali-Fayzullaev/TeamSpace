import { todayInTimezone } from "@teamspace/contracts";
import { ChevronRight } from "@/components/ui/icons";
import Link from "next/link";
import { PersonAvatar } from "@/components/chat/person-avatar";
import { LinkedDocuments } from "@/components/docs/linked-items";
import { LiveRefresh } from "@/components/live/live-refresh";
import { ProjectTile } from "@/components/projects/color";
import { ShellTools } from "@/components/shell/shell-tools";
import { TaskComments } from "@/components/tasks/task-comments";
import { TaskEditor } from "@/components/tasks/task-editor";
import { TaskFiles } from "@/components/tasks/task-files";
import { Badge } from "@/components/ui/badge";
import { SECTION_TITLE } from "@/components/ui/page";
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
    <div className="mx-auto w-full max-w-[1104px]">
      <LiveRefresh tables={["tasks"]} column="id" value={task.id} />
      <LiveRefresh tables={["task_comments"]} column="task_id" value={task.id} />
      <LiveRefresh tables={["projects"]} column="id" value={project.id} />
      <h1 className="sr-only">
        {project.key}-{task.number} {task.title}
      </h1>
      <TaskEditor
        key={task.id}
        task={task}
        projectId={project.id}
        members={members}
        labels={labels}
        canWrite={canWrite}
        heading={
          <div className="flex flex-col gap-3">
            <div className="flex min-h-6 flex-wrap items-center gap-x-2 gap-y-1.5 text-[13px]">
              <Link
                href={`/w/${slug}/projects/${project.key}`}
                className="text-muted hover:text-text flex items-center gap-2 font-medium transition-colors duration-150 pointer-coarse:min-h-11"
              >
                <ProjectTile projectKey={project.key} color={project.color} />
                {project.name}
              </Link>
              <ChevronRight className="text-muted size-3.5" aria-hidden="true" />
              <span className="tabular font-medium">
                {project.key}-{task.number}
              </span>
              {archived ? <Badge tone="warning">В архиве, только чтение</Badge> : null}
              {completed ? (
                <Badge tone="success">
                  Завершил(а) {nameOf(completed.by)},{" "}
                  {formatTimestamp(completed.at, context.userTimezone)}
                </Badge>
              ) : null}
              <div className="ml-auto">
                <ShellTools compact />
              </div>
            </div>
            {source ? (
              <Link
                href={`/w/${slug}/chat/${source.channel_id}?message=${source.id}`}
                aria-label="Открыть исходное сообщение"
                className="group flex w-fit max-w-full items-start gap-2.5"
              >
                <PersonAvatar
                  name={nameOf(source.author_id)}
                  userId={source.author_id}
                  className="size-9 text-xs"
                />
                {/* Задача началась с этого сообщения: оно выглядит так же, как в чате. */}
                <span className="bg-field group-hover:bg-surface-muted min-w-0 rounded-[18px] rounded-tl-[5px] px-3.5 py-2 transition-colors duration-150">
                  <span className="block truncate text-[13px] leading-5">
                    <span className="font-semibold">{nameOf(source.author_id)}</span>{" "}
                    <span className="text-muted">
                      {source.direct ? "в личной переписке" : `в канале «${source.channelName}»`}
                    </span>
                  </span>
                  {source.deleted_at ? (
                    <span className="text-muted block text-sm italic">Сообщение удалено</span>
                  ) : (
                    <span className="line-clamp-2 text-[15px] leading-[22px]">
                      {suggestTaskTitle(decodeMentions(source.body, nameOf)) || "Вложение"}
                    </span>
                  )}
                </span>
              </Link>
            ) : null}
          </div>
        }
      >
        <div className="grid grid-cols-1 items-start gap-x-8 gap-y-9 md:grid-cols-2">
          <LinkedDocuments
            taskId={task.id}
            workspaceId={context.workspace.id}
            slug={slug}
            documents={documents}
            canWrite={canWrite}
          />
          <TaskFiles taskId={task.id} files={files} canWrite={canWrite && !context.guest} />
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
          className="border-border flex flex-col gap-3 border-t pt-7"
        >
          <h2 id="history-title" className={SECTION_TITLE}>
            История
          </h2>
          <ol className="before:bg-border relative flex flex-col gap-2.5 before:absolute before:inset-y-2 before:left-[3px] before:w-px">
            {events.map((event) => (
              <li
                key={event.id}
                className="before:bg-border-strong before:ring-surface relative flex flex-wrap gap-x-2 pl-5 text-[13px] leading-5 before:absolute before:top-1.5 before:left-0 before:size-[7px] before:rounded-full before:ring-3"
              >
                <span className="min-w-0 break-words">
                  {describeTaskEvent(event, nameOf, today)}
                </span>
                <span className="text-muted">
                  {nameOf(event.actor_id)} ·{" "}
                  {formatTimestamp(event.created_at, context.userTimezone)}
                </span>
              </li>
            ))}
          </ol>
          {events.length === 200 ? (
            <p className="text-muted text-xs">Показаны последние 200 изменений.</p>
          ) : null}
        </section>
      </TaskEditor>
    </div>
  );
}
