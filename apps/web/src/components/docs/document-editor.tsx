"use client";

import { describeAppError } from "@teamspace/contracts";
import type { Editor, JSONContent } from "@tiptap/core";
import { EditorContent, useEditor } from "@tiptap/react";
import { ImagePlus } from "@/components/ui/icons";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/components/ui/cn";
import { useLive } from "@/components/live/live-provider";
import { useToast } from "@/components/ui/toast";
import { uploadFile } from "@/lib/chat/api";
import { cleanContent } from "@/lib/docs/content";
import { BLOCKS, EditorToolbar, SelectionMenu } from "./editor-menus";
import { documentExtensions } from "./extensions";

type Slash = { from: number; to: number; query: string; left: number; top: number };

const IMAGE_OPTION = {
  id: "image",
  label: "Изображение",
  words: "image картинка фото",
  icon: ImagePlus,
};

/** Команда «/» в начале абзаца: текст от косой черты до курсора. */
function slashAt(editor: Editor): Slash | null {
  const { $from, empty } = editor.state.selection;
  if (!empty || $from.parent.type.name !== "paragraph") return null;
  const match = /^\/([\p{L}\p{N} ]{0,20})$/u.exec($from.parent.textBetween(0, $from.parentOffset));
  if (!match) return null;
  const from = $from.start();
  const point = editor.view.coordsAtPos(from);
  const box = editor.view.dom.getBoundingClientRect();
  return {
    from,
    to: $from.pos,
    query: match[1] ?? "",
    left: point.left - box.left,
    top: point.bottom - box.top + 6,
  };
}

/** Просмотр содержимого без правки: версии и сравнение при конфликте. */
export function DocumentPreview({ content, label }: { content: JSONContent; label: string }) {
  const editor = useEditor({
    extensions: documentExtensions(""),
    content,
    editable: false,
    immediatelyRender: false,
    editorProps: { attributes: { class: "document-text", "aria-label": label } },
  });
  return <EditorContent editor={editor} />;
}

