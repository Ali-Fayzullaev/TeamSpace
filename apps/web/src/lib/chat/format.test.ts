import { describe, expect, it } from "vitest";
import {
  decodeMentions,
  encodeMentions,
  formatDay,
  parseMessage,
  plural,
  suggestTaskTitle,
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
