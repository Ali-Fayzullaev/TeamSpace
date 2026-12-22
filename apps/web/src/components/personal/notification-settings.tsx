"use client";

import {
  NOTIFICATION_SETTINGS,
  describeAppError,
  normalizeDbError,
  type NotificationKind,
} from "@teamspace/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLive } from "@/components/live/live-provider";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

type Disabled = NotificationKind[];

/** Настройка применяется до создания уведомления: отключённый тип не появится и в счётчике. */
export function NotificationSettings() {
  const { workspaceId } = useLive();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const key = ["notification-preferences", workspaceId];
  const preferences = useQuery({
    queryKey: key,
    queryFn: async (): Promise<Disabled> => {
      const { data, error } = await createSupabaseBrowserClient()
        .from("notification_preferences")
        .select("kind")
        .eq("workspace_id", workspaceId)
        .eq("enabled", false);
      if (error) throw error;
      return data.map((row) => row.kind as NotificationKind);
    },
  });
  const change = useMutation({
    mutationFn: async ({ kind, enabled }: { kind: NotificationKind; enabled: boolean }) => {
      const { error } = await createSupabaseBrowserClient().rpc("set_notification_preference", {
        p_workspace: workspaceId,
        p_kind: kind,
        p_enabled: enabled,
      });
      if (error) throw error;
    },
    onMutate: async ({ kind, enabled }) => {
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData<Disabled>(key, (current = []) =>
        enabled ? current.filter((item) => item !== kind) : [...current, kind],
      );
    },
    onError: (error) =>
      notify({
        tone: "error",
        title: "Настройка не сохранена",
        description: describeAppError(normalizeDbError(error)),
      }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });

  if (preferences.isPending) return <Skeleton className="h-64" />;
  if (preferences.isError) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p className="text-danger text-sm">Не удалось загрузить настройки.</p>
        <Button variant="secondary" size="sm" onClick={() => void preferences.refetch()}>
          Повторить
        </Button>
      </div>
    );
  }
  return (
    <ul className="divide-border -my-4 divide-y">
      {NOTIFICATION_SETTINGS.map(({ kind, label, hint }) => {
        const enabled = !preferences.data.includes(kind);
        return (
          <li key={kind} className="flex items-center justify-between gap-4 py-4">
            <div className="min-w-0">
              <p id={`notify-${kind}`} className="text-sm font-medium">
                {label}
              </p>
              <p id={`notify-${kind}-hint`} className="text-muted text-sm">
                {hint}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={enabled}
              aria-labelledby={`notify-${kind}`}
              aria-describedby={`notify-${kind}-hint`}
              onClick={() => change.mutate({ kind, enabled: !enabled })}
              className="grid h-11 w-14 shrink-0 place-items-center"
            >
              <span
                className={cn(
                  "flex h-6 w-11 items-center rounded-full border px-0.5 transition-colors duration-150",
                  enabled ? "border-primary bg-primary" : "border-muted bg-surface-muted",
                )}
              >
                <span
                  className={cn(
                    "size-[18px] rounded-full transition-transform duration-150",
                    enabled ? "bg-on-primary translate-x-5" : "bg-muted",
                  )}
                />
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
