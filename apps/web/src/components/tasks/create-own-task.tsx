"use client";

import { Plus } from "@/components/ui/icons";
import { useLive } from "@/components/live/live-provider";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import type { ProjectOption } from "@/lib/docs/types";
import { CreateTaskDialog } from "./create-task-dialog";

/** «Создать задачу» с пустого личного экрана: исполнителем сразу выбран сам человек. */
export function CreateOwnTask({
  projects,
  className,
}: {
  projects: readonly ProjectOption[];
  className?: string;
}) {
  const { slug, members, userId, role, archived } = useLive();
  if (projects.length === 0 || archived || role === "viewer") return null;
  return (
    <CreateTaskDialog slug={slug} projects={projects} members={members} assignee={userId}>
      <Button className={cn("shrink-0", className)}>
        <Plus className="size-4" aria-hidden="true" />
        Создать задачу
      </Button>
    </CreateTaskDialog>
  );
}
