import Link from "next/link";
import type { ReactNode } from "react";
import { NotificationSettings } from "@/components/personal/notification-settings";
import { SecuritySettings } from "@/components/personal/security-settings";
import { ThemeSwitcher } from "@/components/theme/theme-switcher";
import { cn } from "@/components/ui/cn";
import { UnavailableState } from "@/components/ui/unavailable-state";
import { ProfileSettings, WorkspaceSettings } from "@/components/workspace/settings-panel";
import { getWorkspaceContext } from "@/lib/data/workspace-context";

export const metadata = { title: "Настройки" };

// Страница зависит от адреса и сессии: отключаем проверку мгновенной навигации.
export const instant = false;

const TABS = [
  ["profile", "Профиль"],
  ["appearance", "Внешний вид"],
  ["notifications", "Уведомления"],
  ["workspace", "Пространство"],
  ["security", "Безопасность"],
] as const;

export default async function SettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const [{ slug }, search] = await Promise.all([params, searchParams]);
  const context = await getWorkspaceContext(slug);
  if (!context) return <UnavailableState />;
  const [tab, title] = TABS.find(([key]) => key === search.tab) ?? TABS[0];

  const content: Record<(typeof TABS)[number][0], ReactNode> = {
    profile: <ProfileSettings userId={context.userId} />,
    appearance: (
      <div className="flex flex-col items-start gap-3">
        <p className="text-muted text-sm">
          «Системная» следует теме устройства. Выбор хранится в этом браузере.
        </p>
        <ThemeSwitcher />
      </div>
    ),
    notifications: <NotificationSettings />,
    workspace: (
      <WorkspaceSettings
        workspaceId={context.workspace.id}
        name={context.workspace.name}
        timezone={context.workspace.timezone}
        role={context.role}
        archived={context.workspace.archived}
        userId={context.userId}
      />
    ),
    security: <SecuritySettings />,
  };

  return (
    <div className="mx-auto flex w-full max-w-[960px] flex-col gap-6">
      <h1 className="text-[28px] leading-9 font-semibold tracking-[-0.02em]">Настройки</h1>
      <div className="grid grid-cols-1 items-start gap-6 md:grid-cols-[200px_minmax(0,1fr)]">
        <nav aria-label="Разделы настроек" className="flex gap-1 overflow-x-auto md:flex-col">
          {TABS.map(([key, label]) => (
            <Link
              key={key}
              href={`/w/${slug}/settings${key === "profile" ? "" : `?tab=${key}`}`}
              aria-current={tab === key ? "page" : undefined}
              className={cn(
                "flex h-10 shrink-0 items-center rounded-[var(--radius-control)] px-3 text-sm font-medium pointer-coarse:h-11",
                tab === key ? "bg-primary-soft text-primary" : "text-muted hover:bg-surface-muted",
              )}
            >
              {label}
            </Link>
          ))}
        </nav>
        <section
          aria-labelledby="settings-title"
          className="border-border bg-surface flex flex-col gap-6 rounded-[var(--radius-card)] border p-5 md:p-6"
        >
          <h2 id="settings-title" className="text-base font-semibold">
            {title}
          </h2>
          {content[tab]}
        </section>
      </div>
    </div>
  );
}
