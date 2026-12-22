import { describe, expect, it } from "vitest";
import { safeInternalPath } from "./safe-redirect";

describe("safeInternalPath", () => {
  it("сохраняет внутренний путь с параметрами", () => {
    expect(safeInternalPath("/w/studio/projects?view=list#top")).toBe(
      "/w/studio/projects?view=list#top",
    );
  });

  it.each([
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "/\t/evil.example",
    "/\n/evil.example",
    "/.//evil.example",
    "javascript:alert(1)",
    "",
    null,
    undefined,
  ])("отклоняет %j", (value) => {
    expect(safeInternalPath(value)).toBe("/workspaces");
  });
});
