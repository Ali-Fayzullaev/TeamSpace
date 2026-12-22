"use client";

import { describeAppError, normalizeDbError } from "@teamspace/contracts";
import { FolderPlus, Sparkles, UserPlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useLive } from "@/components/live/live-provider";
import { ProjectDialog } from "@/components/projects/project-dialog";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

/** Первый запуск: три отдельных действия. Пример загружается только по нажатию. */
export function FirstRun() {
  const { workspaceId, slug, members } = useLive();
  const router = useRouter();
  const { notify } = useToast();
  const [pending, setPending] = useState(false);
  // Повтор после обрыва связи не создаёт второй пример.
  const [commandKey] = useState(() => crypto.randomUUID());

  async function createSample() {
    setPending(true);
    const { error } = await createSupabaseBrowserClient().rpc("create_sample_project", {
      p_workspace: workspaceId,
      p_command_key: commandKey,
    });
    setPending(false);
    if (error) {
      notify({
        tone: "error",
        title: "Пример не создан",
        description: describeAppError(normalizeDbError(error)),
      });
      return;
    }
    notify({ tone: "success", title: "Пример готов" });
    router.push(`/w/${slug}/projects/WEB`);
  }

  const steps = [
    {
      icon: FolderPlus,
      title: "Создать проект",
      text: "Задачи, доска и канал команды в одном месте.",
      action: (
        <ProjectDialog workspaceId={workspaceId} slug={slug} members={members}>
          <Button className="pointer-coarse:h-11">Создать проект</Button>
        </ProjectDialog>
      ),
    },
    {
      icon: UserPlus,
      title: "Пригласить коллегу",
      text: "Ссылка действует 7 дней, роль выбираете вы.",
      action: (
        <Link
          href={`/w/${slug}/members`}
          className="border-border bg-surface hover:bg-surface-muted inline-flex h-10 items-center rounded-[var(--radius-control)] border px-4 text-sm font-medium pointer-coarse:h-11"
        >
          Пригласить
        </Link>
      ),
    },
    {
      icon: Sparkles,
      title: "Попробовать пример",
      text: "Проект с пятью задачами, документом и сообщением.",
      action: (
        <Button
          variant="secondary"
          loading={pending}
          onClick={() => void createSample()}
          className="pointer-coarse:h-11"
        >
          Загрузить пример
        </Button>
      ),
    },
  ];
  return (
    <section aria-labelledby="first-run" className="flex flex-col gap-3">
      <h2 id="first-run" className="text-base font-semibold">
        С чего начать
      </h2>
      <ul className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {steps.map(({ icon: Icon, title, text, action }) => (
          <li
            key={title}
            className="border-border bg-surface flex flex-col gap-4 rounded-[var(--radius-card)] border p-5"
          >
            <Icon className="text-primary size-5" aria-hidden="true" />
            <div className="flex flex-1 flex-col gap-1">
              <h3 className="text-sm font-semibold">{title}</h3>
              <p className="text-muted text-sm">{text}</p>
            </div>
            <div>{action}</div>
          </li>
        ))}
      </ul>
    </section>
  );
}
