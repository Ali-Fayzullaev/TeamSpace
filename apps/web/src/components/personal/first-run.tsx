"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useLive } from "@/components/live/live-provider";
import { RoomDoor, RoomPicture } from "@/components/brand/room-picture";
import { ProjectDialog } from "@/components/projects/project-dialog";
import { Button, buttonClass } from "@/components/ui/button";
import { failure, useToast } from "@/components/ui/toast";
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
      notify(failure("Пример не создан", error, () => void createSample()));
      return;
    }
    notify({ tone: "success", title: "Пример готов" });
    router.push(`/w/${slug}/projects/WEB`);
  }

  const steps = [
    {
      title: "Создать проект",
      text: "Задачи, доска и канал команды в одном месте.",
      action: (
        <ProjectDialog workspaceId={workspaceId} slug={slug} members={members}>
          <Button className="pointer-coarse:h-11">Создать проект</Button>
        </ProjectDialog>
      ),
    },
    {
      title: "Пригласить коллегу",
      text: "Ссылка действует 7 дней, роль выбираете вы.",
      action: (
        <Link href={`/w/${slug}/members`} className={buttonClass("secondary")}>
          Пригласить
        </Link>
      ),
    },
    {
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
    <section
      aria-labelledby="first-run"
      className="glass flex gap-8 rounded-[var(--radius-panel)] p-5 max-md:flex-col max-md:gap-5 md:items-center md:p-7 md:pr-9"
    >
      <div className="max-md:hidden">
        <RoomPicture name="table" />
      </div>
      <div className="md:hidden">
        <RoomDoor sizes="100vw" className="h-36 w-full rounded-xl object-[50%_46%]" />
      </div>
      <div className="min-w-0 flex-1">
        <h2 id="first-run" className="text-xl leading-7 font-semibold">
          С чего начать
        </h2>
        <ul className="divide-border mt-2 divide-y">
          {steps.map(({ title, text, action }) => (
            <li
              key={title}
              className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4"
            >
              <div className="min-w-0 flex-1 basis-[220px]">
                <h3 className="text-[15px] leading-[22px] font-semibold">{title}</h3>
                <p className="text-muted text-sm">{text}</p>
              </div>
              {action}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
