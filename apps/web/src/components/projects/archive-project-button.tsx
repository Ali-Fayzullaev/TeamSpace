"use client";

import { describeAppError, normalizeDbError } from "@teamspace/contracts";
import { Archive, ArchiveRestore } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

export function ArchiveProjectButton({
  projectId,
  name,
  archived,
}: {
  projectId: string;
  name: string;
  archived: boolean;
}) {
  const router = useRouter();
  const { notify } = useToast();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);

  async function apply() {
    setPending(true);
    const { error } = await createSupabaseBrowserClient().rpc("set_project_archived", {
      p_project: projectId,
      p_archived: !archived,
    });
    setPending(false);
    if (error) {
      notify({
        tone: "error",
        title: "Не выполнено",
        description: describeAppError(normalizeDbError(error)),
      });
      return;
    }
    setOpen(false);
    notify({ tone: "success", title: archived ? "Проект восстановлен" : "Проект в архиве" });
    router.refresh();
  }

  if (archived) {
    return (
      <Button variant="secondary" loading={pending} onClick={() => void apply()}>
        <ArchiveRestore className="size-4" aria-hidden="true" />
        Восстановить
      </Button>
    );
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="В архив"
          title="Отправить проект в архив"
          className="text-muted size-9! pointer-coarse:size-11!"
        >
          <Archive className="size-[18px]" aria-hidden="true" strokeWidth={1.75} />
        </Button>
      </DialogTrigger>
      <DialogContent
        size="sm"
        title="Отправить проект в архив?"
        description={`«${name}» исчезнет из активных списков. Задачи и история останутся доступны для чтения, проект можно восстановить.`}
        footer={
          <>
            <DialogClose asChild>
              <Button variant="secondary">Отмена</Button>
            </DialogClose>
            <Button variant="danger" loading={pending} onClick={() => void apply()}>
              В архив
            </Button>
          </>
        }
      />
    </Dialog>
  );
}
