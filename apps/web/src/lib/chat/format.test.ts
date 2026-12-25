import { describe, expect, it } from "vitest";
import {
  decodeMentions,
  encodeMentions,
  formatDay,
  formatListTime,
  parseMessage,
  plural,
  previewText,
  suggestTaskTitle,
  isRead,
  quoteLine,
} from "./format";

const ANNA = "11111111-1111-4111-8111-111111111111";
const LIS = "22222222-2222-4222-8222-222222222222";
const members = [
  { user_id: ANNA, display_name: "Анна Ли" },
  { user_id: LIS, display_name: "Анна Лисицына" },
];

describe("parseMessage", () => {
  it("оставляет HTML и опасные схемы обычным текстом (A27)", () => {
    for (const body of [
      `<img src=x onerror="alert(1)">`,
      "javascript:alert(1)",
      "[нажми](javascript:alert(1))",
      "data:text/html,<script>alert(1)</script>",
    ]) {
      expect(parseMessage(body)).toEqual([{ type: "text", value: body }]);
    }
  });

  it("выделяет ссылки, код и упоминания", () => {
    expect(
      parseMessage(`Смотри https://ts.dev/a_(b). Код \`<b>\` <@${ANNA}>\n\`\`\`\nx = 1\n\`\`\``),
    ).toEqual([
      { type: "text", value: "Смотри " },
      { type: "link", value: "https://ts.dev/a_(b)" },
      { type: "text", value: ". Код " },
      { type: "code", value: "<b>" },
      { type: "text", value: " " },
      { type: "mention", value: ANNA },
      { type: "text", value: "\n" },
      { type: "pre", value: "x = 1" },
    ]);
  });

  it("не оставляет пустую строку после блока кода", () => {
    expect(parseMessage("```\nx\n```\nдалее")).toEqual([
      { type: "pre", value: "x" },
      { type: "text", value: "далее" },
    ]);
  });

  it("не создаёт ссылку внутри кода и из повреждённого адреса", () => {
    expect(parseMessage("`https://ts.dev`")).toEqual([{ type: "code", value: "https://ts.dev" }]);
    expect(parseMessage("https://[")).toEqual([{ type: "text", value: "https://[" }]);
  });
});

describe("упоминания", () => {
  it("различает имена с общим началом и возвращает исходный текст", () => {
    const text = "@Анна Лисицына и @Анна Ли, почта a@Анна Ли";
    const encoded = encodeMentions(text, members);
    expect(encoded).toBe(`<@${LIS}> и <@${ANNA}>, почта a@Анна Ли`);
    const names = new Map(members.map((member) => [member.user_id, member.display_name]));
    expect(decodeMentions(encoded, (id) => names.get(id) ?? "?")).toBe(text);
  });

  it("учитывает выбор среди одинаковых имён", () => {
    const twins = [...members, { user_id: "x", display_name: "Анна Ли" }];
    expect(encodeMentions("@Анна Ли", twins, new Map([["Анна Ли", LIS]]))).toBe(`<@${LIS}>`);
  });
});

describe("подписи", () => {
  it("название задачи берётся из первой строки и не длиннее 160", () => {
    expect(suggestTaskTitle("\n  Нет кнопки  \nподробности")).toBe("Нет кнопки");
    expect(suggestTaskTitle("я".repeat(300))).toHaveLength(160);
    expect(suggestTaskTitle("Нет адреса в письме. Проверьте шаблон.")).toBe("Нет адреса в письме");
    expect(suggestTaskTitle("Привет! Сможете обновить цены на сайте?")).toBe(
      "Сможете обновить цены на сайте?",
    );
    expect(suggestTaskTitle("Обновить версию 2.0 для т. д. и т. п.")).toBe(
      "Обновить версию 2.0 для т. д. и т. п",
    );
    expect(suggestTaskTitle("...")).toBe("...");
  });

  it("день считается в зоне профиля", () => {
    const now = new Date("2026-12-22T10:00:00Z");
    expect(formatDay("2026-12-21T22:30:00Z", "Europe/Moscow", now)).toBe("Сегодня");
    expect(formatDay("2026-12-21T22:30:00Z", "UTC", now)).toBe("Вчера");
    expect(formatDay("2026-03-05T12:00:00Z", "UTC", now)).toBe("5 марта");
  });

  it("склоняет количество", () => {
    expect([1, 3, 11, 21].map((n) => plural(n, "ответ", "ответа", "ответов"))).toEqual([
      "1 ответ",
      "3 ответа",
      "11 ответов",
      "21 ответ",
    ]);
  });
});

