-- Живой пример для гостя: два проекта, задачи во всех колонках, переписка, документы и уведомления.
-- Права, запреты и размеры пределов прежние. Меняется одно: пример в счёт гостя больше не идёт.

-- Сколько записей примера лежит в каждой таблице гостевого пространства.
create table private.guest_samples (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  relname name not null,
  amount integer not null check (amount > 0),
  primary key (workspace_id, relname)
);
alter table private.guest_samples enable row level security;
revoke all on private.guest_samples from public, anon, authenticated;

create or replace function private.limit_guest_rows()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_full boolean;
  v_max integer := tg_argv[0]::integer;
begin
  if not private.is_guest() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    v_max := v_max + coalesce((select s.amount from private.guest_samples s
      where s.workspace_id = new.workspace_id and s.relname = tg_table_name), 0);
    execute format('select count(*) >= $2 from (select 1 from %I.%I where workspace_id = $1 limit $2) r',
      tg_table_schema, tg_table_name)
    into v_full using new.workspace_id, v_max;
  end if;
  if v_full or octet_length(to_jsonb(new)::text) > 60000 then
    raise exception 'FORBIDDEN' using detail = 'guest_limit';
  end if;
  return new;
end;
$$;

-- От чьего имени выполняются следующие команды примера. Права проверяют те же функции, что у людей.
create function private.guest_sample_actor(p_user uuid)
returns void
language sql
set search_path = ''
as $$
  select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;

/**
 * Пространство гостя с примером. Повторный вызов возвращает то же самое.
 * В чате проекта первое сообщение уже прошло путь до «Готово», у третьего задача ещё открыта,
 * последнее, от Тимура, гость превращает в задачу сам. Сроки считаются от дня входа.
 */
create or replace function public.start_guest()
returns table (slug text, channel_id uuid)
language plpgsql security definer
set search_path = ''
as $$
declare
  v_guest uuid := (select auth.uid());
  v_claims text := current_setting('request.jwt.claims', true);
  v_sub text := current_setting('request.jwt.claim.sub', true);
  v_eva uuid;
  v_timur uuid;
  v_workspace uuid;
  v_slug text;
  v_today date;
  v_web uuid;
  v_cat uuid;
  v_web_channel uuid;
  v_cat_channel uuid;
  v_general uuid;
  v_direct uuid;
  v_open uuid;
  v_plan uuid;
  v_about uuid;
  v_task uuid;
  v_ids uuid[] := '{}';
  v_position integer;
  r record;
