"use client";

import type { Editor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import {
  Bold,
  Code,
  ExternalLink,
  Heading1,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Pilcrow,
  Quote,
  Redo2,
  SquareCode,
  Strikethrough,
  Underline,
  Undo2,
  Unlink,
  type LucideIcon,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { isSafeHref } from "@/lib/docs/content";

export type BlockCommand = {
  id: string;
  label: string;
  words: string;
  icon: LucideIcon;
  active: (editor: Editor) => boolean;
  run: (editor: Editor) => void;
};

const heading = (level: 1 | 2 | 3, icon: LucideIcon): BlockCommand => ({
  id: `h${level}`,
  label: `Заголовок ${level}`,
  words: `h${level} heading`,
  icon,
  active: (editor) => editor.isActive("heading", { level }),
  run: (editor) => editor.chain().focus().toggleHeading({ level }).run(),
});

export const BLOCKS: readonly BlockCommand[] = [
  {
    id: "text",
    label: "Текст",
    words: "абзац text paragraph",
    icon: Pilcrow,
    active: (editor) => editor.isActive("paragraph"),
    run: (editor) => editor.chain().focus().setParagraph().run(),
  },
  heading(1, Heading1),
  heading(2, Heading2),
  heading(3, Heading3),
  {
    id: "bullet",
    label: "Список",
    words: "маркированный bullet list",
    icon: List,
    active: (editor) => editor.isActive("bulletList"),
    run: (editor) => editor.chain().focus().toggleBulletList().run(),
  },
  {
    id: "ordered",
    label: "Нумерованный список",
    words: "ordered list",
    icon: ListOrdered,
    active: (editor) => editor.isActive("orderedList"),
    run: (editor) => editor.chain().focus().toggleOrderedList().run(),
  },
  {
    id: "tasks",
    label: "Чек-лист",
    words: "todo check задачи",
    icon: ListChecks,
    active: (editor) => editor.isActive("taskList"),
    run: (editor) => editor.chain().focus().toggleTaskList().run(),
  },
  {
    id: "quote",
    label: "Цитата",
    words: "quote",
    icon: Quote,
    active: (editor) => editor.isActive("blockquote"),
    run: (editor) => editor.chain().focus().toggleBlockquote().run(),
  },
  {
    id: "code",
    label: "Блок кода",
    words: "code",
    icon: SquareCode,
    active: (editor) => editor.isActive("codeBlock"),
    run: (editor) => editor.chain().focus().toggleCodeBlock().run(),
  },
  {
    id: "rule",
    label: "Разделитель",
    words: "hr линия",
    icon: Minus,
    active: () => false,
    run: (editor) => editor.chain().focus().setHorizontalRule().run(),
  },
];

function Tool({
  label,
  icon: Icon,
  active = false,
  disabled = false,
  onClick,
}: {
  label: string;
  icon: LucideIcon;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      // Нажатие не должно снимать выделение в тексте.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={cn(
        "grid size-9 shrink-0 place-items-center rounded-lg transition-colors duration-150 disabled:opacity-40 pointer-coarse:size-11",
        active ? "bg-primary-soft text-primary" : "text-muted enabled:hover:bg-surface-muted",
      )}
    >
      <Icon className="size-4" aria-hidden="true" />
    </button>
  );
}

export function EditorToolbar({ editor, onImage }: { editor: Editor; onImage: () => void }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      blocks: BLOCKS.map((block) => block.active(current)),
      undo: current.can().undo(),
      redo: current.can().redo(),
    }),
  });
  return (
    <div
      role="toolbar"
      aria-label="Форматирование"
      className="border-border bg-surface flex gap-0.5 overflow-x-auto rounded-[var(--radius-control)] border p-1"
    >
      <Tool
        label="Отменить"
        icon={Undo2}
        disabled={!state.undo}
        onClick={() => editor.chain().focus().undo().run()}
      />
      <Tool
        label="Вернуть"
        icon={Redo2}
        disabled={!state.redo}
        onClick={() => editor.chain().focus().redo().run()}
      />
      <span className="bg-border mx-1 w-px shrink-0" />
      {BLOCKS.map((block, index) => (
        <Tool
          key={block.id}
          label={block.label}
          icon={block.icon}
          active={state.blocks[index]}
          onClick={() => block.run(editor)}
        />
      ))}
      <Tool label="Изображение" icon={ImagePlus} onClick={onImage} />
    </div>
  );
}

