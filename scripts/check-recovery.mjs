#!/usr/bin/env node
/**
 * A31: обновление предыдущей схемы и восстановление копии в отдельной среде.
 *   1. Чистая Supabase со схемой прошлой версии, контрольные записи двух пользователей и файлы.
 *   2. Обновление до текущей схемы: записи и файлы не изменились.
 *   3. Копия, полное удаление среды, новая среда, восстановление.
 *   4. Те же сверки, вход, права двух пользователей и pgTAP на восстановленной базе.
 * Рабочая база не используется. Среда удаляется в конце; --keep оставляет её для разбора.
 */
import { createHash, randomUUID } from "node:crypto";
import { rmSync } from "node:fs";
import { resolve } from "node:path";
import { createBackup, restoreBackup } from "./lib/backup.mjs";
import { isolatedStack } from "./lib/isolated-stack.mjs";
import { apiFor, ensureUser, request, root, signIn, sql } from "./lib/local-stack.mjs";

/** Последняя миграция прошлой версии: этап 5, до личных страниц и поиска. */
const PREVIOUS = "20261222190000";
const PASSWORD = "recovery-local-password-123";
const PEOPLE = {
  north: { email: "recovery-north@teamspace.local", name: "Анна Север", phrase: "северный-лось" },
  beacon: { email: "recovery-beacon@teamspace.local", name: "Борис Маяк", phrase: "красный-маяк" },
};

const started = Date.now();
let checks = 0;
function check(condition, message) {
  if (!condition) throw new Error(`Не выполнено: ${message}`);
  checks += 1;
  console.log(`  ✓ ${message}`);
}
const step = (message) =>
  console.log(`\n→ [${Math.round((Date.now() - started) / 1000)} с] ${message}`);
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

/** Минимальный PDF: тип файла проверяется по содержимому. */
const pdf = (text) => Buffer.from(`%PDF-1.4\n% ${text}\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n`);

async function fillWorkspace(stack, person) {
  await ensureUser(stack, { email: person.email, password: PASSWORD, name: person.name });
  const session = await signIn(stack, person.email, PASSWORD);
  const api = apiFor(stack, session.access_token);
  const slug = `recovery-${person.phrase.split("-")[1] === "маяк" ? "beacon" : "north"}`;
  const workspace = await api.rpc("create_workspace", {
    p_name: `Пространство ${person.phrase}`,
    p_slug: slug,
    p_timezone: "Europe/Moscow",
    p_command_key: randomUUID(),
  });
  const project = await api.rpc("create_project", {
    p_workspace: workspace,
    p_key: "WEB",
    p_name: `Проект ${person.phrase}`,
    p_color: "blue",
    p_description: "",
    p_lead: session.user.id,
    p_command_key: randomUUID(),
  });
  const tasks = [];
  for (const status of ["todo", "in_progress", "review"]) {
    tasks.push(
      await api.rpc("create_task", {
        p_project: project,
        p_title: `Задача ${status} ${person.phrase}`,
        p_description: "Описание с **разметкой** и «кавычками»",
        p_status: status,
        p_priority: "high",
        p_assignee: session.user.id,
        p_due_date: "2027-01-15",
        p_command_key: randomUUID(),
      }),
    );
  }
  const taskId = (await api.get(`tasks?select=id&project_id=eq.${project}&number=eq.1`)).body[0].id;
  await api.rpc("add_checklist_item", { p_task: taskId, p_title: "Проверить на телефоне" });
  await api.rpc("add_task_comment", {
    p_task: taskId,
    p_body: `Комментарий ${person.phrase}`,
    p_client_id: randomUUID(),
  });
  const [channel] = (await api.get(`channels?select=id&project_id=eq.${project}`)).body;

  const file = pdf(person.phrase);
  const upload = async (query) => {
    const response = await fetch(`${stack.API_URL}/functions/v1/attachments/upload?${query}`, {
      method: "POST",
      headers: {
        apikey: stack.PUBLISHABLE_KEY,
        authorization: `Bearer ${session.access_token}`,
        "x-file-name": encodeURIComponent(`Акт ${person.phrase}.pdf`),
      },
      body: file,
    });
    if (!response.ok) throw new Error(`Загрузка: ${response.status} ${await response.text()}`);
    return (await response.json()).id;
  };
  const message = await api.rpc("send_message", {
    p_channel: channel.id,
    p_parent: null,
    p_body: `Сообщение ${person.phrase}`,
    p_client_id: randomUUID(),
    p_uploads: [await upload(`channel=${channel.id}`)],
  });
  await api.rpc("create_task_from_message", {
    p_message: message,
    p_project: project,
    p_title: `Из сообщения ${person.phrase}`,
    p_assignee: null,
    p_due_date: null,
    p_command_key: randomUUID(),
  });
  await upload(`task=${taskId}`);
  const document = await api.rpc("create_document", {
    p_workspace: workspace,
    p_project: project,
    p_parent: null,
    p_title: `Документ ${person.phrase}`,
    p_content: {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: person.phrase }] }],
    },
    p_command_key: randomUUID(),
  });
  await api.rpc("link_task_document", { p_task: taskId, p_document: document });
  return { ...person, workspace, project, channel: channel.id, fileHash: sha256(file) };
}