describe("список чатов", () => {
  const base = {
    kind: "general" as const,
    last_message_at: "2026-12-23T08:00:00Z",
    last_author_id: LIS,
    last_body: "Готово",
    last_deleted: false,
    last_file: null,
  };
  const nameOf = (id: string | null) =>
    members.find((member) => member.user_id === id)?.display_name ?? "Бывший участник";
  const preview = (change: Partial<Parameters<typeof previewText>[0]>) =>
    previewText({ ...base, ...change }, ANNA, nameOf);

  it("называет автора в канале и не повторяет его в личной переписке", () => {
    expect(preview({})).toBe("Анна: Готово");
    expect(preview({ kind: "direct" })).toBe("Готово");
    expect(preview({ kind: "direct", last_author_id: ANNA })).toBe("Вы: Готово");
  });

  it("сводит текст к одной строке без разметки и обрезанных упоминаний", () => {
    expect(preview({ last_body: `<@${ANNA}>\n\`код\`  и <@2222` })).toBe("Анна: @Анна Ли код и");
  });

  it("описывает файл, удалённое сообщение и пустой чат", () => {
    expect(preview({ last_body: "", last_file: "image/png" })).toBe("Анна: Фотография");
    expect(preview({ last_body: null, last_file: "application/pdf" })).toBe("Анна: Документ");
    expect(preview({ last_deleted: true })).toBe("Сообщение удалено");
    expect(preview({ last_message_at: null })).toBe("");
  });

  it("сокращает время до часов, дня недели или даты в поясе человека", () => {
    const now = new Date("2026-12-23T21:30:00Z");
    const at = (iso: string) => formatListTime(iso, "Europe/Moscow", now);
    expect(at("2026-12-23T21:10:00Z")).toBe("00:10");
    expect(at("2026-12-23T20:00:00Z")).toBe("ср");
    expect(at("2026-12-01T10:00:00Z")).toBe("1 дек.");
    expect(at("2025-12-31T10:00:00Z")).toBe("31.12.25");
  });
});

describe("цитаты и прочтение", () => {
  const nameOf = (id: string | null) =>
    members.find((member) => member.user_id === id)?.display_name ?? "Бывший участник";
  const quote = { id: "q", author_id: ANNA, body: "", deleted: false, file: null };

  it("показывает начало сообщения одной строкой", () => {
    expect(quoteLine({ ...quote, body: `<@${ANNA}>\n\n**да**` }, nameOf)).toBe("@Анна Ли **да**");
    expect(quoteLine({ ...quote, file: "image/webp" }, nameOf)).toBe("Фотография");
    expect(quoteLine({ ...quote, body: "секрет", deleted: true }, nameOf)).toBe(
      "Сообщение удалено",
    );
  });

  it("считает прочитанным всё до границы собеседника включительно", () => {
    const at = "2026-12-23T08:00:00.5+00:00";
    const border = { peer_read_at: at, peer_read_id: "b" };
    expect(isRead(border, { created_at: "2026-12-23T08:00:00+00:00", id: "z" })).toBe(true);
    expect(isRead(border, { created_at: at, id: "b" })).toBe(true);
    expect(isRead(border, { created_at: at, id: "c" })).toBe(false);
    expect(isRead(border, { created_at: "2026-12-23T08:00:00.51+00:00", id: "a" })).toBe(false);
    expect(isRead({ peer_read_at: null, peer_read_id: null }, { created_at: at, id: "a" })).toBe(
      false,
    );
  });
});
