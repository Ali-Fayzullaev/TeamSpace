"use client";

import type { ReactNode } from "react";
import { useTyping } from "@/components/live/live-provider";
import { typingPlace } from "@/components/live/use-presence";
import { useChat } from "./chat-provider";

/** Строка под названием чата: обычно подпись, а пока собеседник пишет — «печатает…». */
export function Subtitle({
  channelId,
  rootId,
  children,
}: {
  channelId: string;
  rootId: string | null;
  children?: ReactNode;
}) {
  const { nameOf } = useChat();
  const { typing } = useTyping();
  const place = typingPlace(channelId, rootId);
  const names = typing.filter((item) => item.place === place).map((item) => nameOf(item.userId));
  const text =
    names.length === 0
      ? ""
      : names.length === 1
        ? `${names[0]} печатает…`
        : names.length === 2
          ? `${names[0]} и ${names[1]} печатают…`
          : "Несколько человек печатают…";
  return (
    <div className="text-xs leading-4">
      <p aria-live="polite" className="text-primary truncate empty:hidden">
        {text}
      </p>
      {text ? null : children}
    </div>
  );
}
