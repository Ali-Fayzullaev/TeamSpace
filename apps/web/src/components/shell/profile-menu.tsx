"use client";

import { ChevronsUpDown, LogOut, Monitor, Moon, Settings, Sun } from "@/components/ui/icons";
import { useRouter } from "next/navigation";
import { PersonAvatar } from "@/components/chat/person-avatar";
import { useLive } from "@/components/live/live-provider";
import {
  THEME_LABELS,
  THEME_PREFERENCES,
  type ThemePreference,
} from "@/components/theme/constants";
import { useTheme } from "@/components/theme/theme-provider";
import { cn } from "@/components/ui/cn";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { clearDrafts } from "@/lib/chat/drafts";
import { rememberWorkspace } from "@/lib/last-workspace";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

const THEME_ICONS: Record<ThemePreference, typeof Sun> = {
  system: Monitor,
  light: Sun,
  dark: Moon,
};

const CONNECTION = {
  online: { label: "На связи", dot: "bg-success" },
  connecting: { label: "Подключаемся", dot: "bg-mustard" },
  offline: { label: "Нет связи", dot: "bg-danger" },
} as const;

/** Профиль, тема и выход. В боковой панели рядом с фото видны имя и состояние связи. */
export function ProfileMenu({
  userName,
  variant = "avatar",
}: {
  userName: string;
  variant?: "avatar" | "sidebar";
}) {
  const router = useRouter();
  const { userId, slug, connection, guest } = useLive();
  const { preference, setPreference } = useTheme();
  const { notify } = useToast();
  const status = CONNECTION[connection];
  const sidebar = variant === "sidebar";

  async function signOut() {
    const { error } = await createSupabaseBrowserClient().auth.signOut();
    if (error) {
      notify({
        tone: "error",
        title: "Не удалось выйти",
        description: "Проверьте связь и попробуйте ещё раз.",
      });
      return;
    }
    clearDrafts();
    rememberWorkspace(null);
    router.replace("/login");
    router.refresh();
  }

  return (
    <Menu>
      <MenuTrigger asChild>
        <button
          type="button"
          aria-label={sidebar ? `Меню профиля: ${userName}, ${status.label}` : "Меню профиля"}
          data-tip={sidebar ? `${userName}. ${status.label}` : undefined}
          className={cn(
            "group flex shrink-0 items-center",
            sidebar
              ? "hover:bg-surface-muted data-[state=open]:bg-surface-muted rail:size-11 rail:justify-center rail:px-0 h-12 w-full gap-2.5 rounded-full px-1.5 transition-colors duration-150"
              : "hover:ring-border size-9 justify-center rounded-full hover:ring-2 pointer-coarse:size-11",
          )}
        >
          <span className="relative shrink-0">
            <PersonAvatar
              name={userName}
              userId={userId}
              className={sidebar ? "size-9 text-xs" : "size-8 text-xs"}
            />
            <span
              aria-hidden="true"
              className={cn(
                "ring-surface absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2",
                status.dot,
              )}
            />
          </span>
          {sidebar ? (
            <>
              <span className="side:block hidden min-w-0 flex-1 text-left">
                <span className="block truncate text-sm leading-[18px] font-medium">
                  {userName}
                </span>{" "}
                <span className="text-muted block truncate text-xs leading-4">
                  {guest ? "Демо на сутки" : status.label}
                </span>
              </span>
              <ChevronsUpDown
                className="text-muted side:block hidden size-4 shrink-0"
                aria-hidden="true"
              />
            </>
          ) : null}
        </button>
      </MenuTrigger>
      <MenuContent label="Профиль" align={sidebar ? "start" : "end"}>
        <p className="px-2.5 pt-2 pb-1 text-sm font-medium">{guest ? "Демо на сутки" : userName}</p>
        <MenuSeparator />
        <MenuItem
          icon={<Settings className="size-4" />}
          onSelect={() => router.push(`/w/${slug}/settings`)}
        >
          {guest ? "Настройки" : "Настройки профиля"}
        </MenuItem>
        <MenuLabel>Тема</MenuLabel>
        {THEME_PREFERENCES.map((option) => {
          const Icon = THEME_ICONS[option];
          return (
            <MenuItem
              key={option}
              icon={<Icon className="size-4" />}
              selected={preference === option}
              onSelect={() => setPreference(option)}
            >
              {THEME_LABELS[option]}
            </MenuItem>
          );
        })}
        <MenuSeparator />
        <MenuItem icon={<LogOut className="size-4" />} onSelect={() => void signOut()}>
          {guest ? "Выйти из демо" : "Выйти из аккаунта"}
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
