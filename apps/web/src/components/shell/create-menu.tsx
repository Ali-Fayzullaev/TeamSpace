"use client";

import { CheckSquare, FileText, FolderKanban, Plus } from "@/components/ui/icons";
import { useState } from "react";
import { CreateDocumentDialog } from "@/components/docs/place-dialogs";
import { useLive } from "@/components/live/live-provider";
import { ProjectDialog } from "@/components/projects/project-dialog";
import { CreateTaskDialog } from "@/components/tasks/create-task-dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import type { NavProject } from "@/lib/live/nav";

/** «Создать»: доступно из любого раздела. */
export function CreateMenu({
  projects,
  light = false,
}: {
  projects: NavProject[];
  /** В шапке телефона рядом другие значки: кнопка без своего круга. */
  light?: boolean;
}) {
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
            size="icon"
            variant="ghost"
            aria-label="Создать"
            title={light ? "Создать" : undefined}
            data-tip="Создать"
            className={cn(
              "shrink-0",
              light ? "size-9! pointer-coarse:size-11!" : "glass hover:bg-card size-[54px]!",
            )}
          >
            <Plus className="size-[22px]" aria-hidden="true" />
          </Button>
        </MenuTrigger>
        <MenuContent label="Создать" align="start">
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
