# TeamSpace

Командная платформа для задач, обсуждений и документов. Небольшая команда (3–30 человек)
ведёт проекты в одном пространстве: превращает сообщение в задачу, ссылается на документ
и видит итог прямо в исходном обсуждении.

> **Версия 1.0.0.** Все восемь этапов технического задания выполнены. Что проверено и что нет —
> в [отчёте о приёмке](docs/ACCEPTANCE.md). Ход работы — в [PROGRESS.md](PROGRESS.md).

## Ролик

[Две минуты с русской озвучкой](docs/demo/teamspace-demo.mp4) и
[субтитры](docs/demo/teamspace-demo.srt): сообщение дизайнера становится задачей WEB-24, проходит
проверку и возвращается в чат отметкой «Готово». Записан настоящий интерфейс.

## Скриншоты

| Светлая тема                                                           | Тёмная тема                                                               |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| ![Экран «Сегодня», светлая тема](docs/screenshots/v1-today-light.webp) | ![Экран «Сегодня», тёмная тема](docs/screenshots/v1-today-dark.webp)      |
| ![Доска проекта](docs/screenshots/v1-board-light.webp)                 | ![Документ, тёмная тема](docs/screenshots/v1-document-dark.webp)          |
| ![Канал проекта](docs/screenshots/v1-chat-light.webp)                  | ![Чат на телефоне, тёмная тема](docs/screenshots/v1-chat-phone-dark.webp) |

Витрина дизайн-системы: [`/design`](http://localhost:3000/design) (после запуска).

## Стек

- Next.js 16 (App Router), React 19, TypeScript strict
- Tailwind CSS 4, Radix UI, Lucide
- Supabase: PostgreSQL, Auth, Realtime, Storage, Edge Functions, Cron (локально)
- TanStack Query, Zod, Tiptap, dnd-kit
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
Повторный запуск безопасен: существующий `.env.local` не перезаписывается, данные сохраняются.
Обработчик файлов (Edge Function) запускается вместе с локальной Supabase, отдельная команда не нужна.

Остановить локальное окружение без потери данных: `pnpm stop:local`. Следующий `pnpm setup:local`
поднимет его с теми же данными.

После перезагрузки компьютера или Docker Desktop тоже выполните `pnpm setup:local`: обработчик файлов
сам не запускается, и без него вложения не загрузятся.

Если порт 3000 занят, запустите `pnpm dev --port 3400` и укажите этот адрес в
`NEXT_PUBLIC_SITE_URL` файла `apps/web/.env.local`, чтобы ссылки из писем вели куда нужно. Порты 3000 и
3400 уже разрешены в `supabase/config.jsonc`.

## Посмотреть вдвоём

```bash
pnpm demo:seed   # вымышленные пространства «Студия Север» и «Маяк», повторный запуск безопасен
```

Пароль у всех демопользователей один: `demo-local-password-123`. Он работает только на вашем
компьютере.

| Кто          | Роль          | Адрес для входа             |
| ------------ | ------------- | --------------------------- |
| Марина       | Владелец      | marina@demo.teamspace.local |
| Илья         | Администратор | ilya@demo.teamspace.local   |
| Ева          | Дизайнер      | eva@demo.teamspace.local    |
| Тимур        | Разработчик   | timur@demo.teamspace.local  |
| Нина         | Наблюдатель   | nina@demo.teamspace.local   |
| Роман, Лидия | «Маяк»        | roman@…, lidia@…            |

1. Войдите Мариной в обычном окне и Тимуром в приватном: у окон будут разные сессии.
2. **Живые обновления.** Откройте в обоих окнах проект «Запуск сайта» и перенесите карточку в одном.
   Во втором она переместится без перезагрузки. То же с сообщением в канале проекта.
3. **Письма.** Зарегистрируйте нового человека или запросите новый пароль: письмо придёт не наружу,
   а в локальную почту http://127.0.0.1:64324.
4. **Права.** Войдите Ниной: она читает, но не меняет. Роман из «Маяка» не увидит «Студию Север»
   даже по прямой ссылке.

Если обновления не приходят, проверьте, что контейнер `supabase_realtime_teamspace` запущен:
`docker ps --filter name=teamspace`.

Локальные адреса (порты выбраны так, чтобы не конфликтовать с другими проектами Supabase):

| Сервис          | Адрес                                                   |
| --------------- | ------------------------------------------------------- |
| Приложение      | http://localhost:3000                                   |
| API Supabase    | http://127.0.0.1:64321                                  |
| База данных     | postgresql://postgres:postgres@127.0.0.1:64322/postgres |
| Studio          | http://127.0.0.1:64323                                  |
| Почта (Mailpit) | http://127.0.0.1:64324                                  |

## Проверки

| Команда                   | Что делает                                                                    |
| ------------------------- | ----------------------------------------------------------------------------- |
| `pnpm check`              | Prettier, ESLint, TypeScript strict, Deno check и unit-тесты Vitest           |
| `pnpm test:e2e`           | Сквозные проверки Playwright: Chromium (компьютер и телефон), Firefox, WebKit |
| `pnpm test:visual:update` | Обновляет эталоны внешнего вида после намеренной правки дизайна               |
| `pnpm db:test`            | Права, ограничения и функции базы через pgTAP                                 |
| `pnpm check:recovery`     | Обновление схемы и восстановление копии в отдельной среде                     |
| `pnpm demo:check`         | Проходит сценарий ролика в запущенном приложении на свежих демоданных         |
| `pnpm demo:record`        | То же с записью ролика; нужны Windows с русским голосом и ffmpeg              |
| `pnpm build`              | Production-сборка                                                             |

Браузеры ставятся один раз: `pnpm exec playwright install`. Для одного браузера добавьте
`--project=desktop` (или `phone`, `firefox`, `webkit`).

CI (GitHub Actions) на каждый pull request проверяет код и сборку, базу на чистой Supabase,
сквозные сценарии в трёх браузерах, повторную загрузку демоданных и сценарий ролика.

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
docs/                  отчёты, ролик, скриншоты
```

## Документация

- [TeamSpace-TZ.md](TeamSpace-TZ.md) — техническое задание, приёмка A01–A32
- [PROGRESS.md](PROGRESS.md) — ход разработки и статусы критериев
- [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md) — отчёт о приёмке и известные ограничения
- [docs/PERFORMANCE.md](docs/PERFORMANCE.md) — замеры скорости и условия
- [docs/RECOVERY.md](docs/RECOVERY.md) — копии, восстановление, обновление
- [CHANGELOG.md](CHANGELOG.md) — история версий

## Лицензия

Проект не опубликован под открытой лицензией. Все права защищены.
