"use client";

import {
  REACTIONS,
  REACTION_LABELS,
  describeAppError,
  normalizeDbError,
  type Reaction,
} from "@teamspace/contracts";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  Copy,
  EyeOff,
  Link2,
  ListPlus,
  MessageSquareReply,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Reply,
  Trash2,
} from "@/components/ui/icons";
import { memo, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { failure, useToast } from "@/components/ui/toast";
import { decodeMentions, encodeMentions, formatTime, isRead, plural } from "@/lib/chat/format";
import type { LinkedTask, MessageView } from "@/lib/chat/types";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { Attachment } from "./attachment";
import { useChat } from "./chat-provider";
import { MentionTextarea } from "./mention-textarea";
import { HideMessageDialog, TaskFromMessageDialog } from "./message-dialogs";
import { MessageTask, TaskSuggestion, useTaskHint } from "./message-task";
import { PersonAvatar } from "./person-avatar";
import { personText } from "./person-tone";
import { Quote } from "./quote";
import { Receipt } from "./receipt";
import { RichText } from "./rich-text";

/** Пузырь сообщения: своё справа чёрное, чужое слева почти белое. Ночью цвета меняются местами. */
export const BUBBLE =
  "relative min-w-0 max-w-[min(85%,620px)] rounded-[20px] px-3.5 py-2 pointer-coarse:max-w-[calc(100%-5.25rem)]";
export const OWN_BUBBLE = "ink";
/** Отметка задачи висит на нижнем краю сообщения: место для неё есть и внутри, и под ним. */
const HANGING = "mb-4 pointer-coarse:mb-5.5";
const HANGING_BELOW = "min-w-[236px] pb-6 pointer-coarse:pb-7";
/** Под задачей есть реакции или ответы: отметка встаёт с ними в один ряд, пустой строки не остаётся. */
const HANGING_BESIDE = "min-w-[264px] pointer-coarse:min-w-[min(264px,100%)]";
const actionClass = "text-muted size-8! rounded-full pointer-coarse:size-11!";

type Props = {
  message: MessageView;
  compact?: boolean;
  highlighted?: boolean;
  /** Канал открыт для записи, и роль позволяет писать. */
  writable: boolean;
  inThread?: boolean;
  /** Гостю на этом сообщении показан первый шаг: кнопка «Создать задачу». */
  suggestTask?: boolean;
  onReply: (message: MessageView) => void;
  /** Открывает ветку. В самой ветке не нужен. */
  onThread?: (message: MessageView) => void;
  /** Ведёт к процитированному сообщению. */
  onJump: (messageId: string) => void;
};

export const MessageItem = memo(function MessageItem({
  message,
  compact = false,
  highlighted = false,
  writable,
  inThread = false,
  suggestTask = false,
  onReply,
  onThread,
  onJump,
}: Props) {
  const chat = useChat();
  const { nameOf, userId, slug, timezone, emit } = chat;
  const { notify } = useToast();
  const [editing, setEditing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [dialog, setDialog] = useState<"hide" | "task" | null>(null);
  const [hint, closeHint] = useTaskHint(userId);
  const [hadTask] = useState(message.task !== null);
  // Карточка видна сразу после ответа, не дожидаясь, пока лента перечитает сообщение.
  const [created, setCreated] = useState<LinkedTask | null>(null);
  const task = message.task ?? created;

  // «Ответить» и «Изменить» переводят фокус в поле ввода. Открытое меню удерживает фокус у себя,
  // поэтому действие выполняется после его закрытия.
  const afterMenu = useRef<(() => void) | null>(null);

  const author = nameOf(message.author_id);
  const own = message.author_id === userId;
  const direct = chat.isDirect(message.channel_id);
  // В личной переписке модерации нет: каждый удаляет только своё.
  const moderator = (chat.role === "owner" || chat.role === "admin") && !direct;
  const time = formatTime(message.created_at, timezone);
  const hidden = message.deleted_at !== null;
  // Галочки есть только в личной переписке: в канале читателей много, и отметка ничего бы не сказала.
  const peer =
    own && direct && !inThread && !hidden
      ? chat.channels.find((channel) => channel.id === message.channel_id)
      : undefined;

  async function react(emoji: string, active: boolean) {
    const { error } = await createSupabaseBrowserClient().rpc("set_reaction", {
      p_message: message.id,
      p_emoji: emoji,
      p_active: active,
    });
    if (error) {
      notify(failure("Реакция не сохранена", error, () => void react(emoji, active)));
    }
    emit({ type: "related", messageId: message.id });
  }

  async function copyText() {
    try {
      await navigator.clipboard.writeText(decodeMentions(message.body, nameOf));
      notify({ tone: "success", title: "Текст скопирован" });
    } catch {
      notify({ tone: "error", title: "Браузер не разрешил копирование" });
    }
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
            "data-[highlighted]:bg-surface-muted grid size-9 cursor-default place-items-center rounded-full text-lg outline-none pointer-coarse:size-11",
            mine(emoji) && "bg-primary-soft",
          )}
        >
          {emoji}
        </DropdownMenu.Item>
      ))}
    </div>
  );

  const suggested = suggestTask && !task && writable && !hidden && !editing;
  const stamp = `${message.edited_at ? "изменено " : ""}${time}`;
  // Время лежит в правом нижнем углу текста, а невидимая копия держит для него место в строке.
  const meta = (
    <span className="flex items-center gap-1">
      <time
        dateTime={message.created_at}
        className="text-muted tabular text-[11px] leading-4 whitespace-nowrap"
      >
        {stamp}
      </time>
      {peer ? <Receipt read={isRead(peer, message)} /> : null}
    </span>
  );
  const replies = onThread !== undefined && message.reply_count > 0;
  const beside = task !== null && (groups.length > 0 || replies);
  return (
    <article
      data-message={message.id}
      aria-label={`${author}, ${time}`}
      className={cn(
        "group flex items-end gap-1 px-3 transition-colors duration-300 md:px-4",
        own && "flex-row-reverse",
        compact ? "pt-1" : "pt-3",
        highlighted && "bg-primary/10 pb-0.5",
      )}
    >
      {own || direct ? null : compact ? (
        <span className="mr-1 w-9 shrink-0" />
      ) : (
        <PersonAvatar
          name={author}
          userId={message.author_id}
          className="mr-1 size-9 self-start text-xs"
        />
      )}
      <div
        onContextMenu={(event) => {
          // Правая кнопка и долгое нажатие открывают действия. У ссылок и выделенного текста своё меню.
          const target = event.target as Element;
          if (hidden || editing || target.closest("a, img, textarea")) return;
          if (window.getSelection()?.toString()) return;
          event.preventDefault();
          setMenuOpen(true);
        }}
        className={cn(
          BUBBLE,
          own ? OWN_BUBBLE : "bg-card",
          !compact && (own ? "rounded-tr-[6px]" : "rounded-tl-[6px]"),
          (task || suggested) && [HANGING, beside ? HANGING_BESIDE : HANGING_BELOW],
        )}
      >
        {own || direct || compact ? null : (
          <p className={cn("truncate text-[13px] leading-5 font-semibold", personText(author))}>
            {author}
          </p>
        )}
        {hidden ? (
          <p className="text-muted flex flex-wrap items-baseline justify-end gap-x-3 text-sm leading-[22px] italic">
            <span className="flex-1">
              {message.moderated ? "Сообщение скрыто модератором" : "Сообщение удалено"}
            </span>
            {meta}
          </p>
        ) : editing ? (
          <EditForm message={message} onDone={() => setEditing(false)} />
        ) : (
          <>
            {message.quote ? (
              <Quote quote={message.quote} own={own} onOpen={onJump} className="my-1 w-full" />
            ) : inThread && message.reply_to_user_id ? (
              <p className="text-muted text-xs">Ответ для {nameOf(message.reply_to_user_id)}</p>
            ) : null}
            {message.attachments.length > 0 ? (
              <div className="my-1 flex flex-wrap gap-1.5">
                {message.attachments.map((file) => (
                  <Attachment key={file.id} file={file} />
                ))}
              </div>
            ) : null}
            {message.body ? (
              <div className="relative">
                <RichText body={message.body} nameOf={nameOf} userId={userId}>
                  <span
                    aria-hidden="true"
                    data-text={stamp}
                    className={cn(
                      "tabular invisible ml-2.5 inline-block h-4 text-[11px] whitespace-nowrap before:content-[attr(data-text)]",
                      peer && "pr-[18px]",
                    )}
                  />
                </RichText>
                <span className="absolute right-0 bottom-0.5 flex">{meta}</span>
              </div>
            ) : (
              <p className="flex justify-end">{meta}</p>
            )}
          </>
        )}
        {task ? (
          <MessageTask
            key={task.id}
            task={task}
            writable={writable}
            fresh={!hadTask}
            takeFocus={created !== null}
          />
        ) : suggested ? (
          <TaskSuggestion hint={hint} onCloseHint={closeHint} onCreate={() => setDialog("task")} />
        ) : null}
        {groups.length > 0 ? (
          <ul
            aria-label="Реакции"
            className={cn("my-1 flex flex-wrap gap-1", beside && !replies && "pr-[150px]")}
          >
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
                    "tabular flex h-7 items-center gap-1.5 rounded-full border px-2 text-xs font-medium pointer-coarse:h-11 pointer-coarse:px-3",
                    mine(emoji)
                      ? "border-primary/50 bg-primary-soft text-primary"
                      : "border-border bg-surface-muted enabled:hover:border-border-strong",
                  )}
                >
                  <span aria-hidden="true">{emoji}</span>
                  {people.length}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {onThread && replies ? (
          <button
            type="button"
            onClick={() => onThread(message)}
            className="text-primary -mx-1.5 flex h-7 items-center gap-1.5 rounded-md px-1.5 text-xs font-medium hover:underline pointer-coarse:h-11"
          >
            <MessageSquareReply className="size-3.5" aria-hidden="true" />
            {plural(message.reply_count, "ответ", "ответа", "ответов")}
          </button>
        ) : null}
      </div>

      {hidden || editing ? null : (
        <div
          className={cn(
            // Отрицательный отступ: кнопки не раздвигают короткие сообщения.
            "-my-1 flex shrink-0 opacity-0 transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100 has-data-[state=open]:opacity-100 pointer-coarse:opacity-100",
            own && "flex-row-reverse",
          )}
        >
          {writable && !inThread ? (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Ответить"
              title="Ответить"
              className={cn(actionClass, "pointer-coarse:hidden")}
              onClick={() => onReply(message)}
            >
              <Reply className="size-4" aria-hidden="true" />
            </Button>
          ) : null}
          {writable && !task && !suggestTask ? (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Создать задачу"
              title="Создать задачу"
              className={cn(actionClass, "pointer-coarse:hidden")}
              onClick={() => setDialog("task")}
            >
              <ListPlus className="size-4" aria-hidden="true" />
            </Button>
          ) : null}
          <Menu open={menuOpen} onOpenChange={setMenuOpen}>
            <MenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Действия с сообщением"
                data-actions=""
                className={cn(actionClass, "pointer-coarse:-mx-1")}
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
                  {task ? null : (
                    <MenuItem
                      icon={<ListPlus className="size-4" />}
                      onSelect={() => setDialog("task")}
                    >
                      Создать задачу
                    </MenuItem>
                  )}
                  <MenuItem
                    icon={<Reply className="size-4" />}
                    onSelect={() => {
                      afterMenu.current = () => onReply(message);
                    }}
                  >
                    Ответить
                  </MenuItem>
                  {onThread ? (
                    <>
                      <MenuItem
                        icon={<MessageSquareReply className="size-4" />}
                        onSelect={() => {
                          afterMenu.current = () => onThread(message);
                        }}
                      >
                        Ответить в ветке
                      </MenuItem>
                      <MenuItem
                        icon={
                          message.pinned_at ? (
                            <PinOff className="size-4" />
                          ) : (
                            <Pin className="size-4" />
                          )
                        }
                        onSelect={() => void chat.pinMessage(message)}
                      >
                        {message.pinned_at ? "Открепить" : "Закрепить"}
                      </MenuItem>
                    </>
                  ) : null}
                </>
              ) : null}
              {message.body ? (
                <MenuItem icon={<Copy className="size-4" />} onSelect={() => void copyText()}>
                  Копировать текст
                </MenuItem>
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
        onCreated={(next) => {
          closeHint();
          setCreated(next);
        }}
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
  const form = useRef<HTMLFormElement>(null);

  // Поле у нижнего края ленты открывается целиком, вместе с кнопками.
  useEffect(() => {
    form.current?.scrollIntoView({ block: "nearest" });
  }, []);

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
      ref={form}
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      className="flex w-[min(460px,64vw)] flex-col gap-2 py-1"
    >
      <div className="border-border bg-card field-focus rounded-[var(--radius-control)] border">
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
