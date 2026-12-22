import type { TaskStatus } from "@teamspace/contracts";

export type DocumentNode = {
  id: string;
  title: string;
  parent_id: string | null;
  project_id: string | null;
  archived_at: string | null;
  updated_at: string;
  updated_by: string | null;
};

export type LinkedTaskView = {
  id: string;
  number: number;
  title: string;
  status: TaskStatus;
  projectKey: string;
};

export type TreeItem = DocumentNode & { level: number; children: TreeItem[] };

/** Дерево страниц. Страница без видимого родителя поднимается наверх и не теряется. */
export function buildTree(nodes: readonly DocumentNode[]): TreeItem[] {
  const ids = new Set(nodes.map((node) => node.id));
  const byParent = new Map<string | null, DocumentNode[]>();
  for (const node of nodes) {
    const key = node.parent_id && ids.has(node.parent_id) ? node.parent_id : null;
    byParent.set(key, [...(byParent.get(key) ?? []), node]);
  }
  const branch = (parent: string | null, level: number): TreeItem[] =>
    (byParent.get(parent) ?? []).map((node) => ({
      ...node,
      level,
      children: branch(node.id, level + 1),
    }));
  return branch(null, 1);
}

export const flattenTree = (items: readonly TreeItem[]): TreeItem[] =>
  items.flatMap((item) => [item, ...flattenTree(item.children)]);

/** Высота ветки: сколько уровней она занимает вместе с потомками. */
export const branchHeight = (item: TreeItem): number =>
  1 + Math.max(0, ...item.children.map(branchHeight));

/** Проект, в который можно поместить страницу. */
export type ProjectOption = { id: string; key: string; name: string };

/** Путь от верхнего уровня до родителя включительно. */
export function ancestorsOf(nodes: readonly DocumentNode[], parentId: string | null) {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const path: DocumentNode[] = [];
  let next = parentId ? byId.get(parentId) : undefined;
  while (next && !path.includes(next)) {
    path.unshift(next);
    next = next.parent_id ? byId.get(next.parent_id) : undefined;
  }
  return path;
}
