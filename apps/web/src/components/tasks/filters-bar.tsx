"use client";

import {
  TASK_PRIORITIES,
  TASK_PRIORITY_LABELS,
  TASK_STATUSES,
  TASK_STATUS_LABELS,
} from "@teamspace/contracts";
import { ListFilter, UserRound, X } from "@/components/ui/icons";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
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

const DUE_LABELS = {
  overdue: "Просрочено",
  today: "Сегодня",
  week: "Ближайшие 7 дней",
  none: "Без срока",
} as const;

const SORT_LABELS: Record<string, string> = {
  "due-asc": "Срок: сначала ближайшие",
  "due-desc": "Срок: сначала дальние",
  "updated-desc": "Сначала обновлённые",
  "updated-asc": "Сначала давние",
};

const TOOL = "h-10! px-4! text-[13px]! max-sm:min-w-11 max-sm:px-3! pointer-coarse:h-11!";

/**
 * Панель над доской и списком. Условия спрятаны в одно окно, а выбранные видны строкой ниже.
 * Фильтры живут только в адресе: ссылка и перезагрузка дают ту же выборку.
 */
export function FiltersBar({
  filters,
  view,
  members,
  labels,
  action,
  children,
}: {
  filters: TaskFilters;
  view: string | null;
  members: MemberOption[];
  labels: LabelOption[];
  /** Главное действие, на телефоне слева от кнопок фильтра. */
  action?: ReactNode;
  /** Вкладки вида: стоят в той же строке слева. */
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const active = hasActiveFilters(filters);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open]);

  function apply(next: TaskFilters) {
    const search = new URLSearchParams(taskFilterSearch(next));
    if (view) search.set("view", view);
    const query = search.toString();
    startTransition(() => {
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    });
  }

  type Name = "status" | "priority" | "assignee" | "label" | "due";
  function set(name: Name, value: string) {
    // Разбор тот же, что на сервере: в адрес попадают только допустимые значения.
    const current = Object.fromEntries(new URLSearchParams(taskFilterSearch(filters)));
    apply(parseTaskFilters({ ...current, [name]: value }));
  }

  const sort = filters.sort ? `${filters.sort}-${filters.dir}` : "";
  const conditions = (
    [
      ["status", "Статус", filters.status && TASK_STATUS_LABELS[filters.status]],
      [
        "assignee",
        "Исполнитель",
        !filters.mine && filters.assignee
          ? filters.assignee === "none"
            ? "нет"
            : (members.find((member) => member.user_id === filters.assignee)?.display_name ??
              "участник")
          : null,
      ],
      ["priority", "Приоритет", filters.priority && TASK_PRIORITY_LABELS[filters.priority]],
      [
        "label",
        "Метка",
        filters.label && (labels.find((label) => label.id === filters.label)?.name ?? "метка"),
      ],
      ["due", "Срок", filters.due && DUE_LABELS[filters.due]],
    ] as [Name, string, string | null][]
  ).filter(([, , value]) => value);

  return (
    <section aria-label="Фильтры задач" aria-busy={pending} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        {children}
        <div className="flex items-center gap-2 max-sm:w-full">
          {action}
          <Button
            variant="secondary"
            title="Только мои"
            aria-pressed={filters.mine}
            onClick={() => apply({ ...filters, mine: !filters.mine, assignee: null })}
            className={cn(TOOL, filters.mine && "border-primary! bg-primary-soft! text-primary!")}
          >
            <UserRound className="size-4" aria-hidden="true" />
            <span className="max-sm:sr-only">Только мои</span>
          </Button>
          <div
            ref={box}
            className="md:relative"
            onKeyDown={(event) => {
              if (event.key !== "Escape" || !open) return;
              setOpen(false);
              trigger.current?.focus();
            }}
          >
            <Button
              ref={trigger}
              variant="secondary"
              title="Фильтры"
              aria-expanded={open}
              aria-controls="task-filters"
              onClick={() => setOpen((value) => !value)}
              className={cn(TOOL, conditions.length > 0 && "border-primary! text-primary!")}
            >
              <ListFilter className="size-4" aria-hidden="true" />
              <span className="max-sm:sr-only">Фильтры</span>
              {conditions.length > 0 ? (
                <span className="bg-primary text-on-primary tabular -mr-0.5 min-w-[18px] rounded-full text-center text-[11px] leading-[18px] font-semibold">
                  {conditions.length}
                </span>
              ) : null}
            </Button>
            {open ? (
              <div
                id="task-filters"
                role="group"
                aria-label="Условия"
                className="frost border-glass-line shadow-menu animate-fade-in absolute inset-x-4 z-30 mt-2 flex flex-col gap-4 rounded-[var(--radius-card)] border p-4 md:inset-x-auto md:right-0 md:w-[440px]"
              >
                <div className="grid grid-cols-2 gap-3">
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
                    {Object.entries(DUE_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                  <Select
                    label="Сортировка"
                    value={sort}
                    onChange={(event) => {
                      const [by, dir] = event.target.value.split("-");
                      apply({
                        ...filters,
                        sort: by === "due" || by === "updated" ? by : null,
                        dir: dir === "desc" ? "desc" : "asc",
                      });
                    }}
                  >
                    <option value="">По порядку</option>
                    {Object.entries(SORT_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {active ? (
        <div className="flex flex-wrap items-center gap-2">
          {conditions.map(([name, label, value]) => (
            <Chip
              key={name}
              remove={`Убрать условие: ${label}`}
              onRemove={() => set(name, "")}
              text={
                <>
                  <span className="text-muted">{label}:</span> {value}
                </>
              }
            />
          ))}
          {sort ? (
            <Chip
              remove="Вернуть обычный порядок"
              onRemove={() => apply({ ...filters, sort: null, dir: "asc" })}
              text={SORT_LABELS[sort]}
            />
          ) : null}
          <button
            type="button"
            onClick={() => apply(EMPTY_FILTERS)}
            className="text-primary h-8 rounded-full px-2.5 text-[13px] font-medium hover:underline pointer-coarse:h-11"
          >
            Сбросить
          </button>
        </div>
      ) : null}
    </section>
  );
}

function Chip({
  text,
  remove,
  onRemove,
}: {
  text: ReactNode;
  remove: string;
  onRemove: () => void;
}) {
  return (
    <span className="bg-card border-border inline-flex h-8 max-w-full items-center gap-1 rounded-full border pl-3 text-[13px] pointer-coarse:h-11">
      <span className="truncate">{text}</span>
      <button
        type="button"
        aria-label={remove}
        title={remove}
        onClick={onRemove}
        className="text-muted hover:text-text grid size-8 shrink-0 place-items-center rounded-full pointer-coarse:size-11"
      >
        <X className="size-3.5" aria-hidden="true" />
      </button>
    </span>
  );
}
