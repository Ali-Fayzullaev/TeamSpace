import { TASK_STATUS_LABELS } from "@teamspace/contracts";
import { FileText, MessageSquare } from "@/components/ui/icons";
import { StatusIcon } from "@/components/tasks/bits";
import { splitSnippet, type SearchResult } from "@/lib/search/api";

export function ResultIcon({ result }: { result: SearchResult }) {
  if (result.kind === "task" && result.status) return <StatusIcon status={result.status} />;
  const Icon = result.kind === "document" ? FileText : MessageSquare;
  return <Icon className="text-muted size-4 shrink-0" aria-hidden="true" />;
}

export function Snippet({ text }: { text: string }) {
  return splitSnippet(text).map((part, index) =>
    part.match ? (
      <mark key={index} className="bg-warning-soft text-text rounded px-0.5 font-medium">
        {part.text}
      </mark>
    ) : (
      <span key={index}>{part.text}</span>
    ),
  );
}

/** Название объекта. У сообщения его нет, поэтому показывается автор. */
export function resultTitle(result: SearchResult, nameOf: (id: string | null) => string) {
  return result.kind === "message" ? nameOf(result.authorId) : (result.title ?? "");
}

/** Где находится объект: номер, статус, проект или канал. */
export function resultPlace(result: SearchResult, nameOf: (id: string | null) => string): string {
  const parts =
    result.kind === "task"
      ? [
          `${result.projectKey}-${result.number}`,
          result.status ? TASK_STATUS_LABELS[result.status] : null,
        ]
      : result.kind === "message"
        ? [
            result.peerId
              ? `Личная переписка: ${nameOf(result.peerId)}`
              : `Канал «${result.channelName}»`,
          ]
        : [result.projectKey ? `Документ ${result.projectKey}` : "Документ"];
  if (result.archived) parts.push("в архиве");
  return parts.filter(Boolean).join(" · ");
}
