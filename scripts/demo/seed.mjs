#!/usr/bin/env node
/**
 * pnpm demo:seed — данные для показа, только в локальную базу.
 * Пространство создаётся одной транзакцией теми же командами, что и в интерфейсе. Если оно уже есть,
 * скрипт его не меняет: ручные правки сохраняются, копий не появляется.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { apiFor, ensureUser, fail, readStack, root, signIn, sql } from "../lib/local-stack.mjs";
import {
  BEACON,
  DEMO_PASSWORD,
  DESIGNER_CLIENT_ID,
  DESIGNER_MESSAGE,
  DIRECT,
  STUDIO,
} from "./data.mjs";

const q = (value) => (value === null ? "null" : `'${String(value).replaceAll("'", "''")}'`);
const json = (value) => `${q(JSON.stringify(value))}::jsonb`;
const mentions = (body, ids) => body.replace(/\{(\w+)\}/g, (_, key) => `<@${ids[key]}>`);

/** SQL всего пространства. Команды выполняются от имени нужного человека, права проверяются. */
function workspaceSql(space, ids) {
  const owner = space.people.find((person) => person.role === "owner").key;
  const out = [];
  const as = (key) =>
    out.push(`perform set_config('request.jwt.claim.sub', ${q(ids[key])}, true);`);

  as(owner);
  out.push(
    `v_ws := public.create_workspace(${q(space.name)}, ${q(space.slug)}, 'Europe/Moscow', gen_random_uuid());`,
  );
  for (const person of space.people.filter((item) => item.key !== owner)) {
    as(owner);
    // Администратора приглашают участником, роль назначает владелец.
    const invited = person.role === "admin" ? "member" : person.role;
    out.push(`select i.token into v_token from public.create_invite(v_ws, ${q(invited)}) i;`);
    as(person.key);
    out.push("perform public.accept_invite(v_token);");
    if (person.role === "admin") {
      as(owner);
      out.push(`perform public.change_member_role(v_ws, ${q(ids[person.key])}, 'admin');`);
    }
  }
  as(owner);
  const { project } = space;
  out.push(
    `v_project := public.create_project(v_ws, ${q(project.key)}, ${q(project.name)}, ${q(project.color)}, ${q(project.description)}, ${q(ids[owner])}, gen_random_uuid());`,
    "select (now() at time zone 'Europe/Moscow')::date into v_today;",
  );
  for (const [name, color] of space.labels) {
    out.push(`perform public.create_label(v_project, ${q(name)}, ${q(color)});`);
  }
  for (const [title, status, priority, assignee, days, label, description = ""] of space.tasks) {
    out.push(
      `select t.task_id into v_id from public.create_task(v_project, ${q(title)}, ${q(description)}, ${q(status)}, ${q(priority)}, ${q(assignee && ids[assignee])}, ${days === null ? "null" : `v_today + (${days})`}, gen_random_uuid()) t;`,
      "v_tasks := v_tasks || v_id;",
    );
    if (label) {
      out.push(
        `insert into public.task_labels (workspace_id, task_id, label_id)
         select v_ws, v_id, l.id from public.labels l where l.project_id = v_project and l.name = ${q(label)};`,
      );
    }
  }
  for (const [title, done] of space.checklist?.items ?? []) {
    out.push(`v_id := public.add_checklist_item(v_tasks[${space.checklist.task}], ${q(title)});`);
    if (done) out.push("update public.checklist_items set done = true where id = v_id;");
  }
  for (const [number, author, body] of space.comments) {
    as(author);
    out.push(`perform public.add_task_comment(v_tasks[${number}], ${q(body)}, gen_random_uuid());`);
  }
  for (const item of space.documents) {
    as(item.author);
    const parent = item.parent ? `(v_docs ->> ${q(item.parent)})::uuid` : "null";
    out.push(
      `v_id := public.create_document(v_ws, v_project, ${parent}, ${q(item.title)}, ${json(item.content)}, gen_random_uuid());`,
      `v_docs := v_docs || jsonb_build_object(${q(item.key)}, v_id);`,
    );
  }
  as(owner);
  for (const [number, key] of space.taskDocuments) {
    out.push(
      `perform public.link_task_document(v_tasks[${number}], (v_docs ->> ${q(key)})::uuid);`,
    );
  }
  for (const [kind, rows] of [
    ["general", space.general],
    ["project", space.channel],
  ]) {
    out.push(
      `select c.id into v_channel from public.channels c where c.workspace_id = v_ws and c.kind = ${q(kind)};`,
      "v_parent := null;",
    );
    for (const [author, minutes, body, reply] of rows) {
      as(author);
      out.push(
        `v_id := public.send_message(v_channel, ${reply ? "v_parent" : "null"}, ${q(mentions(body, ids))}, gen_random_uuid());`,
        `v_times := v_times || jsonb_build_object(v_id::text, ${minutes});`,
      );
      if (!reply) out.push("v_parent := v_id;");
    }
  }
  for (const [body, author, emoji] of space.reactions) {
    as(author);
    out.push(
      `perform public.set_reaction(m.id, ${q(emoji)}, true) from public.messages m where m.workspace_id = v_ws and m.body = ${q(body)};`,
    );
  }

  return `do $seed$
declare
  v_ws uuid; v_project uuid; v_id uuid; v_channel uuid; v_parent uuid;
  v_token text; v_today date;
  v_tasks uuid[] := '{}'; v_docs jsonb := '{}'; v_times jsonb := '{}';
begin
  ${out.join("\n  ")}

  -- История выглядит как работа последних дней, а не как загрузка за одну секунду.
  execute 'set local session_replication_role = replica';
  update public.messages m set created_at = now() - make_interval(mins => (v_times ->> m.id::text)::int)
  where m.workspace_id = v_ws;
  update public.messages m set last_reply_at =
    (select max(r.created_at) from public.messages r where r.parent_id = m.id)
  where m.workspace_id = v_ws and m.reply_count > 0;
  update public.tasks t set created_at = now() - interval '14 days' + make_interval(hours => t.number)
  where t.workspace_id = v_ws;
  update public.tasks t set completed_at = least(now() - interval '1 hour', t.due_date + time '15:20')
  where t.workspace_id = v_ws and t.status = 'done';
  update public.task_events e set created_at = t.created_at
  from public.tasks t where t.id = e.task_id and t.workspace_id = v_ws;
  update public.task_comments c set created_at = now() - interval '5 hours' + make_interval(mins => 7 * (
    select count(*) from public.task_comments o where o.task_id = c.task_id and o.id < c.id)::int)
  where c.workspace_id = v_ws;
  -- Прошлые сообщения и уведомления команда уже видела.
  update public.notifications n set read_at = now(), created_at = now() - interval '1 day'
  where n.workspace_id = v_ws;
  insert into public.channel_reads (workspace_id, user_id, channel_id, last_read_at, last_read_id)
  select v_ws, m.user_id, l.channel_id, l.created_at, l.id
  from public.workspace_members m
  cross join (select distinct on (channel_id) channel_id, created_at, id from public.messages
              where workspace_id = v_ws order by channel_id, created_at desc, id desc) l
  where m.workspace_id = v_ws
  on conflict (user_id, channel_id) do update
  set last_read_at = excluded.last_read_at, last_read_id = excluded.last_read_id;
  execute 'set local session_replication_role = origin';
end
$seed$;`;
}

