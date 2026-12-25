import { todayInTimezone } from "@teamspace/contracts";
import { describe, expect, it } from "vitest";
import { formatWeekday } from "@/lib/tasks/format";
import { greeting, groupByDay, groupOf, nextTask, type MyTask } from "./tasks";

const task = (patch: Partial<MyTask>): MyTask => ({
  id: "1",
  number: 1,
  title: "Задача",
  status: "todo",
  priority: "normal",
  due_date: null,
  revision: 1,
  project: { key: "WEB", name: "Сайт", color: "blue" },
  ...patch,
});

describe("личные задачи", () => {
  it("граница дня считается по зоне пространства", () => {
    // 15:30 UTC: во Владивостоке уже 11 марта, в Москве ещё 10-е.
    const now = new Date("2031-03-10T15:30:00Z");
    const due = { status: "todo", due_date: "2031-03-10" } as const;
    expect(groupOf(due, todayInTimezone("Asia/Vladivostok", now))).toBe("overdue");
    expect(groupOf(due, todayInTimezone("Europe/Moscow", now))).toBe("today");
  });

  it("завершённая задача не просрочена", () => {
    expect(groupOf({ status: "done", due_date: "2020-01-01" }, "2031-03-10")).toBe("done");
    expect(groupOf({ status: "review", due_date: null }, "2031-03-10")).toBe("none");
  });

  it("задачи недели раскладываются по дням по порядку", () => {
    const days = groupByDay([
      task({ id: "b", due_date: "2031-03-12" }),
      task({ id: "a", due_date: "2031-03-11" }),
      task({ id: "c", due_date: "2031-03-12" }),
      task({ id: "none" }),
    ]);
    expect(days.map(([day, items]) => [day, items.map((item) => item.id)])).toEqual([
      ["2031-03-11", ["a"]],
      ["2031-03-12", ["b", "c"]],
    ]);
    expect(formatWeekday("2031-03-11", "2031-03-10")).toBe("Завтра");
    expect(formatWeekday("2031-03-12", "2031-03-10")).toBe("Среда");
  });

  it("ближайшее действие выбирается по сроку, затем по приоритету", () => {
    const tasks = [
      task({ id: "none" }),
      task({ id: "review", status: "review", due_date: "2031-03-01" }),
      task({ id: "low", due_date: "2031-03-09", priority: "low", number: 1 }),
      task({ id: "urgent", due_date: "2031-03-09", priority: "urgent", number: 9 }),
    ];
    expect(nextTask(tasks)?.id).toBe("urgent");
    expect(nextTask([])).toBeNull();
  });

  it("приветствие следует часам человека", () => {
    const now = new Date("2031-03-10T06:30:00Z");
    expect(greeting("UTC", now)).toBe("Доброе утро");
    expect(greeting("Asia/Vladivostok", now)).toBe("Добрый день");
  });
});
