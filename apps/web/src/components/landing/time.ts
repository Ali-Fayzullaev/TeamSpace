/**
 * Время суток на главной. Обычно его ведёт прокрутка, а внизу страницы можно выбрать самому.
 * Рассказ и переключатель далеко друг от друга, поэтому состояние живёт здесь.
 */
export type Time = "day" | "night";

let night = false;
let choice: Time | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((run) => run());

export const time = {
  isNight: () => night,
  choice: () => choice,
  /** Зовёт рассказ, когда небо стемнело или посветлело. */
  setNight(next: boolean) {
    if (night === next) return;
    night = next;
    tell();
  },
  choose(next: Time | null) {
    choice = next;
    tell();
  },
  subscribe(run: () => void) {
    listeners.add(run);
    return () => {
      listeners.delete(run);
    };
  },
};
