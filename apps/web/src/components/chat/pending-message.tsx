"use client";

import { FileText, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { OutboxItem } from "@/lib/chat/types";
import { useChat } from "./chat-provider";
import { PersonAvatar } from "./person-avatar";
import { RichText } from "./rich-text";

/** Сообщение до подтверждения сервером. При сбое текст остаётся, повтор не создаёт копию. */
export function PendingMessage({ item }: { item: OutboxItem }) {
  const { nameOf, userId, retry, discard } = useChat();
  const failed = item.state === "failed";
  return (
    <div className="flex gap-3 px-4 py-1.5 md:px-5" aria-busy={item.state === "sending"}>
      <PersonAvatar name={nameOf(userId)} userId={userId} />
      <div className="min-w-0 flex-1">
        <p className="flex items-baseline gap-2 text-sm">
          <span className="truncate font-semibold">{nameOf(userId)}</span>
          {item.state === "sending" ? (
            <span className="text-muted text-xs">Отправляем…</span>
          ) : null}
        </p>
        <div className={item.state === "sent" ? undefined : "opacity-60"}>
          {item.body ? <RichText body={item.body} nameOf={nameOf} userId={userId} /> : null}
          {item.files.map((file) => (
            <p key={file.id} className="text-muted flex items-center gap-1.5 text-xs">
              <FileText className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{file.name}</span>
            </p>
          ))}
        </div>
        {failed ? (
          <div role="alert" className="mt-1 flex flex-wrap items-center gap-2">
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
    </div>
  );
}
