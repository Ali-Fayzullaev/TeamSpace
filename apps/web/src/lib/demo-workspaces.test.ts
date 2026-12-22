import { describe, expect, it } from "vitest";
import { findDemoWorkspace } from "./demo-workspaces";

describe("findDemoWorkspace", () => {
  it("возвращает демо-пространство по известному slug", () => {
    expect(findDemoWorkspace("studio-sever")).toEqual({
      slug: "studio-sever",
      name: "Студия Север",
    });
  });

  it("не раскрывает неизвестные или чужие пространства", () => {
    expect(findDemoWorkspace("missing")).toBeNull();
    expect(findDemoWorkspace("__proto__")).toBeNull();
  });
});
