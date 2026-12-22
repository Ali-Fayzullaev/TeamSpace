import { describe, expect, it } from "vitest";
import { pickWorkspace } from "./last-workspace";

const items = [
  { slug: "old", archived: true },
  { slug: "studio", archived: false },
  { slug: "beacon", archived: false },
];

describe("pickWorkspace", () => {
  it("возвращает последнее открытое, даже если оно в архиве", () => {
    expect(pickWorkspace(items, "beacon")).toBe("beacon");
    expect(pickWorkspace(items, "old")).toBe("old");
  });

  it("без доступа к последнему берёт первое действующее", () => {
    expect(pickWorkspace(items, "closed")).toBe("studio");
    expect(pickWorkspace(items, undefined)).toBe("studio");
  });

  it("если остались только архивные, открывает архивное; без пространств — ничего", () => {
    expect(pickWorkspace(items.slice(0, 1), undefined)).toBe("old");
    expect(pickWorkspace([], "studio")).toBeNull();
  });
});
