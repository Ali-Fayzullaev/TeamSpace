"use client";

import {
  PROJECT_COLORS,
  PROJECT_COLOR_LABELS,
  TASK_LIMITS,
  TASK_PRIORITIES,
  TASK_PRIORITY_LABELS,
  TASK_STATUSES,
  TASK_STATUS_LABELS,
  describeAppError,
  normalizeDbError,
  taskTitleSchema,
  type Json,
  type TaskPriority,
  type TaskStatus,
} from "@teamspace/contracts";
import { Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  startTransition,
  useEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
  type FormEvent,
} from "react";
import { useLive } from "@/components/live/live-provider";
import { ColorDot } from "@/components/projects/color";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { useHydrated } from "@/components/ui/use-hydrated";
import { useUnsavedWarning } from "@/components/ui/use-unsaved-warning";
import { readDraft, writeDraft } from "@/lib/chat/drafts";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { nullable } from "@/lib/supabase/nullable";
import type { LabelOption, MemberOption, TaskDetailView } from "@/lib/tasks/types";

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
}: {
  task: TaskDetailView;
  projectId: string;
  members: MemberOption[];
  labels: LabelOption[];
  canWrite: boolean;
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
          notify({
            tone: "error",
            title: "Изменение не сохранено",
            description: describeAppError(normalizeDbError(error)),
          });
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
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="flex min-w-0 flex-col gap-6">
        <TaskText
          key={hydrated ? "ready" : "server"}
          task={task}
          draftKey={hydrated ? `${userId}:task:${task.id}` : null}
          canWrite={canWrite}
          saving={saving}
          onSave={(text) => update(text, text)}
        />
        <Checklist task={shown} canWrite={canWrite} offline={offline || !hydrated} run={run} />
      </div>

      <aside
        aria-label="Свойства задачи"
        data-hydrating={hydrated ? undefined : ""}
        className="border-border bg-surface flex h-fit flex-col gap-4 rounded-[var(--radius-card)] border p-5"
      >
        <Select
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
        <p aria-live="polite" className="text-muted min-h-[18px] text-xs leading-[18px]">
          {!canWrite
            ? "Доступно только чтение"
            : offline
              ? "Нет связи: свойства пока нельзя изменить"
              : saving
                ? "Сохраняем…"
                : "Изменения сохранены"}
        </p>
      </aside>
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
    <div className="flex flex-col gap-1.5">
      <Input
        type="date"
        label="Срок"
        value={draft}
        max="9999-12-31"
        disabled={!canWrite}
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
      {canWrite && value ? (
        <button
          type="button"
          onClick={() => onSave(null)}
          className="text-primary w-fit text-xs leading-6 font-medium hover:underline"
        >
          Убрать срок
        </button>
      ) : null}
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
    <form
      onSubmit={(event) => void onSubmit(event)}
      noValidate
      className="border-border bg-surface flex flex-col gap-5 rounded-[var(--radius-card)] border p-5"
    >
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
      <Input
        label="Название"
        value={draft.title}
        maxLength={TASK_LIMITS.titleMax}
        readOnly={!canWrite || !draftKey}
        error={error}
        onChange={(event) => setDraft({ ...draft, title: event.target.value })}
      />
      <Textarea
        label="Описание"
        rows={8}
        value={draft.description}
        maxLength={TASK_LIMITS.descriptionMax}
        readOnly={!canWrite || !draftKey}
        placeholder={canWrite ? "Что нужно сделать и как понять, что готово" : "Описания нет"}
        onChange={(event) => setDraft({ ...draft, description: event.target.value })}
      />
      {canWrite ? (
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
    <section
      aria-labelledby="checklist-title"
      className="border-border bg-surface flex flex-col gap-3 rounded-[var(--radius-card)] border p-5"
    >
      <h2 id="checklist-title" className="flex items-baseline gap-2 text-base font-semibold">
        Чек-лист
        <span className="text-muted tabular text-xs font-medium">
          {items.filter((item) => item.done).length}/{items.length}
        </span>
      </h2>
      {items.length > 0 ? (
        <ul className="flex flex-col">
          {items.map((item) => (
            <li key={item.id} className="group flex items-center gap-2">
              <label className="flex min-h-10 min-w-0 flex-1 cursor-pointer items-center gap-3 text-sm pointer-coarse:min-h-11">
                <input
                  type="checkbox"
                  checked={item.done}
                  disabled={!canWrite || offline || item.id.startsWith("new-")}
                  onChange={(event) => {
                    const done = event.target.checked;
                    void run(
                      {
                        checklist: items.map((other) =>
                          other.id === item.id ? { ...other, done } : other,
                        ),
                      },
                      async (supabase) =>
                        supabase.rpc("set_checklist_item_done", { p_item: item.id, p_done: done }),
                    );
                  }}
                  className="size-[18px] shrink-0 accent-[var(--ts-primary)]"
                />
                <span className={cn("min-w-0 break-words", item.done && "text-muted line-through")}>
                  {item.title}
                </span>
              </label>
              {canWrite ? (
                <Button
                  variant="ghost"
                  size="icon"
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
      ) : (
        <p className="text-muted text-sm">Пунктов пока нет.</p>
      )}
      {canWrite && !full ? (
        <form onSubmit={(event) => void onAdd(event)} className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <Input
              label="Новый пункт"
              value={title}
              maxLength={TASK_LIMITS.checklistTitleMax}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>
          <Button type="submit" variant="secondary" disabled={offline || !title.trim()}>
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
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-[13px] leading-[18px] font-medium">Метки</legend>
      {visible.length === 0 ? <p className="text-muted text-sm">Меток нет.</p> : null}
      <div className="flex flex-wrap gap-2">
        {visible.map((label) => {
          const checked = task.labelIds.includes(label.id);
          return (
            <label
              key={label.id}
              className={cn(
                "has-focus-visible:outline-focus inline-flex min-h-8 max-w-full cursor-pointer items-center gap-2 rounded-lg border px-2.5 text-xs font-medium has-focus-visible:outline-2 pointer-coarse:min-h-11",
                checked ? "border-primary bg-primary-soft" : "border-border",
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
        <Button variant="ghost" size="sm" className="w-fit" onClick={() => setAdding(true)}>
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
