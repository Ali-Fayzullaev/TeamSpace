import type { Metadata } from "next";
import { Logo, LogoMark } from "@/components/brand/logo";
import { ThemeSwitcher } from "@/components/theme/theme-switcher";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { DesignDemoActions } from "@/components/design/design-demo-actions";

export const metadata: Metadata = { title: "Дизайн-система" };

// Витрина статична: отключаем проверку мгновенной навигации dev-режима (см. PROGRESS.md, открытые вопросы).
export const instant = false;

const COLOR_TOKENS = [
  { name: "background", label: "Рабочее поле" },
  { name: "surface", label: "Карточки, меню" },
  { name: "surface-muted", label: "Наведение" },
  { name: "text", label: "Основной текст" },
  { name: "muted", label: "Подписи" },
  { name: "border", label: "Разделители" },
  { name: "primary", label: "Главное действие" },
  { name: "success", label: "Выполнено" },
  { name: "warning", label: "Срок, внимание" },
  { name: "danger", label: "Ошибка" },
] as const;

function Section({
  title,
  id,
  children,
}: {
  title: string;
  id: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="border-border flex flex-col gap-4 border-t pt-8">
      <h2 id={id} className="text-xl leading-7 font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

export default function DesignPage() {
  return (
    <div className="mx-auto flex w-full max-w-[1040px] flex-col gap-10 px-4 pt-6 pb-16 md:px-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-2">
          <Logo />
          <h1 className="text-[28px] leading-9 font-semibold tracking-[-0.02em]">Дизайн-система</h1>
          <p className="text-muted max-w-xl text-sm">
            Токены, типографика и базовые компоненты. Все элементы проверяются в светлой и тёмной
            теме.
          </p>
        </div>
        <ThemeSwitcher />
      </header>

      <Section title="Знак" id="brand">
        <div className="flex flex-wrap items-end gap-8">
          <div className="flex flex-col items-center gap-2">
            <LogoMark className="text-primary size-16" />
            <span className="text-muted text-xs">Основной</span>
          </div>
          <div className="bg-text text-background flex flex-col items-center gap-2 rounded-[var(--radius-card)] p-4">
            <LogoMark className="size-12" />
            <span className="text-xs opacity-70">Монохром</span>
          </div>
          <div className="flex flex-col items-center gap-2">
            <LogoMark className="text-primary size-4" />
            <span className="text-muted text-xs">16 px</span>
          </div>
        </div>
      </Section>

      <Section title="Цвета" id="colors">
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {COLOR_TOKENS.map((token) => (
            <li
              key={token.name}
              className="border-border bg-surface overflow-hidden rounded-[var(--radius-card)] border"
            >
              <div
                className="h-12"
                style={{ background: `var(--ts-${token.name})` }}
                aria-hidden="true"
              />
              <div className="px-3 py-2">
                <p className="text-[13px] font-medium">{token.name}</p>
                <p className="text-muted text-xs">{token.label}</p>
              </div>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Типографика" id="type">
        <div className="flex flex-col gap-3">
          <p className="text-[28px] leading-9 font-semibold tracking-[-0.02em]">
            Заголовок страницы 28/36
          </p>
          <p className="text-xl leading-7 font-semibold">Заголовок раздела 20/28</p>
          <p className="text-base leading-6 font-medium">Подзаголовок 16/24 · 500</p>
          <p className="text-sm leading-[22px]">
            Основной текст 14/22. Задачи, сообщения и описания.
          </p>
          <p className="text-muted text-xs leading-[18px]">
            Подписи 12/18 · Сегодня, 18:40 · WEB-24
          </p>
          <p className="tabular text-sm font-semibold">0123456789 · 1 248 задач</p>
        </div>
      </Section>

      <Section title="Кнопки" id="buttons">
        <div className="flex flex-wrap items-center gap-3">
          <Button>Создать задачу</Button>
          <Button variant="secondary">Отмена</Button>
          <Button variant="ghost">Подробнее</Button>
          <Button variant="danger">Удалить</Button>
          <Button disabled>Отключена</Button>
          <Button loading>Сохраняем</Button>
          <Button size="sm">Небольшая</Button>
          <Button size="sm" variant="secondary">
            Фильтр
          </Button>
        </div>
      </Section>

      <Section title="Поля и значки" id="fields">
        <div className="grid gap-6 md:grid-cols-2">
          <Input
            label="Название задачи"
            placeholder="Например, «Проверить кнопку оплаты»"
            hint="От 1 до 160 символов"
          />
          <Input
            label="Ключ проекта"
            defaultValue="WEB!"
            error="Допустимы только заглавные латинские буквы и цифры"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge>Без исполнителя</Badge>
          <Badge tone="primary">В работе</Badge>
          <Badge tone="success">Готово</Badge>
          <Badge tone="warning">Сегодня, 18:00</Badge>
          <Badge tone="danger">Просрочено</Badge>
        </div>
      </Section>

      <Section title="Загрузка" id="loading">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="border-border bg-surface flex flex-col gap-3 rounded-[var(--radius-card)] border p-4">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="mt-2 h-6 w-16 rounded-md" />
          </div>
        </div>
      </Section>

      <Section title="Окна, меню и уведомления" id="overlays">
        <DesignDemoActions />
      </Section>
    </div>
  );
}
