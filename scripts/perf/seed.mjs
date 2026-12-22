#!/usr/bin/env node
/**
 * Нагрузочный набор из раздела 10.2 ТЗ: два пространства, в каждом 30 человек, 10 проектов,
 * 1 000 задач, 20 000 сообщений и 200 документов. Повторный запуск ничего не дублирует.
 *   node scripts/perf/seed.mjs           создать
 *   node scripts/perf/seed.mjs --clean   удалить только этот набор
 */
import { ensureUser, readStack, sql } from "../lib/local-stack.mjs";
import { LOAD_PASSWORD, loadEmail } from "./lib.mjs";

const stack = readStack();
const SLUGS = ["load-1", "load-2"];

if (process.argv.includes("--clean")) {
  sql(`delete from public.workspaces where slug in ('load-1', 'load-2');
       delete from auth.users where email like 'load-%@teamspace.local';`);
  console.log("Нагрузочный набор удалён.");
  process.exit(0);
}

for (const [index, slug] of SLUGS.entries()) {
  if (sql(`select 1 from public.workspaces where slug = '${slug}'`)) {
    console.log(`${slug}: уже есть`);
    continue;
  }
  const started = Date.now();
  const users = [];
  for (let n = 1; n <= 30; n += 10) {
    users.push(
      ...(await Promise.all(
        Array.from({ length: 10 }, (_, k) =>
          ensureUser(stack, {
            email: loadEmail(index + 1, n + k),
            password: LOAD_PASSWORD,
            name: `Участник ${n + k}`,
          }),
        ),
      )),
    );
  }
  sql(`
do $$
declare
  v_users uuid[] := '{${users.join(",")}}';
  v_ws uuid;
  v_words text[] := array['Проверить','Согласовать','Собрать','Обновить','Описать','Перенести','Настроить','Сверить','Подготовить','Исправить'];
  v_things text[] := array['оформление заказа','каталог товаров','карточку клиента','отчёт по доставке','форму оплаты','страницу контактов','поиск по сайту','письмо покупателю','шапку магазина','правила возврата'];
begin
  insert into public.workspaces (slug, name, timezone, created_by)
  values ('${slug}', 'Нагрузка ${index + 1}', 'Europe/Moscow', v_users[1]) returning id into v_ws;
  insert into public.workspace_members (workspace_id, user_id, role)
  select v_ws, u, (case when n = 1 then 'owner' when n <= 3 then 'admin' when n > 28 then 'viewer' else 'member' end)::public.workspace_role
  from unnest(v_users) with ordinality x(u, n);
  insert into public.channels (workspace_id, name, kind, created_by) values (v_ws, 'Общий', 'general', v_users[1]);
  insert into public.projects (workspace_id, key, name, color, description, created_by, next_task_number)
  select v_ws, 'P' || lpad(n::text, 2, '0'), 'Проект ' || n, (array['blue','green','amber','rose','violet'])[1 + n % 5], '', v_users[1], 101
  from generate_series(1, 10) n;
  insert into public.channels (workspace_id, name, kind, project_id, created_by)
  select v_ws, name, 'project', id, v_users[1] from public.projects where workspace_id = v_ws;

  insert into public.tasks (workspace_id, project_id, number, title, description, status, position, priority, assignee_id, due_date, created_by, completed_at, completed_by)
  select v_ws, p.id, n, v_words[1 + (n * 7 + ascii(right(p.key, 1))) % 10] || ' ' || v_things[1 + (n * 3) % 10] || ' ' || n,
    'Описание задачи ' || n || ': ' || v_things[1 + n % 10] || ', ' || v_things[1 + (n * 5) % 10],
    (array['todo','in_progress','review','done'])[1 + n % 4]::public.task_status, n * 1000,
    (array['low','normal','high','urgent'])[1 + n % 4]::public.task_priority,
    v_users[1 + (n * 11 + ascii(right(p.key, 1))) % 28], current_date + (n % 21) - 7, v_users[1],
    case when n % 4 = 3 then now() end, case when n % 4 = 3 then v_users[1] end
  from public.projects p cross join generate_series(1, 100) n where p.workspace_id = v_ws;
  insert into public.task_events (workspace_id, task_id, actor_id, event_type, task_revision)
  select v_ws, id, v_users[1], 'created', 1 from public.tasks where workspace_id = v_ws;
  insert into public.checklist_items (workspace_id, task_id, title, done, position)
  select v_ws, t.id, 'Пункт ' || k, k = 1, k * 1000 from public.tasks t cross join generate_series(1, 3) k where t.workspace_id = v_ws;
  insert into public.labels (workspace_id, project_id, name, color)
  select v_ws, p.id, l.name, l.color from public.projects p cross join (values ('Дизайн','violet'),('Вёрстка','blue')) l(name, color) where p.workspace_id = v_ws;
  insert into public.task_labels (workspace_id, task_id, label_id)
  select v_ws, t.id, l.id from public.tasks t join public.labels l on l.project_id = t.project_id where t.workspace_id = v_ws and t.number % 3 = 0;

  insert into public.messages (workspace_id, channel_id, author_id, body, client_id, created_at)
  select v_ws, c.id, v_users[1 + (n * 13) % 28],
    'Сообщение ' || n || ': ' || v_words[1 + n % 10] || ' ' || v_things[1 + (n / 10) % 10] || ' до встречи',
    gen_random_uuid(), now() - (20000 - n) * interval '2 minutes'
  from generate_series(1, 20000) n
  join (select id, row_number() over (order by kind, name) - 1 as pos from public.channels where workspace_id = v_ws) c on c.pos = n % 11;
  insert into public.channel_reads (workspace_id, channel_id, user_id, last_read_at, last_read_id)
  select v_ws, m.channel_id, u, m.created_at, m.id
  from (select distinct on (channel_id) channel_id, created_at, id from public.messages
        where workspace_id = v_ws order by channel_id, created_at desc, id desc) m
  cross join unnest(v_users) u;

  insert into public.documents (workspace_id, project_id, title, content_json, plain_text, created_by, updated_by, updated_at)
  select v_ws, p.id, 'Документ ' || n || ': ' || v_things[1 + n % 10],
    jsonb_build_object('type','doc','content', jsonb_build_array(jsonb_build_object('type','paragraph','content', jsonb_build_array(jsonb_build_object('type','text','text', repeat(v_words[1 + n % 10] || ' ' || v_things[1 + (n * 3) % 10] || '. ', 40)))))),
    repeat(v_words[1 + n % 10] || ' ' || v_things[1 + (n * 3) % 10] || '. ', 40), v_users[1 + n % 28], v_users[1 + n % 28], now() - n * interval '1 hour'
  from generate_series(1, 200) n
  join (select id, row_number() over (order by key) - 1 as pos from public.projects where workspace_id = v_ws) p on p.pos = n % 10;
  insert into public.document_versions (workspace_id, document_id, revision, title, content_json, author_id)
  select workspace_id, id, revision, title, content_json, created_by from public.documents where workspace_id = v_ws;
end $$;`);
  console.log(`${slug}: создано за ${((Date.now() - started) / 1000).toFixed(1)} с`);
}
sql("analyze"); // Статистика для планировщика запросов.
const counts = sql(`select w.slug || ': ' ||
  (select count(*) from public.workspace_members m where m.workspace_id = w.id) || ' участников, ' ||
  (select count(*) from public.projects p where p.workspace_id = w.id) || ' проектов, ' ||
  (select count(*) from public.tasks t where t.workspace_id = w.id) || ' задач, ' ||
  (select count(*) from public.messages s where s.workspace_id = w.id) || ' сообщений, ' ||
  (select count(*) from public.documents d where d.workspace_id = w.id) || ' документов'
  from public.workspaces w where w.slug in ('load-1','load-2') order by w.slug`);
console.log(counts);
