import Link from "next/link";
import { Logo } from "@/components/brand/logo";

export default function HomePage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-16 items-center justify-between px-4 md:px-8">
        <Logo />
        <Link
          href="/design"
          className="text-primary text-sm font-medium underline-offset-4 hover:underline"
        >
          Дизайн-система
        </Link>
      </header>
      <main className="mx-auto flex w-full max-w-[560px] flex-1 flex-col justify-center px-4 pb-20">
        <h1 className="text-[28px] leading-9 font-semibold tracking-[-0.02em]">
          Команда, задачи и документы в одном месте
        </h1>
        <p className="text-muted mt-3 text-base leading-6">
          Превращайте сообщение в задачу, ссылайтесь на документы и видите итог прямо в обсуждении.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            href="/w/studio-sever/today"
            className="bg-primary text-on-primary hover:bg-primary-hover inline-flex h-10 items-center rounded-[var(--radius-control)] px-4 text-sm font-medium"
          >
            Открыть демо-пространство
          </Link>
        </div>
      </main>
    </div>
  );
}