/** Столбцы каждой таблицы на момент снимка: новые столбцы следующих версий не мешают сверке. */
function columnsOf(stack) {
  const rows = sql(
    `select c.table_schema || '.' || c.table_name, string_agg(quote_ident(c.column_name), ',' order by c.column_name)
     from information_schema.columns c
     join information_schema.tables t using (table_schema, table_name)
     where c.table_schema in ('public', 'private') and t.table_type = 'BASE TABLE'
       and c.table_name <> 'job_runs' and c.is_generated = 'NEVER'
     group by 1 order by 1`,
    stack,
  );
  return rows.split("\n").map((row) => row.split("|"));
}

/** Число строк и контрольная сумма содержимого по каждой таблице. */
function fingerprint(stack, columns) {
  const rows = sql(
    columns
      .map(
        ([table, list]) =>
          `select '${table}', count(*), md5(coalesce(string_agg(r, E'\\n' order by r), ''))
           from (select row(${list})::text r from ${table}) x`,
      )
      .join(" union all "),
    stack,
  );
  return Object.fromEntries(rows.split("\n").map((row) => [row.split("|")[0], row]));
}

/** Каждый видит своё и только своё: через API, поиск по идентификаторам и файлы. */
async function checkAccess(stack, spaces) {
  const sessions = [];
  for (const space of spaces) {
    const { access_token } = await signIn(stack, space.email, PASSWORD);
    sessions.push({ space, token: access_token, api: apiFor(stack, access_token) });
  }
  check(sessions.length === 2, "оба пользователя входят со своими паролями");

  const download = async (token, id) => {
    const signed = await request(`${stack.API_URL}/functions/v1/attachments/sign`, {
      method: "POST",
      headers: { apikey: stack.PUBLISHABLE_KEY, authorization: `Bearer ${token}` },
      json: { id, download: true },
    });
    if (signed.status !== 200) return signed.status;
    const file = await fetch(stack.API_URL + signed.body.path);
    return sha256(Buffer.from(await file.arrayBuffer()));
  };

  for (const [index, me] of sessions.entries()) {
    const other = sessions[1 - index];
    const { phrase, workspace } = me.space;
    // Путь к файлу в Storage закрыт для чтения, поэтому у вложений столбцы названы явно.
    const list = (table) => `${table}?select=${table === "attachments" ? "id,name" : "*"}`;
    const own = (table) => me.api.get(`${list(table)}&workspace_id=eq.${workspace}`);
    const alien = (table) => me.api.get(`${list(table)}&workspace_id=eq.${other.space.workspace}`);
    const tables = ["tasks", "messages", "documents", "attachments", "channels", "projects"];
    const mine = await Promise.all(tables.map(own));
    const counts = mine.map((result) => result.body.length).join(" ");
    check(
      counts === "4 1 1 2 2 1",
      `«${phrase}»: видны свои 4 задачи, сообщение, документ и 2 файла (${counts})`,
    );
    const foreign = await Promise.all(tables.map(alien));
    check(
      foreign.every((result) => result.status === 200 && result.body.length === 0),
      `«${phrase}»: чужие записи недоступны по прямому запросу`,
    );
    const everything = JSON.stringify(
      await Promise.all(tables.map((table) => me.api.get(list(table)))),
    );
    check(
      everything.includes(phrase) && !everything.includes(other.space.phrase),
      `«${phrase}»: чужой контрольной фразы нет`,
    );

    const files = mine[3].body.map((row) => row.id);
    const hashes = await Promise.all(files.map((id) => download(me.token, id)));
    check(
      hashes.every((hash) => hash === me.space.fileHash),
      `«${phrase}»: оба файла скачиваются без изменений`,
    );
    const refused = await Promise.all(files.map((id) => download(other.token, id)));
    check(
      refused.every((status) => status === 404),
      `«${phrase}»: другой пользователь файлы не получает`,
    );
  }
  return sessions;
}