async function seedWorkspace(stack, space) {
  if (sql(`select 1 from public.workspaces where slug = ${q(space.slug)}`, stack)) {
    console.log(`  «${space.name}» уже есть, не меняем`);
    return;
  }
  const ids = {};
  for (const person of space.people) {
    ids[person.key] = await ensureUser(stack, { ...person, password: DEMO_PASSWORD });
  }
  sql(workspaceSql(space, ids), stack);
  console.log(`  «${space.name}» создано, задач: ${space.tasks.length}`);
}

/** Личные переписки. Добавляются один раз, если в студии ещё никто никому лично не писал. */
function seedDirect(stack) {
  const workspace = sql(`select id from public.workspaces where slug = ${q(STUDIO.slug)}`, stack);
  if (
    !workspace ||
    sql(
      `select 1 from public.channels where workspace_id = ${q(workspace)} and kind = 'direct' limit 1`,
      stack,
    )
  ) {
    return;
  }
  const emails = Object.fromEntries(STUDIO.people.map((person) => [person.key, person.email]));
  const idOf = (key) => `(select id from auth.users where email = ${q(emails[key])})`;
  const as = (key) => `perform set_config('request.jwt.claim.sub', ${idOf(key)}::text, true);`;
  const body = DIRECT.flatMap(({ people: [first, second], rows, unread }) => [
    as(first),
    `v_channel := public.open_direct(${q(workspace)}, ${idOf(second)});`,
    ...rows.flatMap(([author, minutes, text]) => [
      as(author),
      `v_id := public.send_message(v_channel, null, ${q(text)}, gen_random_uuid());`,
      `update public.messages set created_at = now() - interval '${minutes} minutes' where id = v_id;`,
      `update public.notifications set created_at = now() - interval '${minutes} minutes' where message_id = v_id;`,
    ]),
    ...(unread ? [] : [first, second]).flatMap((key) => [
      as(key),
      "perform public.mark_channel_read(v_channel, v_id);",
    ]),
  ]);
  sql(`do $seed$ declare v_channel uuid; v_id uuid; begin ${body.join("\n")} end $seed$;`, stack);
  console.log(`  Личные переписки добавлены: ${DIRECT.length}`);
}

