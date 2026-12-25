import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";
import { GuestEntry } from "@/components/auth/guest-entry";
import { LoginForm } from "@/components/auth/login-form";
import { safeInternalPath } from "@/lib/safe-redirect";

export const metadata: Metadata = { title: "Вход" };

// Страница читает параметры запроса: рендерится на каждый запрос.
export const instant = false;

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const params = await searchParams;
  const next = safeInternalPath(params.next);
  return (
    <AuthShell
      title="Вход"
      description="Войдите, чтобы открыть свои пространства."
      footer={
        <>
          {/* Без почтового сервера регистрация — тупик, поэтому она только для приглашённых. */}
          {next.startsWith("/invite") ? (
            <>
              Нет аккаунта?{" "}
              <Link
                href={`/register?next=${encodeURIComponent(next)}`}
                // После входа прокси переадресует эту страницу, и предзагрузка давала бы 404.
                prefetch={false}
                className="text-primary inline-flex items-center font-medium underline-offset-4 hover:underline pointer-coarse:min-h-11"
              >
                Зарегистрироваться
              </Link>
              <br />
            </>
          ) : null}
          <Link
            href="/reset-password"
            className="text-primary inline-flex items-center font-medium underline-offset-4 hover:underline pointer-coarse:min-h-11"
          >
            Забыли пароль?
          </Link>
        </>
      }
    >
      <LoginForm next={next} linkError={params.error === "link"} />
      <GuestEntry />
    </AuthShell>
  );
}
