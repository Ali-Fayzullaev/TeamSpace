import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { ThemeProvider, useTheme } from "./theme-provider";
import { THEME_STORAGE_KEY } from "./constants";

function Probe() {
  const { preference, resolved, setPreference } = useTheme();
  return (
    <div>
      <p data-testid="preference">{preference}</p>
      <p data-testid="resolved">{resolved}</p>
      <button type="button" onClick={() => setPreference("dark")}>
        Тёмная
      </button>
      <button type="button" onClick={() => setPreference("system")}>
        Системная
      </button>
    </div>
  );
}

describe("ThemeProvider", () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.dataset.theme = "light";
  });

  it("по умолчанию следует системной теме и применяет её к <html>", () => {
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    expect(screen.getByTestId("preference")).toHaveTextContent("system");
    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it("сохраняет выбранную тему и применяет её сразу", async () => {
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Тёмная" }));
    expect(screen.getByTestId("resolved")).toHaveTextContent("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
  });

  it("возврат к системной теме очищает сохранённое значение", async () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, "dark");
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    await act(async () => {
      await userEvent.click(screen.getByRole("button", { name: "Системная" }));
    });
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
  });
});