/** Сообщение дизайнера со снимком экрана. Файл идёт через обработчик вложений, как в приложении. */
async function sendDesignerMessage(stack) {
  const eva = STUDIO.people.find((person) => person.key === "eva");
  if (
    sql(`select 1 from public.messages where client_id = ${q(DESIGNER_CLIENT_ID)}`, stack) ||
    !sql(
      `select 1 from public.workspace_members m join auth.users u on u.id = m.user_id
       join public.workspaces w on w.id = m.workspace_id
       where w.slug = ${q(STUDIO.slug)} and u.email = ${q(eva.email)}`,
      stack,
    )
  ) {
    return;
  }
  const session = await signIn(stack, eva.email, DEMO_PASSWORD);
  const api = apiFor(stack, session.access_token);
  const [channel] = (await api.get("channels?select=id,workspaces!inner(slug)&kind=eq.project"))
    .body;
  const response = await fetch(
    `${stack.API_URL}/functions/v1/attachments/upload?channel=${channel.id}`,
    {
      method: "POST",
      headers: {
        apikey: stack.PUBLISHABLE_KEY,
        authorization: `Bearer ${session.access_token}`,
        "x-file-name": encodeURIComponent("Корзина на телефоне.png"),
      },
      body: readFileSync(resolve(root, "scripts/demo/checkout-phone.png")),
    },
  );
  if (!response.ok) throw new Error(`Снимок экрана не загружен: ${response.status}`);
  await api.rpc("send_message", {
    p_channel: channel.id,
    p_parent: null,
    p_body: DESIGNER_MESSAGE,
    p_client_id: DESIGNER_CLIENT_ID,
    p_uploads: [(await response.json()).id],
  });
  console.log("  Сообщение дизайнера отправлено, задачи из него ещё нет");
}

try {
  const stack = readStack();
  console.log("Данные для показа (локальная база):");
  await seedWorkspace(stack, STUDIO);
  await sendDesignerMessage(stack);
  seedDirect(stack);
  await seedWorkspace(stack, BEACON);
  console.log(`
Войти: http://localhost:3000/login, пароль у всех — ${DEMO_PASSWORD}
${[...STUDIO.people, ...BEACON.people]
  .map((person) => `  ${person.email.padEnd(34)} ${person.name}, ${person.role}`)
  .join("\n")}
`);
} catch (error) {
  fail(error.message);
}
