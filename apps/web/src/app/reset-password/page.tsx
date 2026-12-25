import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";
import { ResetRequestForm } from "@/components/auth/reset-request-form";

export const metadata: Metadata = { title: "Восстановление пароля" };

export default function ResetPasswordPage() {
  return (
    <AuthShell
      title="Восстановление пароля"
      description="Введите email, и мы отправим ссылку для нового пароля."
      footer={
        <Link
          href="/login"
          prefetch={false}
          className="text-primary inline-flex items-center font-medium underline-offset-4 hover:underline pointer-coarse:min-h-11"
        >
          Вернуться ко входу
        </Link>
      }
    >
      <ResetRequestForm />
    </AuthShell>
  );
}