begin
  if v_guest is null then
    raise exception 'SESSION_EXPIRED';
  end if;
  if not private.is_guest() then
    raise exception 'FORBIDDEN';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('guest:' || v_guest::text, 0));

  select w.id, w.slug into v_workspace, v_slug from public.workspaces w where w.created_by = v_guest;
  if found then
    return query
      select v_slug, (select c.id from public.channels c join public.projects p on p.id = c.project_id
        where c.workspace_id = v_workspace and c.kind = 'project' and c.archived_at is null
        order by p.key <> 'WEB', c.created_at, c.id limit 1);
    return;
  end if;
  v_slug := 'demo-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
  -- Одновременных гостей не больше 300: остальные увидят просьбу зайти позже.
  if (select count(*) from (
        select 1 from public.workspaces w join auth.users u on u.id = w.created_by and u.is_anonymous
        limit 300) g) >= 300 then
    raise exception 'RATE_LIMITED' using detail = 'guests_full';
  end if;

  v_eva := private.guest_colleague('Ева Соколова');
  v_timur := private.guest_colleague('Тимур Ахметов');
  v_workspace := public.create_workspace('Студия Север', v_slug, 'Europe/Moscow', gen_random_uuid());
  insert into public.workspace_members (workspace_id, user_id, role)
  values (v_workspace, v_eva, 'member'), (v_workspace, v_timur, 'member');
  select (now() at time zone w.timezone)::date into v_today
  from public.workspaces w where w.id = v_workspace;

  -- Проекты и метки
  v_web := public.create_sample_project(v_workspace, gen_random_uuid());
  v_cat := public.create_project(v_workspace, 'CAT', 'Печатный каталог', 'violet',
    'Каталог изделий мастерской, 24 страницы.', v_guest, gen_random_uuid());
  update public.tasks t set assignee_id = v_timur where t.project_id = v_web and t.status = 'in_progress';
  select c.id into v_web_channel from public.channels c where c.project_id = v_web;
  select c.id into v_cat_channel from public.channels c where c.project_id = v_cat;
  select c.id into v_general from public.channels c where c.workspace_id = v_workspace and c.kind = 'general';
  select m.id into v_open from public.messages m where m.channel_id = v_web_channel;
  perform public.create_label(l.project, l.name, l.color)
  from (values (v_web, 'Дизайн', 'violet'), (v_web, 'Вёрстка', 'blue'), (v_web, 'Тексты', 'green'),
    (v_web, 'Оплата', 'amber'), (v_cat, 'Съёмка', 'rose'), (v_cat, 'Печать', 'slate'),
    (v_cat, 'Тексты', 'green')) l(project, name, color);

  -- Документы
  v_plan := public.create_document(v_workspace, v_web, null, 'План запуска', '{"type":"doc","content":[
    {"type":"paragraph","content":[{"type":"text","text":"Открываем сайт мастерской в три шага. Отмечайте готовое прямо здесь."}]},
    {"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"До открытия"}]},
    {"type":"taskList","content":[
      {"type":"taskItem","attrs":{"checked":true},"content":[{"type":"paragraph","content":[{"type":"text","text":"Согласовать макет"}]}]},
      {"type":"taskItem","attrs":{"checked":true},"content":[{"type":"paragraph","content":[{"type":"text","text":"Подключить домен"}]}]},
      {"type":"taskItem","attrs":{"checked":false},"content":[{"type":"paragraph","content":[{"type":"text","text":"Проверить оплату и письмо о заказе"}]}]}]},
    {"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"После открытия"}]},
    {"type":"bulletList","content":[
      {"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Собрать отзывы первых покупателей"}]}]},
      {"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Добавить ссылку на печатный каталог"}]}]}]}]}',
    gen_random_uuid());
  perform private.guest_sample_actor(v_eva);
  v_about := public.create_document(v_workspace, v_cat, null, 'Описание каталога', '{"type":"doc","content":[
    {"type":"paragraph","content":[{"type":"text","text":"Каталог лежит в мастерской и уходит вместе с каждым заказом."}]},
    {"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"Формат"}]},
    {"type":"paragraph","content":[{"type":"text","text":"А5, 24 страницы, плотная матовая бумага."}]},
    {"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"Разделы"}]},
    {"type":"orderedList","content":[
      {"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Керамика"}]}]},
      {"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Текстиль"}]}]},
      {"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Дерево"}]}]}]}]}',
    gen_random_uuid());

  -- Задачи. Гостю их ставит он сам, кроме одной: о ней придёт уведомление.
  for r in
    select * from (values
      (1, v_web, v_eva, v_timur, 'Сжать фотографии каталога', 'in_progress', 'normal', 2, 'Вёрстка',
        array['Главная страница', 'Карточки изделий', 'Страница о мастерской'], 2),
      (2, v_web, v_eva, v_eva, 'Нарисовать пустую корзину', 'review', 'normal', 1, 'Дизайн', '{}', 0),
      (3, v_web, v_guest, v_guest, 'Собрать отзывы первых покупателей', 'todo', 'normal', 4, 'Тексты', '{}', 0),
      (4, v_web, v_timur, v_timur, 'Подключить домен', 'done', 'high', -1, 'Вёрстка', '{}', 0),
      (5, v_web, v_eva, v_timur, 'Настроить страницу «Не найдено»', 'todo', 'low', 6, 'Вёрстка', '{}', 0),
      (6, v_cat, v_eva, v_eva, 'Собрать список изделий', 'done', 'normal', -4, 'Тексты', '{}', 0),
      (7, v_cat, v_guest, v_guest, 'Выбрать бумагу и формат', 'done', 'normal', -1, 'Печать', '{}', 0),
      (8, v_cat, v_eva, v_eva, 'Снять обложку', 'in_progress', 'high', 2, 'Съёмка',
        array['Найти натуральный фон', 'Снять при дневном свете', 'Выбрать один кадр'], 1),
      (9, v_cat, v_guest, v_guest, 'Сверить цены с мастерской', 'in_progress', 'normal', 3, 'Тексты', '{}', 0),
      (10, v_cat, v_eva, v_timur, 'Сверстать разворот «Керамика»', 'review', 'normal', 1, 'Печать', '{}', 0),
      (11, v_cat, v_eva, v_guest, 'Согласовать тираж с типографией', 'todo', 'high', 5, 'Печать', '{}', 0),
      (12, v_cat, v_eva, null, 'Написать вступление', 'todo', 'low', 7, 'Тексты', '{}', 0),
      (13, v_cat, v_eva, v_eva, 'Подготовить макет к печати', 'todo', 'normal', 9, 'Печать', '{}', 0)
    ) t(n, project, author, assignee, title, status, priority, due, label, steps, ready) order by n
  loop
    perform private.guest_sample_actor(r.author);
    select c.task_id into v_task from public.create_task(r.project, r.title, '', r.status, r.priority,
      r.assignee, v_today + r.due, gen_random_uuid()) c;
    perform public.set_task_labels(v_task,
      array(select l.id from public.labels l where l.project_id = r.project and l.name = r.label));
    for v_position in 1 .. cardinality(r.steps) loop
      perform public.add_checklist_item(v_task, r.steps[v_position]);
    end loop;
    update public.checklist_items i set done = true
    where i.task_id = v_task and i.title = any (r.steps[1:r.ready]);
  end loop;
  perform private.guest_sample_actor(v_eva);
  perform public.set_task_labels(t.id,
    array(select l.id from public.labels l where l.project_id = v_web and l.name = any (x.names)))
  from (values (1, '{Дизайн}'::text[]), (2, '{Оплата}'), (3, '{Дизайн}'), (4, '{Тексты}'), (5, '{Вёрстка,Оплата}')) x(number, names)
  join public.tasks t on t.project_id = v_web and t.number = x.number;
  perform public.link_task_document(t.id, v_about) from public.tasks t
  where t.project_id = v_cat and t.title = 'Сверстать разворот «Керамика»';

  -- Переписка: сообщение с номером parent начинает ветку.
  perform private.guest_sample_actor(v_guest);
  v_direct := public.open_direct(v_workspace, v_eva);
  update public.messages m set author_id = v_eva, created_at = now() - interval '3 hours' where m.id = v_open;
  for r in
    select * from (values
      (1, v_web_channel, null, v_eva, interval '27 hours', 'Макет главной страницы готов, посмотрите, пожалуйста.'),
      (2, v_web_channel, 1, v_timur, interval '26 hours', 'Согласовано, забираю в вёрстку.'),
      (3, v_web_channel, 1, v_eva, interval '25 hours', 'Отлично! Список шагов лежит в документе «План запуска».'),
      (4, v_web_channel, null, v_guest, interval '2 hours', 'Беру кнопку на себя, проверю на маленьком экране.'),
      (5, v_general, null, v_timur, interval '22 hours', 'Домен подключён, сайт открывается по новому адресу.'),
      (6, v_general, null, v_eva, interval '6 minutes',
        'Привет! Это демо: создавайте задачи, пишите в чат, правьте документы. Пространство видите только вы, через сутки оно удалится.'),
      (7, v_cat_channel, null, v_eva, interval '24 hours', 'Бумагу выбрали: плотная матовая, формат А5. Записала в «Описание каталога».'),
      (8, v_cat_channel, null, v_timur, interval '5 hours', 'Разворот «Керамика» собран, жду замечаний.'),
      (9, v_cat_channel, null, v_eva, interval '50 minutes', '<@' || v_guest || '> проверьте, пожалуйста, цены на развороте.'),
      (10, v_direct, null, v_eva, interval '4 hours', 'Привет! Сможете поговорить с типографией о тираже?'),
      (11, v_direct, null, v_guest, interval '3 hours', 'Да, напишу им на этой неделе.'),
      (12, v_direct, null, v_eva, interval '20 minutes', 'Спасибо! Задача уже у вас в списке.'),
      (13, v_web_channel, null, v_timur, interval '0', 'В письме о заказе не хватает адреса доставки.')
    ) t(n, channel, parent, author, age, body) order by n
  loop
    perform private.guest_sample_actor(r.author);
    v_ids[r.n] := public.send_message(r.channel, v_ids[r.parent], r.body, gen_random_uuid());
    update public.messages m set created_at = now() - r.age where m.id = v_ids[r.n];
    if r.n = 11 then
      perform public.mark_channel_read(v_direct, v_ids[11]);
    end if;
  end loop;
  update public.messages m set last_reply_at = now() - interval '25 hours' where m.id = v_ids[1];
  perform private.guest_sample_actor(v_timur);
  perform public.set_reaction(v_open, '👀', true);
  perform private.guest_sample_actor(v_eva);
  perform public.set_reaction(v_ids[5], '🎉', true);
  -- Автор связи — коллега: по своей первой связи гостя исчезает подсказка.
  insert into public.message_tasks (message_id, task_id, workspace_id, created_by)
  select case when t.number = 1 then v_ids[1] else v_open end, t.id, v_workspace, v_eva
  from public.tasks t where t.project_id = v_web and t.number in (1, 5);

  -- Прочитано всё, кроме последнего в каждом чате.
  perform private.guest_sample_actor(v_guest);
  perform public.mark_channel_read(v_web_channel, v_ids[4]);
  perform public.mark_channel_read(v_general, v_ids[5]);
  perform public.mark_channel_read(v_cat_channel, v_ids[8]);
  insert into public.document_visits (workspace_id, user_id, document_id, visited_at)
  values (v_workspace, v_guest, v_plan, now() - interval '2 hours'),
    (v_workspace, v_guest, v_about, now() - interval '1 day');

  -- Пример не выглядит созданным в одну секунду.
  update public.tasks t set created_at = now() - interval '6 days' + t.number * interval '3 hours',
    completed_at = case when t.status = 'done' then now() - interval '26 hours' end,
    completed_by = case when t.status = 'done' then t.assignee_id end
  where t.workspace_id = v_workspace;
  update public.task_events e set created_at = t.created_at from public.tasks t
  where t.id = e.task_id and e.workspace_id = v_workspace;
  update public.documents d set created_at = now() - interval '5 days',
    updated_at = now() - case d.id when v_plan then interval '25 hours' when v_about then interval '24 hours'
      else interval '2 days' end
  where d.workspace_id = v_workspace;
  update public.document_versions v set created_at = d.updated_at from public.documents d
  where d.id = v.document_id and v.workspace_id = v_workspace;
  update public.notifications n set created_at = now() - case n.kind
    when 'direct' then interval '20 minutes' when 'mention' then interval '50 minutes' else interval '1 hour' end
  where n.workspace_id = v_workspace;

  -- Дальше счёт идёт только своим записям гостя.
  for r in
    select c.relname from pg_catalog.pg_trigger t join pg_catalog.pg_class c on c.oid = t.tgrelid
    where t.tgname = 'limit_guest_rows' and c.relnamespace = 'public'::regnamespace
  loop
    execute format('insert into private.guest_samples (workspace_id, relname, amount)
      select $1, $2, count(*) from public.%I where workspace_id = $1 having count(*) > 0', r.relname)
    using v_workspace, r.relname;
  end loop;

  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  perform set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
  return query select v_slug, v_web_channel;
end;
$$;

revoke all on function private.guest_sample_actor(uuid), private.limit_guest_rows(), public.start_guest()
  from public, anon, authenticated;
grant execute on function public.start_guest() to authenticated;
