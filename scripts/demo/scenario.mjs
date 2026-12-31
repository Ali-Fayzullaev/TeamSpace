#!/usr/bin/env node
/**
 * Сценарий показа из раздела 13.2 ТЗ в настоящем интерфейсе, от сообщения дизайнера до «Готово».
 *   pnpm demo:check    быстрый проход с проверками, без записи
 *   pnpm demo:record   тот же проход с озвучкой и субтитрами → docs/demo/teamspace-demo.mp4
 * Нужны запущенное приложение (DEMO_APP_URL, по умолчанию http://localhost:3000) и свежие данные
 * pnpm demo:seed: задача WEB-24 создаётся один раз, поэтому записывать нужно в чистой среде.
 */
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { chromium, devices, expect } from "@playwright/test";
import { fail, readStack, root, signIn, sql } from "../lib/local-stack.mjs";
import { DEMO_PASSWORD, DESIGNER_CLIENT_ID, DESIGNER_MESSAGE, STUDIO } from "./data.mjs";
import { STAGE, createFilm } from "./film.mjs";

const RECORD = process.argv.includes("--record");
const APP = process.env.DEMO_APP_URL ?? "http://localhost:3000";
const BASE = `${APP}/w/${STUDIO.slug}`;
const DOCUMENT = "Оформление заказа на телефоне";
const CHECKS = ["Узкий экран", "Открытая клавиатура", "Увеличенный шрифт"];

const SCRIPT = {
  today:
    "Студия Север готовит к запуску интернет-магазин. Марина начинает день с экрана «Сегодня»: здесь её задачи и сроки.",
  problem:
    "В канале проекта новое сообщение. Дизайнер Ева заметила: на телефоне кнопка заказа спряталась за нижней панелью.",
  create: "Марина превращает сообщение в задачу. Название уже подставлено из текста.",
  assign: "Остаётся выбрать исполнителя и срок. Займётся Тимур, до завтра.",
  created: "Готово: под сообщением появилась задача WEB-24. Разговор и работа теперь связаны.",
  inbox: "Тимур работает в своей сессии. Во входящих его ждёт новое назначение.",
  source: "Из карточки он переходит к первоисточнику и видит, что случилось и кто сообщил.",
  document: "Теперь условия. Тимур связывает с задачей документ, где описана проверка на телефоне.",
  checklist: "И добавляет чек-лист: узкий экран, открытая клавиатура, увеличенный шрифт.",
  review: "Всё исправлено и проверено. Задача уходит на проверку.",
  finish: "Слева экран Марины, справа Тимура. Марина смотрит условия и завершает задачу.",
  live: "У Тимура статус меняется сразу, без перезагрузки страницы.",
  phone: "Ева открывает канал на телефоне. Под её сообщением отметка «Готово».",
  end: "Итог виден там, где началось обсуждение. Это TeamSpace.",
};

const stack = readStack();
const ready = sql(
  `select count(t.message_id) from public.messages m
   left join public.message_tasks t on t.message_id = m.id
   where m.client_id = '${DESIGNER_CLIENT_ID}' group by m.id`,
  stack,
);
if (ready !== "0") {
  fail(
    ready === ""
      ? "Нет данных для показа. Выполните «pnpm demo:seed»."
      : "Задача из сообщения уже создана. Для нового прохода нужна чистая среда.",
  );
}

const outDir = resolve(root, "docs/demo");
if (RECORD) mkdirSync(outDir, { recursive: true });
const film = RECORD ? createFilm(resolve(outDir, "teamspace-demo"), SCRIPT) : null;
const pause = (ms) => new Promise((done) => setTimeout(done, RECORD ? ms : 0));
const play = (pages, layout, action) =>
  film
    ? film.scene(pages, layout, action)
    : action(async (_key, act = async () => {}) => {
        await act();
      });

/** Видимый указатель: браузер без окна свой не рисует. */
const pointer = () => {
  const mount = () => {
    const dot = document.createElement("div");
    dot.style.cssText =
      "position:fixed;left:-40px;top:-40px;z-index:2147483647;pointer-events:none;width:22px;height:22px;transition:transform .12s";
    dot.innerHTML =
      '<svg width="22" height="22" viewBox="0 0 22 22"><path d="M3 2l14 8-6.2 1.4L8 17.6z" fill="#111827" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    document.documentElement.append(dot);
    addEventListener(
      "mousemove",
      (event) => {
        dot.style.left = `${event.clientX - 3}px`;
        dot.style.top = `${event.clientY - 2}px`;
        sessionStorage.setItem("demo-pointer", `${event.clientX},${event.clientY}`);
      },
      true,
    );
    addEventListener("mousedown", () => (dot.style.transform = "scale(.78)"), true);
    addEventListener("mouseup", () => (dot.style.transform = ""), true);
    const [x, y] = (sessionStorage.getItem("demo-pointer") ?? "-40,-40").split(",");
    dot.style.left = `${x}px`;
    dot.style.top = `${y}px`;
  };
  if (document.documentElement) mount();
  else addEventListener("DOMContentLoaded", mount);
};

