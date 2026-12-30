"use client";

import { useGSAP } from "@gsap/react";
import { TASK_STATUSES } from "@teamspace/contracts";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(useGSAP, ScrollTrigger);

const MOTION = "(prefers-reduced-motion: no-preference)";
const PLACES = {
  wide: `${MOTION} and (min-width: 768px) and (min-height: 560px)`,
  small: `${MOTION} and (max-width: 767px) and (min-height: 600px)`,
  /** На невысоком телефоне в списке на одну строку меньше, и расчёт повторяется. */
  short: `${MOTION} and (max-width: 767px) and (min-height: 600px) and (max-height: 759px)`,
};
const FIELD = { ink: "#15130e", paper: "#fff", done: "#00754a" };

function scene(root: HTMLElement, small: boolean) {
  const find = (selector: string) => root.querySelector<HTMLElement>(selector)!;
  const all = (selector: string) => [...root.querySelectorAll<HTMLElement>(selector)];

  // С этой отметкой сцена становится высокой, а экран внутри неё прилипает.
  root.dataset.live = "";
  const stage = root.firstElementChild as HTMLElement;
  const hero = find("[data-part=hero]");
  const key = find("[data-item=key]");
  const echo = find("[data-part=echo]");
  const header = document.getElementById("landing-top");
  const [toTask, nearby] = all("[data-part=step]") as [HTMLElement, HTMLElement];
  const column = (status: string) => find(`[data-column=${small ? "list" : status}]`);
  const items = all("[data-item]").filter((item) => item.offsetWidth > 0);
  const tasks = items.filter((item) => item.dataset.item !== "talk");

  /* Место на доске считаем от самой доски: сетку задаёт CSS, здесь её не повторяем. */
  const left = (item: HTMLElement, status: string) => column(status).offsetLeft - item.offsetLeft;
  const top = (item: HTMLElement, status: string, row: number) => {
    const head = column(status);
    const start = head.offsetTop + head.offsetHeight + (small ? 14 : 22);
    return start + row * (item.offsetHeight + (small ? 10 : 14)) - item.offsetTop;
  };

  const steps: number[] = [];
  const line = gsap.timeline({
    defaults: { ease: "power2.inOut" },
    onUpdate() {
      const done = steps.filter((at) => line.time() >= at).length;
      key.dataset.status = TASK_STATUSES[done];
    },
    scrollTrigger: {
      trigger: root,
      start: "top top",
      end: "bottom bottom",
      scrub: 0.5,
      invalidateOnRefresh: true,
    },
  });

  line
    .to(hero, { y: () => -stage.clientHeight, duration: 1, ease: "power1.inOut" }, 0.05)
    .to(hero.querySelector("h1"), { opacity: 0, duration: 0.3 }, 0.42)
    .fromTo(
      find("[data-column]").parentElement,
      { yPercent: 100 },
      { yPercent: 0, duration: 1, ease: "power1.inOut" },
      0.05,
    );

  for (const talk of items.filter((item) => item.dataset.item === "talk")) {
    line.to(
      talk,
      { y: () => stage.clientHeight, rotation: "+=40", duration: 0.7, ease: "power1.in" },
      0.1,
    );
  }
  tasks.forEach((item, index) => {
    const at = 0.28 + index * 0.075;
    const { status = "todo", row = "0" } = item.dataset;
    const color = item === key ? FIELD.ink : FIELD.paper;
    line
      .to(
        item,
        {
          x: () => left(item, status),
          y: () => top(item, status, small ? index : Number(row)),
          rotation: 0,
          scale: 1,
          duration: 0.85,
          ease: "power3.inOut",
        },
        at,
      )
      .to(item, { backgroundColor: color, borderRadius: "14px", duration: 0.3 }, at + 0.4)
      .to(item.querySelector("[data-part=say]"), { opacity: 0, duration: 0.2 }, at + 0.38)
      .to(item.querySelector("[data-part=card]"), { opacity: 1, duration: 0.25 }, at + 0.5);
  });

  const walk = 2.6;
  line
    .fromTo(toTask, { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0, duration: 0.3 }, 1.15)
    .to(toTask, { autoAlpha: 0, y: -16, duration: 0.2 }, walk - 0.2)
    .fromTo(nearby, { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0, duration: 0.3 }, walk);

  /* Задача идёт по колонкам. На телефоне колонок нет, там меняется статус в строке. */
  TASK_STATUSES.slice(1).forEach((status, index) => {
    const at = walk + 0.25 + index * 0.5;
    steps.push(at + 0.2);
    if (small) return;
    const last = status === "done";
    line
      .to(
        key,
        {
          x: () => left(key, status),
          y: () => top(key, status, last ? 2 : 1),
          rotation: last ? 0 : 3,
          duration: 0.38,
          ease: "power3.inOut",
        },
        at,
      )
      .to(key, { rotation: 0, duration: 0.1 }, at + 0.38);
  });

  const end = walk + 2.1;
  line
    .to(key, { backgroundColor: FIELD.done, duration: 0.15 }, steps[2]! - 0.08)
    .fromTo(
      find("[data-part=finale]"),
      { yPercent: 100, y: 0 },
      { yPercent: 0, duration: 0.8 },
      end,
    )
    /* Карточка возвращается туда, где в готовой странице стоит исходное сообщение. */
    .to(
      key,
      {
        x: () => echo.offsetLeft + (echo.offsetWidth - key.offsetWidth) / 2 - key.offsetLeft,
        y: () => {
          const size = echo.offsetWidth / key.offsetWidth;
          return echo.offsetTop + (key.offsetHeight * (size - 1)) / 2 - key.offsetTop;
        },
        scale: () => echo.offsetWidth / key.offsetWidth,
        backgroundColor: FIELD.paper,
        borderRadius: "22px 22px 22px 0px",
        duration: 0.8,
        ease: "power3.inOut",
      },
      end,
    )
    .to(key.querySelector("[data-part=card]"), { opacity: 0, duration: 0.2 }, end + 0.2)
    .to(key.querySelector("[data-part=say]"), { opacity: 1, duration: 0.25 }, end + 0.4)
    .to(header, { color: FIELD.paper, duration: 0.2 }, end + 0.65)
    .fromTo(
      key.lastElementChild,
      { opacity: 0, y: -14 },
      { opacity: 1, y: 0, duration: 0.3, ease: "power3.out" },
      end + 0.85,
    )
    .to({}, { duration: 0.55 });

  /* Кнопка уезжает вместе с заголовком. Если на неё перешли с клавиатуры, возвращаем первый экран. */
  const back = () => {
    if (window.scrollY > stage.clientHeight * 0.25) window.scrollTo(0, 0);
  };
  hero.addEventListener("focusin", back);
  return () => {
    hero.removeEventListener("focusin", back);
    delete root.dataset.live;
    key.dataset.status = "todo";
  };
}

/** Оживляет сцену, пока человек ещё на первом экране: дальше страница не должна менять высоту. */
export function OpeningMotion() {
  useGSAP((_, contextSafe) => {
    const root = document.getElementById("opening");
    if (!root || !contextSafe) return;
    const start = contextSafe(() => {
      if (window.scrollY > window.innerHeight / 2) return;
      window.removeEventListener("scroll", start);
      gsap.matchMedia().add(PLACES, (context) => scene(root, Boolean(context.conditions?.small)));
    });
    window.addEventListener("scroll", start, { passive: true });
    start();
    return () => window.removeEventListener("scroll", start);
  });
  return null;
}
