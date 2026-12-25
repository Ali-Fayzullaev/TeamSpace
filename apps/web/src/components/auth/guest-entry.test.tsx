import { act, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GuestEntry } from "./guest-entry";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  getUser: vi.fn(),
  signInAnonymously: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}));
vi.mock("@/lib/supabase/browser", () => ({
  createSupabaseBrowserClient: () => ({
    auth: { getUser: mocks.getUser, signInAnonymously: mocks.signInAnonymously },
    rpc: mocks.rpc,
  }),
}));

const FAILED = "Не удалось открыть демо. Попробуйте ещё раз через минуту.";
const BUSY = "Сейчас демо открывают слишком часто. Попробуйте через час.";
const button = () => screen.getByRole("button", { name: "Попробовать без регистрации" });
const press = () => act(async () => void fireEvent.click(button()));

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_GUEST_ACCESS", "true");
  mocks.getUser.mockResolvedValue({ data: { user: null } });
  mocks.signInAnonymously.mockResolvedValue({ error: null });
  mocks.rpc.mockResolvedValue({ data: [{ slug: "demo-1", channel_id: "c1" }], error: null });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("GuestEntry", () => {
  it("с переменной кнопка есть уже в HTML сервера", () => {
    expect(renderToString(<GuestEntry />)).toContain("Попробовать без регистрации");
  });

  it.each([undefined, "", "false"])("со значением %j кнопки нет", (value) => {
    vi.stubEnv("NEXT_PUBLIC_GUEST_ACCESS", value);
    expect(renderToString(<GuestEntry />)).toBe("");
  });

  it("открывает пространство гостя", async () => {
    render(<GuestEntry />);
    await press();
    expect(mocks.push).toHaveBeenCalledWith("/w/demo-1/chat/c1");
    // Лишнее обновление загружало бы страницу чата второй раз.
    expect(mocks.refresh).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("вернувшийся гость не заводит новый вход", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { is_anonymous: true } } });
    render(<GuestEntry />);
    await press();
    expect(mocks.signInAnonymously).not.toHaveBeenCalled();
    expect(mocks.push).toHaveBeenCalledWith("/w/demo-1/chat/c1");
  });

  it.each([
    ["анонимный вход выключен в Supabase", { code: "anonymous_provider_disabled" }, FAILED],
    ["слишком много входов", { code: "over_request_rate_limit" }, BUSY],
  ])("%s: показывает ошибку и позволяет повторить", async (_name, error, text) => {
    mocks.signInAnonymously.mockResolvedValue({ error });
    render(<GuestEntry />);
    await press();
    expect(screen.getByRole("alert")).toHaveTextContent(text);
    expect(button()).toBeEnabled();
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it.each([
    ["мест для гостей нет", "RATE_LIMITED", BUSY],
    ["пространство не создалось", "FORBIDDEN", FAILED],
  ])("%s: показывает ошибку", async (_name, message, text) => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message } });
    render(<GuestEntry />);
    await press();
    expect(screen.getByRole("alert")).toHaveTextContent(text);
    expect(button()).toBeEnabled();
  });

  it("неожиданный сбой не оставляет кнопку в ожидании", async () => {
    mocks.getUser.mockRejectedValue(new Error("сбой"));
    render(<GuestEntry />);
    await press();
    expect(screen.getByRole("alert")).toHaveTextContent(FAILED);
    expect(button()).toBeEnabled();
  });

  it("если Supabase молчит, через 20 секунд показывает ошибку", async () => {
    vi.useFakeTimers();
    mocks.signInAnonymously.mockReturnValue(new Promise(() => {}));
    render(<GuestEntry />);
    await press();
    expect(screen.getByRole("button", { name: "Готовим пример…" })).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("Готовим пример…");
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(screen.getByRole("alert")).toHaveTextContent(FAILED);
    expect(button()).toBeEnabled();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });
});
