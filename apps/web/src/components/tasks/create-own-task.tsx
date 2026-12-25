"use client";

import { Plus } from "lucide-react";
import { useLive } from "@/components/live/live-provider";
import { Button } from "@/components/ui/button";
import type { ProjectOption } from "@/lib/docs/types";
import { CreateTaskDialog } from "./create-task-dialog";

/** «Создать задачу» с пустого личного экрана: исполнителем сразу выбран сам человек. */
export function CreateOwnTask({ projects }: { projects: readonly ProjectOption[] }) {
  const { slug, members, userId, role, archived } = useLive();
  if (projects.length === 0 || archived || role === "viewer") return null;
  return (
    <CreateTaskDialog slug={slug} projects={projects} members={members} assignee={userId}>
      <Button className="shrink-0">
        <Plus className="size-4" aria-hidden="true" />
        Создать задачу
      </Button>
    </CreateTaskDialog>
  );
}
