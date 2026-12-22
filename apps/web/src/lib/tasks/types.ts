import type { ProjectColor, TaskPriority, TaskStatus, WorkspaceRole } from "@teamspace/contracts";

/** Строка задачи для доски и списка (без описания, чтобы не тянуть лишнее). */
export type TaskRow = {
  id: string;
  number: number;
  title: string;
  status: TaskStatus;
  position: number;
  priority: TaskPriority;
  assignee_id: string | null;
  due_date: string | null;
  revision: number;
  updated_at: string;
  labelIds: string[];
  checklist: { done: number; total: number };
};

export type ChecklistItem = { id: string; title: string; done: boolean };

export type TaskDetailView = {
  id: string;
  number: number;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  assignee_id: string | null;
  due_date: string | null;
  revision: number;
  labelIds: string[];
  checklist: ChecklistItem[];
};

export type MemberOption = { user_id: string; display_name: string; role: WorkspaceRole };

export type LabelOption = { id: string; name: string; color: ProjectColor };
