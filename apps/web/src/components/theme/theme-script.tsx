import { PANELS_SCRIPT } from "@/lib/panels";
import { THEME_STORAGE_KEY } from "./constants";

/*
 * Выполняется до первой отрисовки и выставляет data-theme на <html>,
 * чтобы светлая или тёмная тема не мелькала при загрузке страницы. Там же ширина панелей.
 * На главной время суток ведёт прокрутка: она всегда начинается утром (components/landing).
 */
const script = `(function () {
  try {
    var stored = localStorage.getItem("${THEME_STORAGE_KEY}");
    var mode = stored === "light" || stored === "dark" ? stored : "system";
    var dark = mode === "dark" || (mode === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    var landing = location.pathname === "/";
    if (landing) document.documentElement.dataset.landing = "";
    document.documentElement.dataset.theme = dark && !landing ? "dark" : "light";
  } catch (error) {
    document.documentElement.dataset.theme = "light";
  }
  ${PANELS_SCRIPT}
})();`;

export function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: script }} />;
}
