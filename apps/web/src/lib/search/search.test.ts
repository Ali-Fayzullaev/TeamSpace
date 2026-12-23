import { describe, expect, it } from "vitest";
import { isSearchable, resultHref, splitSnippet, type SearchResult } from "./api";

const result = (patch: Partial<SearchResult>): SearchResult => ({
  id: "1",
  kind: "task",
  title: null,
  snippet: null,
  projectKey: null,
  number: null,
  status: null,
  authorId: null,
  channelId: null,
  channelName: null,
  peerId: null,
  updatedAt: "",
  archived: false,
  cursor: null,
  ...patch,
});

describe("поиск", () => {
  it("выделяет совпадения и оставляет разметку обычным текстом", () => {
    expect(splitSnippet("до \u0002кнопка\u0003 <img onerror=x> \u0002заказа\u0003")).toEqual([
      { text: "до ", match: false },
      { text: "кнопка", match: true },
      { text: " <img onerror=x> ", match: false },
      { text: "заказа", match: true },
    ]);
  });

  it("не отправляет одну букву, но принимает номер задачи", () => {
    expect(isSearchable(" к ")).toBe(false);
    expect(isSearchable("ко")).toBe(true);
    expect(isSearchable("7")).toBe(true);
  });

  it("ведёт к найденному объекту", () => {
    expect(resultHref("team", result({}))).toBe("/w/team/tasks/1");
    expect(resultHref("team", result({ kind: "document" }))).toBe("/w/team/docs/1");
    expect(resultHref("team", result({ kind: "message", channelId: "9" }))).toBe(
      "/w/team/chat/9?message=1",
    );
  });
});
