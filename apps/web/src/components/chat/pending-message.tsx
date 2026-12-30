"use client";

import { Check, Clock, FileText, RotateCw } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import type { OutboxItem } from "@/lib/chat/types";
import { useChat } from "./chat-provider";
import { BUBBLE, OWN_BUBBLE } from "./message-item";
import { Quote } from "./quote";
import { RichText } from "./rich-text";

/** Сообщение до подтверждения сервером. При сбое текст остаётся, повтор не создаёт копию. */
export function PendingMessage({ item }: { item: OutboxItem }) {
  const { nameOf, userId, retry, discard } = useChat();
  const failed = item.state === "failed";
  const Icon = item.state === "sent" ? Check : Clock;
  return (
    <div
      className="flex flex-col items-end gap-1 px-3 pt-1 md:px-4"
      aria-busy={item.state === "sending"}
    >
      <div className={`${BUBBLE} ${OWN_BUBBLE}`}>
        {item.quote ? <Quote own quote={item.quote} className="my-1" /> : null}
        {item.files.map((file) => (
          <p key={file.id} className="text-muted flex items-center gap-1.5 text-xs leading-5">
            <FileText className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{file.name}</span>
          </p>
        ))}
        <div className="relative">
          <RichText body={item.body} nameOf={nameOf} userId={userId}>
            <span aria-hidden="true" className="inline-block w-6" />
          </RichText>
          {failed ? null : (
            <span className="text-muted absolute right-0 bottom-0.5">
              <Icon className="size-3" aria-hidden="true" />
              <span className="sr-only">
                {item.state === "sent" ? "Отправлено" : "Отправляем…"}
              </span>
            </span>
          )}
        </div>
      </div>
      {failed ? (
        <div role="alert" className="flex flex-wrap items-center justify-end gap-2">
          <span className="text-danger text-xs">Не отправлено. {item.error}</span>
          <Button size="sm" variant="secondary" onClick={() => retry(item.clientId)}>
            <RotateCw className="size-3.5" aria-hidden="true" />
            Повторить
          </Button>
          <Button size="sm" variant="ghost" onClick={() => discard(item.clientId)}>
            Убрать
          </Button>
        </div>
      ) : null}
    </div>
  );
}
