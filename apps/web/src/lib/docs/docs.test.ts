import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppErrorCode } from "@teamspace/contracts";
import { cleanContent, outlineOf, sameContent } from "./content";
import { DocumentSaver, type SaveResult } from "./saver";

const body = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});
const failure = (code: AppErrorCode): SaveResult => ({ error: { code, detail: null } });

describe("содержимое", () => {
  it("убирает опасные ссылки, лишние и пустые атрибуты", () => {
    expect(
      cleanContent({
        type: "paragraph",
        attrs: { onclick: "x" },
        content: [
          { type: "text", text: "a", marks: [{ type: "link", attrs: { href: "javascript:1" } }] },
          {
            type: "text",
            text: "b",
            marks: [{ type: "link", attrs: { href: "https://a.b", target: "_blank" } }],
          },
        ],
      }),
    ).toEqual({
      type: "paragraph",
      content: [
        { type: "text", text: "a" },
        { type: "text", text: "b", marks: [{ type: "link", attrs: { href: "https://a.b" } }] },
      ],
    });
    expect(cleanContent({ type: "codeBlock", attrs: { language: null } })).toEqual({
      type: "codeBlock",
    });
  });

  it("сравнивает без учёта порядка ключей и строит содержание", () => {
    expect(sameContent({ a: 1, b: [1, 2] }, { b: [1, 2], a: 1 })).toBe(true);
    expect(sameContent({ a: 1 }, { a: 1, b: undefined })).toBe(false);
    const heading = {
      type: "heading",
      attrs: { level: 2 },
      content: [{ type: "text", text: "Цель" }],
    };
    expect(outlineOf({ type: "doc", content: [heading, { type: "heading" }] })).toEqual([
      { index: 0, level: 2, text: "Цель" },
    ]);
  });
});

describe("DocumentSaver", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function setup(...results: SaveResult[]) {
    let revision = 1;
    const save = vi.fn(async (): Promise<SaveResult> => {
      await new Promise((done) => setTimeout(done, 100));
      return results.shift() ?? { revision: ++revision, savedAt: "t" };
    });
    const onUnsaved = vi.fn();
    const saver = new DocumentSaver({
      title: "Т",
      content: body("0"),
      revision: 1,
      savedAt: "t",
      save,
      onUnsaved,
    });
    return { saver, save, onUnsaved };
  }

  it("сохраняет через 800 мс после последней правки", async () => {
    const { saver, save } = setup();
    saver.change({ content: body("1") });
    await vi.advanceTimersByTimeAsync(700);
    saver.change({ content: body("2") });
    await vi.advanceTimersByTimeAsync(790);
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(save).toHaveBeenCalledExactlyOnceWith({ title: "Т", content: body("2") }, 1, false);
    expect(saver.getState()).toMatchObject({ status: "saved", revision: 2 });
  });

  it("не запускает второе сохранение, пока идёт первое", async () => {
    const { saver, save } = setup();
    saver.change({ content: body("1") });
    await vi.advanceTimersByTimeAsync(850);
    saver.change({ content: body("2") });
    const done = saver.flush();
    expect(save).toHaveBeenCalledTimes(1);
    await vi.runAllTimersAsync();
    expect(await done).toBe(true);
    expect(save).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenLastCalledWith({ title: "Т", content: body("2") }, 2, false);
  });

  it("при конфликте останавливается и хранит текст", async () => {
    const { saver, save, onUnsaved } = setup(failure("CONFLICT"));
    saver.change({ content: body("моё") });
    await vi.runAllTimersAsync();
    expect(saver.getState().status).toBe("conflict");
    saver.change({ content: body("моё ещё") });
    await vi.runAllTimersAsync();
    expect(save).toHaveBeenCalledTimes(1);
    expect(saver.getDraft().content).toEqual(body("моё ещё"));
    expect(onUnsaved).toHaveBeenLastCalledWith({ title: "Т", content: body("моё ещё") }, 1);
    expect(await saver.flush(true)).toBe(false);
  });

  it("повторяет после временного сбоя", async () => {
    const { saver, save } = setup(failure("TEMPORARY_FAILURE"));
    saver.change({ content: body("1") });
    const first = saver.flush();
    await vi.advanceTimersByTimeAsync(150);
    expect(await first).toBe(false);
    expect(saver.getState().status).toBe("error");
    await vi.runAllTimersAsync();
    expect(save).toHaveBeenCalledTimes(2);
    expect(saver.getState().status).toBe("saved");
  });

  it("явное сохранение уходит и без правок", async () => {
    const { saver, save } = setup();
    const done = saver.flush(true);
    await vi.runAllTimersAsync();
    expect(await done).toBe(true);
    expect(save).toHaveBeenCalledExactlyOnceWith({ title: "Т", content: body("0") }, 1, true);
  });
});
