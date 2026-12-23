"use client";

import { channelNameSchema, describeAppError, normalizeDbError } from "@teamspace/contracts";
import { useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import { FormMessage } from "@/components/auth/auth-shell";
import { useLive } from "@/components/live/live-provider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { channelsKey } from "@/lib/live/members";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

/** Новый канал: видят все участники пространства. */
export function CreateChannelDialog({
  className,
  onOpened,
}: {
  className?: string;
  onOpened?: () => void;
}) {
  const { workspaceId, slug } = useLive();
  const queryClient = useQueryClient();
  const router = useRouter();
  const formId = useId();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [commandKey, setCommandKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string>();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = channelNameSchema.safeParse(new FormData(event.currentTarget).get("name"));
    setError(null);
    setNameError(name.success ? undefined : name.error.issues[0]?.message);
    if (!name.success) return;
    setPending(true);
    const { data, error: rpcError } = await createSupabaseBrowserClient().rpc("create_channel", {
      p_workspace: workspaceId,
      p_name: name.data,
      p_command_key: commandKey,
    });
    setPending(false);
    if (rpcError) {
      setError(describeAppError(normalizeDbError(rpcError)));
      return;
    }
    setOpen(false);
    void queryClient.invalidateQueries({ queryKey: channelsKey(workspaceId) });
    router.push(`/w/${slug}/chat/${data}`);
    onOpened?.();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setError(null);
        setNameError(undefined);
        if (next) setCommandKey(crypto.randomUUID());
      }}
    >
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Создать канал"
          title="Создать канал"
          className={className}
        >
          <Plus className="size-4" aria-hidden="true" />
        </Button>
      </DialogTrigger>
      <DialogContent
        title="Новый канал"
        description="Канал увидят все участники пространства."
        size="sm"
        footer={
          <>
            <DialogClose asChild>
              <Button variant="secondary">Отмена</Button>
            </DialogClose>
            <Button type="submit" form={formId} loading={pending}>
              Создать канал
            </Button>
          </>
        }
      >
        <form id={formId} onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          {error ? <FormMessage tone="error">{error}</FormMessage> : null}
          <Input name="name" label="Название" maxLength={80} error={nameError} required />
        </form>
      </DialogContent>
    </Dialog>
  );
}
