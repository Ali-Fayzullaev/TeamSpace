import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import type { TaskRow } from "@/lib/tasks/types";
import { TaskBoard } from "./board";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/components/live/live-provider", () => ({
  useLive: () => ({ connection: "online" }),
  useAvatarUrl: () => null,
}));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ notify: () => {} }) }));
vi.mock("@/lib/supabase/browser", () => ({
  createSupabaseBrowserClient: () => ({ rpc: () => Promise.resolve({ error: null }) }),
}));

const task = (status: TaskRow["status"], revision: number): TaskRow => ({
  id: "1",
  number: 1,
  title: "Оплата",
  status,
  position: 1,
  priority: "normal",
  assignee_id: null,
  due_date: null,
  revision,
  updated_at: "2026-12-23T00:00:00Z",
  labelIds: [],
  checklist: { done: 0, total: 0 },
});
const board = (row: TaskRow) => (
  <TaskBoard
    tasks={[row]}
    slug="studio"
    project={{ id: "p", key: "WEB", name: "Сайт" }}
    members={[]}
    labels={[]}
    today="2026-12-23"
    canWrite
    orderVisible
  />
);
const cardIn = (column: string) =>
  within(screen.getByRole("region", { name: column })).getByRole("link", { name: "Оплата" });

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {} }));
});

/** Перенос сохранён, но свежие данные ещё в пути: карточка ненадолго возвращается назад. */
async function moveBeforeRefresh() {
  const view = render(board(task("todo", 1)));
  cardIn("К работе").focus();
  await act(async () => {
    fireEvent.keyDown(cardIn("К работе"), { key: "ArrowRight", altKey: true });
  });
  return view;
}

test("карточка сохраняет фокус, даже если данные пришли позже сохранения", async () => {
  const view = await moveBeforeRefresh();
  view.rerender(board(task("in_progress", 2)));
  expect(cardIn("В работе")).toHaveFocus();
});

test("доска не забирает фокус у того, куда человек уже перешёл", async () => {
  const view = await moveBeforeRefresh();
  const other = screen.getByRole("button", { name: "Новая задача: Готово" });
  act(() => other.focus());
  view.rerender(board(task("in_progress", 2)));
  expect(other).toHaveFocus();
});
