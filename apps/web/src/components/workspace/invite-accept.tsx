"use client";

import { useActionState } from "react";
import { acceptInvite } from "@/app/invite/actions";
import { FormMessage } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";

export function InviteAccept({
  workspaceName,
  roleLabel,
}: {
  workspaceName: string;
  roleLabel: string;
}) {
  const [state, action, pending] = useActionState(acceptInvite, null);

  return (
    <form action={action} className="flex flex-col gap-5">
      {state?.error ? <FormMessage tone="error">{state.error}</FormMessage> : null}
      <div className="border-border bg-surface rounded-[var(--radius-card)] border p-5">
        <p className="text-muted text-xs">Пространство</p>
        <p className="mt-1 text-base font-semibold break-words">{workspaceName}</p>
        <p className="text-muted mt-4 text-xs">Ваша роль</p>
        <p className="mt-1 text-sm font-medium">{roleLabel}</p>
      </div>
      <Button type="submit" loading={pending} className="w-full justify-center">
        Вступить в пространство
      </Button>
    </form>
  );
}
