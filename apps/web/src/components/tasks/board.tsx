"use client";

import {
  TASK_PRIORITY_LABELS,
  TASK_STATUSES,
  TASK_STATUS_LABELS,
  describeAppError,
  normalizeDbError,
  type TaskStatus,
} from "@teamspace/contracts";
import { ListChecks, MoreHorizontal, Plus } from "@/components/ui/icons";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  startTransition,
  useEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
  type DragEvent,
  type KeyboardEvent,
} from "react";
import { useLive } from "@/components/live/live-provider";
import { LabelChip } from "@/components/projects/color";
import { cn } from "@/components/ui/cn";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import type { ProjectOption } from "@/lib/docs/types";
import { nullable } from "@/lib/supabase/nullable";
import { columnOf, moveLocally, stepTarget } from "@/lib/tasks/order";
import type { LabelOption, MemberOption, TaskRow } from "@/lib/tasks/types";
import { Avatar, DueBadge, PriorityIcon, StatusIcon } from "./bits";
import { CreateTaskDialog } from "./create-task-dialog";

/** Браузер снимает картинку для переноса с копии: карточка в руке приподнята и чуть наклонена. */
function liftCard(event: DragEvent<HTMLElement>) {
  const card = event.currentTarget;
  const box = card.getBoundingClientRect();
  const room = 28;
  const holder = document.createElement("div");
  holder.style.cssText = `position:fixed;top:-2000px;left:0;width:${box.width + room * 2}px;padding:${room}px;pointer-events:none`;
  const copy = card.cloneNode(true) as HTMLElement;
  // Второй ссылки с тем же id на странице быть не должно.
  copy.querySelectorAll("[id]").forEach((node) => node.removeAttribute("id"));
  // Карточка полупрозрачна, а в руке под ней ничего нет: заливаем её сплошным цветом.
  copy.style.cssText =
    "transform:rotate(-2deg);background:var(--ts-surface);box-shadow:var(--ts-shadow-drag)";
  holder.append(copy);
  document.body.append(holder);
  event.dataTransfer.setDragImage(
    holder,
    event.clientX - box.left + room,
    event.clientY - box.top + room,
  );
  setTimeout(() => holder.remove());
}

type Move = { task: TaskRow; status: TaskStatus; beforeId: string | null };
type DropTarget = { status: TaskStatus; beforeId: string | null };

