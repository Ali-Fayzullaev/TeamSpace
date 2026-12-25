"use client";

import {
  describeAppError,
  hideReasonSchema,
  normalizeDbError,
  taskTitleSchema,
} from "@teamspace/contracts";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState, type FormEvent } from "react";
import { FormMessage } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { decodeMentions, suggestTaskTitle } from "@/lib/chat/format";
import type { LinkedTask, MessageView } from "@/lib/chat/types";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { nullable } from "@/lib/supabase/nullable";
import { useChat } from "./chat-provider";

type Props = {
  message: MessageView;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/** Автор удаляет своё сообщение, модератор скрывает чужое и указывает причину. */
export function HideMessageDialog({ message, own, open, onOpenChange }: Props & { own: boolean }) {
  const { emit } = useChat();
  const formId = useId();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reasonError, setReasonError] = useState<string>();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = own
      ? null
      : hideReasonSchema.safeParse(new FormData(event.currentTarget).get("reason"));
    setError(null);
    setReasonError(reason?.success === false ? reason.error.issues[0]?.message : undefined);
    if (reason?.success === false) return;
    setPending(true);
    const { error: rpcError } = await createSupabaseBrowserClient().rpc("hide_message", {
      p_message: message.id,
      p_reason: reason?.data,
    });
    setPending(false);
    if (rpcError) {
      setError(describeAppError(normalizeDbError(rpcError)));
      return;
    }
    onOpenChange(false);
    emit({ type: "related", messageId: message.id });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setError(null);
        setReasonError(undefined);
        onOpenChange(next);
      }}
    >
      <DialogContent
        size="sm"
        title={own ? "Удалить сообщение?" : "Скрыть сообщение?"}
        description="Текст и файлы станут недоступны всем. Ответы в ветке останутся. Отменить нельзя."
        footer={
          <>
            <DialogClose asChild>
              <Button variant="secondary">Отмена</Button>
            </DialogClose>
            <Button type="submit" form={formId} variant="danger" loading={pending}>
              {own ? "Удалить" : "Скрыть"}
            </Button>
          </>
        }
      >
        <form id={formId} onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          {error ? <FormMessage tone="error">{error}</FormMessage> : null}
          {own ? null : (
            <Textarea
              name="reason"
              label="Причина (попадёт в журнал пространства)"
              rows={3}
              maxLength={500}
              error={reasonError}
              required
            />
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function TaskFromMessageDialog({
  message,
  open,
  onOpenChange,
  onCreated,
}: Props & { onCreated: (task: LinkedTask) => void }) {
  const formId = useId();
  const [pending, setPending] = useState(false);
  const [available, setAvailable] = useState(false);
  const { isDirect } = useChat();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Задача из сообщения"
        description={
          isDirect(message.channel_id)
            ? "Название и задачу увидят все участники пространства. Сама переписка останется закрытой."
            : "В карточке останется ссылка на это сообщение, а здесь появится статус задачи."
        }
        footer={
          <>
            <DialogClose asChild>
              <Button variant="secondary">Отмена</Button>
            </DialogClose>
            <Button type="submit" form={formId} loading={pending} disabled={!available}>
              Создать задачу
            </Button>
          </>
        }
      >
        <TaskForm
          message={message}
          formId={formId}
          onPending={setPending}
          onAvailable={setAvailable}
          onDone={(task) => {
            onOpenChange(false);
            if (task) onCreated(task);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

type ProjectOption = { id: string; key: string; name: string };

function TaskForm({
  message,
  formId,
  onPending,
  onAvailable,
  onDone,
}: {
  message: MessageView;
  formId: string;
  onPending: (pending: boolean) => void;
  onAvailable: (available: boolean) => void;
  /** Без задачи, если её раньше создал кто-то другой. */
  onDone: (task: LinkedTask | null) => void;
}) {
  const { workspaceId, slug, channels, members, nameOf, emit } = useChat();
  const router = useRouter();
  const { notify } = useToast();
  const [commandKey] = useState(() => crypto.randomUUID());
  const [projects, setProjects] = useState<ProjectOption[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [titleError, setTitleError] = useState<string>();
  const channelKey = channels.find((channel) => channel.id === message.channel_id)?.project_key;

  useEffect(() => {
    let active = true;
    void createSupabaseBrowserClient()
      .from("projects")
      .select("id, key, name")
      .eq("workspace_id", workspaceId)
      .is("archived_at", null)
      .order("key")
      .then(({ data, error: loadError }) => {
        if (!active) return;
        if (loadError) setError(describeAppError(normalizeDbError(loadError)));
        setProjects(data ?? []);
        onAvailable((data ?? []).length > 0);
      });
    return () => {
      active = false;
    };
  }, [workspaceId, onAvailable]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const title = taskTitleSchema.safeParse(data.get("title"));
    setError(null);
    setTitleError(title.success ? undefined : title.error.issues[0]?.message);
    if (!title.success) return;
    onPending(true);
    const { data: rows, error: rpcError } = await createSupabaseBrowserClient().rpc(
      "create_task_from_message",
      {
        p_message: message.id,
        p_project: String(data.get("project")),
        p_title: title.data,
        p_assignee: nullable(String(data.get("assignee") ?? "") || null),
        p_due_date: nullable(String(data.get("due") ?? "") || null),
        p_command_key: commandKey,
      },
    );
    onPending(false);
    const task = rows?.[0];
    if (rpcError || !task) {
      setError(describeAppError(normalizeDbError(rpcError)));
      return;
    }
    emit({ type: "related", messageId: message.id });
    if (task.already_existed) {
      onDone(null);
      notify({ tone: "info", title: "Задача из этого сообщения уже создана" });
      router.push(`/w/${slug}/tasks/${task.task_id}`);
      return;
    }
    // Результат виден на месте: карточка раскрывается под сообщением.
    onDone({
      id: task.task_id,
      number: task.task_number,
      title: title.data,
      status: "todo",
      revision: 1,
      projectKey: projects?.find((project) => project.id === data.get("project"))?.key ?? "",
    });
  }

  if (projects === null) {
    return <div className="bg-surface-muted animate-pulse-soft h-48 rounded-lg" aria-busy="true" />;
  }
  return (
    <form id={formId} onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
      {projects.length === 0 && !error ? (
        <FormMessage tone="error">В пространстве нет активных проектов.</FormMessage>
      ) : null}
      <Input
        name="title"
        label="Название"
        maxLength={160}
        defaultValue={suggestTaskTitle(decodeMentions(message.body, nameOf))}
        error={titleError}
        required
      />
      <Select
        name="project"
        label="Проект"
        defaultValue={projects.find((project) => project.key === channelKey)?.id}
      >
        {projects.map((project) => (
          <option key={project.id} value={project.id}>
            {project.key} · {project.name}
          </option>
        ))}
      </Select>
      <div className="grid gap-5 sm:grid-cols-2">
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
