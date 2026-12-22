import { addDays, todayInTimezone } from "@teamspace/contracts";
import { describe, expect, it } from "vitest";
import { hasActiveFilters, parseTaskFilters, taskFilterSearch } from "./filters";
import { describeTaskEvent, dueState } from "./format";
import { columnOf, moveLocally, stepTarget } from "./order";

const task = (id: string, status: "todo" | "done", position: number) => ({ id, status, position });
const tasks = [task("a", "todo", 1000), task("b", "todo", 2000), task("c", "todo", 3000)];
const ids = (status: "todo" | "done", list = tasks) => columnOf(list, status).map((t) => t.id);

describe("порядок карточек", () => {
  it("ставит карточку перед соседом, в начало и в конец колонки", () => {
    expect(ids("todo", moveLocally(tasks, "c", "todo", "b"))).toEqual(["a", "c", "b"]);
    expect(ids("todo", moveLocally(tasks, "c", "todo", "a"))).toEqual(["c", "a", "b"]);
    expect(ids("todo", moveLocally(tasks, "a", "todo", null))).toEqual(["b", "c", "a"]);
  });

  it("переносит в пустую колонку, не дублируя карточку", () => {
    const moved = moveLocally(tasks, "b", "done", null);
    expect(ids("done", moved)).toEqual(["b"]);
    expect(ids("todo", moved)).toEqual(["a", "c"]);
  });

  it("сдвигает на шаг и останавливается на краях", () => {
    const step = (id: string, direction: "up" | "down") => {
      const target = stepTarget(columnOf(tasks, "todo"), id, direction);
      return target === undefined ? "edge" : ids("todo", moveLocally(tasks, id, "todo", target));
    };
    expect(step("b", "up")).toEqual(["b", "a", "c"]);
    expect(step("a", "down")).toEqual(["b", "a", "c"]);
    expect(step("b", "down")).toEqual(["a", "c", "b"]);
    expect(step("a", "up")).toBe("edge");
    expect(step("c", "down")).toBe("edge");
  });
});

describe("фильтры в адресе", () => {
  it("восстанавливаются из собственной строки запроса", () => {
    const query = "status=review&priority=high&assignee=none&mine=1&due=week&sort=updated&dir=desc";
    const filters = parseTaskFilters(Object.fromEntries(new URLSearchParams(query)));
    expect(taskFilterSearch(filters)).toBe(query);
  });

  it("отбрасывают неизвестные значения", () => {
    const filters = parseTaskFilters({ status: "x", assignee: "1;drop", label: "y", due: "z" });
    expect(hasActiveFilters(filters)).toBe(false);
  });
});

describe("сроки", () => {
  it("«сегодня» считается в поясе пространства", () => {
    const now = new Date("2026-12-22T21:30:00Z");
    expect(todayInTimezone("Europe/Moscow", now)).toBe("2026-12-23");
    expect(todayInTimezone("UTC", now)).toBe("2026-12-22");
    expect(addDays("2026-12-30", 7)).toBe("2027-01-06");
  });

  it("задача не просрочена до конца дня и после завершения", () => {
    expect(dueState("2026-12-22", "todo", "2026-12-22")).toBe("today");
    expect(dueState("2026-12-21", "todo", "2026-12-22")).toBe("overdue");
    expect(dueState("2026-12-21", "done", "2026-12-22")).toBe("later");
  });
});

it("история называет исполнителя и отсутствие исполнителя", () => {
  const event = { event_type: "assignee", previous_value: null, next_value: "u1" };
  expect(describeTaskEvent(event, () => "Елена", "2026-12-22")).toBe(
    "Исполнитель: без исполнителя → Елена",
  );
});
