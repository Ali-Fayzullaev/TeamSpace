"use client";

import { useSyncExternalStore } from "react";
import { Button, type ButtonProps } from "./button";

const subscribe = () => () => {};

/**
 * Кнопка отправки формы, которую обрабатывает JavaScript.
 * До гидратации отключена: иначе браузер отправит форму сам, и поля окажутся в адресной строке.
 */
export function SubmitButton({ disabled, ...rest }: Omit<ButtonProps, "type">) {
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  return <Button type="submit" disabled={!hydrated || disabled} {...rest} />;
}
