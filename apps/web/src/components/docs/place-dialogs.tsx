"use client";

import {
  DOCUMENT_LIMITS,
  describeAppError,
  documentTitleSchema,
  normalizeDbError,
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
import { useToast } from "@/components/ui/toast";
import { createDocument } from "@/lib/docs/api";
import {
  branchHeight,
  buildTree,
  flattenTree,
  type DocumentNode,
  type ProjectOption,
} from "@/lib/docs/types";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { nullable } from "@/lib/supabase/nullable";

type Place = { parentId: string | null; projectId: string | null };

/** Место страницы: родитель либо верхний уровень проекта. Проект вложенной страницы задаёт родитель. */
function PlaceFields({
  nodes,
  projects,
  value,
  onChange,
  movingId,
}: {
  nodes: readonly DocumentNode[];
  projects: readonly ProjectOption[];
  value: Place;
  onChange: (place: Place) => void;
  movingId?: string;
}) {
  const active = new Set(projects.map((project) => project.id));
  const items = flattenTree(buildTree(nodes.filter((node) => !node.archived_at)));
  const moving = items.find((item) => item.id === movingId);
  const branch = new Set(moving ? flattenTree([moving]).map((item) => item.id) : []);
  const height = moving ? branchHeight(moving) : 1;
  const parents = items.filter(
    (item) =>
      !branch.has(item.id) &&
      item.level + height <= DOCUMENT_LIMITS.levels &&
      (!item.project_id || active.has(item.project_id)),
  );
  return (
    <>
      <Select
        label="Родительская страница"
        value={value.parentId ?? ""}
        onChange={(event) => {
          const parent = items.find((item) => item.id === event.target.value);
          onChange({
            parentId: parent?.id ?? null,
            projectId: parent ? parent.project_id : value.projectId,
          });
        }}
      >
        <option value="">Верхний уровень</option>
        {parents.map((item) => (
          <option key={item.id} value={item.id}>
            {`${"\u2003".repeat(item.level - 1)}${item.title}`}
          </option>
        ))}
      </Select>
      <Select
        label="Проект"
        value={value.projectId ?? ""}
        disabled={value.parentId !== null}
        onChange={(event) => onChange({ ...value, projectId: event.target.value || null })}
      >
        <option value="">Без проекта</option>
        {projects.map((project) => (
          <option key={project.id} value={project.id}>
            {project.key} · {project.name}
          </option>
        ))}
      </Select>
    </>
  );
}

type CreateProps = {
  workspaceId: string;
  slug: string;
  nodes: readonly DocumentNode[];
  projects: readonly ProjectOption[];
  place?: Place;
};

export function CreateDocumentDialog({
  children,
  open: controlled,
  onOpenChange,
  ...props
}: CreateProps & DialogControl) {
  const [open, setOpen] = useDialogOpen({ open: controlled, onOpenChange });
  const [pending, setPending] = useState(false);
  const formId = useId();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {children ? <DialogTrigger asChild>{children}</DialogTrigger> : null}
      <DialogContent
        title="Новый документ"
        description="Документ увидят все участники пространства."
        footer={
          <>
            <DialogClose asChild>
              <Button variant="secondary">Отмена</Button>
            </DialogClose>
            <Button type="submit" form={formId} loading={pending}>
              Создать документ
            </Button>
          </>
        }
      >
        {/* Содержимое монтируется при открытии: форма и ключ повтора каждый раз новые. */}
        <CreateForm
          {...props}
          formId={formId}
          onPending={setPending}
          onDone={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function CreateForm({
  workspaceId,
  slug,
  nodes,
  projects,
  place: initial = { parentId: null, projectId: null },
  formId,
  onPending,
  onDone,
}: CreateProps & { formId: string; onPending: (pending: boolean) => void; onDone: () => void }) {
  const router = useRouter();
  const [commandKey] = useState(() => crypto.randomUUID());
  const [place, setPlace] = useState(initial);
  const [titleError, setTitleError] = useState<string>();
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = documentTitleSchema.safeParse(new FormData(event.currentTarget).get("title"));
    setTitleError(title.success ? undefined : title.error.issues[0]?.message);
    setError(null);
    if (!title.success) return;
    onPending(true);
    const result = await createDocument({ workspaceId, title: title.data, commandKey, ...place });
    onPending(false);
    if ("error" in result) {
      setError(describeAppError(result.error));
      return;
    }
    onDone();
    router.push(`/w/${slug}/docs/${result.id}`);
  }

  return (
    <form id={formId} onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
      <Input
        name="title"
        label="Название"
        autoFocus
        maxLength={DOCUMENT_LIMITS.titleMax}
        placeholder="Например, «План запуска»"
        error={titleError}
        required
      />
      <PlaceFields nodes={nodes} projects={projects} value={place} onChange={setPlace} />
    </form>
  );
}

export function MoveDocumentDialog({
  documentId,
  nodes,
  projects,
  place: initial,
  onClose,
}: {
  documentId: string;
  nodes: readonly DocumentNode[];
  projects: readonly ProjectOption[];
  place: Place;
  onClose: () => void;
}) {
  const router = useRouter();
  const { notify } = useToast();
  const [place, setPlace] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function apply() {
    setPending(true);
    const { error: rpcError } = await createSupabaseBrowserClient().rpc("move_document", {
      p_document: documentId,
      p_parent: nullable(place.parentId),
      p_project: nullable(place.projectId),
    });
    setPending(false);
    if (rpcError) {
      setError(describeAppError(normalizeDbError(rpcError)));
      return;
    }
    notify({ tone: "success", title: "Документ перенесён" });
    onClose();
    router.refresh();
  }

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent
        title="Перенести документ"
        description="Вложенные страницы переедут вместе с ним."
        footer={
          <>
            <DialogClose asChild>
              <Button variant="secondary">Отмена</Button>
            </DialogClose>
            <Button loading={pending} onClick={() => void apply()}>
              Перенести
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-5">
          {error ? <FormMessage tone="error">{error}</FormMessage> : null}
          <PlaceFields
            nodes={nodes}
            projects={projects}
            value={place}
            onChange={setPlace}
            movingId={documentId}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
