import { todayInTimezone } from "@teamspace/contracts";
import { describe, expect, it } from "vitest";
import { formatWeekday } from "@/lib/tasks/format";
import { stretchUpTo, visibleFrom } from "./fit";
import {
  firstTasks,
  greeting,
  groupByDay,
  groupOf,
  hasWeekShape,
  laterTasks,
  nextTask,
  weekLoad,
  type MyTask,
} from "./tasks";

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

  it("столбики недели считают открытые задачи каждого дня, пустые дни остаются", () => {
    const load = weekLoad(
      [
        task({ id: "now", due_date: "2031-03-30" }),
        task({ id: "done", due_date: "2031-03-30", status: "done" }),
        task({ id: "last", due_date: "2031-04-05" }),
        task({ id: "late", due_date: "2031-04-06" }),
        task({ id: "old", due_date: "2031-03-29" }),
      ],
      "2031-03-30",
    );
    expect(load.map((item) => item.tasks.length)).toEqual([1, 0, 0, 0, 0, 0, 1]);
    expect(load[6]?.day).toBe("2031-04-05");
  });

  it("«Сначала это»: просроченные раньше сегодняшних, без них одна ближайшая", () => {
    const today = "2031-03-10";
    const late = task({ id: "late", due_date: "2031-03-08" });
    const now = task({ id: "now", due_date: today });
    const later = task({ id: "later", due_date: "2031-03-12" });
    const done = task({ id: "done", due_date: today, status: "done" });
    const ids = (tasks: MyTask[]) => firstTasks(tasks, today).map((item) => item.id);
    expect(ids([later, now, done, late])).toEqual(["late", "now"]);
    expect(ids([task({ id: "none" }), later, done])).toEqual(["later"]);
    expect(ids([done])).toEqual([]);
  });

  it("столбики нужны, когда сроки есть хотя бы в трёх днях", () => {
    const load = (...days: string[]) =>
      weekLoad(
        days.map((due_date, index) => task({ id: String(index), due_date })),
        "2031-03-10",
      );
    expect(hasWeekShape(load("2031-03-10", "2031-03-10", "2031-03-12"))).toBe(false);
    expect(hasWeekShape(load("2031-03-10", "2031-03-11", "2031-03-12"))).toBe(true);
  });

  it("«позже и без срока» начинается после семи дней", () => {
    const items = [
      task({ id: "none" }),
      task({ id: "week", due_date: "2031-03-16" }),
      task({ id: "next", due_date: "2031-03-17" }),
      task({ id: "done", status: "done" }),
    ];
    expect(laterTasks(items, "2031-03-10").map((item) => item.id)).toEqual(["next", "none"]);
  });

  it("строка появляется с высоты окна, на которой помещается", () => {
    expect(visibleFrom(500)).toBe("");
    expect(visibleFrom(801)).toContain("max-height:839px");
    expect(visibleFrom(1500)).toBeNull();
    expect(stretchUpTo(2000)).toContain("max-height:1400px");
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
