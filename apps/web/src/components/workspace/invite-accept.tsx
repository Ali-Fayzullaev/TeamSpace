"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  WORKSPACE_ROLE_LABELS,
  describeAppError,
  normalizeDbError,
  type WorkspaceRole,
} from "@teamspace/contracts";
import { Button } from "@/components/ui/button";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { FormMessage } from "@/components/auth/auth-shell";

type Preview = { workspaceName: string; role: WorkspaceRole; isValid: boolean };

export function InviteAccept({ token }: { token: string }) {
  const router = useRouter();
  const [preview, setPreview] = useState<Preview | null | "loading">("loading");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    supabase.rpc("preview_invite", { p_token: token }).then(({ data, error: rpcError }) => {
      const row = data?.[0];
      if (rpcError || !row) {
        setPreview(null);
        return;
      }
      setPreview({ workspaceName: row.workspace_name, role: row.role, isValid: row.is_valid });
    });
  }, [token]);

  async function accept() {
    setError(null);
    setPending(true);
    const supabase = createSupabaseBrowserClient();
    const { data: workspaceId, error: rpcError } = await supabase.rpc("accept_invite", {
      p_token: token,
    });
    if (rpcError || !workspaceId) {
      setPending(false);
      setError(describeAppError(normalizeDbError(rpcError)));
      return;
    }
    const { data: workspace } = await supabase
      .from("workspaces")
      .select("slug")
      .eq("id", workspaceId)
      .single();
    router.replace(workspace ? `/w/${workspace.slug}/today` : "/workspaces");
    router.refresh();
  }

  if (preview === "loading") {
    return (
      <div
        className="bg-surface-muted h-24 animate-pulse rounded-[var(--radius-card)]"
        aria-busy="true"
      />
    );
  }

  if (!preview || !preview.isValid) {
    return (
      <FormMessage tone="error">
        Ссылка недействительна: она отозвана, истекла или уже использована. Попросите коллегу
        выслать новую.
      </FormMessage>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
      <div className="border-border bg-surface rounded-[var(--radius-card)] border p-5">
        <p className="text-muted text-xs">Пространство</p>
        <p className="mt-1 text-base font-semibold">{preview.workspaceName}</p>
        <p className="text-muted mt-4 text-xs">Ваша роль</p>
        <p className="mt-1 text-sm font-medium">{WORKSPACE_ROLE_LABELS[preview.role]}</p>
      </div>
      <Button onClick={accept} loading={pending} className="w-full">
        Вступить в пространство
      </Button>
    </div>
  );
}
