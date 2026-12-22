"use client";

import { Node } from "@tiptap/core";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import Link from "@tiptap/extension-link";
import { Placeholder } from "@tiptap/extensions";
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useEffect, useState } from "react";
import { cn } from "@/components/ui/cn";
import { signAttachment } from "@/lib/chat/api";
import { isSafeHref } from "@/lib/docs/content";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function ImageView({ node, selected }: ReactNodeViewProps) {
  const id = String(node.attrs.attachmentId ?? "");
  const alt = String(node.attrs.alt ?? "");
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    void signAttachment(id).then((result) => {
      if (!active) return;
      if ("url" in result) setUrl(result.url);
      else setFailed(true);
    });
    return () => {
      active = false;
    };
  }, [id]);
  return (
    <NodeViewWrapper
      className={cn(
        "border-border bg-surface-muted my-4 overflow-hidden rounded-[var(--radius-control)] border",
        selected && "ring-primary ring-2",
      )}
    >
      {url && !failed ? (
        // Подписанная ссылка живёт минуту: оптимизатор Next её кешировать не должен.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt={alt}
          onError={() => setFailed(true)}
          className="mx-auto max-h-[560px] max-w-full"
        />
      ) : (
        <p className="text-muted px-4 py-10 text-center text-sm">
          {failed ? "Изображение недоступно" : "Загружаем изображение…"}
        </p>
      )}
    </NodeViewWrapper>
  );
}

/** Изображение хранит только id вложения: ссылка выдаётся при показе и после проверки прав. */
const DocumentImage = Node.create({
  name: "image",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes() {
    return { attachmentId: { default: null }, alt: { default: null } };
  },
  // Из буфера берётся только наше вложение по id: внешние картинки <img> не загружаются.
  parseHTML() {
    return [
      {
        tag: "figure[data-attachment]",
        getAttrs: (element) => {
          const attachmentId = element.getAttribute("data-attachment") ?? "";
          return UUID.test(attachmentId)
            ? { attachmentId, alt: element.getAttribute("data-alt") }
            : false;
        },
      },
    ];
  },
  renderHTML({ node }) {
    return [
      "figure",
      {
        "data-attachment": String(node.attrs.attachmentId ?? ""),
        "data-alt": String(node.attrs.alt ?? ""),
      },
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(ImageView);
  },
});

/** Набор совпадает со списком разрешённых узлов в базе (private.document_node_text). */
export function documentExtensions(placeholder: string) {
  return [
    StarterKit.configure({ heading: { levels: [1, 2, 3] }, link: false, trailingNode: false }),
    Link.extend({
      addAttributes() {
        return { href: { default: null } };
      },
    }).configure({
      openOnClick: false,
      autolink: true,
      defaultProtocol: "https",
      HTMLAttributes: { rel: "noopener noreferrer nofollow", target: "_blank" },
      isAllowedUri: (url) => isSafeHref(url),
    }),
    TaskList,
    TaskItem.configure({ nested: true }),
    DocumentImage,
    Placeholder.configure({ placeholder }),
  ];
}
