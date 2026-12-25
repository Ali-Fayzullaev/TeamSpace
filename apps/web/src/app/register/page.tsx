import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";
import { RegisterForm } from "@/components/auth/register-form";
import { safeInternalPath } from "@/lib/safe-redirect";

export const metadata: Metadata = { title: "Регистрация" };

// Страница читает параметры запроса: рендерится на каждый запрос.
export const instant = false;

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const next = safeInternalPath((await searchParams).next);
  return (
    <AuthShell
      title="Создать аккаунт"
      description="Понадобится имя и email. Пространство создаёте после входа или принимаете приглашение."
      footer={
        <>
          Уже есть аккаунт?{" "}
          <Link
            href={`/login?next=${encodeURIComponent(next)}`}
            // После входа прокси переадресует эту страницу, и предзагрузка давала бы 404.
            prefetch={false}
            className="text-primary inline-flex items-center font-medium underline-offset-4 hover:underline pointer-coarse:min-h-11"
          >
            Войти
          </Link>
        </>
      }
    >
      <RegisterForm next={next} />
    </AuthShell>
  );
}
