"use client";

import {
  TASK_PRIORITIES,
  TASK_PRIORITY_LABELS,
  TASK_STATUSES,
  TASK_STATUS_LABELS,
} from "@teamspace/contracts";
import { SlidersHorizontal, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Select } from "@/components/ui/select";
import {
  EMPTY_FILTERS,
  hasActiveFilters,
  parseTaskFilters,
  taskFilterSearch,
  type TaskFilters,
} from "@/lib/tasks/filters";
import type { LabelOption, MemberOption } from "@/lib/tasks/types";

/** Фильтры живут только в адресе: ссылка и перезагрузка дают ту же выборку. */
export function FiltersBar({
  filters,
  view,
  members,
  labels,
}: {
  filters: TaskFilters;
  view: string | null;
  members: MemberOption[];
  labels: LabelOption[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [expanded, setExpanded] = useState(false);
  const active = hasActiveFilters(filters);

  function apply(next: TaskFilters) {
    const search = new URLSearchParams(taskFilterSearch(next));
    if (view) search.set("view", view);
    const query = search.toString();
    startTransition(() => {
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    });
  }

  function set(name: "status" | "priority" | "assignee" | "label" | "due", value: string) {
    // Разбор тот же, что на сервере: в адрес попадают только допустимые значения.
    const current = Object.fromEntries(new URLSearchParams(taskFilterSearch(filters)));
    apply(parseTaskFilters({ ...current, [name]: value }));
  }

  return (
    <section aria-label="Фильтры задач" aria-busy={pending} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="secondary"
          className="lg:hidden"
          aria-expanded={expanded}
          aria-controls="task-filters"
          onClick={() => setExpanded((value) => !value)}
        >
          <SlidersHorizontal className="size-4" aria-hidden="true" />
          Фильтры
        </Button>
        <Button
          variant={filters.mine ? "primary" : "secondary"}
          aria-pressed={filters.mine}
          onClick={() => apply({ ...filters, mine: !filters.mine, assignee: null })}
        >
          Только мои
        </Button>
        {active ? (
          <Button variant="ghost" onClick={() => apply(EMPTY_FILTERS)}>
            <X className="size-4" aria-hidden="true" />
            Сбросить
          </Button>
        ) : null}
      </div>
      <div
        id="task-filters"
        className={cn(
          "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid lg:grid-cols-6",
          expanded ? "" : "max-lg:hidden",
        )}
      >
        <Select
          label="Статус"
          value={filters.status ?? ""}
          onChange={(event) => set("status", event.target.value)}
        >
          <option value="">Любой</option>
          {TASK_STATUSES.map((status) => (
            <option key={status} value={status}>
              {TASK_STATUS_LABELS[status]}
            </option>
          ))}
        </Select>
        <Select
          label="Исполнитель"
          value={filters.mine ? "" : (filters.assignee ?? "")}
          disabled={filters.mine}
          onChange={(event) => set("assignee", event.target.value)}
        >
          <option value="">Любой</option>
          <option value="none">Без исполнителя</option>
          {members.map((member) => (
            <option key={member.user_id} value={member.user_id}>
              {member.display_name}
            </option>
          ))}
        </Select>
        <Select
          label="Приоритет"
          value={filters.priority ?? ""}
          onChange={(event) => set("priority", event.target.value)}
        >
          <option value="">Любой</option>
          {TASK_PRIORITIES.map((priority) => (
            <option key={priority} value={priority}>
              {TASK_PRIORITY_LABELS[priority]}
            </option>
          ))}
        </Select>
        <Select
          label="Метка"
          value={filters.label ?? ""}
          onChange={(event) => set("label", event.target.value)}
        >
          <option value="">Любая</option>
          {labels.map((label) => (
            <option key={label.id} value={label.id}>
              {label.name}
            </option>
          ))}
        </Select>
        <Select
          label="Срок"
          value={filters.due ?? ""}
          onChange={(event) => set("due", event.target.value)}
        >
          <option value="">Любой</option>
          <option value="overdue">Просрочено</option>
          <option value="today">Сегодня</option>
          <option value="week">Ближайшие 7 дней</option>
          <option value="none">Без срока</option>
        </Select>
        <Select
          label="Сортировка"
          value={filters.sort ? `${filters.sort}-${filters.dir}` : ""}
          onChange={(event) => {
            const [sort, dir] = event.target.value.split("-");
            apply({
              ...filters,
              sort: sort === "due" || sort === "updated" ? sort : null,
              dir: dir === "desc" ? "desc" : "asc",
            });
          }}
        >
          <option value="">По порядку</option>
          <option value="due-asc">Срок: сначала ближайшие</option>
          <option value="due-desc">Срок: сначала дальние</option>
          <option value="updated-desc">Сначала обновлённые</option>
          <option value="updated-asc">Сначала давние</option>
        </Select>
      </div>
    </section>
  );
}
