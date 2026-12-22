"use client";

import {
  TASK_PRIORITIES,
  TASK_PRIORITY_LABELS,
  TASK_STATUSES,
  TASK_STATUS_LABELS,
  describeAppError,
  normalizeDbError,
  taskTitleSchema,
} from "@teamspace/contracts";
import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { FormMessage } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { nullable } from "@/lib/supabase/nullable";
import type { MemberOption } from "@/lib/tasks/types";

type Props = { projectId: string; projectKey: string; members: MemberOption[] };

export function CreateTaskDialog({ children, ...props }: Props & { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const formId = useId();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent
        title="Новая задача"
        footer={
          <>
            <DialogClose asChild>
              <Button variant="secondary">Отмена</Button>
            </DialogClose>
            <Button type="submit" form={formId} loading={pending}>
              Создать задачу
            </Button>
          </>
        }
      >
        <CreateTaskForm
          {...props}
          formId={formId}
          onPending={setPending}
          onDone={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function CreateTaskForm({
  projectId,
  projectKey,
  members,
  formId,
  onPending,
  onDone,
}: Props & { formId: string; onPending: (pending: boolean) => void; onDone: () => void }) {
  const router = useRouter();
  const { notify } = useToast();
  // Повтор после обрыва связи уходит с тем же ключом и не создаёт вторую задачу.
  const [commandKey] = useState(() => crypto.randomUUID());
  const [error, setError] = useState<string | null>(null);
  const [titleError, setTitleError] = useState<string>();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const title = taskTitleSchema.safeParse(data.get("title"));
    setError(null);
    setTitleError(title.success ? undefined : title.error.issues[0]?.message);
    if (!title.success) return;

    onPending(true);
    const { data: created, error: rpcError } = await createSupabaseBrowserClient().rpc(
      "create_task",
      {
        p_project: projectId,
        p_title: title.data,
        p_description: String(data.get("description") ?? ""),
        p_status: String(data.get("status")),
        p_priority: String(data.get("priority")),
        p_assignee: nullable(String(data.get("assignee") ?? "") || null),
        p_due_date: nullable(String(data.get("due") ?? "") || null),
        p_command_key: commandKey,
      },
    );
    onPending(false);
    if (rpcError) {
      setError(describeAppError(normalizeDbError(rpcError)));
      return;
    }
    notify({ tone: "success", title: `Создана задача ${projectKey}-${created[0]?.task_number}` });
    onDone();
    router.refresh();
  }

  return (
    <form id={formId} onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
      <Input name="title" label="Название" maxLength={160} error={titleError} required />
      <Textarea name="description" label="Описание" rows={3} maxLength={20000} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Select name="status" label="Статус" defaultValue="todo">
          {TASK_STATUSES.map((status) => (
            <option key={status} value={status}>
              {TASK_STATUS_LABELS[status]}
            </option>
          ))}
        </Select>
        <Select name="priority" label="Приоритет" defaultValue="normal">
          {TASK_PRIORITIES.map((priority) => (
            <option key={priority} value={priority}>
              {TASK_PRIORITY_LABELS[priority]}
            </option>
          ))}
        </Select>
        <Select name="assignee" label="Исполнитель" defaultValue="">
          <option value="">Без исполнителя</option>
          {members
            .filter((member) => member.role !== "viewer")
            .map((member) => (
              <option key={member.user_id} value={member.user_id}>
                {member.display_name}
              </option>
            ))}
        </Select>
        <Input name="due" type="date" label="Срок" />
      </div>
    </form>
  );
}
