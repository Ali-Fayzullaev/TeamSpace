import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";
import { parseMessage } from "@/lib/chat/format";

/** Текст сообщения. Все части выводятся как текст React, HTML из сообщения не исполняется. */
export function RichText({
  body,
  nameOf,
  userId,
  children,
}: {
  body: string;
  nameOf: (id: string) => string;
  userId: string;
  /** Продолжение последней строки: место под время. */
  children?: ReactNode;
}) {
  return (
    <div className="text-[15px] leading-[22px] [overflow-wrap:anywhere] whitespace-pre-wrap">
      {parseMessage(body).map((part, index) => {
        switch (part.type) {
          case "pre":
            return (
              <pre
                key={index}
                tabIndex={0}
                className="bg-surface-muted my-1 max-w-full overflow-x-auto rounded-lg px-3 py-2 text-[13px] leading-5 [overflow-wrap:normal] whitespace-pre"
              >
                <code>{part.value}</code>
              </pre>
            );
          case "code":
            return (
              <code key={index} className="bg-surface-muted rounded px-1 py-0.5 text-[13px]">
                {part.value}
              </code>
            );
          case "link":
            return (
              <a
                key={index}
                href={part.value}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="text-primary underline underline-offset-2"
              >
                {part.value}
              </a>
            );
          case "mention":
            return (
              <span
                key={index}
                className={cn(
                  "rounded px-1 font-medium",
                  part.value === userId
                    ? "bg-warning-soft text-warning"
                    : "bg-primary-soft text-primary",
                )}
              >
                @{nameOf(part.value)}
              </span>
            );
          default:
            return <span key={index}>{part.value}</span>;
        }
      })}
      {children}
    </div>
  );
}
