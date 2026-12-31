/**
 * Сколько строк показать на «Сегодня», решает высота окна. Сервер её не знает, поэтому отдаёт строки
 * с запасом, а лишние скрывает CSS: так ничего не прыгает и в скрытое нельзя попасть с клавиатуры.
 * Классы записаны целиком, иначе Tailwind их не найдёт.
 */
const HIDDEN_BELOW: Record<number, string> = {
  800: "[@media(max-height:799px)]:hidden",
  840: "[@media(max-height:839px)]:hidden",
  880: "[@media(max-height:879px)]:hidden",
  920: "[@media(max-height:919px)]:hidden",
  960: "[@media(max-height:959px)]:hidden",
  1000: "[@media(max-height:999px)]:hidden",
  1040: "[@media(max-height:1039px)]:hidden",
  1080: "[@media(max-height:1079px)]:hidden",
  1120: "[@media(max-height:1119px)]:hidden",
  1160: "[@media(max-height:1159px)]:hidden",
  1200: "[@media(max-height:1199px)]:hidden",
  1240: "[@media(max-height:1239px)]:hidden",
  1280: "[@media(max-height:1279px)]:hidden",
  1320: "[@media(max-height:1319px)]:hidden",
  1360: "[@media(max-height:1359px)]:hidden",
  1400: "[@media(max-height:1399px)]:hidden",
};
const STRETCH_UP_TO: Record<number, string> = {
  800: "lg:[@media(max-height:800px)]:flex-1",
  840: "lg:[@media(max-height:840px)]:flex-1",
  880: "lg:[@media(max-height:880px)]:flex-1",
  920: "lg:[@media(max-height:920px)]:flex-1",
  960: "lg:[@media(max-height:960px)]:flex-1",
  1000: "lg:[@media(max-height:1000px)]:flex-1",
  1040: "lg:[@media(max-height:1040px)]:flex-1",
  1080: "lg:[@media(max-height:1080px)]:flex-1",
  1120: "lg:[@media(max-height:1120px)]:flex-1",
  1160: "lg:[@media(max-height:1160px)]:flex-1",
  1200: "lg:[@media(max-height:1200px)]:flex-1",
  1240: "lg:[@media(max-height:1240px)]:flex-1",
  1280: "lg:[@media(max-height:1280px)]:flex-1",
  1320: "lg:[@media(max-height:1320px)]:flex-1",
  1360: "lg:[@media(max-height:1360px)]:flex-1",
  1400: "lg:[@media(max-height:1400px)]:flex-1",
};
/** То же, но широкому экрану хватает места всегда. */
const HIDDEN_BELOW_UNLESS_WIDE: Record<number, string> = {
  800: "max-2xl:[@media(max-height:799px)]:hidden",
  840: "max-2xl:[@media(max-height:839px)]:hidden",
  880: "max-2xl:[@media(max-height:879px)]:hidden",
  920: "max-2xl:[@media(max-height:919px)]:hidden",
  960: "max-2xl:[@media(max-height:959px)]:hidden",
  1000: "max-2xl:[@media(max-height:999px)]:hidden",
  1040: "max-2xl:[@media(max-height:1039px)]:hidden",
  1080: "max-2xl:[@media(max-height:1079px)]:hidden",
  1120: "max-2xl:[@media(max-height:1119px)]:hidden",
  1160: "max-2xl:[@media(max-height:1159px)]:hidden",
  1200: "max-2xl:[@media(max-height:1199px)]:hidden",
  1240: "max-2xl:[@media(max-height:1239px)]:hidden",
  1280: "max-2xl:[@media(max-height:1279px)]:hidden",
  1320: "max-2xl:[@media(max-height:1319px)]:hidden",
  1360: "max-2xl:[@media(max-height:1359px)]:hidden",
  1400: "max-2xl:[@media(max-height:1399px)]:hidden",
};
const FIRST_STEP = 800;
const LAST_STEP = 1400;
const step = (height: number) => Math.ceil(height / 40) * 40;

/** Строка видна, если окно не ниже height. null: такая высота уже не встречается, строка не нужна. */
export function visibleFrom(height: number, alwaysOnWide = false): string | null {
  const from = step(height);
  if (from > LAST_STEP) return null;
  if (from < FIRST_STEP) return "";
  return (alwaysOnWide ? HIDDEN_BELOW_UNLESS_WIDE : HIDDEN_BELOW)[from]!;
}

/** Блок дотягивается до низа окна, пока не хватает немного. Дальше он остался бы пустым. */
export function stretchUpTo(height: number): string {
  return STRETCH_UP_TO[Math.min(LAST_STEP, Math.max(FIRST_STEP, step(height)))]!;
}
