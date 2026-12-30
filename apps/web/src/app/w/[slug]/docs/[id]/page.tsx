import { ChevronRight } from "@/components/ui/icons";
import Link from "next/link";
import { Fragment } from "react";
import { DocumentView } from "@/components/docs/document-view";
import { ProjectTile } from "@/components/projects/color";
import { UnavailableState } from "@/components/ui/unavailable-state";
import { getDocument, listDocumentTasks, listDocuments } from "@/lib/data/docs";
import { listMembers, listProjects } from "@/lib/data/projects";
import { getWorkspaceContext } from "@/lib/data/workspace-context";
import { ancestorsOf } from "@/lib/docs/types";

export const metadata = { title: "Документ" };

// Страница зависит от адреса и сессии: отключаем проверку мгновенной навигации.
export const instant = false;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function DocumentPage({
  params,
}: {
  params: Promise<{ slug: string; id: string }>;
}) {
  const { slug, id } = await params;
  const context = await getWorkspaceContext(slug);
  const found = context && UUID.test(id) ? await getDocument(context.workspace.id, id) : null;
  if (!context || !found) return <UnavailableState />;

  const [nodes, projects, members, tasks] = await Promise.all([
    listDocuments(context.workspace.id),
    listProjects(context.workspace.id, false),
    listMembers(context.workspace.id),
    listDocumentTasks(found.id),
  ]);
  const { project, archived_at, ...document } = found;
  const ancestors = ancestorsOf(nodes, document.parent_id);
  const canManage =
    context.role !== "viewer" && !context.workspace.archived && !project?.archived_at;
  const crumb =
    "text-muted hover:text-text flex min-h-6 min-w-0 items-center gap-1.5 pointer-coarse:min-h-11";

  const path = (
    <nav
      aria-label="Путь к документу"
      className="flex min-w-0 flex-wrap items-center gap-1 text-[13px]"
    >
      <Link href={`/w/${slug}/docs`} className={crumb}>
        Документы
      </Link>
      {project ? (
        <>
          <ChevronRight className="text-muted size-3.5 shrink-0" aria-hidden="true" />
          <Link href={`/w/${slug}/projects/${project.key}`} className={crumb}>
            <ProjectTile projectKey={project.key} color={project.color} />
            <span className="truncate">{project.name}</span>
          </Link>
        </>
      ) : null}
      {ancestors.map((node) => (
        <Fragment key={node.id}>
          <ChevronRight className="text-muted size-3.5 shrink-0" aria-hidden="true" />
          <Link href={`/w/${slug}/docs/${node.id}`} className={crumb}>
            <span className="truncate">{node.title}</span>
          </Link>
        </Fragment>
      ))}
    </nav>
  );

  return (
    <div className="mx-auto w-full max-w-[1080px]">
      <DocumentView
        key={document.id}
        document={{ ...document, archived: archived_at !== null }}
        level={ancestors.length + 1}
        childPages={nodes
          .filter(
            (node) =>
              node.parent_id === document.id && Boolean(node.archived_at) === Boolean(archived_at),
          )
          .map(({ id: childId, title }) => ({ id: childId, title }))}
        tasks={tasks}
        nodes={nodes}
        projects={projects.map(({ id: projectId, key, name }) => ({ id: projectId, key, name }))}
        members={members}
        workspaceId={context.workspace.id}
        slug={slug}
        userId={context.userId}
        timezone={context.userTimezone}
        canManage={canManage}
        path={path}
      />
    </div>
  );
}
