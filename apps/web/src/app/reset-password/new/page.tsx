import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { NewPasswordForm } from "@/components/auth/new-password-form";

export const metadata: Metadata = { title: "Новый пароль" };

export default function NewPasswordPage() {
  return (
    <AuthShell title="Новый пароль" description="После смены старый пароль перестанет работать.">
      <NewPasswordForm />
    </AuthShell>
  );
}
