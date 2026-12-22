import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  type TaskPriority,
  type TaskStatus,
} from "@teamspace/contracts";

export const DUE_FILTERS = ["overdue", "today", "week", "none"] as const;
export type DueFilter = (typeof DUE_FILTERS)[number];

export const SORT_FIELDS = ["due", "updated"] as const;
export type SortField = (typeof SORT_FIELDS)[number];

/**
 * Фильтры доски и списка. Значения хранятся в адресе, поэтому ссылка
 * воспроизводит ту же выборку (критерий A08).
 */
export type TaskFilters = {
  status: TaskStatus | null;
  priority: TaskPriority | null;
  /** UUID исполнителя, «none» — без исполнителя, null — любой. */
  assignee: string | "none" | null;
  /** Личный фильтр: только задачи текущего пользователя. */
  mine: boolean;
  label: string | null;
  due: DueFilter | null;
  sort: SortField | null;
  dir: "asc" | "desc";
};

export const EMPTY_FILTERS: TaskFilters = {
  status: null,
  priority: null,
  assignee: null,
  mine: false,
  label: null,
  due: null,
  sort: null,
  dir: "asc",
};

type RawParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw && raw.length > 0 ? raw : null;
}

function pick<T extends string>(value: string | null, allowed: readonly T[]): T | null {
  return value !== null && (allowed as readonly string[]).includes(value) ? (value as T) : null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseTaskFilters(params: RawParams): TaskFilters {
  const assignee = first(params.assignee);
  const label = first(params.label);
  return {
    status: pick(first(params.status), TASK_STATUSES),
    priority: pick(first(params.priority), TASK_PRIORITIES),
    assignee: assignee === "none" ? "none" : assignee && UUID.test(assignee) ? assignee : null,
    mine: first(params.mine) === "1",
    label: label && UUID.test(label) ? label : null,
    due: pick(first(params.due), DUE_FILTERS),
    sort: pick(first(params.sort), SORT_FIELDS),
    dir: first(params.dir) === "desc" ? "desc" : "asc",
  };
}

/** Строка запроса без пустых значений. Вид (доска или список) передаётся отдельно. */
export function taskFilterSearch(filters: TaskFilters): string {
  const search = new URLSearchParams();
  if (filters.status) search.set("status", filters.status);
  if (filters.priority) search.set("priority", filters.priority);
  if (filters.assignee) search.set("assignee", filters.assignee);
  if (filters.mine) search.set("mine", "1");
  if (filters.label) search.set("label", filters.label);
  if (filters.due) search.set("due", filters.due);
  if (filters.sort) {
    search.set("sort", filters.sort);
    if (filters.dir === "desc") search.set("dir", "desc");
  }
  return search.toString();
}

/** Есть ли фильтр или сортировка. Пока они включены, порядок внутри колонки скрыт — перетаскивание внутри отключено. */
export function hasActiveFilters(filters: TaskFilters): boolean {
  return Boolean(
    filters.status ||
    filters.priority ||
    filters.assignee ||
    filters.mine ||
    filters.label ||
    filters.due ||
    filters.sort,
  );
}
