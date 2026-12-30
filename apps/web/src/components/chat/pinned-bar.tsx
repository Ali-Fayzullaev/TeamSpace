"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pin, X } from "@/components/ui/icons";
import { useEffect, useState } from "react";
import { fetchPins, quoteOf } from "@/lib/chat/api";
import { quoteLine } from "@/lib/chat/format";
import { useChat } from "./chat-provider";

/** Закреплённые сообщения под шапкой чата. Нажатие ведёт к сообщению и показывает следующее. */
export function PinnedBar({
  channelId,
  writable,
  onJump,
}: {
  channelId: string;
  writable: boolean;
  onJump: (messageId: string) => void;
}) {
  const { listen, nameOf, pinMessage } = useChat();
  const queryClient = useQueryClient();
  const [at, setAt] = useState(0);
  const { data: pins = [] } = useQuery({
    queryKey: ["pins", channelId],
    queryFn: () => fetchPins(channelId),
  });

  useEffect(
    () =>
      listen((signal) => {
        if (signal.type !== "message" || signal.channelId !== channelId) return;
        const known = queryClient
          .getQueryData<{ id: string }[]>(["pins", channelId])
          ?.some((pin) => pin.id === signal.id);
        if (signal.pinned || known) {
          void queryClient.invalidateQueries({ queryKey: ["pins", channelId] });
        }
      }),
    [listen, queryClient, channelId],
  );

  const index = at % Math.max(pins.length, 1);
  const pin = pins[index];
  if (!pin) return null;
  const place = pins.length > 1 ? ` ${index + 1} из ${pins.length}` : "";
  const line = quoteLine(quoteOf(pin), nameOf);
  return (
    <div className="border-border flex h-12 shrink-0 items-center border-t pr-2 md:pr-4">
      <button
        type="button"
        onClick={() => {
          onJump(pin.id);
          setAt(index + 1);
        }}
        className="hover:bg-surface-muted flex h-full min-w-0 flex-1 items-center gap-3 px-4 text-left transition-colors duration-150 md:px-5"
      >
        <Pin className="text-muted size-4 shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1 text-[13px] leading-[18px]">
          <span className="block truncate font-semibold">
            Закреплённое сообщение
            <span className="text-muted tabular font-normal">{place}</span>
          </span>
          <span className="text-muted block truncate">{line}</span>
        </span>
      </button>
      {writable ? (
        <button
          type="button"
          aria-label="Открепить сообщение"
          title="Открепить"
          onClick={() => void pinMessage(pin)}
          className="text-muted hover:bg-surface-muted hover:text-text grid size-9 shrink-0 place-items-center rounded-full pointer-coarse:size-11"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
