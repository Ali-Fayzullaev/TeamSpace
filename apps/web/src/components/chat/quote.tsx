"use client";

import { cn } from "@/components/ui/cn";
import { quoteLine } from "@/lib/chat/format";
import type { QuoteView } from "@/lib/chat/types";
import { useChat } from "./chat-provider";
import { personText } from "./person-avatar";

/** Начало сообщения, на которое отвечают. С обработчиком это кнопка, ведущая к нему. */
export function Quote({
  quote,
  onOpen,
  own = false,
  className,
}: {
  quote: QuoteView;
  onOpen?: (messageId: string) => void;
  /** Цитата внутри своего цветного сообщения: подложка светлее его фона. */
  own?: boolean;
  className?: string;
}) {
  const { nameOf } = useChat();
  const author = nameOf(quote.author_id);
  const line = quoteLine(quote, nameOf);
  const box = cn(
    "border-primary relative block min-w-0 rounded-md border-l-[3px] py-1 pr-2.5 pl-2 text-left text-[13px] leading-[18px]",
    own ? "bg-surface/60" : "bg-primary/8",
    className,
  );
  const content = (
    <>
      <span className={cn("block truncate font-semibold", personText(author))}>{author}</span>
      <span className={cn("block truncate", quote.deleted && "text-muted italic")}>{line}</span>
    </>
  );
  return onOpen ? (
    <button
      type="button"
      onClick={() => onOpen(quote.id)}
      className={cn(
        box,
        "transition-colors duration-150",
        own ? "hover:bg-surface/90" : "hover:bg-primary/12",
      )}
    >
      <span className="sr-only">Ответ на сообщение:</span>
      {content}
    </button>
  ) : (
    <div className={box}>{content}</div>
  );
}
