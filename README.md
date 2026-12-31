<div align="center">

<img src="apps/web/public/icon.svg" width="72" alt="">

# TeamSpace

**Задачи, чаты и документы команды в одном месте.**<br>
Сообщение превращается в задачу, а результат возвращается в тот же разговор.

[**Попробовать на сайте**](https://web-flame-eight-86.vercel.app) · [Ролик, 28 секунд, голос elevenlabs.io](docs/demo/teamspace.mp4) · [Быстрый старт](#быстрый-старт)

[![CI](https://github.com/Ali-Fayzullaev/TeamSpace/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Ali-Fayzullaev/TeamSpace/actions/workflows/ci.yml)
![Next.js 16](https://img.shields.io/badge/Next.js-16-111827?logo=nextdotjs)
![React 19](https://img.shields.io/badge/React-19-3451D1?logo=react&logoColor=white)
![TypeScript strict](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL-2F9E6E?logo=supabase&logoColor=white)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/board-dark.webp">
  <img src="docs/screenshots/board-light.webp" alt="Доска проекта: колонки «К работе», «В работе», «На проверке», «Готово»">
</picture>

</div>

## Как это работает

Дизайнер пишет в чат о проблеме. Из сообщения в пару нажатий получается задача, и её статус виден
прямо под сообщением.

![Сообщение в чате становится задачей WEB-11 и появляется на доске](docs/demo/message-to-task.webp)

## Возможности

- **Проекты.** Доска и список, сроки, метки, чек-листы, комментарии.
- **Чаты.** Каналы и личные сообщения, ветки, ответ с цитатой, закрепление, отметки о прочтении.
- **Документы.** Редактор с автосохранением, историей версий и связью с задачами.
- **Мой день.** Экран «Сегодня», уведомления, общий поиск по <kbd>Ctrl</kbd> <kbd>K</kbd>.
- **Команда.** Приглашения и роли: владелец, администратор, участник, наблюдатель.
- **Везде удобно.** Телефон и компьютер, светлая и тёмная темы, управление с клавиатуры.

|                       Чаты                       |                           Документы                            |
| :----------------------------------------------: | :------------------------------------------------------------: |
| ![Чат проекта](docs/screenshots/chat-light.webp) | ![Документ в тёмной теме](docs/screenshots/document-dark.webp) |

## Что внутри

- **Права проверяет база.** Row Level Security в PostgreSQL не отдаст чужое пространство даже по прямой
  ссылке, а личную переписку не увидит и администратор.
- **Изменения видны сразу.** Сообщения и статусы приходят через Supabase Realtime без перезагрузки
  страницы: [p95 меньше 0,6 с](docs/PERFORMANCE.md) в локальном замере.
- **Каждый pull request проходит тесты.** 422 проверки базы, 97 модульных тестов и 105 браузерных сценариев,
  включая доступность и внешний вид, в Chromium, Firefox и WebKit.

**Стек:** Next.js 16, React 19, TypeScript, Tailwind CSS 4, Radix UI, TanStack Query, Tiptap, Zod,
Supabase (Auth, Realtime, Storage, Edge Functions), Playwright, Vitest, pgTAP.

## Быстрый старт

Нужны Node.js 24, pnpm 10 и запущенный Docker Desktop. Аккаунты и платные сервисы не нужны.

```bash
git clone https://github.com/Ali-Fayzullaev/TeamSpace.git
cd TeamSpace
pnpm install --frozen-lockfile
pnpm setup:local   # локальная Supabase и настройки
pnpm demo:seed     # вымышленная команда с задачами и перепиской
pnpm dev           # http://localhost:3000
```

Войдите в двух окнах, обычном и приватном, и смотрите, как изменения появляются в обоих:
`marina@demo.teamspace.local` и `timur@demo.teamspace.local`, пароль `demo-local-password-123`.
Письма приходят в локальную почту http://127.0.0.1:64324. Остановить всё без потери данных:
`pnpm stop:local`.

> [!NOTE]
> На сайте нажмите «Попробовать без регистрации»: откроется ваше пространство с примером проекта.
> Почта не нужна, через сутки всё удалится.

## Документация

[Запуск и разработка](docs/SETUP.md) · [Отчёт о приёмке](docs/ACCEPTANCE.md) ·
[Скорость](docs/PERFORMANCE.md) · [Резервные копии](docs/RECOVERY.md) ·
[Ход работы](PROGRESS.md) · [Техническое задание](TeamSpace-TZ.md) · [История версий](CHANGELOG.md)

---

Значки приложения: [Solar Icons](https://github.com/480-Design/Solar-Icon-Set), автор 480 Design, лицензия [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

© Ali Fayzullaev. Все права защищены: код открыт для просмотра, но не под открытой лицензией.
