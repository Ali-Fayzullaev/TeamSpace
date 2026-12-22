"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { PersonAvatar } from "@/components/chat/person-avatar";
import { useLive } from "@/components/live/live-provider";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { AVATAR_ACCEPT, removeAvatar, uploadAvatar } from "@/lib/live/avatar";
import { membersKey } from "@/lib/live/members";

export function AvatarField() {
  const { workspaceId, userId, members, nameOf } = useLive();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const picker = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<"upload" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const hasPhoto = members.some((member) => member.user_id === userId && member.avatar_path);

  async function apply(kind: "upload" | "remove", action: () => Promise<string | null>) {
    setPending(kind);
    setError(null);
    const problem = await action();
    setPending(null);
    if (problem) {
      setError(problem);
      return;
    }
    notify({ tone: "success", title: kind === "upload" ? "Фото обновлено" : "Фото удалено" });
    void queryClient.invalidateQueries({ queryKey: membersKey(workspaceId) });
  }

  return (
    <div className="flex items-center gap-4">
      <PersonAvatar name={nameOf(userId)} userId={userId} className="size-16 text-lg" />
      <div className="flex min-w-0 flex-col gap-1.5">
        <div className="flex flex-wrap gap-2">
          <input
            ref={picker}
            type="file"
            accept={AVATAR_ACCEPT}
            aria-label="Выбрать фото"
            tabIndex={-1}
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void apply("upload", () => uploadAvatar(file));
            }}
          />
          <Button
            variant="secondary"
            size="sm"
            className="pointer-coarse:h-11"
            loading={pending === "upload"}
            disabled={pending !== null}
            onClick={() => picker.current?.click()}
          >
            {hasPhoto ? "Заменить фото" : "Загрузить фото"}
          </Button>
          {hasPhoto ? (
            <Button
              variant="ghost"
              size="sm"
              className="pointer-coarse:h-11"
              loading={pending === "remove"}
              disabled={pending !== null}
              onClick={() => void apply("remove", removeAvatar)}
            >
              Удалить
            </Button>
          ) : null}
        </div>
        {error ? (
          <p role="alert" className="text-danger text-xs">
            {error}
          </p>
        ) : (
          <p className="text-muted text-xs">PNG, JPEG или WebP до 2 МБ. Фото видят ваши коллеги.</p>
        )}
      </div>
    </div>
  );
}
