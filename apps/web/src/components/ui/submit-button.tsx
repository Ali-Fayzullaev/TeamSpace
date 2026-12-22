"use client";

import { Button, type ButtonProps } from "./button";
import { useHydrated } from "./use-hydrated";

/**
 * Кнопка отправки формы, которую обрабатывает JavaScript.
 * До гидратации отключена: иначе браузер отправит форму сам, и поля окажутся в адресной строке.
 */
export function SubmitButton({ disabled, ...rest }: Omit<ButtonProps, "type">) {
  const hydrated = useHydrated();
  return <Button type="submit" disabled={!hydrated || disabled} {...rest} />;
}
