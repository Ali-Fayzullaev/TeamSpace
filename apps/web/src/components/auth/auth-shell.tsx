import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/brand/logo";

/** Общая рамка страниц входа: одна компактная форма по центру (раздел 3.2 ТЗ). */
export function AuthShell({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-16 items-center px-4 md:px-8">
        <Link
          href="/"
          prefetch={false}
          aria-label="TeamSpace, на главную"
          className="inline-flex items-center pointer-coarse:min-h-11"
        >
          <Logo />
        </Link>
      </header>
      <main className="grid flex-1 place-items-center px-4 pt-2 pb-16 max-sm:items-start">
        <div className="border-border bg-surface w-full max-w-[440px] rounded-[var(--radius-modal)] border p-6 sm:p-9">
          <h1 className="text-[28px] leading-9 font-semibold tracking-[-0.025em]">{title}</h1>
          {description ? <p className="text-muted mt-2 text-sm">{description}</p> : null}
          <div className="mt-8 flex flex-col gap-5">{children}</div>
          {footer ? (
            <div className="text-muted border-border mt-7 border-t pt-5 text-sm">{footer}</div>
          ) : null}
        </div>
      </main>
    </div>
  );
}

export function FormMessage({ tone, children }: { tone: "error" | "info"; children: ReactNode }) {
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={
        tone === "error"
          ? "bg-danger-soft text-danger rounded-[var(--radius-control)] px-3 py-2.5 text-sm"
          : "bg-primary-soft text-primary rounded-[var(--radius-control)] px-3 py-2.5 text-sm"
      }
    >
      {children}
    </p>
  );
}
