"use client";

import {
  PROJECT_COLORS,
  PROJECT_COLOR_LABELS,
  TASK_LIMITS,
  TASK_PRIORITIES,
  TASK_PRIORITY_LABELS,
  TASK_STATUSES,
  TASK_STATUS_LABELS,
  normalizeDbError,
  taskTitleSchema,
  type Json,
  type TaskPriority,
  type TaskStatus,
} from "@teamspace/contracts";
import { CalendarDays, Plus, Trash2, UserRound, X } from "@/components/ui/icons";
import { useRouter } from "next/navigation";
import {
  startTransition,
  useEffect,
  useId,
  useLayoutEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
  type FormEvent,
  type ReactNode,
  type TextareaHTMLAttributes,
} from "react";
import { PersonAvatar } from "@/components/chat/person-avatar";
import { useLive } from "@/components/live/live-provider";
import { ColorDot } from "@/components/projects/color";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Input } from "@/components/ui/input";
import { SECTION_TITLE } from "@/components/ui/page";
import { PROPERTY_ROW, Select } from "@/components/ui/select";
import { failure, useToast } from "@/components/ui/toast";
import { useHydrated } from "@/components/ui/use-hydrated";
import { useUnsavedWarning } from "@/components/ui/use-unsaved-warning";
import { readDraft, writeDraft } from "@/lib/chat/drafts";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { nullable } from "@/lib/supabase/nullable";
import type { LabelOption, MemberOption, TaskDetailView } from "@/lib/tasks/types";
import { PriorityIcon, StatusIcon } from "./status-icon";
import { STATUS_MARK } from "./status-mark";

type Supabase = ReturnType<typeof createSupabaseBrowserClient>;
type DbError = Parameters<typeof normalizeDbError>[0];
/** Возвращает ошибку и новую ревизию, если команда её изменила. */
type Command = (
  supabase: Supabase,
  revision: number,
) => Promise<{ error: DbError; revision?: number | null }>;

