/**
 * Шапка чата и поле ввода лежат поверх ленты, сообщения проезжают под ними. Их высота меняется
 * (закреплённое, файлы, длинный текст), поэтому лента узнаёт её из переменной и оставляет место.
 */
function watch(name: string) {
  return (element: HTMLElement | null) => {
    const place = element?.closest<HTMLElement>("[data-feed]");
    if (!element || !place) return;
    const measure = () => place.style.setProperty(name, `${element.offsetHeight}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  };
}

// Функции постоянные: иначе React заново подключал бы наблюдателя при каждой отрисовке.
const WATCH = { "--chat-top": watch("--chat-top"), "--chat-bottom": watch("--chat-bottom") };

export const overFeed = (name: keyof typeof WATCH) => WATCH[name];