export function TaskBoard({
  tasks,
  slug,
  project,
  members,
  labels,
  today,
  canWrite: allowed,
  orderVisible,
}: {
  tasks: TaskRow[];
  slug: string;
  project: ProjectOption;
  members: MemberOption[];
  labels: LabelOption[];
  today: string;
  canWrite: boolean;
  /** false, если включён фильтр или сортировка: настоящий порядок скрыт. */
  orderVisible: boolean;
}) {
  const projectKey = project.key;
  const router = useRouter();
  const { notify } = useToast();
  const offline = useLive().connection === "offline";
  // Без связи новые перемещения не начинаем: положение карточек могло измениться (раздел 9.2 ТЗ).
  const canWrite = allowed && !offline;
  const [saving, startMove] = useTransition();
  const [shown, showMove] = useOptimistic(tasks, (current, move: Move) =>
    moveLocally(current, move.task.id, move.status, move.beforeId),
  );
  const [draggedId, setDraggedId] = useState<string | null>(null);
  // Место для карточки того же роста, что она сама.
  const [slotHeight, setSlotHeight] = useState(0);
  const [drop, setDrop] = useState<DropTarget | null>(null);
  const [announcement, setAnnouncement] = useState("");
  // На телефоне доска показывает по одному статусу (раздел 4.2 ТЗ).
  const [phoneStatus, setPhoneStatus] = useState<TaskStatus>("todo");
  const focusAfterMove = useRef<string | null>(null);

  // Карточка переезжает в другой список и монтируется заново: возвращаем ей фокус. Свежие данные
  // могут прийти и после сохранения, тогда она монтируется ещё раз.
  useEffect(() => {
    if (!focusAfterMove.current) return;
    const lost = !document.activeElement || document.activeElement === document.body;
    if (saving || lost) document.getElementById(`task-${focusAfterMove.current}`)?.focus();
  }, [shown, saving]);

  // Человек перешёл к другому элементу или нажал мышью: больше фокус не возвращаем.
  useEffect(() => {
    if (saving) return;
    const release = (event: Event) => {
      const id = (event.target as Element | null)?.id;
      if (event.type === "pointerdown" || id !== `task-${focusAfterMove.current}`)
        focusAfterMove.current = null;
    };
    document.addEventListener("focusin", release);
    document.addEventListener("pointerdown", release);
    return () => {
      document.removeEventListener("focusin", release);
      document.removeEventListener("pointerdown", release);
    };
  }, [saving]);

  function column(status: TaskStatus) {
    return orderVisible ? columnOf(shown, status) : shown.filter((task) => task.status === status);
  }

  function move({ task, status, beforeId }: Move, keepFocus: boolean) {
    if (!canWrite || saving || beforeId === task.id) return;
    const name = `${projectKey}-${task.number}`;
    if (keepFocus) focusAfterMove.current = task.id;
    if (status !== task.status) setPhoneStatus((current) => (keepFocus ? status : current));

    startMove(async () => {
      showMove({ task, status, beforeId });
      const { error } = await createSupabaseBrowserClient().rpc("move_task", {
        p_task: task.id,
        p_status: status,
        p_before: nullable(beforeId),
        p_expected_revision: task.revision,
      });
      if (error) {
        const appError = normalizeDbError(error);
        const conflict = appError.code === "CONFLICT";
        // Снимок не меняли: после обновления карточка вернётся на место с сервера.
        notify({
          tone: "error",
          title: `${name} не перемещена`,
          description: conflict
            ? "Карточку уже изменили в другой вкладке. Показано её текущее положение, повторите перемещение."
            : describeAppError(appError),
          action:
            appError.code === "TEMPORARY_FAILURE"
              ? { label: "Повторить", onClick: () => move({ task, status, beforeId }, false) }
              : undefined,
        });
        setAnnouncement(`${name} не перемещена`);
      } else {
        setAnnouncement(`${name}: ${TASK_STATUS_LABELS[status]}`);
      }
      startTransition(() => router.refresh());
    });
  }

  function step(task: TaskRow, direction: "up" | "down") {
    const beforeId = stepTarget(column(task.status), task.id, direction);
    if (beforeId !== undefined) move({ task, status: task.status, beforeId }, true);
  }

  function onCardKeyDown(event: KeyboardEvent, task: TaskRow) {
    if (!canWrite || !event.altKey) return;
    const index = TASK_STATUSES.indexOf(task.status);
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const status = TASK_STATUSES[index + (event.key === "ArrowRight" ? 1 : -1)];
      if (status) move({ task, status, beforeId: null }, true);
    } else if ((event.key === "ArrowUp" || event.key === "ArrowDown") && orderVisible) {
      event.preventDefault();
      step(task, event.key === "ArrowUp" ? "up" : "down");
    }
  }

  function dropTargetAt(event: DragEvent<HTMLElement>, status: TaskStatus): DropTarget | null {
    const dragged = shown.find((task) => task.id === draggedId);
    // При скрытом порядке разрешён только перенос в другую колонку.
    if (!dragged || (!orderVisible && dragged.status === status)) return null;
    let beforeId: string | null = null;
    if (orderVisible) {
      const cards = [...event.currentTarget.querySelectorAll<HTMLElement>("[data-task]")];
      const next = cards.find((card) => {
        const box = card.getBoundingClientRect();
        return card.dataset.task !== draggedId && event.clientY < box.top + box.height / 2;
      });
      beforeId = next?.dataset.task ?? null;
    }
    return { status, beforeId };
  }

  /** Карточка уже лежит здесь: сброс ничего не изменит. */
  function samePlace(task: TaskRow, target: DropTarget) {
    const ordered = column(task.status);
    const next = ordered[ordered.findIndex((item) => item.id === task.id) + 1]?.id ?? null;
    return task.status === target.status && next === target.beforeId;
  }

  function onColumnDragOver(event: DragEvent<HTMLElement>, status: TaskStatus) {
    const target = dropTargetAt(event, status);
    if (target) event.preventDefault();
    if (drop?.status !== target?.status || drop?.beforeId !== target?.beforeId) setDrop(target);
  }

  function endDrag() {
    setDraggedId(null);
    setDrop(null);
  }

  function onDrop(event: DragEvent<HTMLElement>, status: TaskStatus) {
    event.preventDefault();
    const task = shown.find((item) => item.id === draggedId);
    // Место берём из самого события: при быстром броске состояние подсветки ещё не обновилось.
    const target = dropTargetAt(event, status);
    if (task && target && !samePlace(task, target)) move({ task, ...target }, false);
    endDrag();
  }

  const memberNames = new Map(members.map((member) => [member.user_id, member.display_name]));
  const labelById = new Map(labels.map((label) => [label.id, label]));

  return (
    <div
      className="flex min-h-0 flex-1 flex-col gap-3"
      aria-busy={saving}
      // Во время переноса браузер не шлёт движения указателя. Они пришли — карточку уже отпустили,
      // даже если её перенёс коллега и dragend не сработал.
      onPointerMove={draggedId ? endDrag : undefined}
    >
      <div className="flex items-center justify-between gap-4 has-[>:first-child.sr-only]:absolute">
        {allowed && offline ? (
          <p id="board-help" className="text-warning text-xs leading-[18px]">
            Нет связи: карточки временно нельзя перемещать. Доска обновится сама.
          </p>
        ) : canWrite ? (
          <p id="board-help" className="sr-only">
            {orderVisible
              ? "Перетащите карточку или нажмите на ней Alt и стрелку."
              : "Включён фильтр или сортировка: карточку можно перенести в другую колонку, порядок внутри колонки менять нельзя."}
          </p>
        ) : (
          <p className="text-muted text-xs leading-[18px]">Доступно только чтение.</p>
        )}
        <p aria-live="polite" className="sr-only">
          {saving ? "Сохраняем…" : announcement}
        </p>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-3 md:min-h-[320px]">
        <div
          role="group"
          aria-label="Статус на доске"
          className="glass grid grid-cols-4 gap-1 rounded-[22px] p-1 md:hidden"
        >
          {TASK_STATUSES.map((status) => (
            <button
              key={status}
              type="button"
              aria-pressed={phoneStatus === status}
              onClick={() => setPhoneStatus(status)}
              className={cn(
                "flex h-13 min-w-0 flex-col items-center justify-center rounded-[18px] text-xs leading-4 font-medium",
                phoneStatus === status ? "bg-raised shadow-raised" : "text-muted",
              )}
            >
              <span className="tabular flex items-center gap-1 text-[13px] font-semibold">
                <StatusIcon status={status} className="size-3.5!" />
                {column(status).length}
              </span>
              <span className="max-w-full truncate">{TASK_STATUS_LABELS[status]}</span>
            </button>
          ))}
        </div>

        {/* Прокрутка у каждой колонки своя, поэтому заголовок всегда на месте. Поля вокруг нужны теням. */}
        <div className="min-h-0 md:-mx-4 md:-mb-4 md:flex-1 md:overflow-x-auto md:overflow-y-hidden md:px-4 md:pb-4">
          <div className="flex md:h-full md:w-fit md:min-w-full md:gap-3.5">
            {TASK_STATUSES.map((status) => {
              const items = column(status);
              const dragged = shown.find((task) => task.id === draggedId);
              const isTarget = drop?.status === status && !(dragged && samePlace(dragged, drop));
              return (
                <section
                  key={status}
                  aria-label={TASK_STATUS_LABELS[status]}
                  data-status={status}
                  onDragOver={(event) => onColumnDragOver(event, status)}
                  onDrop={(event) => onDrop(event, status)}
                  className={cn(
                    "glass flex min-h-0 min-w-0 flex-1 flex-col rounded-[var(--radius-panel)] transition-[border-color] duration-150 md:min-w-[224px]",
                    phoneStatus === status ? "" : "max-md:hidden",
                    isTarget && "border-border-strong!",
                  )}
                >
                  <div className="flex h-14 shrink-0 items-center justify-between pr-2.5 pl-4 max-md:hidden">
                    <h2 className="flex items-center gap-2 text-[15px] font-semibold">
                      <StatusIcon status={status} />
                      {TASK_STATUS_LABELS[status]}
                      <span className="text-muted tabular text-[13px] font-normal">
                        {items.length}
                      </span>
                    </h2>
                    {allowed ? (
                      <CreateTaskDialog
                        slug={slug}
                        projects={[project]}
                        members={members}
                        status={status}
                      >
                        <button
                          type="button"
                          aria-label={`Новая задача: ${TASK_STATUS_LABELS[status]}`}
                          title="Новая задача"
                          className="bg-surface-muted hover:bg-card-hover grid size-8 place-items-center rounded-full transition-colors duration-150 pointer-coarse:size-11"
                        >
                          <Plus className="size-4" aria-hidden="true" />
                        </button>
                      </CreateTaskDialog>
                    ) : null}
                  </div>
                  <ul className="flex min-h-24 flex-1 [scrollbar-width:thin] flex-col gap-2 p-2.5 md:overflow-y-auto md:pt-0.5">
                    {items.map((task) => (
                      <li key={task.id} data-task={task.id}>
                        {isTarget && drop.beforeId === task.id ? (
                          <DropSlot height={slotHeight} />
                        ) : null}
                        <article
                          draggable={canWrite && !saving}
                          onDragStart={(event) => {
                            event.dataTransfer.effectAllowed = "move";
                            event.dataTransfer.setData(
                              "text/plain",
                              `${projectKey}-${task.number}`,
                            );
                            liftCard(event);
                            setSlotHeight(event.currentTarget.offsetHeight);
                            setDraggedId(task.id);
                          }}
                          onDragEnd={endDrag}
                          className={cn(
                            "bg-card hover:bg-card-hover group relative flex flex-col gap-2 rounded-[16px] p-3.5 transition-[background-color,translate] duration-150",
                            canWrite && "md:cursor-grab md:active:-translate-y-0.5",
                            // На месте карточки остаётся её след, пока она в руке.
                            draggedId === task.id && "opacity-35",
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-muted tabular flex items-center gap-1.5 text-xs leading-[18px]">
                              <span title={`Приоритет: ${TASK_PRIORITY_LABELS[task.priority]}`}>
                                <PriorityIcon priority={task.priority} />
                                <span className="sr-only">
                                  Приоритет: {TASK_PRIORITY_LABELS[task.priority]}
                                </span>
                              </span>
                              {projectKey}-{task.number}
                            </span>
                            {canWrite ? (
                              <Menu>
                                <MenuTrigger asChild>
                                  <button
                                    type="button"
                                    aria-label={`Переместить ${projectKey}-${task.number}`}
                                    className="text-muted hover:bg-surface-muted hover:text-text relative z-10 -my-1 -mr-1.5 grid size-7 place-items-center rounded-full group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100 pointer-coarse:-my-3 pointer-coarse:-mr-3 pointer-coarse:size-11 pointer-fine:opacity-0"
                                  >
                                    <MoreHorizontal className="size-4" aria-hidden="true" />
                                  </button>
                                </MenuTrigger>
                                <MenuContent label="Переместить" align="end">
                                  <MenuLabel>Переместить в</MenuLabel>
                                  {TASK_STATUSES.filter((target) => target !== task.status).map(
                                    (target) => (
                                      <MenuItem
                                        key={target}
                                        icon={<StatusIcon status={target} />}
                                        onSelect={() =>
                                          move({ task, status: target, beforeId: null }, true)
                                        }
                                      >
                                        {TASK_STATUS_LABELS[target]}
                                      </MenuItem>
                                    ),
                                  )}
                                  {orderVisible ? (
                                    <>
                                      <MenuItem
                                        shortcut="Alt ↑"
                                        disabled={items[0]?.id === task.id}
                                        onSelect={() => step(task, "up")}
                                      >
                                        Выше
                                      </MenuItem>
                                      <MenuItem
                                        shortcut="Alt ↓"
                                        disabled={items.at(-1)?.id === task.id}
                                        onSelect={() => step(task, "down")}
                                      >
                                        Ниже
                                      </MenuItem>
                                    </>
                                  ) : null}
                                </MenuContent>
                              </Menu>
                            ) : null}
                          </div>
                          <Link
                            id={`task-${task.id}`}
                            href={`/w/${slug}/tasks/${task.id}`}
                            draggable={false}
                            aria-describedby={allowed ? "board-help" : undefined}
                            onKeyDown={(event) => onCardKeyDown(event, task)}
                            className="line-clamp-3 text-sm leading-5 font-medium break-words after:absolute after:inset-0 after:rounded-[16px] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-[-2px] focus-visible:after:outline-[var(--ts-focus)]"
                          >
                            {task.title}
                          </Link>
                          {task.labelIds.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5 pt-0.5">
                              {task.labelIds.slice(0, 2).map((id) => {
                                const label = labelById.get(id);
                                return label ? (
                                  <LabelChip key={id} name={label.name} color={label.color} />
                                ) : null;
                              })}
                              {task.labelIds.length > 2 ? (
                                <span className="text-muted text-xs leading-6">
                                  +{task.labelIds.length - 2}
                                </span>
                              ) : null}
                            </div>
                          ) : null}
                          {task.due_date || task.checklist.total > 0 || task.assignee_id ? (
                            <div className="flex min-h-6 items-center gap-3">
                              {task.due_date ? (
                                <DueBadge due={task.due_date} status={task.status} today={today} />
                              ) : null}
                              {task.checklist.total > 0 ? (
                                <span className="text-muted tabular inline-flex items-center gap-1 text-xs">
                                  <ListChecks className="size-3.5" aria-hidden="true" />
                                  <span className="sr-only">Чек-лист: </span>
                                  {task.checklist.done}/{task.checklist.total}
                                </span>
                              ) : null}
                              {task.assignee_id ? (
                                <span className="ml-auto">
                                  <Avatar
                                    name={memberNames.get(task.assignee_id) ?? "Участник"}
                                    userId={task.assignee_id}
                                  />
                                </span>
                              ) : null}
                            </div>
                          ) : null}
                        </article>
                      </li>
                    ))}
                    {isTarget && drop.beforeId === null ? (
                      <li className="pointer-events-none">
                        <DropSlot height={slotHeight} last />
                      </li>
                    ) : null}
                    {/* Во время переноса строка остаётся в DOM: удаление элемента под курсором отменяет сброс. */}
                    {items.length === 0 ? (
                      <li
                        className={cn(
                          "text-muted px-2 py-6 text-center text-[13px] leading-[18px]",
                          isTarget && "sr-only",
                        )}
                      >
                        {orderVisible ? "Нет задач" : "Нет задач по фильтру"}
                      </li>
                    ) : null}
                  </ul>
                </section>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Сюда ляжет карточка. Указатель проходит насквозь: элемент под ним исчезать не должен. */
function DropSlot({ height, last = false }: { height: number; last?: boolean }) {
  return (
    <div
      aria-hidden="true"
      style={{ height }}
      className={cn(
        "border-border-strong bg-surface-muted pointer-events-none rounded-[16px] border-2 border-dashed",
        !last && "mb-2",
      )}
    />
  );
}
