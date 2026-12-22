"use client";

import { useTyping } from "@/components/live/live-provider";
import { typingPlace } from "@/components/live/use-presence";
import { useChat } from "./chat-provider";

/** «Печатает…» под полем ввода. Место занято всегда, поэтому лента не сдвигается. */
export function TypingLine({ channelId, rootId }: { channelId: string; rootId: string | null }) {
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
    <p aria-live="polite" className="text-muted h-5 truncate px-1 pt-0.5 text-xs leading-[18px]">
      {text}
    </p>
  );
}
