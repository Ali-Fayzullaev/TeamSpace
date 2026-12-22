#!/usr/bin/env node
/** Раздел 10.2: p95 запроса доски на 100 карточек и поиска за 100 прогретых запросов. */
import { apiFor, readStack, signIn } from "../lib/local-stack.mjs";
import { APP_URL, LOAD_PASSWORD, environment, loadEmail, save, summary } from "./lib.mjs";

const RUNS = 100;
const WARMUP = 10;
const LIMIT_MS = 500;
const SEARCHES = ["оформление заказа", "P03-27", "сообщение", "каталог", "покупателю", "док"];

const stack = readStack();
const session = await signIn(stack, loadEmail(1, 5), LOAD_PASSWORD);
const api = apiFor(stack, session.access_token);
const [workspace] = (await api.get("workspaces?select=id&slug=eq.load-1")).body;
const [project] = (await api.get(`projects?select=id&workspace_id=eq.${workspace.id}&key=eq.P03`))
  .body;

async function measure(run) {
  for (let i = 0; i < WARMUP; i++) await run(i);
  const times = [];
  for (let i = 0; i < RUNS; i++) {
    const started = performance.now();
    await run(i);
    times.push(Math.round((performance.now() - started) * 10) / 10);
  }
  return times;
}

const board = await measure(async () => {
  // Тот же запрос, что выполняет страница проекта (lib/data/projects.ts).
  const { status, body } = await api.get(
    `tasks?select=id,number,title,status,position,priority,assignee_id,due_date,revision,updated_at,task_labels(label_id),checklist_items(done)&project_id=eq.${project.id}&order=number.asc&limit=1000`,
  );
  if (status !== 200 || body.length < 100) throw new Error("Доска вернула меньше 100 карточек");
});
const search = await measure(async (i) => {
  const rows = await api.rpc("search_workspace", {
    p_workspace: workspace.id,
    p_query: SEARCHES[i % SEARCHES.length],
    p_limit: 25,
  });
  if (rows.length === 0) throw new Error("Поиск ничего не нашёл");
});

// Дополнительно: готовая страница доски с сервера Next, включая проверку сессии и все списки.
const cookie = `sb-127-auth-token=base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
const page = await measure(async () => {
  const response = await fetch(`${APP_URL}/w/load-1/projects/P03?view=board`, {
    headers: { cookie },
  });
  const html = await response.text();
  if (!html.includes("P03")) throw new Error("Страница доски не получена");
});

const result = {
  environment: environment(),
  dataset:
    "2 пространства по 30 человек, 10 проектов, 1 000 задач, 20 000 сообщений, 200 документов",
  thresholdMs: LIMIT_MS,
  board: { ...summary(board), samples: board },
  search: { ...summary(search), queries: SEARCHES, samples: search },
  boardPage: { ...summary(page), samples: page },
};
save("queries", result);
for (const key of ["board", "search", "boardPage"]) {
  const { p50, p95, max } = result[key];
  console.log(`${key}: p50 ${p50} мс, p95 ${p95} мс, максимум ${max} мс`);
}
if (result.board.p95 > LIMIT_MS || result.search.p95 > LIMIT_MS) process.exit(1);
