#!/usr/bin/env node
/**
 * Раздел 10.2: доставка сообщения и смены статуса во вторую вкладку (p95 до 2 с за 50 операций)
 * и возврат актуальных данных после восстановления сети (до 5 с после переподписки).
 * Запускать через 5 минут после seed.mjs и позже: до контрольной точки PostgreSQL ещё сбрасывает
 * залитые данные на диск, и запись местами задерживается на секунды.
 */
import { chromium } from "@playwright/test";
import { apiFor, readStack, signIn, sql } from "../lib/local-stack.mjs";
import { APP_URL, LOAD_PASSWORD, environment, loadEmail, save, summary } from "./lib.mjs";

const OPERATIONS = 50;
const stack = readStack();
const [sender, watcher] = await Promise.all(
  [5, 6].map((n) => signIn(stack, loadEmail(1, n), LOAD_PASSWORD)),
);
const api = apiFor(stack, sender.access_token);
const [workspace] = (await api.get("workspaces?select=id&slug=eq.load-1")).body;
const [project] = (await api.get(`projects?select=id&workspace_id=eq.${workspace.id}&key=eq.P04`))
  .body;
const [channel] = (await api.get(`channels?select=id&project_id=eq.${project.id}`)).body;
const tasks = (
  await api.get(
    `tasks?select=id,number,revision&project_id=eq.${project.id}&status=eq.todo&order=number&limit=1`,
  )
).body;
const task = tasks[0];

const browser = await chromium.launch();
async function open(session, path) {
  const context = await browser.newContext({
    locale: "ru-RU",
    viewport: { width: 1440, height: 900 },
  });
  const value = `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
  const chunks = value.match(/.{1,3180}/g) ?? [];
  await context.addCookies(
    chunks.map((chunk, i) => ({
      name: chunks.length === 1 ? "sb-127-auth-token" : `sb-127-auth-token.${i}`,
      value: chunk,
      url: APP_URL,
    })),
  );
  const page = await context.newPage();
  await page.goto(APP_URL + path);
  await page.locator("[data-connection=online]").waitFor({ state: "attached", timeout: 20_000 });
  return page;
}

const chatPath = `/w/load-1/chat/${channel.id}`;
const [author, reader, board] = await Promise.all([
  open(sender, chatPath),
  open(watcher, chatPath),
  open(watcher, "/w/load-1/projects/P04?view=board"),
]);

/** Ждёт в самой вкладке: опрос на каждом кадре, без задержек протокола браузера. */
const waitFor = (page, fn, arg) =>
  page.evaluate(
    ([source, value]) =>
      new Promise((done, fail) => {
        const check = new Function("value", `return (${source})(value)`);
        const started = Date.now();
        const tick = () => {
          if (check(value)) done(Date.now());
          else if (Date.now() - started > 15_000) fail(new Error("Изменение не дошло за 15 с"));
          else setTimeout(tick, 10);
        };
        tick();
      }),
    [fn.toString(), arg],
  );

const stamp = Date.now().toString(36);
const messages = [];
const composer = author.getByLabel(/^Сообщение в/);
for (let i = 0; i < OPERATIONS; i++) {
  const text = `Замер ${stamp}-${i}.`;
  await composer.fill(text);
  const shown = waitFor(
    reader,
    (value) => document.querySelector("main").innerText.includes(value),
    text,
  );
  const started = Date.now();
  await author.getByRole("button", { name: "Отправить" }).click();
  messages.push((await shown) - started);
}

const statuses = [];
const commands = [];
let revision = task.revision;
const inColumn = ([id, status]) => {
  const card = document.getElementById(`task-${id}`);
  return card?.closest("[data-status]")?.dataset.status === status;
};
for (let i = 0; i < OPERATIONS; i++) {
  const status = i % 2 ? "todo" : "review";
  const shown = waitFor(board, inColumn, [task.id, status]);
  const started = Date.now();
  await api.rpc("move_task", {
    p_task: task.id,
    p_status: status,
    p_before: null,
    p_expected_revision: revision,
  });
  commands.push(Date.now() - started);
  revision += 1;
  statuses.push((await shown) - started);
}

// Обрыв сети: пока вкладка отключена, коллега меняет статус. Отсчёт — от готовой подписки.
const recovery = [];
for (let i = 0; i < 5; i++) {
  const status = i % 2 ? "todo" : "review";
  await board.context().setOffline(true);
  await board.locator("[data-connection=offline]").waitFor({ state: "attached" });
  await api.rpc("move_task", {
    p_task: task.id,
    p_status: status,
    p_before: null,
    p_expected_revision: revision,
  });
  revision += 1;
  const online = waitFor(board, () => Boolean(document.querySelector("[data-connection=online]")));
  const shown = waitFor(board, inColumn, [task.id, status]);
  const started = Date.now();
  await board.context().setOffline(false);
  const [resubscribed, fresh] = await Promise.all([online, shown]);
  recovery.push({
    resubscribedMs: resubscribed - started,
    freshAfterNetworkMs: fresh - started,
    freshAfterResubscribeMs: Math.max(0, fresh - resubscribed),
  });
}

const version = browser.version();
await browser.close();
// Сообщения замера удаляются, чтобы повторный запуск шёл на том же объёме данных.
sql(
  `delete from public.messages where channel_id = '${channel.id}' and body like 'Замер ${stamp}-%'`,
);

const result = {
  environment: { ...environment(), browser: `Chromium ${version}` },
  thresholdMs: { delivery: 2000, recovery: 5000 },
  messages: { ...summary(messages), samples: messages },
  statuses: { ...summary(statuses), samples: statuses },
  // Доля самой команды move_task во времени доставки статуса.
  statusCommands: { ...summary(commands), samples: commands },
  recovery,
};
save("delivery", result);
const slowest = Math.max(...recovery.map((item) => item.freshAfterResubscribeMs));
console.log(`Сообщения: p50 ${result.messages.p50} мс, p95 ${result.messages.p95} мс`);
console.log(`Статусы:   p50 ${result.statuses.p50} мс, p95 ${result.statuses.p95} мс`);
console.log(
  `После переподписки данные готовы не позже ${slowest} мс; от появления сети — ${Math.max(...recovery.map((item) => item.freshAfterNetworkMs))} мс`,
);
if (result.messages.p95 > 2000 || result.statuses.p95 > 2000 || slowest > 5000) process.exit(1);
