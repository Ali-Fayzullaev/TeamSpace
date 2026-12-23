import { useSyncExternalStore } from "react";

const KEY = "teamspace-desktop-alerts";
const CHANGED = "teamspace-desktop-alerts";

/** new — ещё не спрашивали, blocked — уведомления запрещены в самом браузере. */
export type AlertsState = "unsupported" | "blocked" | "new" | "off" | "on";

/** Телефоны показывают уведомления только установленных приложений, поэтому там их не предлагаем. */
function readState(): AlertsState {
  if (!("Notification" in window) || !window.isSecureContext) return "unsupported";
  if (window.matchMedia("(pointer: coarse)").matches) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(KEY);
  } catch {
    // Хранилище закрыто: выбор не запомнится, считаем уведомления выключенными.
    return "off";
  }
  if (saved === "on" && Notification.permission === "granted") return "on";
  return saved === null ? "new" : "off";
}

function save(value: "on" | "off") {
  try {
    localStorage.setItem(KEY, value);
  } catch {
    // Выбор не сохранится, и уведомления останутся выключенными.
  }
  window.dispatchEvent(new Event(CHANGED));
}

export const alertsOn = () => readState() === "on";
export const turnAlertsOff = () => save("off");

/** Спрашивает разрешение браузера. Вызывать только по нажатию, иначе браузер откажет сам. */
export async function turnAlertsOn(): Promise<void> {
  const permission = await Notification.requestPermission();
  if (permission === "granted") save("on");
  else window.dispatchEvent(new Event(CHANGED));
}

function subscribe(listener: () => void) {
  // focus: разрешение могли изменить в настройках сайта.
  for (const name of [CHANGED, "storage", "focus"]) window.addEventListener(name, listener);
  return () => {
    for (const name of [CHANGED, "storage", "focus"]) window.removeEventListener(name, listener);
  };
}

export const useAlertsState = () =>
  useSyncExternalStore<AlertsState>(subscribe, readState, () => "unsupported");