/** Панель над выделенным текстом. */
export function SelectionMenu({ editor }: { editor: Editor }) {
  const [linking, setLinking] = useState(false);
  const [error, setError] = useState(false);
  const active = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current.isActive("bold"),
      italic: current.isActive("italic"),
      underline: current.isActive("underline"),
      strike: current.isActive("strike"),
      code: current.isActive("code"),
      link: current.isActive("link"),
    }),
  });

  function applyLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const raw = String(new FormData(event.currentTarget).get("href") ?? "").trim();
    const href = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`;
    if (!raw || !isSafeHref(href)) {
      setError(true);
      return;
    }
    editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
    setLinking(false);
  }

  return (
    <BubbleMenu
      editor={editor}
      options={{ placement: "top", offset: 8, onHide: () => setLinking(false) }}
      shouldShow={({ editor: current, from, to }) =>
        current.isEditable &&
        (from !== to || current.isActive("link")) &&
        !current.isActive("codeBlock") &&
        !current.isActive("image")
      }
      className="border-border bg-surface shadow-menu z-20 rounded-[var(--radius-control)] border p-1"
    >
      {linking ? (
        <form onSubmit={applyLink} className="flex items-center gap-1">
          <input
            name="href"
            autoFocus
            aria-label="Адрес ссылки"
            aria-invalid={error || undefined}
            placeholder="https://"
            defaultValue={String(editor.getAttributes("link").href ?? "")}
            onChange={() => setError(false)}
            onKeyDown={(event) => {
              if (event.key !== "Escape") return;
              event.stopPropagation();
              setLinking(false);
              editor.commands.focus();
            }}
            className={cn(
              "bg-background h-8 w-52 rounded-lg border px-2.5 text-sm outline-none pointer-coarse:text-base",
              error ? "border-danger" : "border-border focus:border-primary",
            )}
          />
          <Button type="submit" size="sm">
            Готово
          </Button>
        </form>
      ) : (
        <div role="toolbar" aria-label="Выделенный текст" className="flex gap-0.5">
          <Tool
            label="Полужирный"
            icon={Bold}
            active={active.bold}
            onClick={() => editor.chain().focus().toggleBold().run()}
          />
          <Tool
            label="Курсив"
            icon={Italic}
            active={active.italic}
            onClick={() => editor.chain().focus().toggleItalic().run()}
          />
          <Tool
            label="Подчёркнутый"
            icon={Underline}
            active={active.underline}
            onClick={() => editor.chain().focus().toggleUnderline().run()}
          />
          <Tool
            label="Зачёркнутый"
            icon={Strikethrough}
            active={active.strike}
            onClick={() => editor.chain().focus().toggleStrike().run()}
          />
          <Tool
            label="Код"
            icon={Code}
            active={active.code}
            onClick={() => editor.chain().focus().toggleCode().run()}
          />
          <Tool
            label="Ссылка"
            icon={Link2}
            active={active.link}
            onClick={() => {
              setError(false);
              setLinking(true);
            }}
          />
          {active.link ? (
            <>
              <Tool
                label="Открыть ссылку"
                icon={ExternalLink}
                onClick={() => {
                  const href: unknown = editor.getAttributes("link").href;
                  if (isSafeHref(href)) window.open(href, "_blank", "noopener,noreferrer");
                }}
              />
              <Tool
                label="Убрать ссылку"
                icon={Unlink}
                onClick={() => editor.chain().focus().extendMarkRange("link").unsetLink().run()}
              />
            </>
          ) : null}
        </div>
      )}
    </BubbleMenu>
  );
}
