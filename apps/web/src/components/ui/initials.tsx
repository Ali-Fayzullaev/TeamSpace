/** Буквы рисует CSS: для голосового управления и поиска по странице это картинка, а не подпись кнопки. */
export function Initials({ text }: { text: string }) {
  return <span aria-hidden="true" data-text={text} className="before:content-[attr(data-text)]" />;
}
