"use client";

import { CheckSquare, FileText, FolderKanban, Plus } from "lucide-react";
import { useState } from "react";
import { CreateDocumentDialog } from "@/components/docs/place-dialogs";
import { useLive } from "@/components/live/live-provider";
import { ProjectDialog } from "@/components/projects/project-dialog";
import { CreateTaskDialog } from "@/components/tasks/create-task-dialog";
import { Button } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import type { NavProject } from "@/lib/live/nav";

/** «Создать» в верхней панели: доступно из любого раздела. */
export function CreateMenu({ projects }: { projects: NavProject[] }) {
  const { workspaceId, slug, role, archived, members } = useLive();
  const [dialog, setDialog] = useState<"task" | "project" | "document" | null>(null);
  if (archived || role === "viewer") return null;
  const close = (open: boolean) => {
    if (!open) setDialog(null);
  };
  return (
    <>
      <Menu>
        <MenuTrigger asChild>
          <Button
            aria-label="Создать"
            className="shrink-0 max-md:size-10 max-md:px-0 pointer-coarse:h-11 max-md:pointer-coarse:w-11"
          >
            <Plus className="size-4" aria-hidden="true" />
            <span className="max-md:hidden">Создать</span>
          </Button>
        </MenuTrigger>
        <MenuContent label="Создать">
          <MenuItem
            icon={<CheckSquare className="size-4" />}
            disabled={projects.length === 0}
            onSelect={() => setDialog("task")}
          >
            Задачу
          </MenuItem>
          <MenuItem icon={<FileText className="size-4" />} onSelect={() => setDialog("document")}>
            Документ
          </MenuItem>
          {role === "owner" || role === "admin" ? (
            <MenuItem
              icon={<FolderKanban className="size-4" />}
              onSelect={() => setDialog("project")}
            >
              Проект
            </MenuItem>
          ) : null}
        </MenuContent>
      </Menu>
      <CreateTaskDialog
        slug={slug}
        projects={projects}
        members={members}
        open={dialog === "task"}
        onOpenChange={close}
      />
      <CreateDocumentDialog
        workspaceId={workspaceId}
        slug={slug}
        nodes={[]}
        projects={projects}
        open={dialog === "document"}
        onOpenChange={close}
      />
      <ProjectDialog
        workspaceId={workspaceId}
        slug={slug}
        members={members}
        open={dialog === "project"}
        onOpenChange={close}
      />
    </>
  );
}
