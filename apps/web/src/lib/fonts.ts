import { preload } from "react-dom";

/** Две части Inter, нужные любой русской странице. Без подсказки браузер найдёт их только после CSS. */
const FONTS = [
  new URL("@fontsource-variable/inter/files/inter-cyrillic-wght-normal.woff2", import.meta.url),
  new URL("@fontsource-variable/inter/files/inter-latin-wght-normal.woff2", import.meta.url),
];

/** Зовут каркас приложения и страницы входа. У главной свой шрифт, поэтому в общем layout её нет. */
export function preloadAppFont() {
  for (const font of FONTS) {
    preload(font.toString(), { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
  }
}
