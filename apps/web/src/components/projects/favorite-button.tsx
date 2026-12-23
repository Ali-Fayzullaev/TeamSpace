"use client";

import { describeAppError, normalizeDbError } from "@teamspace/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Star } from "lucide-react";
import { useLive } from "@/components/live/live-provider";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { useToast } from "@/components/ui/toast";
import { projectsKey } from "@/lib/live/members";
import { fetchNavProjects } from "@/lib/live/nav";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

/** Избранный проект закрепляется в боковой панели. */
export function FavoriteButton({ projectId }: { projectId: string }) {
  const { workspaceId } = useLive();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const { data = [] } = useQuery({
    queryKey: projectsKey(workspaceId),
    queryFn: () => fetchNavProjects(workspaceId),
  });
  const favorite = data.some((project) => project.id === projectId && project.favorite);
  const toggle = useMutation({
    mutationFn: async () => {
      const { error } = await createSupabaseBrowserClient().rpc("set_project_favorite", {
        p_project: projectId,
        p_favorite: !favorite,
      });
      if (error) throw error;
    },
    onError: (error) =>
      notify({
        tone: "error",
        title: "Избранное не изменено",
        description: describeAppError(normalizeDbError(error)),
      }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: projectsKey(workspaceId) }),
  });
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-pressed={favorite}
      aria-label="В избранном"
      title={favorite ? "Убрать из избранного" : "Добавить в избранное"}
      disabled={toggle.isPending}
      onClick={() => toggle.mutate()}
      className="size-9! pointer-coarse:size-11!"
    >
      <Star
        className={cn("size-[18px]", favorite ? "text-warning fill-current" : "text-muted")}
        aria-hidden="true"
        strokeWidth={1.75}
      />
    </Button>
  );
}
