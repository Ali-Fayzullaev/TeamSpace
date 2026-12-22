"use client";

import {
  PROJECT_COLORS,
  PROJECT_COLOR_LABELS,
  TASK_LIMITS,
  describeAppError,
  normalizeDbError,
  projectKeySchema,
  projectNameSchema,
  type ProjectColor,
} from "@teamspace/contracts";
import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import { FormMessage } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTrigger,
  useDialogOpen,
  type DialogControl,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { nullable } from "@/lib/supabase/nullable";
import type { MemberOption } from "@/lib/tasks/types";

type EditableProject = {
  id: string;
  key: string;
  name: string;
  color: string;
  description: string;
  lead_id: string | null;
  revision: number;
};

type Props = {
  workspaceId: string;
  slug: string;
  members: MemberOption[];
  /** Если передан, диалог изменяет проект; ключ при этом не редактируется. */
  project?: EditableProject;
};

export function ProjectDialog({
  children,
  open: controlled,
  onOpenChange,
  ...props
}: Props & DialogControl) {
  const [open, setOpen] = useDialogOpen({ open: controlled, onOpenChange });
  const [pending, setPending] = useState(false);
  const formId = useId();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {children ? <DialogTrigger asChild>{children}</DialogTrigger> : null}
      <DialogContent
        title={props.project ? "Настройки проекта" : "Новый проект"}
        description={
          props.project
            ? `Ключ ${props.project.key} зафиксирован: на него ссылаются номера задач.`
            : "Вместе с проектом появится его канал."
        }
        footer={
          <>
            <DialogClose asChild>
              <Button variant="secondary">Отмена</Button>
            </DialogClose>
            <Button type="submit" form={formId} loading={pending}>
              {props.project ? "Сохранить" : "Создать проект"}
            </Button>
          </>
        }
      >
        {/* Содержимое монтируется при открытии: форма и ключ повтора каждый раз новые. */}
        <ProjectForm
          {...props}
          formId={formId}
          onPending={setPending}
          onDone={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function ProjectForm({
  workspaceId,
  slug,
  members,
  project,
  formId,
  onPending,
  onDone,
}: Props & { formId: string; onPending: (pending: boolean) => void; onDone: () => void }) {
  const router = useRouter();
  const { notify } = useToast();
  const [commandKey] = useState(() => crypto.randomUUID());
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<{ name?: string; key?: string }>({});

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const name = projectNameSchema.safeParse(data.get("name"));
    const key = projectKeySchema.safeParse(
      project ? project.key : String(data.get("key") ?? "").toUpperCase(),
    );
    setError(null);
    setFields({
      name: name.success ? undefined : name.error.issues[0]?.message,
      key: key.success ? undefined : key.error.issues[0]?.message,
    });
    if (!name.success || !key.success) return;

    const common = {
      p_name: name.data,
      p_color: String(data.get("color")) as ProjectColor,
      p_description: String(data.get("description") ?? "").trim(),
      p_lead: nullable(String(data.get("lead") ?? "") || null),
    };
    onPending(true);
    const supabase = createSupabaseBrowserClient();
    const { error: rpcError } = project
      ? await supabase.rpc("update_project", {
          ...common,
          p_project: project.id,
          p_expected_revision: project.revision,
        })
      : await supabase.rpc("create_project", {
          ...common,
          p_workspace: workspaceId,
          p_key: key.data,
          p_command_key: commandKey,
        });
    onPending(false);

    if (rpcError) {
      const appError = normalizeDbError(rpcError);
      if (appError.detail === "key_taken") setFields({ key: describeAppError(appError) });
      else setError(describeAppError(appError));
      return;
    }
    notify({ tone: "success", title: project ? "Проект сохранён" : "Проект создан" });
    onDone();
    if (project) router.refresh();
    else router.push(`/w/${slug}/projects/${key.data}`);
  }

  return (
    <form id={formId} onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
      <Input
        name="name"
        label="Название"
        defaultValue={project?.name}
        placeholder="Например, «Веб-сайт»"
        error={fields.name}
        required
      />
      {project ? null : (
        <Input
          name="key"
          label="Ключ"
          placeholder="WEB"
          hint="2–8 латинских букв или цифр. Задачи получат номера вида WEB-24. Изменить ключ потом нельзя."
          error={fields.key}
          maxLength={8}
          autoComplete="off"
          className="uppercase placeholder:normal-case"
          required
        />
      )}
      <div className="grid gap-5 sm:grid-cols-2">
        <Select name="color" label="Цвет" defaultValue={project?.color ?? "blue"}>
          {PROJECT_COLORS.map((color) => (
            <option key={color} value={color}>
              {PROJECT_COLOR_LABELS[color]}
            </option>
          ))}
        </Select>
        <Select name="lead" label="Ответственный" defaultValue={project?.lead_id ?? ""}>
          <option value="">Не назначен</option>
          {members.map((member) => (
            <option key={member.user_id} value={member.user_id}>
              {member.display_name}
            </option>
          ))}
        </Select>
      </div>
      <Textarea
        name="description"
        label="Описание"
        rows={3}
        maxLength={TASK_LIMITS.projectDescriptionMax}
        defaultValue={project?.description}
      />
    </form>
  );
}
