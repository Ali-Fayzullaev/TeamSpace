"use client";

import { useEffect } from "react";
import type { Room, RoomOptions } from "./room/scene";

const ramp = (from: number, to: number, value: number) => {
  const x = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return x * x * (3 - 2 * x);
};
/** Когда виден каждый из пяти текстов. t — место в рассказе от 0 до 4. */
const seen = (panel: number, t: number) => {
  if (panel === 0) return 1 - ramp(0.22, 0.42, t);
  if (panel === 4) return ramp(3.62, 3.86, t);
  return ramp(panel - 0.4, panel - 0.18, t) * (1 - ramp(panel + 0.24, panel + 0.42, t));
};

function play(story: HTMLElement, screens: RoomOptions["screens"]) {
  const stage = story.querySelector<HTMLElement>("[data-stage]")!;
  // Решение «живая сцена или картинки» принимает CSS: без движения и на низком экране сцена не прилипает.
  if (getComputedStyle(stage).position !== "sticky") return;
  const page = story.closest<HTMLElement>("[data-landing]")!;
  const poster = stage.querySelector("picture")!;
  const panels = [...stage.querySelectorAll<HTMLElement>("[data-panel]")];
  // При переходе на другую страницу эта прячется, и её высота становится нулевой.
  const length = () => Math.max(1, story.offsetHeight - stage.offsetHeight);
  const read = () => Math.min(1, Math.max(0, -story.getBoundingClientRect().top / length())) * 4;

  let room: Room | undefined;
  let over = false;
  let sky = "";
  const undo: (() => void)[] = [];
  const stop = () => {
    over = true;
    undo.forEach((off) => off());
    room?.dispose();
    room = undefined;
    for (const panel of panels) panel.removeAttribute("style");
    stage.removeAttribute("style");
    delete stage.dataset.ready;
    delete page.dataset.night;
  };
  const stills = () => {
    stop();
    story.dataset.still = "";
  };

  const show = (t: number, color?: string) => {
    panels.forEach((panel, i) => {
      const k = seen(i, t);
      const opacity = k.toFixed(3);
      if (panel.style.opacity === opacity) return;
      panel.style.opacity = opacity;
      panel.style.translate = `0 ${((1 - k) * 14).toFixed(1)}px`;
      panel.style.pointerEvents = k > 0.5 ? "" : "none";
      panel.toggleAttribute("data-off", k <= 0.5);
    });
    page.toggleAttribute("data-night", t > 3.42);
    if (color && color !== sky) stage.style.backgroundColor = sky = color;
  };
  const listen = <K extends keyof WindowEventMap>(name: K, run: (e: WindowEventMap[K]) => void) => {
    window.addEventListener(name, run, { passive: true });
    undo.push(() => window.removeEventListener(name, run));
  };
  listen("scroll", () => {
    if (!room) show(read());
  });
  show(read());

  /* Кнопки первого и последнего экрана доступны с клавиатуры из любого места рассказа. */
  const goTo = (end: boolean) => () => {
    const near = end ? read() > 3.86 : read() < 0.2;
    if (!near) window.scrollTo(0, story.offsetTop + (end ? length() : 0));
  };
  for (const [panel, end] of [[panels[0]!, false], [panels[4]!, true]] as const) {
    const back = goTo(end);
    panel.addEventListener("focusin", back);
    undo.push(() => panel.removeEventListener("focusin", back));
  } // prettier-ignore

  const connection = (navigator as { connection?: { saveData?: boolean } }).connection;
  if (connection?.saveData) {
    stills();
    return stop;
  }

  async function start() {
    const { createRoom } = await import("./room/scene");
    if (over) return;
    const made = await createRoom(stage.querySelector<HTMLElement>("[data-view]")!, {
      screens,
      read,
      onFrame: show,
      onLost: stills,
    });
    if (over) return made.dispose();
    room = made;
    // Картинку ещё не показали — комната собирается на глазах. Показали — сцена незаметно её сменяет.
    const waiting = getComputedStyle(poster).opacity === "0";
    if (waiting && read() < 0.1) made.build();
    stage.dataset.ready = waiting ? "built" : "swapped";
    const watcher = new IntersectionObserver(([entry]) => made.run(entry!.isIntersecting));
    watcher.observe(stage);
    undo.push(() => watcher.disconnect());
  }
  // Сначала заголовок и кнопка, сцена — когда браузер освободится.
  const begin = () =>
    void start().catch(() => {
      if (!over) stills();
    });
  if ("requestIdleCallback" in window) {
    const id = window.requestIdleCallback(begin, { timeout: 1200 });
    undo.push(() => window.cancelIdleCallback(id));
  } else {
    const id = setTimeout(begin, 150);
    undo.push(() => clearTimeout(id));
  }
  return stop;
}

/** Включает живую сцену. three.js грузится отдельно и не задерживает кнопку входа. */
export function StoryMotion({ screens }: { screens: RoomOptions["screens"] }) {
  const { chat, board, document: paper } = screens;
  useEffect(() => {
    const story = document.getElementById("story");
    if (!story) return;
    const run = () => play(story, { chat, board, document: paper });
    let stop = run();
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    const change = () => {
      stop?.();
      stop = run();
    };
    calm.addEventListener("change", change);
    return () => {
      calm.removeEventListener("change", change);
      stop?.();
    };
  }, [chat, board, paper]);
  return null;
}
