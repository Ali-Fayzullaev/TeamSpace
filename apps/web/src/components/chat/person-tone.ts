// Фон непрозрачный: аватары в стопке перекрывают друг друга.
const TONES = [
  "bg-[#b5dcf5]",
  "bg-[#b4e4d0]",
  "bg-[#f8cd63]",
  "bg-[#f9b39f]",
  "bg-[#bccbfb]",
  "bg-[#a9d6af]",
  "bg-[#ffcba6]",
  "bg-[#dac6ee]",
] as const;

/** Цвет имени в общем чате: тот же оттенок, что у аватара. */
const NAMES = [
  "text-[#1d5f93] dark:text-[#b5dcf5]",
  "text-[#1a6d50] dark:text-[#b4e4d0]",
  "text-[#855300] dark:text-[#f8cd63]",
  "text-[#b0341d] dark:text-[#f9b39f]",
  "text-[#2a4bc4] dark:text-[#bccbfb]",
  "text-[#2c6b3c] dark:text-[#a9d6af]",
  "text-[#9a4a1d] dark:text-[#ffcba6]",
  "text-[#6c3f92] dark:text-[#dac6ee]",
] as const;

const toneOf = (name: string) =>
  [...name].reduce((sum, char) => (sum * 31 + (char.codePointAt(0) ?? 0)) >>> 0, 7) % TONES.length;

export const personFill = (name: string) => TONES[toneOf(name)];
export const personText = (name: string) => NAMES[toneOf(name)];

/** Первые буквы имени и фамилии. */
export const initialsOf = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