export function TaskEditor({
  task,
  projectId,
  members,
  labels,
  canWrite,
  heading,
  children,
}: {
  task: TaskDetailView;
  projectId: string;
  members: MemberOption[];
  labels: LabelOption[];
  canWrite: boolean;
  /** Путь и отметки над названием. */
  heading: ReactNode;
  /** Документы, файлы, обсуждение и история под чек-листом. */
  children: ReactNode;
}) {
  const router = useRouter();
  const { notify } = useToast();
  const hydrated = useHydrated();
  const { connection, userId } = useLive();
  const offline = connection === "offline";
  // До загрузки скриптов выбор в списке потерялся бы без следа.
  const canChange = canWrite && !offline && hydrated;
  const [saving, startSave] = useTransition();
  const [shown, show] = useOptimistic(task, (current, patch: Partial<TaskDetailView>) => ({
    ...current,
    ...patch,
  }));

  // Команды идут по очереди, каждая с последней известной ревизией.
  const revision = useRef(task.revision);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => {
    revision.current = Math.max(revision.current, task.revision);
  }, [task.revision]);

  function run(patch: Partial<TaskDetailView>, command: Command): Promise<boolean> {
    return new Promise((resolve) => {
      startSave(async () => {
        show(patch);
        const result = queue.current.then(() =>
          command(createSupabaseBrowserClient(), revision.current),
        );
        queue.current = result.catch(() => undefined);
        const { error, revision: next } = await result;
        if (next) revision.current = next;
        if (error) {
          notify(failure("Изменение не сохранено", error, () => void run(patch, command)));
        }
        startTransition(() => router.refresh());
        resolve(!error);
      });
    });
  }

  function update(patch: Partial<TaskDetailView>, fields: Record<string, Json>) {
    return run(patch, async (supabase, expected) => {
      const { data, error } = await supabase.rpc("update_task", {
        p_task: task.id,
        p_expected_revision: expected,
        p_patch: fields,
      });
      return { error, revision: data };
    });
  }

  return (
    <div className="grid gap-x-12 gap-y-6 lg:grid-cols-[minmax(0,1fr)_312px]">
      <div className="flex min-w-0 flex-col gap-4">
        {heading}
        <TaskText
          key={hydrated ? "ready" : "server"}
          task={task}
          draftKey={hydrated ? `${userId}:task:${task.id}` : null}
          canWrite={canWrite}
          saving={saving}
          onSave={(text) => update(text, text)}
        />
      </div>

      <aside
        aria-label="Свойства задачи"
        data-hydrating={hydrated ? undefined : ""}
        className="bg-field flex h-fit flex-col gap-1 rounded-[18px] p-3 pl-4 lg:sticky lg:top-8 lg:col-start-2 lg:row-span-2 lg:row-start-1"
      >
        <Select
          inline
          leading={
            // Галочка внутри круга того же цвета, что и сама отметка.
            <StatusIcon status={shown.status} className="text-current! [--status-tick:#18804f]" />
          }
          mark={STATUS_MARK[shown.status]}
          label="Статус"
          value={shown.status}
          disabled={!canChange}
          onChange={(event) => {
            const status = event.target.value as TaskStatus;
            void run({ status }, async (supabase, expected) => {
              const { data, error } = await supabase.rpc("move_task", {
                p_task: task.id,
                p_status: status,
                p_before: nullable<string>(null),
                p_expected_revision: expected,
              });
              return { error, revision: data?.[0]?.new_revision };
            });
          }}
        >
          {TASK_STATUSES.map((status) => (
            <option key={status} value={status}>
              {TASK_STATUS_LABELS[status]}
            </option>
          ))}
        </Select>
        <Select
          inline
          leading={
            shown.assignee_id ? (
              <PersonAvatar
                name={
                  members.find((member) => member.user_id === shown.assignee_id)?.display_name ??
                  "Участник"
                }
                userId={shown.assignee_id}
                className="-ml-0.5 size-5 text-[9px]"
              />
            ) : (
              <UserRound className="text-muted size-4" aria-hidden="true" />
            )
          }
          label="Исполнитель"
          value={shown.assignee_id ?? ""}
          disabled={!canChange}
          onChange={(event) => {
            const assignee_id = event.target.value || null;
            void update({ assignee_id }, { assignee_id });
          }}
        >
          <option value="">Без исполнителя</option>
          {members
            .filter((member) => member.role !== "viewer" || member.user_id === shown.assignee_id)
            .map((member) => (
              <option key={member.user_id} value={member.user_id}>
                {member.display_name}
              </option>
            ))}
        </Select>
        <Select
          inline
          leading={<PriorityIcon priority={shown.priority} />}
          label="Приоритет"
          value={shown.priority}
          disabled={!canChange}
          onChange={(event) => {
            const priority = event.target.value as TaskPriority;
            void update({ priority }, { priority });
          }}
        >
          {TASK_PRIORITIES.map((priority) => (
            <option key={priority} value={priority}>
              {TASK_PRIORITY_LABELS[priority]}
            </option>
          ))}
        </Select>
        <DueField
          key={shown.due_date ?? "none"}
          value={shown.due_date}
          canWrite={canChange}
          onSave={(due_date) => void update({ due_date }, { due_date })}
        />
        <Labels task={shown} projectId={projectId} labels={labels} canWrite={canChange} run={run} />
        <p
          aria-live="polite"
          className="text-muted border-border mt-2 min-h-[18px] border-t pt-2.5 text-xs leading-[18px]"
        >
          {!canWrite
            ? "Доступно только чтение"
            : offline
              ? "Нет связи: свойства пока нельзя изменить"
              : saving
                ? "Сохраняем…"
                : "Изменения сохранены"}
        </p>
      </aside>

      <div className="flex min-w-0 flex-col gap-9 lg:col-start-1">
        <Checklist task={shown} canWrite={canWrite} offline={offline || !hydrated} run={run} />
        {children}
      </div>
    </div>
  );
}