export function DocumentEditor({
  documentId,
  content,
  editable,
  status,
  onReady,
  onChange,
}: {
  documentId: string;
  content: JSONContent;
  editable: boolean;
  /** Состояние сохранения: закреплено вместе с панелью и видно при любой прокрутке. */
  status: ReactNode;
  onReady: (editor: Editor | null) => void;
  onChange: (content: JSONContent) => void;
}) {
  const { notify } = useToast();
  const { guest } = useLive();
  const [slash, setSlash] = useState<Slash | null>(null);
  const [active, setActive] = useState(0);
  const [uploading, setUploading] = useState(0);
  const picker = useRef<HTMLInputElement>(null);
  const uploads = useRef(new AbortController());

  const options = slash
    ? [...BLOCKS, ...(guest ? [] : [IMAGE_OPTION])].filter((block) =>
        `${block.label} ${block.words}`.toLowerCase().includes(slash.query.trim().toLowerCase()),
      )
    : [];

  // Обработчики редактора создаются один раз и читают последние значения через ссылку.
  const handlers = useRef({
    key: (event: KeyboardEvent): boolean => event.defaultPrevented,
    files: (files: File[], position?: number): boolean => files.length > 0 && position === -1,
    change: onChange,
  });

  const editor = useEditor({
    extensions: documentExtensions("Начните писать или нажмите «/» для команд"),
    content,
    editable,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: "document-text min-h-[40dvh]",
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": "Текст документа",
      },
      handleKeyDown: (_, event) => handlers.current.key(event),
      handlePaste: (_, event) => handlers.current.files([...(event.clipboardData?.files ?? [])]),
      handleDrop: (view, event, __, moved) =>
        !moved &&
        handlers.current.files(
          [...(event.dataTransfer?.files ?? [])],
          view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos,
        ),
    },
    onUpdate: ({ editor: current }) => handlers.current.change(cleanContent(current.getJSON())),
    onSelectionUpdate: ({ editor: current }) => setSlash(slashAt(current)),
    onTransaction: ({ editor: current, transaction }) => {
      if (!transaction.docChanged) return;
      setSlash(slashAt(current));
      setActive(0);
    },
    onBlur: () => setSlash(null),
  });

  function choose(index: number) {
    const block = options[index];
    if (!block || !slash || !editor) return;
    editor.chain().focus().deleteRange({ from: slash.from, to: slash.to }).run();
    setSlash(null);
    const command = BLOCKS.find((item) => item.id === block.id);
    if (command) command.run(editor);
    else picker.current?.click();
  }

  function insertImages(files: File[], position?: number): boolean {
    if (!editor || !editable || files.length === 0) return false;
    for (const file of files) {
      setUploading((count) => count + 1);
      void uploadFile(
        { kind: "document", id: documentId },
        file,
        uploads.current.signal,
        () => {},
      ).then((result) => {
        setUploading((count) => count - 1);
        if ("aborted" in result || editor.isDestroyed) return;
        if ("error" in result) {
          notify({
            tone: "error",
            title: `Не вставлено: ${file.name}`,
            description: describeAppError(result.error),
          });
          return;
        }
        const node = {
          type: "image",
          attrs: { attachmentId: result.file.id, alt: result.file.name },
        };
        const end = editor.state.doc.content.size;
        const at = Math.min(position ?? editor.state.selection.to, end);
        editor
          .chain()
          .insertContentAt(at, [node, { type: "paragraph" }])
          .run();
      });
    }
    return true;
  }

  function onKey(event: KeyboardEvent): boolean {
    if (!slash || options.length === 0 || event.isComposing) return false;
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (step) setActive((active + step + options.length) % options.length);
    else if (event.key === "Enter" || event.key === "Tab") choose(active);
    else if (event.key === "Escape") setSlash(null);
    else return false;
    event.preventDefault();
    return true;
  }

  useEffect(() => {
    handlers.current = { key: onKey, files: insertImages, change: onChange };
  });
  useEffect(() => {
    onReady(editor);
  }, [editor, onReady]);
  useEffect(() => {
    editor?.setEditable(editable, false);
  }, [editor, editable]);
  useEffect(() => {
    const controller = new AbortController();
    uploads.current = controller;
    return () => controller.abort();
  }, []);

  if (!editor) return <div className="min-h-[40dvh]" aria-busy="true" />;
  return (
    <div className="flex flex-col gap-5">
      {editable ? (
        <div className="bg-surface border-border sticky top-14 z-10 -mx-2 flex flex-wrap items-center justify-between gap-x-4 border-b px-1 py-1.5 lg:top-2">
          <EditorToolbar
            editor={editor}
            onImage={guest ? undefined : () => picker.current?.click()}
          />
          <div className="px-1 max-sm:order-first">{status}</div>
        </div>
      ) : null}
      <input
        ref={picker}
        type="file"
        multiple
        accept=".png,.jpg,.jpeg,.webp"
        aria-label="Выбрать изображения"
        tabIndex={-1}
        className="sr-only"
        onChange={(event) => {
          insertImages([...(event.target.files ?? [])]);
          event.target.value = "";
        }}
      />
      <div className="relative">
        <EditorContent editor={editor} />
        {editable ? <SelectionMenu editor={editor} /> : null}
        {slash && options.length > 0 ? (
          <ul
            role="listbox"
            aria-label="Вставить блок"
            style={{ left: slash.left, top: slash.top }}
            className="frost border-glass-line shadow-menu absolute z-20 max-h-72 w-60 overflow-y-auto rounded-[var(--radius-card)] border p-1.5"
          >
            {options.map((block, index) => (
              <li
                key={block.id}
                role="option"
                aria-selected={index === active}
                onMouseDown={(event) => {
                  event.preventDefault();
                  choose(index);
                }}
                className={cn(
                  "flex cursor-default items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm pointer-coarse:py-3",
                  index === active && "bg-surface-muted",
                )}
              >
                <block.icon className="text-muted size-4" aria-hidden="true" />
                {block.label}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {uploading > 0 ? (
        <p role="status" className="text-muted text-sm">
          Загружаем изображение…
        </p>
      ) : null}
    </div>
  );
}
