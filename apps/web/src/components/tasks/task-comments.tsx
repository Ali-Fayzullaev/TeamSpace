"use client";

import { CHAT_LIMITS, describeAppError, normalizeDbError } from "@teamspace/contracts";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { PersonAvatar } from "@/components/chat/person-avatar";
import { RichText } from "@/components/chat/rich-text";
import { Button } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { useHydrated } from "@/components/ui/use-hydrated";
import { useUnsavedWarning } from "@/components/ui/use-unsaved-warning";
import { readDraft, writeDraft } from "@/lib/chat/drafts";
import type { TaskComment } from "@/lib/data/chat";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { formatTimestamp } from "@/lib/tasks/format";
import type { MemberOption } from "@/lib/tasks/types";

type Props = {
  taskId: string;
  comments: TaskComment[];
  members: MemberOption[];
  userId: string;
  timezone: string;
  canWrite: boolean;
};

/** Черновик лежит в хранилище вкладки, поэтому читается после гидратации. */
export function TaskComments(props: Props) {
  const hydrated = useHydrated();
  return <Comments key={hydrated ? "ready" : "server"} {...props} hydrated={hydrated} />;
}

function Comments({
  taskId,
  comments,
  members,
  userId,
  timezone,
  canWrite,
  hydrated,
}: Props & { hydrated: boolean }) {
  const router = useRouter();
  const { notify } = useToast();
  const draftKey = `${userId}:comment:${taskId}`;
  const [body, setBody] = useState(() => (hydrated ? readDraft(draftKey) : ""));
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  // Ключ меняется только после успеха: повтор при обрыве не создаёт второй комментарий.
  const [clientId, setClientId] = useState<string | null>(null);
  useUnsavedWarning(body.trim() !== "");
  const names = new Map(members.map((member) => [member.user_id, member.display_name]));
  const nameOf = (id: string | null) =>
    id ? (names.get(id) ?? "Бывший участник") : "Удалённый пользователь";

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!body.trim()) {
      setError("Введите текст комментария");
      return;
    }
    const key = clientId ?? crypto.randomUUID();
    setClientId(key);
    setPending(true);
    const { error: rpcError } = await createSupabaseBrowserClient().rpc("add_task_comment", {
      p_task: taskId,
      p_body: body,
      p_client_id: key,
    });
    setPending(false);
    setError(rpcError ? describeAppError(normalizeDbError(rpcError)) : undefined);
    if (rpcError) return;
    setBody("");
    writeDraft(draftKey, "");
    setClientId(null);
    router.refresh();
  }

  async function remove(id: string) {
    const { error: rpcError } = await createSupabaseBrowserClient().rpc("delete_task_comment", {
      p_comment: id,
    });
    if (rpcError) {
      notify({
        tone: "error",
        title: "Комментарий не удалён",
        description: describeAppError(normalizeDbError(rpcError)),
      });
    }
    router.refresh();
  }

  return (
    <section
      aria-labelledby="comments-title"
      className="border-border bg-surface flex flex-col gap-4 rounded-[var(--radius-card)] border p-5"
    >
      <h2 id="comments-title" className="text-base font-semibold">
        Комментарии
      </h2>
      {comments.length === 0 ? (
        <p className="text-muted text-sm">Комментариев пока нет.</p>
      ) : (
        <ol className="flex flex-col gap-4">
          {comments.map((comment) => (
            <li key={comment.id} className="flex gap-3">
              <PersonAvatar name={nameOf(comment.author_id)} userId={comment.author_id} />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
                  <span className="font-semibold">{nameOf(comment.author_id)}</span>
                  <span className="text-muted text-xs">
                    {formatTimestamp(comment.created_at, timezone)}
                  </span>
                </p>
                {comment.deleted_at ? (
                  <p className="text-muted text-sm italic">Комментарий удалён</p>
                ) : (
                  <RichText body={comment.body} nameOf={nameOf} userId={userId} />
                )}
              </div>
              {canWrite && comment.author_id === userId && !comment.deleted_at ? (
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-muted pointer-coarse:h-11"
                  onClick={() => void remove(comment.id)}
                >
                  Удалить
                </Button>
              ) : null}
            </li>
          ))}
        </ol>
      )}
      {canWrite ? (
        <form onSubmit={onSubmit} noValidate className="flex flex-col items-start gap-3 *:w-full">
          <Textarea
            label="Новый комментарий"
            rows={3}
            maxLength={CHAT_LIMITS.messageMax}
            value={body}
            readOnly={!hydrated}
            error={error}
            onChange={(event) => {
              setBody(event.target.value);
              writeDraft(draftKey, event.target.value);
              // Другой текст — другая команда: прежний ключ вернул бы старый комментарий.
              setClientId(null);
            }}
          />
          <SubmitButton loading={pending} className="sm:w-auto!">
            Отправить комментарий
          </SubmitButton>
        </form>
      ) : null}
    </section>
  );
}
