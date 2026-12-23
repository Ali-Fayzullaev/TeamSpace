import { beforeEach, describe, expect, it } from "vitest";
import {
  PANELS_KEY,
  PANELS_SCRIPT,
  SMALL,
  applyPanel,
  savePanel,
  snapWidth,
  stepWidth,
} from "./panels";

const root = document.documentElement;
const run = () => new Function(PANELS_SCRIPT)();

beforeEach(() => {
  localStorage.clear();
  root.removeAttribute("style");
  for (const name of ["page", "chat", "chats"]) root.removeAttribute(`data-panel-${name}`);
});

describe("ширина панелей", () => {
  it("прилипает к узкой или остаётся в допустимых пределах", () => {
    expect(snapWidth("chats", 20)).toBe(SMALL);
    expect(snapWidth("chats", 150)).toBe(SMALL);
    expect(snapWidth("chats", 170)).toBe(240);
    expect(snapWidth("chats", 333.4)).toBe(333);
    expect(snapWidth("chats", 2000)).toBe(480);
  });

  it("с клавиатуры сворачивается и разворачивается одним шагом", () => {
    expect(stepWidth("chats", SMALL, 16)).toBe(240);
    expect(stepWidth("chats", SMALL, -16)).toBe(SMALL);
    expect(stepWidth("chats", 240, -16)).toBe(SMALL);
    expect(stepWidth("chats", 250, -16)).toBe(240);
    expect(stepWidth("chats", 320, 16)).toBe(336);
  });

  it("восстанавливается до отрисовки и сбрасывается", () => {
    savePanel("chats", 400);
    savePanel("page", SMALL);
    run();
    expect(root.style.getPropertyValue("--panel-chats")).toBe("400px");
    expect(root.dataset.panelChats).toBe("wide");
    expect(root.dataset.panelPage).toBe("small");
    applyPanel("chats", null);
    savePanel("chats", null);
    expect(root.dataset.panelChats).toBeUndefined();
    expect(localStorage.getItem(PANELS_KEY)).toBe(`{"page":${SMALL}}`);
  });

  it("не ломается на испорченных данных", () => {
    for (const bad of ["{", "null", `{"chats":"1px;color:red"}`, `{"chats":99999}`]) {
      localStorage.setItem(PANELS_KEY, bad);
      expect(run).not.toThrow();
      expect(root.dataset.panelChats).toBeUndefined();
    }
  });
});
