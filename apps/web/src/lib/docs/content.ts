import type { JSONContent } from "@tiptap/core";

/** Адрес ссылки, который не может выполнить код. То же правило проверяет база. */
export function isSafeHref(href: unknown): href is string {
  return typeof href === "string" && /^(https?:\/\/|mailto:)\S+$/i.test(href);
}

export const EMPTY_DOCUMENT: JSONContent = { type: "doc", content: [{ type: "paragraph" }] };

const ATTRS: Record<string, readonly string[]> = {
  heading: ["level"],
  orderedList: ["start"],
  taskItem: ["checked"],
  codeBlock: ["language"],
  image: ["attachmentId", "alt"],
};

/**
 * Приводит JSON редактора к виду, который хранит база: только разрешённые атрибуты,
 * без пустых значений и небезопасных ссылок. Одинаковый текст всегда даёт одинаковый JSON.
 */
export function cleanContent(node: JSONContent): JSONContent {
  const result: JSONContent = { type: node.type };
  const attrs = Object.fromEntries(
    (ATTRS[node.type ?? ""] ?? [])
      .map((name) => [name, node.attrs?.[name] as unknown] as const)
      .filter(([, value]) => value !== null && value !== undefined && value !== ""),
  );
  if (Object.keys(attrs).length > 0) result.attrs = attrs;
  if (node.text !== undefined) result.text = node.text;
  const marks = (node.marks ?? []).flatMap((mark) => {
    if (mark.type !== "link") return [{ type: mark.type }];
    const href: unknown = mark.attrs?.href;
    return isSafeHref(href) ? [{ type: "link", attrs: { href } }] : [];
  });
  if (marks.length > 0) result.marks = marks;
  if (node.content) result.content = node.content.map(cleanContent);
  return result;
}

/** Сравнение без учёта порядка ключей: база возвращает jsonb в своём порядке. */
export function sameContent(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const left = Object.entries(a);
  const right = b as Record<string, unknown>;
  return (
    left.length === Object.keys(b).length &&
    left.every(([key, value]) => key in right && sameContent(value, right[key]))
  );
}

export type OutlineItem = { index: number; level: number; text: string };

/** Содержание документа. index — порядковый номер заголовка. */
export function outlineOf(content: JSONContent): OutlineItem[] {
  const items: OutlineItem[] = [];
  const text = (node: JSONContent): string => node.text ?? (node.content ?? []).map(text).join("");
  const walk = (node: JSONContent) => {
    if (node.type === "heading") {
      const level: unknown = node.attrs?.level;
      items.push({
        index: items.length,
        level: typeof level === "number" ? level : 1,
        text: text(node),
      });
    } else node.content?.forEach(walk);
  };
  walk(content);
  return items.filter((item) => item.text.trim() !== "");
}
