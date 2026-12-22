# TeamSpace

Командная платформа для задач, обсуждений и документов. Небольшая команда (3–30 человек)
ведёт проекты в одном пространстве: превращает сообщение в задачу, ссылается на документ
и видит итог прямо в исходном обсуждении.

> **Статус:** этап 5 из 8 — документы. Подробности и статусы критериев приёмки — в
> [PROGRESS.md](PROGRESS.md). Техническое задание — в [TeamSpace-TZ.md](TeamSpace-TZ.md).

## Скриншоты

| Светлая тема                                                                | Тёмная тема                                                                    |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| ![Раздел «Сегодня», светлая тема](docs/screenshots/shell-light-desktop.png) | ![Раздел «Сегодня», тёмная тема](docs/screenshots/shell-dark-desktop.png)      |
| ![Доска проекта](docs/screenshots/stage-3-board-light.png)                  | ![Карточка задачи, тёмная тема](docs/screenshots/stage-3-task-dark.png)        |
| ![Канал и ветка](docs/screenshots/stage-4-chat-light.png)                   | ![Чат на телефоне, тёмная тема](docs/screenshots/stage-4-chat-mobile-dark.png) |

Витрина дизайн-системы: [`/design`](http://localhost:3000/design) (после запуска).

## Стек

- Next.js 16 (App Router), React 19, TypeScript strict
- Tailwind CSS 4, Radix UI, Lucide
- Supabase: PostgreSQL, Auth, Realtime, Storage, Edge Functions, Cron (локально)
- TanStack Query, Zod, Tiptap, dnd-kit (подключаются на соответствующих этапах)
- Vitest, Testing Library, Playwright, pgTAP, Deno (проверки)
- pnpm 10, Node.js 24 (см. `.nvmrc`), Docker Desktop, Supabase CLI

Бюджет проекта — 0 $. Все сервисы работают локально; платные API не используются.

## Быстрый старт

Требования: Node.js 24, pnpm 10, Docker Desktop (запущен), Git.

```bash
git clone https://github.com/Ali-Fayzullaev/TeamSpace.git
cd TeamSpace
pnpm install --frozen-lockfile
pnpm setup:local   # проверяет Docker, запускает локальную Supabase, создаёт apps/web/.env.local
pnpm dev           # приложение на http://localhost:3000
```

Первый запуск `setup:local` загружает образы Supabase и может занять несколько минут.
Повторный запуск безопасен: существующий `.env.local` не перезаписывается.

Остановить локальное окружение без потери данных: `pnpm stop:local`.

Локальные адреса (порты выбраны так, чтобы не конфликтовать с другими проектами Supabase):

| Сервис          | Адрес                                                   |
| --------------- | ------------------------------------------------------- |
| Приложение      | http://localhost:3000                                   |
| API Supabase    | http://127.0.0.1:64321                                  |
| База данных     | postgresql://postgres:postgres@127.0.0.1:64322/postgres |
| Studio          | http://127.0.0.1:64323                                  |
| Почта (Mailpit) | http://127.0.0.1:64324                                  |

## Проверки

| Команда               | Что делает                                                     |
| --------------------- | -------------------------------------------------------------- |
| `pnpm check`          | Prettier, ESLint, TypeScript strict и unit-тесты Vitest        |
| `pnpm test:e2e`       | Сквозные проверки Playwright в настольном и телефонном режимах |
| `pnpm db:test`        | Права, ограничения и функции базы через pgTAP                  |
| `pnpm check:recovery` | Обновление схемы и восстановление копии в отдельной среде      |
| `pnpm build`          | Production-сборка                                              |

CI (GitHub Actions) выполняет `pnpm check`, `pnpm build` и `pnpm test:e2e` на каждый push и pull request.

## Структура

```text
apps/web/              Next.js-приложение
  src/app/             маршруты
  src/components/      интерфейс: ui, theme, shell, brand
  src/lib/             служебные модули
packages/              общие контракты: схемы ввода, коды ошибок, типы БД
supabase/              конфигурация, миграции, Edge Functions и тесты pgTAP
tests/e2e/             сценарии Playwright
scripts/               установка и управление локальным окружением
docs/                  скриншоты и документация
```

## Документация

- [TeamSpace-TZ.md](TeamSpace-TZ.md) — техническое задание, приёмка A01–A32
- [PROGRESS.md](PROGRESS.md) — ход разработки и статусы критериев
- [docs/PERFORMANCE.md](docs/PERFORMANCE.md) — замеры скорости и условия
- [docs/RECOVERY.md](docs/RECOVERY.md) — копии, восстановление, обновление
- [CHANGELOG.md](CHANGELOG.md) — история версий

## Лицензия

Проект не опубликован под открытой лицензией. Все права защищены.
