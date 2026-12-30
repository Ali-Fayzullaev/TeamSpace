import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/brand/logo";
import { RoomDoor } from "@/components/brand/room-picture";
import { preloadAppFont } from "@/lib/fonts";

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
  preloadAppFont();
  return (
    <div className="grid min-h-dvh grid-cols-1 lg:grid-cols-[minmax(480px,1fr)_minmax(0,1.15fr)]">
      <div className="flex min-w-0 flex-col">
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
        <main className="grid flex-1 place-items-center px-4 pb-16 max-lg:items-start">
          <div className="w-full max-w-[440px]">
            <RoomDoor
              className="mb-3.5 h-[176px] w-full rounded-[var(--radius-panel)] object-[50%_42%] lg:hidden!"
              sizes="440px"
            />
            <div className="glass rounded-[var(--radius-panel)] p-5 md:p-8">
              <h1 className="text-[30px] leading-9 font-semibold tracking-[-0.03em]">{title}</h1>
              {description ? <p className="text-muted mt-1.5 text-[15px]">{description}</p> : null}
              <div className="mt-7 flex flex-col gap-5">{children}</div>
              {footer ? (
                <div className="text-muted border-border mt-7 border-t pt-5 text-sm">{footer}</div>
              ) : null}
            </div>
          </div>
        </main>
      </div>
      {/* Та же комната, что на главной: за дверью работают. */}
      <div className="sticky top-0 hidden h-dvh p-4 lg:block">
        <RoomDoor
          className="size-full rounded-[var(--radius-panel)] object-[78%_72%]"
          sizes="55vw"
        />
      </div>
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
