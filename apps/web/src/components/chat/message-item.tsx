"use client";

import {
  REACTIONS,
  REACTION_LABELS,
  TASK_STATUS_LABELS,
  describeAppError,
  normalizeDbError,
  type Reaction,
} from "@teamspace/contracts";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  EyeOff,
  Link2,
  ListPlus,
  MessageSquareReply,
  MoreHorizontal,
  Pencil,
  SmilePlus,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { memo, useRef, useState } from "react";
import { StatusIcon } from "@/components/tasks/bits";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { decodeMentions, encodeMentions, formatTime, plural } from "@/lib/chat/format";
import type { MessageView } from "@/lib/chat/types";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { Attachment } from "./attachment";
import { useChat } from "./chat-provider";
import { MentionTextarea } from "./mention-textarea";
import { HideMessageDialog, TaskFromMessageDialog } from "./message-dialogs";
import { PersonAvatar } from "./person-avatar";
import { RichText } from "./rich-text";

type Props = {
  message: MessageView;
  compact?: boolean;
  highlighted?: boolean;
  /** Канал открыт для записи, и роль позволяет писать. */
  writable: boolean;
  inThread?: boolean;
  onReply: (message: MessageView) => void;
};

export const MessageItem = memo(function MessageItem({
  message,
  compact = false,
  highlighted = false,
  writable,
  inThread = false,
  onReply,
}: Props) {
  const chat = useChat();
  const { nameOf, userId, slug, timezone, emit } = chat;
  const { notify } = useToast();
  const [editing, setEditing] = useState(false);
  const [dialog, setDialog] = useState<"hide" | "task" | null>(null);

  // «Ответить» и «Изменить» переводят фокус в поле ввода. Открытое меню удерживает фокус у себя,
  // поэтому действие выполняется после его закрытия.
  const afterMenu = useRef<(() => void) | null>(null);

  const author = nameOf(message.author_id);
  const own = message.author_id === userId;
  // В личной переписке модерации нет: каждый удаляет только своё.
  const moderator =
    (chat.role === "owner" || chat.role === "admin") && !chat.isDirect(message.channel_id);
  const time = formatTime(message.created_at, timezone);
  const hidden = message.deleted_at !== null;

  async function react(emoji: string, active: boolean) {
    const { error } = await createSupabaseBrowserClient().rpc("set_reaction", {
      p_message: message.id,
      p_emoji: emoji,
      p_active: active,
    });
    if (error) {
      notify({
        tone: "error",
        title: "Реакция не сохранена",
        description: describeAppError(normalizeDbError(error)),
      });
    }
    emit({ type: "related", messageId: message.id });
  }

  async function copyLink() {
    const url = `${window.location.origin}/w/${slug}/chat/${message.channel_id}?message=${message.id}`;
    try {
      await navigator.clipboard.writeText(url);
      notify({ tone: "success", title: "Ссылка скопирована" });
    } catch {
      notify({ tone: "error", title: "Браузер не разрешил копирование", description: url });
    }
  }

  const mine = (emoji: string) =>
    message.reactions.some((item) => item.emoji === emoji && item.user_id === userId);
  const groups = REACTIONS.flatMap((emoji) => {
    const people = message.reactions.filter((item) => item.emoji === emoji);
    return people.length > 0 ? [{ emoji, people }] : [];
  });

  const picker = (
    <div className="flex gap-0.5">
      {REACTIONS.map((emoji: Reaction) => (
        <DropdownMenu.Item
          key={emoji}
          aria-label={`${REACTION_LABELS[emoji]}${mine(emoji) ? ", снять" : ""}`}
          onSelect={() => void react(emoji, !mine(emoji))}
          className={cn(
            "data-[highlighted]:bg-surface-muted grid size-9 cursor-default place-items-center rounded-lg text-lg outline-none pointer-coarse:size-11",
            mine(emoji) && "bg-primary-soft",
          )}
        >
          {emoji}
        </DropdownMenu.Item>
      ))}
    </div>
  );

  const actionClass = "text-muted size-8 rounded-lg";
  return (
    <article
      data-message={message.id}
      aria-label={`${author}, ${time}`}
      className={cn(
        "group hover:bg-surface-muted/50 relative flex gap-3 px-4 md:px-5",
        compact ? "py-0.5" : "pt-2 pb-0.5",
        highlighted && "bg-primary-soft/70",
      )}
    >
      {compact ? (
        <time
          dateTime={message.created_at}
          className="text-muted tabular w-9 shrink-0 text-center text-[10px] leading-[22px] opacity-0 group-hover:opacity-100"
        >
          {time}
        </time>
      ) : (
        <PersonAvatar name={author} userId={message.author_id} className="mt-0.5" />
      )}
      <div className={cn("min-w-0 flex-1", !hidden && "pointer-coarse:pr-9")}>
        {compact ? null : (
          <p className="flex items-baseline gap-2 text-sm">
            <span className="truncate font-semibold">{author}</span>
            <time dateTime={message.created_at} className="text-muted tabular shrink-0 text-xs">
              {time}
            </time>
          </p>
        )}
        {hidden ? (
          <p className="text-muted text-sm italic">
            {message.moderated ? "Сообщение скрыто модератором" : "Сообщение удалено"}
          </p>
        ) : editing ? (
          <EditForm message={message} onDone={() => setEditing(false)} />
        ) : (
          <>
            {inThread && message.reply_to_user_id ? (
              <p className="text-muted text-xs">Ответ для {nameOf(message.reply_to_user_id)}</p>
            ) : null}
            {message.body ? <RichText body={message.body} nameOf={nameOf} userId={userId} /> : null}
            {message.edited_at ? <span className="text-muted text-xs">Изменено</span> : null}
            {message.attachments.length > 0 ? (
              <div className="mt-1.5 flex flex-wrap gap-2">
                {message.attachments.map((file) => (
                  <Attachment key={file.id} file={file} />
                ))}
              </div>
            ) : null}
          </>
        )}
        {message.task ? (
          <Link
            href={`/w/${slug}/tasks/${message.task.id}`}
            className="border-border bg-surface hover:border-primary/50 mt-1.5 flex w-fit max-w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs pointer-coarse:min-h-11"
          >
            <StatusIcon status={message.task.status} />
            <span className="tabular shrink-0 font-semibold">
              {message.task.projectKey}-{message.task.number}
            </span>
            <span className="truncate">{message.task.title}</span>
            <span className="text-muted shrink-0">{TASK_STATUS_LABELS[message.task.status]}</span>
          </Link>
        ) : null}
        {groups.length > 0 ? (
          <ul aria-label="Реакции" className="mt-1.5 flex flex-wrap gap-1.5">
            {groups.map(({ emoji, people }) => (
              <li key={emoji}>
                <button
                  type="button"
                  disabled={!writable}
                  aria-pressed={mine(emoji)}
                  aria-label={`${REACTION_LABELS[emoji]}: ${people.length}`}
                  title={people.map((item) => nameOf(item.user_id)).join(", ")}
                  onClick={() => void react(emoji, !mine(emoji))}
                  className={cn(
                    "tabular flex h-7 items-center gap-1.5 rounded-full border px-2 text-xs font-medium pointer-coarse:h-9 pointer-coarse:px-3",
                    mine(emoji)
                      ? "border-primary/50 bg-primary-soft text-primary"
                      : "border-border bg-surface enabled:hover:border-muted",
                  )}
                >
                  <span aria-hidden="true">{emoji}</span>
                  {people.length}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {!inThread && message.reply_count > 0 ? (
          <button
            type="button"
            onClick={() => onReply(message)}
            className="text-primary hover:bg-primary-soft mt-1 -ml-1.5 flex h-7 items-center gap-1.5 rounded-md px-1.5 text-xs font-medium pointer-coarse:h-11"
          >
            <MessageSquareReply className="size-3.5" aria-hidden="true" />
            {plural(message.reply_count, "ответ", "ответа", "ответов")}
          </button>
        ) : null}
      </div>

      {hidden || editing ? null : (
        <div
          className={cn(
            "absolute right-3 flex opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 has-data-[state=open]:opacity-100",
            "pointer-fine:border-border pointer-fine:bg-surface pointer-fine:shadow-menu pointer-fine:-top-3 pointer-fine:rounded-[var(--radius-control)] pointer-fine:border pointer-fine:p-0.5",
            "pointer-coarse:top-0 pointer-coarse:right-1 pointer-coarse:opacity-100",
          )}
        >
          {writable ? (
            <>
              <Menu>
                <MenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Поставить реакцию"
                    className={cn(actionClass, "pointer-coarse:hidden")}
                  >
                    <SmilePlus className="size-4" aria-hidden="true" />
                  </Button>
                </MenuTrigger>
                <MenuContent label="Реакции">{picker}</MenuContent>
              </Menu>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Ответить"
                className={cn(actionClass, "pointer-coarse:hidden")}
                onClick={() => onReply(message)}
              >
                <MessageSquareReply className="size-4" aria-hidden="true" />
              </Button>
            </>
          ) : null}
          <Menu>
            <MenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Действия с сообщением"
                className={cn(actionClass, "pointer-coarse:size-11")}
              >
                <MoreHorizontal className="size-4" aria-hidden="true" />
              </Button>
            </MenuTrigger>
            <MenuContent
              label="Действия с сообщением"
              onCloseAutoFocus={(event) => {
                const action = afterMenu.current;
                if (!action) return;
                afterMenu.current = null;
                event.preventDefault();
                action();
              }}
            >
              {writable ? (
                <>
                  {picker}
                  <MenuSeparator />
                  <MenuItem
                    icon={<MessageSquareReply className="size-4" />}
                    onSelect={() => {
                      afterMenu.current = () => onReply(message);
                    }}
                  >
                    Ответить
                  </MenuItem>
                  {message.task ? null : (
                    <MenuItem
                      icon={<ListPlus className="size-4" />}
                      onSelect={() => setDialog("task")}
                    >
                      Создать задачу
                    </MenuItem>
                  )}
                </>
              ) : null}
              <MenuItem icon={<Link2 className="size-4" />} onSelect={() => void copyLink()}>
                Копировать ссылку
              </MenuItem>
              {writable && own && message.body ? (
                <MenuItem
                  icon={<Pencil className="size-4" />}
                  onSelect={() => {
                    afterMenu.current = () => setEditing(true);
                  }}
                >
                  Изменить
                </MenuItem>
              ) : null}
              {writable && (own || moderator) ? (
                <>
                  <MenuSeparator />
                  <MenuItem
                    danger
                    icon={own ? <Trash2 className="size-4" /> : <EyeOff className="size-4" />}
                    onSelect={() => setDialog("hide")}
                  >
                    {own ? "Удалить" : "Скрыть сообщение"}
                  </MenuItem>
                </>
              ) : null}
            </MenuContent>
          </Menu>
        </div>
      )}
      <HideMessageDialog
        message={message}
        own={own}
        open={dialog === "hide"}
        onOpenChange={(open) => setDialog(open ? "hide" : null)}
      />
      <TaskFromMessageDialog
        message={message}
        open={dialog === "task"}
        onOpenChange={(open) => setDialog(open ? "task" : null)}
      />
    </article>
  );
});

function EditForm({ message, onDone }: { message: MessageView; onDone: () => void }) {
  const { members, nameOf, emit } = useChat();
  const [text, setText] = useState(() => decodeMentions(message.body, nameOf));
  const [chosen] = useState(() => new Map<string, string>());
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (!text.trim() || pending) return;
    setPending(true);
    setError(null);
    const { error: rpcError } = await createSupabaseBrowserClient().rpc("edit_message", {
      p_message: message.id,
      p_expected_revision: message.revision,
      p_body: encodeMentions(text, members, chosen).trim(),
    });
    setPending(false);
    emit({ type: "related", messageId: message.id });
    if (rpcError) setError(describeAppError(normalizeDbError(rpcError)));
    else onDone();
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      className="mt-1 flex flex-col gap-2"
    >
      <div className="border-border bg-surface field-focus rounded-[var(--radius-control)] border">
        <MentionTextarea
          value={text}
          channelId={message.channel_id}
          onValue={setText}
          onSubmit={() => void save()}
          onChoose={(name, id) => chosen.set(name, id)}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.stopPropagation();
            onDone();
          }}
          aria-label="Текст сообщения"
          autoFocus
        />
      </div>
      {error ? (
        <p role="alert" className="text-danger text-xs">
          {error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" size="sm" loading={pending} disabled={!text.trim()}>
          Сохранить
        </Button>
        <Button size="sm" variant="secondary" onClick={onDone}>
          Отмена
        </Button>
      </div>
    </form>
  );
}
