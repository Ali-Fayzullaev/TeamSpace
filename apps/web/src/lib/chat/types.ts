import type { ProjectColor, TaskStatus } from "@teamspace/contracts";

export type ChatChannel = {
  id: string;
  name: string;
  kind: "general" | "project" | "custom" | "direct";
  project_key: string | null;
  archived: boolean;
  last_read_at: string;
  unread: number;
  /** Собеседник личной переписки. Её название — его имя. */
  peer_id: string | null;
  last_message_at: string | null;
  /** Пустая переписка, которую открыл собеседник: в списках её нет, пока он не написал. */
  dormant: boolean;
  /** Последнее сообщение ленты: строка под названием чата. */
  last_author_id: string | null;
  last_body: string | null;
  last_deleted: boolean | null;
  last_file: string | null;
  project_color: ProjectColor | null;
};

export type AttachmentView = { id: string; name: string; mime: string; byte_size: number };

export type LinkedTask = {
  id: string;
  number: number;
  title: string;
  status: TaskStatus;
  projectKey: string;
};

export type MessageView = {
  id: string;
  channel_id: string;
  parent_id: string | null;
  author_id: string | null;
  reply_to_user_id: string | null;
  body: string;
  client_id: string;
  reply_count: number;
  revision: number;
  edited_at: string | null;
  deleted_at: string | null;
  moderated: boolean;
  created_at: string;
  reactions: { user_id: string; emoji: string }[];
  attachments: AttachmentView[];
  task: LinkedTask | null;
};

/** Сигнал об изменении. Данные всегда перечитываются из базы под правами пользователя. */
export type ChatSignal =
  | {
      type: "message";
      id: string;
      channelId: string;
      parentId: string | null;
      inserted: boolean;
    }
  | { type: "related"; messageId: string }
  | { type: "task"; taskId: string }
  | { type: "resync" };

export type OutboxItem = {
  clientId: string;
  channelId: string;
  /** Корень ветки: по нему сообщение попадает в нужную ленту. */
  rootId: string | null;
  parentId: string | null;
  body: string;
  files: AttachmentView[];
  state: "sending" | "sent" | "failed";
  error?: string;
  /** Ответа сервера не было: сообщение могло и дойти. */
  unconfirmed?: boolean;
};