let stack = isolatedStack("previous");
const backupDir = resolve(root, "tmp/recovery-backup");
rmSync(backupDir, { recursive: true, force: true });
try {
  step(`Чистая среда со схемой ${PREVIOUS}`);
  let env = stack.start({ until: PREVIOUS });
  const spaces = [];
  for (const person of Object.values(PEOPLE)) spaces.push(await fillWorkspace(env, person));
  const columns = columnsOf(env);
  const before = fingerprint(env, columns);
  console.log(`  Контрольные записи: ${columns.length} таблиц, 4 файла`);

  step("Обновление до текущей схемы");
  stack.upgrade();
  const latest = stack.migrations.at(-1).slice(0, 14);
  check(
    sql("select max(version) from supabase_migrations.schema_migrations", env) === latest,
    `применены все миграции до ${latest}`,
  );
  const after = fingerprint(env, columns);
  const changed = Object.keys(before).filter((table) => before[table] !== after[table]);
  check(changed.length === 0, `содержимое прежних таблиц не изменилось ${changed.join(", ")}`);
  await checkAccess(env, spaces);

  step("Копия и полное удаление среды");
  const manifest = await createBackup(env, backupDir);
  const fullColumns = columnsOf(env);
  const saved = fingerprint(env, fullColumns);
  console.log(
    `  Копия: ${Object.values(manifest.tables).reduce((a, b) => a + b, 0)} записей, ${manifest.objects.length} файла`,
  );
  check(manifest.objects.length === 4, "в копию вошли все 4 файла");

  step("Новая среда и восстановление");
  stack.destroy();
  stack = isolatedStack("restored", { portBase: 57400 });
  env = stack.start();
  check(
    sql("select count(*) from auth.users", env) === "0" &&
      sql("select count(*) from storage.objects", env) === "0",
    "новая среда пустая",
  );
  await restoreBackup(env, backupDir);
  const restored = fingerprint(env, fullColumns);
  const lost = Object.keys(saved).filter((table) => saved[table] !== restored[table]);
  check(lost.length === 0, `все таблицы совпали с копией построчно ${lost.join(", ")}`);
  const [me] = await checkAccess(env, spaces);

  step("Работа продолжается после восстановления");
  await me.api.rpc("create_task", {
    p_project: me.space.project,
    p_title: "Первая задача после восстановления",
    p_description: "",
    p_status: "todo",
    p_priority: "normal",
    p_assignee: null,
    p_due_date: null,
    p_command_key: randomUUID(),
  });
  const numbers = (await me.api.get(`tasks?select=number&workspace_id=eq.${me.space.workspace}`))
    .body;
  check(
    Math.max(...numbers.map((row) => row.number)) === 5,
    "номера задач продолжаются: следующая — WEB-5",
  );
  let refusal = "";
  await restoreBackup(env, backupDir).catch((error) => (refusal = error.message));
  check(refusal.includes("не пустая"), "повторное восстановление поверх данных отклонено");

  step("pgTAP на восстановленной базе");
  const report = stack.test();
  check(/Result: PASS/.test(report), `изоляция и права: ${/Files=.*Tests=\d+/.exec(report)?.[0]}`);

  console.log(
    `\nA31 выполнено: ${checks} проверок за ${Math.round((Date.now() - started) / 1000)} с.`,
  );
} finally {
  if (process.argv.includes("--keep")) {
    console.log(`Среда ${stack.project} оставлена. Удаление: повторный запуск без --keep.`);
  } else {
    stack.destroy();
    rmSync(backupDir, { recursive: true, force: true });
  }
}