type Run = (patch: Partial<TaskDetailView>, command: Command) => Promise<boolean>;

/** Дата сохраняется при уходе с поля: ввод с клавиатуры проходит через промежуточные годы. */
function DueField({
  value,
  canWrite,
  onSave,
}: {
  value: string | null;
  canWrite: boolean;
  onSave: (value: string | null) => void;
}) {
  const [draft, setDraft] = useState(value ?? "");
  const commit = (next: string) => {
    if (next !== (value ?? "")) onSave(next || null);
  };
  return (
    <div className={PROPERTY_ROW}>
      <label htmlFor="task-due" className="text-muted text-[13px]">
        Срок
      </label>
      <div className="flex min-w-0 items-center">
        <div className="field-focus hover:has-enabled:bg-surface-muted relative flex h-9 min-w-0 flex-1 items-center gap-2.5 rounded-lg border border-transparent px-2 transition-colors duration-150 pointer-coarse:h-11">
          {/* Значок один: кнопка календаря браузера прозрачна и лежит поверх нашего.
              В Firefox её не изменить, поэтому там остаётся она, а наш скрыт. */}
          <CalendarDays
            className="text-muted size-4 shrink-0 supports-[-moz-appearance:none]:hidden"
            aria-hidden="true"
          />
          <input
            id="task-due"
            type="date"
            value={draft}
            max="9999-12-31"
            disabled={!canWrite}
            className={cn(
              "min-w-0 flex-1 bg-transparent text-sm outline-none disabled:opacity-60",
              "[&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-y-0 [&::-webkit-calendar-picker-indicator]:left-0 [&::-webkit-calendar-picker-indicator]:m-0 [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:w-9 [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:p-0 [&::-webkit-calendar-picker-indicator]:opacity-0",
              !draft && "text-muted",
            )}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={(event) => {
              // Частично введённая дата даёт пустое значение: не считаем это очисткой срока.
              if (event.target.validity.badInput) return setDraft(value ?? "");
              commit(draft);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") commit(draft);
            }}
          />
        </div>
        {canWrite && value ? (
          <button
            type="button"
            aria-label="Убрать срок"
            title="Убрать срок"
            onClick={() => onSave(null)}
            className="text-muted hover:bg-surface-muted hover:text-text grid size-8 shrink-0 place-items-center rounded-lg pointer-coarse:size-11"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </div>
  );
}

type TextFields = { title: string; description: string };
const sameText = (a: TextFields, b: TextFields) =>
  a.title === b.title && a.description === b.description;

type StoredText = { draft: TextFields; base: TextFields };

function readStoredText(key: string | null): StoredText | null {
  try {
    return key ? (JSON.parse(readDraft(key) || "null") as StoredText | null) : null;
  } catch {
    return null;
  }
}

/** Название и описание. Несохранённый текст переживает перезагрузку вкладки, обрыв связи и конфликт версий. */
function TaskText({
  task,
  draftKey,
  canWrite,
  saving,
  onSave,
}: {
  task: TextFields;
  /** null на сервере и до гидратации: хранилище вкладки ещё недоступно. */
  draftKey: string | null;
  canWrite: boolean;
  saving: boolean;
  onSave: (text: TextFields) => Promise<boolean>;
}) {
  const server: TextFields = { title: task.title, description: task.description };
  const [stored] = useState(() => (canWrite ? readStoredText(draftKey) : null));
  const [draft, setDraft] = useState(stored?.draft ?? server);
  const [seen, setSeen] = useState(stored?.base ?? server);
  const [conflict, setConflict] = useState(false);
  const [error, setError] = useState<string>();
  const dirty = !sameText(draft, server);

  // Пришла новая версия с сервера: чистое поле обновляем, правку не трогаем и показываем конфликт.
  if (!sameText(server, seen)) {
    setSeen(server);
    if (sameText(draft, seen)) setDraft(server);
    else setConflict(!sameText(draft, server));
  }

  useUnsavedWarning(dirty);
  const unsaved = dirty ? JSON.stringify({ draft, base: seen } satisfies StoredText) : "";
  useEffect(() => {
    if (draftKey && canWrite) writeDraft(draftKey, unsaved);
  }, [canWrite, draftKey, unsaved]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const title = taskTitleSchema.safeParse(draft.title);
    setError(title.success ? undefined : title.error.issues[0]?.message);
    if (!title.success) return;
    const next = { ...draft, title: title.data };
    setDraft(next);
    if (await onSave(next)) setConflict(false);
  }

  return (
    <form onSubmit={(event) => void onSubmit(event)} noValidate className="flex flex-col gap-3">
      {conflict ? (
        <div role="alert" className="bg-warning-soft flex flex-col gap-3 rounded-xl p-4 text-sm">
          <p className="text-warning font-medium">Текст изменили в другой вкладке</p>
          <p>
            Ваша правка осталась в полях. Сейчас сохранено: «{server.title}»
            {server.description ? ", описание:" : ", описания нет."}
          </p>
          {server.description ? (
            <p className="bg-surface max-h-40 overflow-y-auto rounded-lg p-3 break-words whitespace-pre-wrap">
              {server.description}
            </p>
          ) : null}
          <div>
            <Button
              variant="secondary"
              onClick={() => {
                setDraft(server);
                setConflict(false);
              }}
            >
              Взять сохранённую версию
            </Button>
          </div>
        </div>
      ) : null}
      <PlainField
        label="Название"
        value={draft.title}
        maxLength={TASK_LIMITS.titleMax}
        readOnly={!canWrite || !draftKey}
        error={error}
        singleLine
        className="text-[28px] leading-9 font-semibold tracking-[-0.02em]"
        onChange={(event) => setDraft({ ...draft, title: event.target.value })}
      />
      <PlainField
        label="Описание"
        rows={canWrite ? 3 : 1}
        className="text-[15px] leading-6"
        value={draft.description}
        maxLength={TASK_LIMITS.descriptionMax}
        readOnly={!canWrite || !draftKey}
        placeholder={canWrite ? "Что нужно сделать и как понять, что готово" : "Описания нет"}
        onChange={(event) => setDraft({ ...draft, description: event.target.value })}
      />
      {canWrite && (dirty || conflict) ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={!dirty} loading={dirty && saving}>
            {conflict ? "Сохранить мою версию" : "Сохранить текст"}
          </Button>
          {dirty && !saving ? (
            <>
              <Button variant="ghost" onClick={() => setDraft(server)}>
                Отменить
              </Button>
              <span className="text-warning text-xs">Есть несохранённый текст</span>
            </>
          ) : null}
        </div>
      ) : null}
    </form>
  );
}

/** Поле без рамки: текст выглядит как на странице, а при наведении видно, что его можно править. */
function PlainField({
  label,
  error,
  singleLine = false,
  className,
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label: string;
  error?: string;
  /** Enter сохраняет, переносов строк нет. */
  singleLine?: boolean;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const { value, readOnly } = rest;
  // Высота следует за текстом, в том числе когда меняется ширина окна.
  useLayoutEffect(() => {
    const element = field.current;
    if (!element) return;
    const fit = () => {
      element.style.height = "auto";
      element.style.height = `${element.scrollHeight}px`;
    };
    fit();
    let width = element.offsetWidth;
    const observer = new ResizeObserver(() => {
      if (element.offsetWidth === width) return;
      width = element.offsetWidth;
      fit();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [value]);
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <textarea
        ref={field}
        id={id}
        rows={1}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        onKeyDown={(event) => {
          if (!singleLine || event.key !== "Enter" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          event.currentTarget.form?.requestSubmit();
        }}
        className={cn(
          "text-text placeholder:text-muted -mx-2 block w-[calc(100%+1rem)] resize-none overflow-hidden rounded-lg bg-transparent px-2 py-1 transition-colors duration-150",
          !readOnly && "hover:bg-surface-muted/60 focus:bg-transparent",
          className,
        )}
        {...rest}
      />
      {error ? (
        <p id={`${id}-error`} className="text-danger text-xs leading-[18px]">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function Checklist({
  task,
  canWrite,
  offline,
  run,
}: {
  task: TaskDetailView;
  canWrite: boolean;
  offline: boolean;
  run: Run;
}) {
  const [title, setTitle] = useState("");
  const items = task.checklist;
  const full = items.length >= TASK_LIMITS.checklistMax;
  const done = items.filter((item) => item.done).length;

  async function onAdd(event: FormEvent) {
    event.preventDefault();
    const value = title.trim();
    if (!value) return;
    setTitle("");
    const saved = await run(
      { checklist: [...items, { id: `new-${items.length}`, title: value, done: false }] },
      async (supabase) => supabase.rpc("add_checklist_item", { p_task: task.id, p_title: value }),
    );
    if (!saved) setTitle((current) => current || value);
  }

  return (
    <section aria-labelledby="checklist-title" className="flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <h2 id="checklist-title" className={SECTION_TITLE}>
          Чек-лист
          {items.length > 0 ? (
            <span className="text-muted tabular font-medium">
              {done}/{items.length}
            </span>
          ) : null}
        </h2>
        {items.length > 0 ? (
          <span
            aria-hidden="true"
            className="bg-surface-muted h-1.5 w-28 overflow-hidden rounded-full"
          >
            <span
              className="bg-done block h-full rounded-full transition-[width] duration-200"
              style={{ width: `${(done / items.length) * 100}%` }}
            />
          </span>
        ) : null}
      </div>
      {items.length > 0 ? (
        <ul className="flex flex-col">
          {items.map((item) => (
            <li
              key={item.id}
              className="group hover:bg-surface-muted/60 -mx-2 flex items-center gap-2 rounded-lg px-2 transition-colors duration-150"
            >
              <label className="flex min-h-9 min-w-0 flex-1 cursor-pointer items-center gap-3 text-sm pointer-coarse:min-h-11">
                <input
                  type="checkbox"
                  checked={item.done}
                  disabled={!canWrite || offline || item.id.startsWith("new-")}
                  onChange={(event) => {
                    const checked = event.target.checked;
                    void run(
                      {
                        checklist: items.map((other) =>
                          other.id === item.id ? { ...other, done: checked } : other,
                        ),
                      },
                      async (supabase) =>
                        supabase.rpc("set_checklist_item_done", {
                          p_item: item.id,
                          p_done: checked,
                        }),
                    );
                  }}
                />
                <span className={cn("min-w-0 break-words", item.done && "text-muted line-through")}>
                  {item.title}
                </span>
              </label>
              {canWrite ? (
                <Button
                  variant="quiet"
                  size="icon"
                  className="size-8! rounded-md! group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:size-11! pointer-fine:opacity-0"
                  aria-label={`Удалить пункт «${item.title}»`}
                  disabled={offline || item.id.startsWith("new-")}
                  onClick={() =>
                    void run(
                      { checklist: items.filter((other) => other.id !== item.id) },
                      async (supabase) =>
                        supabase.rpc("delete_checklist_item", { p_item: item.id }),
                    )
                  }
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : canWrite ? null : (
        <p className="text-muted text-sm">Пунктов пока нет.</p>
      )}
      {canWrite && !full ? (
        <form
          onSubmit={(event) => void onAdd(event)}
          className="field-focus border-border flex h-10 items-center gap-2.5 rounded-[var(--radius-control)] border pr-1 pl-3 pointer-coarse:h-12"
        >
          <Plus className="text-muted size-4 shrink-0" aria-hidden="true" />
          <input
            aria-label="Новый пункт"
            placeholder="Новый пункт"
            value={title}
            maxLength={TASK_LIMITS.checklistTitleMax}
            onChange={(event) => setTitle(event.target.value)}
            className="placeholder:text-muted min-w-0 flex-1 bg-transparent text-sm outline-none"
          />
          <Button
            type="submit"
            variant="quiet"
            size="sm"
            className="pointer-coarse:h-11!"
            disabled={offline || !title.trim()}
          >
            Добавить
          </Button>
        </form>
      ) : null}
      {full ? <p className="text-muted text-xs">Достигнут предел: 50 пунктов.</p> : null}
    </section>
  );
}

function Labels({
  task,
  projectId,
  labels,
  canWrite,
  run,
}: {
  task: TaskDetailView;
  projectId: string;
  labels: LabelOption[];
  canWrite: boolean;
  run: Run;
}) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [color, setColor] = useState<string>("blue");
  const full = task.labelIds.length >= TASK_LIMITS.labelsMax;
  const visible = canWrite ? labels : labels.filter((label) => task.labelIds.includes(label.id));

  function save(labelIds: string[]) {
    return run({ labelIds }, async (supabase) =>
      supabase.rpc("set_task_labels", { p_task: task.id, p_labels: labelIds }),
    );
  }

  async function onCreate(event: FormEvent) {
    event.preventDefault();
    const value = name.trim();
    if (!value) return;
    const saved = await run({}, async (supabase) => {
      const created = await supabase.rpc("create_label", {
        p_project: projectId,
        p_name: value,
        p_color: color,
      });
      if (created.error || full) return { error: created.error };
      return supabase.rpc("set_task_labels", {
        p_task: task.id,
        p_labels: [...task.labelIds, created.data],
      });
    });
    if (saved) {
      setName("");
      setAdding(false);
    }
  }

  return (
    <fieldset className="mt-1.5 flex flex-col gap-1.5">
      <legend className="text-muted mb-1.5 text-[13px]">Метки</legend>
      {visible.length === 0 ? <p className="text-muted text-sm">Меток нет.</p> : null}
      <div className="flex flex-wrap gap-1.5">
        {visible.map((label) => {
          const checked = task.labelIds.includes(label.id);
          return (
            <label
              key={label.id}
              className={cn(
                "has-focus-visible:outline-focus inline-flex min-h-7 max-w-full cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors duration-150 has-focus-visible:outline-2 pointer-coarse:min-h-11",
                checked
                  ? "border-primary bg-primary-soft"
                  : "border-border text-muted hover:border-border-strong hover:text-text",
                (!canWrite || (full && !checked)) && "cursor-default opacity-80",
              )}
            >
              <input
                type="checkbox"
                className="sr-only"
                checked={checked}
                disabled={!canWrite || (full && !checked)}
                onChange={() =>
                  void save(
                    checked
                      ? task.labelIds.filter((id) => id !== label.id)
                      : [...task.labelIds, label.id],
                  )
                }
              />
              <ColorDot color={label.color} />
              <span className="truncate">{label.name}</span>
            </label>
          );
        })}
      </div>
      {canWrite && !adding ? (
        <Button
          variant="quiet"
          size="sm"
          className="-ml-2 w-fit px-2! pointer-coarse:h-11!"
          onClick={() => setAdding(true)}
        >
          <Plus className="size-4" aria-hidden="true" />
          Новая метка
        </Button>
      ) : null}
      {adding ? (
        <form onSubmit={(event) => void onCreate(event)} className="mt-2 flex flex-col gap-3">
          <Input
            label="Название метки"
            value={name}
            maxLength={TASK_LIMITS.labelNameMax}
            autoFocus
            onChange={(event) => setName(event.target.value)}
          />
          <Select
            label="Цвет метки"
            value={color}
            onChange={(event) => setColor(event.target.value)}
          >
            {PROJECT_COLORS.map((value) => (
              <option key={value} value={value}>
                {PROJECT_COLOR_LABELS[value]}
              </option>
            ))}
          </Select>
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={!name.trim()}>
              Создать метку
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setAdding(false)}>
              Отмена
            </Button>
          </div>
        </form>
      ) : null}
    </fieldset>
  );
}