// Язык окна задаёт формат даты в полях.
const browser = await chromium.launch({
  args: ["--lang=ru-RU"],
  env: { ...process.env, LANGUAGE: "ru" },
});
async function open(key, options) {
  const person = STUDIO.people.find((item) => item.key === key);
  // Вход минует форму: в ролике не должно быть почты и пароля.
  const session = await signIn(stack, person.email, DEMO_PASSWORD);
  const value = `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
  const chunks = value.match(/.{1,3180}/g);
  const context = await browser.newContext({
    locale: "ru-RU",
    timezoneId: "Europe/Moscow",
    colorScheme: "light",
    ...options,
  });
  await context.addCookies(
    chunks.map((chunk, i) => ({
      name: chunks.length === 1 ? "sb-127-auth-token" : `sb-127-auth-token.${i}`,
      value: chunk,
      url: APP,
    })),
  );
  const page = await context.newPage();
  if (RECORD && !options.isMobile) await page.addInitScript(pointer);
  return page;
}
const online = (page) =>
  expect(page.locator("[data-connection=online]")).toBeAttached({ timeout: 20_000 });

const at = new WeakMap();
async function glide(page, locator) {
  await locator.scrollIntoViewIfNeeded();
  if (!RECORD) return;
  const box = await locator.boundingBox();
  const to = { x: box.x + Math.min(box.width / 2, 160), y: box.y + box.height / 2 };
  const from = at.get(page) ?? { x: to.x + 220, y: to.y + 160 };
  for (let i = 1; i <= 24; i++) {
    const k = i / 24;
    const ease = k * k * (3 - 2 * k);
    await page.mouse.move(from.x + (to.x - from.x) * ease, from.y + (to.y - from.y) * ease);
    await pause(20);
  }
  at.set(page, to);
  await pause(250);
}
async function click(page, locator) {
  await glide(page, locator);
  await locator.click();
  await pause(450);
}
async function type(page, locator, text) {
  await click(page, locator);
  if (RECORD) await locator.pressSequentially(text, { delay: 38 });
  else await locator.fill(text);
}
const full = { viewport: { width: 1280, height: 653 }, deviceScaleFactor: STAGE.width / 1280 };
const half = { viewport: { width: 768, height: 784 }, deviceScaleFactor: 1.25 };
const message = (page) =>
  page.getByRole("log").first().getByRole("article").filter({ hasText: DESIGNER_MESSAGE });

/** Поле в карточке задачи. Кнопки статуса в чате называются похоже, а прежняя страница остаётся в DOM. */
const status = (page) => page.getByRole("combobox", { name: "Статус" });

try {
  // 0–40 с: руководитель видит проблему и создаёт задачу.
  const marina = await open("marina", full);
  await marina.goto(`${BASE}/today`);
  await online(marina);
  await marina.evaluate(() => document.fonts.ready);
  await play([marina], "full", async (say) => {
    await say("today", async () => {
      await pause(2600);
      await glide(marina, marina.getByRole("region", { name: /^Сначала это/ }));
    });
    await say("problem", async () => {
      await click(marina, marina.locator('aside a[href$="/chat"]'));
      await click(
        marina,
        marina
          .getByRole("navigation", { name: "Чаты" })
          .getByRole("link", { name: /Запуск сайта/ }),
      );
      await expect(message(marina)).toBeVisible();
      await glide(marina, message(marina).getByText(DESIGNER_MESSAGE).first());
    });
    await say("create", async () => {
      await message(marina).hover();
      await click(marina, message(marina).getByRole("button", { name: "Действия с сообщением" }));
      await click(marina, marina.getByRole("menuitem", { name: "Создать задачу" }));
      await expect(marina.getByRole("dialog").getByLabel("Название")).toHaveValue(DESIGNER_MESSAGE);
    });
    await say("assign", async () => {
      const dialog = marina.getByRole("dialog");
      await glide(marina, dialog.getByLabel("Исполнитель"));
      await dialog.getByLabel("Исполнитель").selectOption({ label: "Тимур Ахметов" });
      await pause(700);
      await glide(marina, dialog.getByLabel("Срок"));
      const tomorrow = new Date(Date.now() + 86_400_000);
      await dialog
        .getByLabel("Срок")
        .fill(tomorrow.toLocaleDateString("sv-SE", { timeZone: "Europe/Moscow" }));
      await pause(700);
      await click(marina, dialog.getByRole("button", { name: "Создать задачу" }));
      await expect(message(marina).getByRole("link", { name: /WEB-24/ })).toBeVisible();
    });
    await say("created", () =>
      glide(marina, message(marina).getByRole("link", { name: /WEB-24/ })),
    );
  });

  // 40–85 с: разработчик находит первоисточник, добавляет условия и отдаёт на проверку.
  const timur = await open("timur", full);
  await timur.goto(`${BASE}/today`);
  await online(timur);
  await timur.evaluate(() => document.fonts.ready);
  await play([timur], "full", async (say) => {
    await say("inbox", async () => {
      await pause(700);
      await click(timur, timur.getByRole("link", { name: /^Уведомления/ }).first());
      const assignment = timur
        .locator("main li[data-unread]")
        .filter({ hasText: "скрывается" })
        .getByRole("link");
      await expect(assignment.first()).toBeVisible();
      await click(timur, assignment.first());
      await expect(timur).toHaveURL(/\/tasks\//);
    });
    const task = timur.url();
    await say("source", async () => {
      await click(timur, timur.locator('main a[href*="?message="]').first());
      await expect(message(timur)).toBeVisible();
      await glide(timur, message(timur).getByText(DESIGNER_MESSAGE).first());
      await pause(1400);
      await click(timur, message(timur).getByRole("link", { name: /WEB-24/ }));
      await expect(timur).toHaveURL(task);
    });
    await say("document", async () => {
      const documents = timur.getByRole("region", { name: "Документы" });
      await click(timur, documents.getByRole("button", { name: "Связать" }));
      const picker = timur.getByRole("dialog", { name: "Связать с документом" });
      await type(timur, picker.getByRole("searchbox"), "Оформление");
      await click(timur, picker.getByRole("button", { name: DOCUMENT }));
      await expect(documents.getByRole("link", { name: DOCUMENT })).toBeVisible();
    });
    await say("checklist", async () => {
      const list = timur.getByRole("region", { name: /Чек-лист/ });
      for (const item of CHECKS) {
        await type(timur, list.getByLabel("Новый пункт"), item);
        await list.getByLabel("Новый пункт").press("Enter");
        await expect(list.getByRole("checkbox", { name: item })).toBeEnabled();
      }
    });
    await say("review", async () => {
      const list = timur.getByRole("region", { name: /Чек-лист/ });
      for (const item of CHECKS) {
        await click(timur, list.getByRole("checkbox", { name: item }));
        await expect(list.getByRole("checkbox", { name: item })).toBeChecked();
      }
      await glide(timur, status(timur));
      await status(timur).selectOption({ label: "На проверке" });
      await expect(status(timur)).toBeEnabled();
      await pause(900);
    });
  });
  const taskUrl = timur.url();
  await expect
    .poll(() =>
      sql(`select status from public.tasks where id = '${taskUrl.split("/").pop()}'`, stack),
    )
    .toBe("review");

  // 85–105 с: две сессии рядом.
  const [left, right] = await Promise.all([open("marina", half), open("timur", half)]);
  for (const page of [left, right]) {
    await page.goto(taskUrl);
    await online(page);
    await expect(status(page)).toHaveValue("review");
  }
  await right.evaluate(() => (window.demoLoaded = true));
  await status(right).evaluate((element) => element.scrollIntoView({ block: "center" }));
  await play([left, right], "pair", async (say) => {
    await say("finish", async () => {
      await pause(3000);
      await glide(left, status(left));
      await pause(1300);
      await status(left).selectOption({ label: "Готово" });
    });
    await say("live", async () => {
      await expect(status(right)).toHaveValue("done", { timeout: 10_000 });
      expect(await right.evaluate(() => window.demoLoaded)).toBe(true);
    });
  });

  // 105–120 с: автор видит итог на телефоне.
  const eva = await open("eva", {
    ...devices["Pixel 7"],
    viewport: { width: 390, height: 610 },
    deviceScaleFactor: 2,
  });
  const channel = await marina.evaluate(() => location.pathname);
  await eva.goto(`${APP}/w/${STUDIO.slug}/today`);
  await online(eva);
  await eva.evaluate(() => document.fonts.ready);
  await play([eva], "phone", async (say) => {
    await say("phone", async () => {
      await pause(900);
      await eva.getByRole("link", { name: /^Чаты/ }).last().click();
      await pause(900);
      // Прежняя страница остаётся в DOM скрытой, и на «Сегодня» есть такая же ссылка.
      await eva.locator(`main a[href="${channel}"]`).filter({ visible: true }).first().click();
      await expect(
        message(eva).getByRole("button", { name: "Статус WEB-24: Готово" }),
      ).toBeVisible();
      await message(eva).scrollIntoViewIfNeeded();
    });
    await say("end", () => pause(1500));
  });

  if (film) {
    const result = film.finish();
    console.log(`Ролик: docs/demo/teamspace-demo.mp4, ${result.seconds.toFixed(1)} с`);
    console.log(`Сцены: ${result.scenes.map((value) => value.toFixed(1)).join(" / ")} с`);
  } else {
    console.log(
      "✓ Сценарий показа пройден: WEB-24 создана, проверена и завершена, автор видит «Готово».",
    );
  }
} finally {
  await browser.close();
}
