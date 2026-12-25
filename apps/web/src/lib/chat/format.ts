import type { ChatChannel, MessageView, QuoteView } from "./types";

/** Разбор текста сообщения в безопасные части. HTML не создаётся: части выводит React как текст. */
export type Segment =
  | { type: "text"; value: string }
  | { type: "code"; value: string }
  | { type: "pre"; value: string }
  | { type: "link"; value: string }
  | { type: "mention"; value: string };

const ID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
// Перевод строки сразу после блока кода поглощается: блок и так занимает отдельные строки.
const TOKEN = new RegExp(
  "```\\n?([\\s\\S]+?)\\n?```\\n?|`([^`\\n]+)`|<@(" + ID + ")>|(https?://[^\\s<>\"'`]+)",
  "g",
);

/** Ссылкой становится только корректный адрес http или https. */
function safeUrl(value: string): boolean {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

/** Точка или скобка после адреса относится к предложению, а не к ссылке. */
function trimUrl(value: string): string {
  let url = value.replace(/[.,;:!?]+$/, "");
  while (url.endsWith(")") && url.split(")").length > url.split("(").length) {
    url = url.slice(0, -1).replace(/[.,;:!?]+$/, "");
  }
  return url;
}

export function parseMessage(body: string): Segment[] {
  const segments: Segment[] = [];
  const text = (value: string) => {
    if (!value) return;
    const last = segments.at(-1);
    if (last?.type === "text") last.value += value;
    else segments.push({ type: "text", value });
  };
  let offset = 0;
  for (const match of body.matchAll(TOKEN)) {
    text(body.slice(offset, match.index));
    offset = match.index + match[0].length;
    const [whole, pre, code, mention, link] = match;
    if (pre !== undefined) segments.push({ type: "pre", value: pre });
    else if (code !== undefined) segments.push({ type: "code", value: code });
    else if (mention !== undefined) segments.push({ type: "mention", value: mention });
    else if (link !== undefined) {
      const url = trimUrl(link);
      if (safeUrl(url)) {
        segments.push({ type: "link", value: url });
        text(link.slice(url.length));
      } else text(whole);
    }
  }
  text(body.slice(offset));
  return segments;
}

type Person = { user_id: string; display_name: string };

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** «@Имя» из поля ввода → «<@id>». Выбранный из списка человек важнее однофамильца. */
export function encodeMentions(
  text: string,
  members: readonly Person[],
  chosen: ReadonlyMap<string, string> = new Map(),
): string {
  const ids = new Map<string, string>();
  for (const member of members) {
    if (!ids.has(member.display_name)) ids.set(member.display_name, member.user_id);
  }
  for (const [name, id] of chosen) ids.set(name, id);
  if (ids.size === 0) return text;
  // Сначала длинные имена: «Анна Ли» не должна сработать внутри «Анна Лисицына».
  const names = [...ids.keys()].sort((a, b) => b.length - a.length).map(escape);
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}_])@(${names.join("|")})(?![\\p{L}\\p{N}_])`, "gu");
  return text.replace(pattern, (whole, name: string) => {
    const id = ids.get(name);
    return id ? `<@${id}>` : whole;
  });
}

/** «<@id>» → «@Имя» для правки, предпросмотра и названия задачи. */
export function decodeMentions(body: string, nameOf: (id: string) => string): string {
  return body.replace(new RegExp(`<@(${ID})>`, "g"), (_, id: string) => `@${nameOf(id)}`);
}

/**
 * Название задачи: первое предложение первой непустой строки. Короткое приветствие пропускается,
 * остальной текст остаётся в сообщении, на которое ведёт карточка.
 */
export function suggestTaskTitle(plain: string): string {
  const line =
    plain
      .replace(/`/g, "")
      .split("\n")
      .map((part) => part.trim())
      .find(Boolean) ?? "";
  const title = (
    line.split(/(?<=[.!?…])\s+(?=[\p{Lu}«"])/u).find((part) => part.split(/\s+/).length > 2) ?? line
  ).replace(/[.…]+$/, "");
  return title.length > 160 ? `${title.slice(0, 159).trimEnd()}…` : title || line;
}

/** Текст сообщения одной строкой, без разметки. У файла без подписи — его вид. */
export function plainLine(
  body: string,
  file: string | null,
  nameOf: (id: string | null) => string,
): string {
  const text = decodeMentions(body, nameOf).replace(/`/g, "").replace(/\s+/g, " ").trim();
  return text || (file?.startsWith("image/") ? "Фотография" : "Документ");
}

export const quoteLine = (quote: QuoteView, nameOf: (id: string | null) => string) =>
  quote.deleted ? "Сообщение удалено" : plainLine(quote.body, quote.file, nameOf);

/** Собеседник дочитал до этого сообщения или дальше. */
export function isRead(
  channel: Pick<ChatChannel, "peer_read_at" | "peer_read_id">,
  message: Pick<MessageView, "created_at" | "id">,
): boolean {
  const { peer_read_at: at, peer_read_id: id } = channel;
  if (!at || !id) return false;
  return at === message.created_at ? message.id <= id : message.created_at < at;
}

/** Последнее сообщение одной строкой. База отдаёт начало текста, упоминание на краю бывает неполным. */
export function previewText(
  channel: Pick<
    ChatChannel,
    "kind" | "last_message_at" | "last_author_id" | "last_body" | "last_deleted" | "last_file"
  >,
  userId: string,
  nameOf: (id: string | null) => string,
): string {
  if (!channel.last_message_at) return "";
  if (channel.last_deleted) return "Сообщение удалено";
  const body = (channel.last_body ?? "").replace(/<(@[0-9a-f-]*)?$/, "");
  const line = plainLine(body, channel.last_file, nameOf);
  if (channel.last_author_id === userId) return `Вы: ${line}`;
  // В личной переписке второй человек и так назван в заголовке строки.
  return channel.kind === "direct"
    ? line
    : `${nameOf(channel.last_author_id).split(" ")[0]}: ${line}`;
}

/** Время в списке чатов: сегодня — часы, на неделе — день, раньше — дата. */
export function formatListTime(iso: string, timezone: string, now = new Date()): string {
  const day = dayKey(iso, timezone);
  const today = dayKey(now, timezone);
  if (day === today) return formatTime(iso, timezone);
  const options: Intl.DateTimeFormatOptions =
    Date.parse(today) - Date.parse(day) < 7 * 86_400_000
      ? { weekday: "short" }
      : day.slice(0, 4) === today.slice(0, 4)
        ? { day: "numeric", month: "short" }
        : { day: "2-digit", month: "2-digit", year: "2-digit" };
  return new Intl.DateTimeFormat("ru-RU", { ...options, timeZone: timezone }).format(new Date(iso));
}

export function formatBytes(bytes: number): string {
  const number = (value: number) =>
    new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 }).format(value);
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${number(bytes / 1024)} КБ`;
  return `${number(bytes / 1024 / 1024)} МБ`;
}

export function formatTime(iso: string, timezone: string): string {
  return new Intl.DateTimeFormat("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: timezone,
  }).format(new Date(iso));
}

export function dayKey(iso: string | Date, timezone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date(iso));
}

export function formatDay(iso: string, timezone: string, now = new Date()): string {
  const day = dayKey(iso, timezone);
  if (day === dayKey(now, timezone)) return "Сегодня";
  if (day === dayKey(new Date(now.getTime() - 86_400_000), timezone)) return "Вчера";
  return new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "long",
    year: day.slice(0, 4) === dayKey(now, timezone).slice(0, 4) ? undefined : "numeric",
    timeZone: timezone,
  }).format(new Date(iso));
}

/** Русское склонение: 1 ответ, 2 ответа, 5 ответов. */
export function plural(count: number, one: string, few: string, many: string): string {
  const rule = new Intl.PluralRules("ru").select(count);
  return `${count} ${rule === "one" ? one : rule === "few" ? few : many}`;
}
