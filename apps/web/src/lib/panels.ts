/**
 * Ширина панелей, которые человек двигает мышью. Хранится в браузере и применяется к <html>
 * до первой отрисовки, поэтому страница открывается сразу нужной и не прыгает.
 */
export const PANELS_KEY = "teamspace-panels";

/** Ширина свёрнутой панели: только значки или аватары. */
export const SMALL = 88;

export const PANELS = {
  /** Боковая панель во всех разделах, кроме чатов. */
  page: { min: 200, max: 360 },
  /** Боковая панель рядом с чатами: сама по себе узкая. */
  chat: { min: 200, max: 360 },
  /** Список чатов. */
  chats: { min: 240, max: 480 },
} as const;

export type Panel = keyof typeof PANELS;

/** Ближайшая допустимая ширина. Середины между узкой и обычной панелью нет: она прилипает к краю. */
export function snapWidth(panel: Panel, wanted: number): number {
  const { min, max } = PANELS[panel];
  if (wanted < (SMALL + min) / 2) return SMALL;
  return Math.round(Math.min(max, Math.max(min, wanted)));
}

/** Ширина с клавиатуры: из узкой панели один шаг вправо сразу открывает обычную. */
export function stepWidth(panel: Panel, current: number, step: number): number {
  const { min } = PANELS[panel];
  if (current <= SMALL) return step > 0 ? min : SMALL;
  if (current <= min && step < 0) return SMALL;
  return snapWidth(panel, Math.max(min, current + step));
}

/** null возвращает панели обычную ширину. */
export function applyPanel(panel: Panel, width: number | null) {
  const root = document.documentElement;
  if (width === null) {
    root.style.removeProperty(`--panel-${panel}`);
    root.removeAttribute(`data-panel-${panel}`);
    return;
  }
  root.style.setProperty(`--panel-${panel}`, `${width}px`);
  root.setAttribute(`data-panel-${panel}`, width <= SMALL ? "small" : "wide");
}

export function savePanel(panel: Panel, width: number | null) {
  try {
    const saved = (JSON.parse(localStorage.getItem(PANELS_KEY) ?? "{}") ?? {}) as Record<
      string,
      unknown
    >;
    if (width === null) delete saved[panel];
    else saved[panel] = width;
    localStorage.setItem(PANELS_KEY, JSON.stringify(saved));
  } catch {
    // Хранилище закрыто: ширина действует до перезагрузки.
  }
}

/** Тот же applyPanel для скрипта в <head>. Чужие и испорченные значения пропускаются. */
export const PANELS_SCRIPT = `try {
  var saved = JSON.parse(localStorage.getItem("${PANELS_KEY}") || "{}");
  ${JSON.stringify(Object.keys(PANELS))}.forEach(function (name) {
    var width = saved[name];
    if (typeof width !== "number" || !(width >= 76 && width <= 480)) return;
    // Раньше узкая панель была 76 px, сохранённая ширина поднимается до нынешней.
    width = Math.max(width, ${SMALL});
    document.documentElement.style.setProperty("--panel-" + name, width + "px");
    document.documentElement.setAttribute("data-panel-" + name, width <= ${SMALL} ? "small" : "wide");
  });
} catch (e) {}`;
