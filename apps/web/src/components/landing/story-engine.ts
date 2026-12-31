import {
  at,
  clamp,
  ease,
  easeOut,
  FRAMES,
  mix,
  REHEARSAL,
  span,
  TALL,
  TEXTS,
  WIDE,
  type Scene,
  type Values,
} from "./story-keys";
import { time } from "./time";

const CARD_HEIGHT = 128;
const SAID_HEIGHT = 63;
/** То же условие стоит в стилях рассказа и окон. */
const TALL_QUERY = "(max-width: 760px), (max-aspect-ratio: 4/5)";
/** Окна ждут шрифта и ровных кадров, но не дольше. */
const LONGEST_WAIT = 1600;

const NAMES = ["chat", "board", "doc"] as const;
type Name = (typeof NAMES)[number];
type Point = { x: number; y: number };
type Box = Point & { w: number };

function inside(el: HTMLElement, parent: HTMLElement): Point {
  let x = 0;
  let y = 0;
  let node: HTMLElement | null = el;
  while (node && node !== parent) {
    x += node.offsetLeft;
    y += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  return { x, y };
}

/**
 * Одна история на прокрутке. Разметка приходит с сервера и React её больше не меняет, поэтому
 * стили ставятся прямо здесь. Возвращает уборку: при переходе страница прячется, а не удаляется.
 */
export function playStory(page: HTMLElement): () => void {
  const root = document.documentElement;
  const one = <T extends Element = HTMLElement>(selector: string) =>
    page.querySelector<T>(selector)!;
  const all = (selector: string) => [...page.querySelectorAll<HTMLElement>(selector)];
  const part = <T extends Element = HTMLElement>(name: string) => one<T>(`[data-part="${name}"]`);

  const story = one("#story");
  const stage = one("[data-stage]");
  const world = one("[data-world]");
  const texts = all("[data-text-of]");
  const sun = one('[data-sky="sun"]');
  const dark = one('[data-sky="night"]');
  const windows = Object.fromEntries(
    NAMES.map((name) => [name, one(`[data-window="${name}"]`)]),
  ) as Record<Name, HTMLElement>;
  const columns = all("[data-column]").map((el) => ({
    count: el.querySelector<HTMLElement>("[data-count]")!,
    slot: el.querySelector<HTMLElement>("[data-slot]")!,
    cards: [...el.querySelectorAll<HTMLElement>("[data-card]")],
    size: Number(el.dataset.column),
  }));
  const fly = part("fly");
  const flySaid = part("fly-said");
  const flyCard = part("fly-card");
  const tick = fly.querySelector<SVGElement>(":scope > svg")!;
  const said = part("said");
  const face = said.previousElementSibling as HTMLElement;
  const [dots, ask, make, grow, back, thanks] = [
    "dots",
    "ask",
    "make",
    "grow",
    "back",
    "thanks",
  ].map((name) => part(name)) as [
    HTMLElement,
    HTMLElement,
    HTMLElement,
    HTMLElement,
    HTMLElement,
    HTMLElement,
  ];
  const hand = part<SVGElement>("hand");

  const calmQuery = matchMedia("(prefers-reduced-motion: reduce)");
  const tallQuery = matchMedia(TALL_QUERY);
  let calm = calmQuery.matches;
  let tall = tallQuery.matches;
  let keys: Scene = WIDE;

  let width = 0;
  let height = 0;
  let unit = 1;
  let top = 0;
  let length = 1;
  let size = {} as Record<Name, { w: number; h: number }>;
  let saidBox: Box = { x: 0, y: 0, w: 0 };
  let slots: Box[] = [];

  const measureSaid = () => {
    saidBox = { ...inside(said, windows.chat), w: said.offsetWidth };
  };
  function measure() {
    calm = calmQuery.matches;
    tall = tallQuery.matches;
    keys = tall ? TALL : WIDE;
    width = root.clientWidth;
    height = stage.offsetHeight;
    unit = tall ? Math.min(width / 390, height / 780) : Math.min(width / 1440, height / 810);
    size = Object.fromEntries(
      NAMES.map((name) => [name, { w: windows[name].offsetWidth, h: windows[name].offsetHeight }]),
    ) as typeof size;
    measureSaid();
    slots = columns.map(({ slot }) => ({ ...inside(slot, windows.board), w: slot.offsetWidth }));
    top = story.offsetTop;
    length = Math.max(1, story.offsetHeight - height);
  }

  let theme = "light";
  const applyTheme = () => {
    const changed = root.dataset.theme !== theme;
    if (changed) root.dataset.theme = theme;
    return changed;
  };
  /** Время суток: рассказ ведёт его сам, а в конце слушает переключатель. */
  function paintSky(t: number) {
    const chosen = t > 4.98 ? time.choice() : null;
    sun.style.opacity = String(chosen === "day" ? 0 : span(t, 2.3, 3.3));
    dark.style.opacity = String(chosen ? +(chosen === "night") : span(t, 3.7, 3.96));
    const night = chosen ? chosen === "night" : t > 3.85;
    theme = night ? "dark" : "light";
    time.setNight(night);
  }

  // Окна уже нарисованы почти прозрачными. born — момент, когда они начинают выезжать.
  let born = 0;
  let steady = 0;
  let rehearsed = 0;
  let fonts = false;
  let mouseX = 0;
  let mouseY = 0;

  function draw(t: number, now: number, rehearsal = false) {
    const idle = calm ? 0 : 1;
    const intro = calm || rehearsal ? 1 : born ? easeOut(clamp((now - born) / 1500)) : 0;
    const cam = at(keys.cam, t);
    const place = {} as Record<Name, Values>;

    // Окна
    NAMES.forEach((name, i) => {
      const p = (place[name] = at(keys[name], t));
      const near = 1 - span(t, 0, 0.7) + span(t, 4.7, 5);
      const late = calm || rehearsal ? 1 : born ? easeOut(clamp((now - born - i * 130) / 1300)) : 0;
      p.y! += Math.sin((now / 1000) * 0.7 + (i + 1) * 1.9) * 7 * near * idle + (1 - late) * 200;
      p.z! -= (1 - late) * 300;
      p.o = rehearsal ? 0.0101 : p.o! * Math.max(late, 0.0101);
      const { style } = windows[name];
      style.opacity = String(p.o);
      style.visibility = p.o! < 0.01 ? "hidden" : "visible";
      style.transform = `translate3d(${p.x! - size[name].w / 2}px,${p.y! - size[name].h / 2}px,${p.z}px) scale(${p.s})`;
    });

    const aim = () => {
      const still = span(t, 0, 0.6) * (1 - span(t, 4.7, 5));
      const ry = cam.ry! + mouseX * mix(4, 1.5, still);
      const rx = cam.rx! - mouseY * mix(3, 1.2, still) + (1 - intro) * 14;
      world.style.transform = `translate(${width * (0.5 + cam.ox!)}px,${height * (0.5 + cam.oy!)}px) scale(${cam.s! * unit}) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${cam.rz}deg) translate3d(${-cam.x!}px,${-cam.y!}px,0)`;
    };
    // Содержимое окон при репетиции не трогаем: строки в чате сдвинулись бы.
    if (rehearsal) return aim();

    // Путь карточки: поднялась из чата, стала задачей, пролетела на доску, прошла колонки.
    const lift = span(t, 1.98, 2.16);
    const morph = span(t, 2.14, 2.42);
    const go = span(t, 2.38, 2.95);
    const step = span(t, 3.08, 3.28) + span(t, 3.36, 3.56) + span(t, 3.64, 3.84);
    const hop = Math.sin(Math.PI * (step % 1));
    const { chat, board } = place;
    if (t > 1.8 && t < 3) measureSaid();
    const spot = (win: Values, box: { w: number; h: number }, x: number, y: number) => ({
      x: win.x! + (x - box.w / 2) * win.s!,
      y: win.y! + (y - box.h / 2) * win.s!,
    });
    const from = spot(chat, size.chat, saidBox.x, saidBox.y);
    const i = Math.min(2, Math.floor(step));
    const column = mix(slots[i]!.x, slots[i + 1]!.x, step - i);
    const to = spot(board, size.board, column, slots[0]!.y);
    const cardWidth = mix(saidBox.w, slots[0]!.w, morph);
    const cardHeight = mix(tall ? SAID_HEIGHT + 22 : SAID_HEIGHT, CARD_HEIGHT, morph);
    const arc = Math.sin(Math.PI * go);
    const x = mix(from.x + lift * (tall ? 0 : 60) * (1 - go), to.x, go);
    const y = mix(from.y - lift * 60, to.y, go) - arc * 90 - hop * 16;
    const z = mix(chat.z!, board.z!, go) + 3 + lift * 120 * (1 - go) + arc * 160 + hop * 60;
    const turn = arc * -5 + lift * (1 - go) * -2 + hop * 3;
    if (tall && t > 2.4 && t < 4.3) {
      const follow = span(t, 2.45, 2.95) * (1 - span(t, 3.9, 4.25));
      cam.x = mix(cam.x!, to.x + cardWidth / 2, follow);
    }
    fly.style.opacity = String(t > 1.98 ? (go > 0.9 ? board.o : 1) : 0);
    fly.style.width = `${cardWidth}px`;
    fly.style.height = `${cardHeight}px`;
    fly.style.borderRadius = `${mix(6, 16, morph)}px 18px 18px 18px`;
    fly.style.transformOrigin = "0 0";
    fly.style.transform = `translate3d(${x}px,${y}px,${z}px) rotateZ(${turn.toFixed(2)}deg) scale(${mix(1, board.s!, go)})`;
    flySaid.style.opacity = String(1 - clamp(morph * 6));
    flyCard.style.opacity = String(clamp(morph * 2.4 - 1.2));
    const ticked = clamp((t - 3.82) / 0.1);
    tick.style.transform = `scale(${ticked < 1 ? ticked * 1.25 : 1})`;

    // Место в колонках раздвигается перед карточкой
    columns.forEach(({ count, cards, size: own }, k) => {
      const room = go > 0.4 ? clamp(1 - Math.abs(step - k)) * span(go, 0.55, 0.95) : 0;
      for (const card of cards) {
        card.style.transform = `translateY(${ease(room) * (CARD_HEIGHT + 10)}px)`;
      }
      const total = String(own + (go > 0.9 && Math.round(step) === k ? 1 : 0));
      if (count.firstChild!.nodeValue !== total) count.firstChild!.nodeValue = total;
    });

    // Чат: печатает, написал, нажали кнопку, пришёл ответ
    const come = calm ? +(t >= 1) : span(t, 1.12, 1.24);
    dots.style.opacity = t > 0.62 && t < 1.12 ? "1" : "0";
    // В начале страницы сообщение уже на месте, чтобы окно не было пустым.
    face.style.opacity = String(t < 0.3 ? 1 - span(t, 0.2, 0.3) : t < 0.62 ? 0 : 1);
    said.style.opacity = String(t < 0.4 ? 1 - span(t, 0.2, 0.36) : come);
    said.style.transform = t < 0.4 ? "none" : `scale(${mix(0.86, 1, come)})`;
    const add = span(t, 1.62, 1.74);
    const press = Math.sin(Math.PI * clamp((t - 1.9) / 0.1));
    ask.style.gridTemplateRows = `${add * (1 - span(t, 2.04, 2.16))}fr`;
    make.style.opacity = String(add * (1 - span(t, 1.98, 2.06)));
    make.style.transform = `scale(${1 - press * 0.07})`;
    const walk = span(t, 1.6, 1.86);
    hand.style.opacity = String(walk * (1 - span(t, 2.04, 2.14)));
    hand.style.transform = `translate(${mix(size.chat.w * 0.8, saidBox.x + 122, walk)}px,${mix(size.chat.h * 0.95, saidBox.y + (tall ? 108 : 88), walk)}px) scale(${1 - press * 0.12})`;
    grow.style.gridTemplateRows = `${span(t, 2.04, 2.2)}fr`;
    back.style.opacity = String(span(t, 2.16, 2.26));
    back.dataset.status = t > 4.18 ? "done" : t > 3.84 ? "review" : "todo";
    back.style.transform = `scale(${1 + Math.sin(Math.PI * clamp((t - 4.18) / 0.12)) * 0.28})`;
    const answer = String(span(t, 4.36, 4.46));
    thanks.style.opacity = answer;
    thanks.style.gridTemplateRows = `${answer}fr`;

    aim();

    // Тексты
    texts.forEach((el, j) => {
      const [a, b, c, d] = TEXTS[j]!;
      const seen = span(t, a, b) * (1 - span(t, c, d));
      const shift = (1 - span(t, a, b)) * 40 - span(t, c, d) * 40;
      const middle = !tall && (j === 1 || j === 2 || j === 4) ? "-50%" : "0px";
      el.style.opacity = String(seen);
      el.style.pointerEvents = seen > 0.6 ? "auto" : "none";
      el.style.transform = `translateY(calc(${middle} + ${shift}px))`;
    });

    paintSky(t);
    page.toggleAttribute("data-past", t > 0.5);
  }

  // Плавное движение за прокруткой
  const boot = performance.now();
  let t = 0;
  let goal = 0;
  let last = 0;
  let slow = 0;
  let id = 0;
  let dirty = true;
  let pointerX = 0;
  let pointerY = 0;

  function read() {
    goal = clamp((window.scrollY - top) / length) * 5;
    if (calm) goal = FRAMES[Math.round(goal)]!;
  }
  const visible = () => window.scrollY < top + length + height;

  function frame(now: number) {
    const gap = Math.min(60, now - last || 16);
    last = now;
    read();
    // Смена темы пересчитывает стили всей страницы, поэтому ей отдан отдельный кадр.
    if (applyTheme()) {
      id = requestAnimationFrame(frame);
      return;
    }
    const late = now - boot > LONGEST_WAIT;
    if (!born && !calm && !late && goal < 0.1 && rehearsed < REHEARSAL.length) {
      draw(REHEARSAL[rehearsed++]!, now, true);
      dirty = true;
      id = requestAnimationFrame(frame);
      return;
    }
    if (!born) {
      steady = gap < 24 ? steady + 1 : 0;
      if ((fonts && steady > 5) || goal > 0.1 || calm || late) {
        born = now;
        page.removeAttribute("data-warm");
      }
    }
    const next =
      calm || Math.abs(goal - t) < 0.0004 ? goal : mix(t, goal, 1 - Math.exp(-gap / 110));
    const dx = (pointerX - mouseX) * 0.06;
    const dy = (pointerY - mouseY) * 0.06;
    const drifting = Math.abs(dx) + Math.abs(dy) > 0.0002;
    mouseX += dx;
    mouseY += dy;
    // В начале и в конце окна чуть покачиваются, в середине без прокрутки рисовать нечего.
    const floating = !calm && (next < 0.7 || next > 4.7 || now - born < 1800);
    if (dirty || next !== t || drifting || floating) {
      // Без движения кадр один: рисуем его дважды, чтобы стрелка встала по раскрытой кнопке.
      dirty = calm && next !== t;
      t = next;
      draw(t, now);
    }
    // Компьютер не успевает: размытие отключается, окна становятся плотнее.
    if (born && now - born > 2500) {
      slow = mix(slow, gap, 0.04);
      if (slow > 30) page.setAttribute("data-lite", "");
    }
    page.toggleAttribute("data-after", window.scrollY > top + length + height * 0.25);
    // Рассказ ушёл с экрана и догнал прокрутку: до следующей прокрутки кадры не нужны.
    id = visible() || t !== goal || root.dataset.theme !== theme ? requestAnimationFrame(frame) : 0;
  }
  const wake = () => {
    if (id) return;
    last = performance.now();
    id = requestAnimationFrame(frame);
  };

  const undo: (() => void)[] = [];
  const listen = <K extends keyof WindowEventMap>(
    name: K,
    run: (event: WindowEventMap[K]) => void,
  ) => {
    window.addEventListener(name, run, { passive: true });
    undo.push(() => window.removeEventListener(name, run));
  };
  const refresh = () => {
    measure();
    dirty = true;
    wake();
  };
  listen("scroll", wake);
  listen("resize", refresh);
  calmQuery.addEventListener("change", refresh);
  undo.push(() => calmQuery.removeEventListener("change", refresh));
  if (matchMedia("(hover: hover)").matches) {
    listen("pointermove", (event) => {
      if (calm) return;
      pointerX = (event.clientX / width) * 2 - 1;
      pointerY = (event.clientY / height) * 2 - 1;
    });
  }
  // Кнопки первого и последнего экрана доступны с клавиатуры из любого места рассказа.
  for (const [el, end] of [
    [texts[0]!, false],
    [texts[5]!, true],
  ] as const) {
    const show = () => {
      if (Number(el.style.opacity) < 0.9) window.scrollTo(0, end ? top + length : 0);
    };
    el.addEventListener("focusin", show);
    undo.push(() => el.removeEventListener("focusin", show));
  }
  undo.push(
    time.subscribe(() => {
      if (id) dirty = true;
      else {
        paintSky(t);
        applyTheme();
      }
    }),
  );

  root.dataset.landing = "";
  measure();
  read();
  t = goal;
  wake();
  let over = false;
  void document.fonts.ready.then(() => {
    if (over) return;
    fonts = true;
    refresh();
  });

  return () => {
    over = true;
    cancelAnimationFrame(id);
    undo.forEach((off) => off());
    time.choose(null);
    delete root.dataset.landing;
  };
}
