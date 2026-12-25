-- pgTAP: гостевой вход. Изоляция двух гостей, запреты в базе и удаление через сутки.
begin;
select plan(59);

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select case p when 'guest' then 'a1111111-1111-1111-1111-111111111111' when 'second' then 'a2222222-2222-2222-2222-222222222222'
    when 'owner' then 'a3333333-3333-3333-3333-333333333333' else 'a4444444-4444-4444-4444-444444444444' end::uuid $$;
create function pg_temp.act(p text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', case when p = 'postgres' then '' else
    json_build_object('sub', pg_temp.id(p), 'role', 'authenticated')::text end, true);
  perform set_config('role', case when p = 'postgres' then 'postgres' else 'authenticated' end, true);
end; $$;
create function pg_temp.g(p text) returns uuid language sql as $$ select nullif(current_setting('t.' || p, true), '')::uuid $$;
create function pg_temp.s(p text, v uuid) returns void language sql as $$ select set_config('t.' || p, v::text, true) $$;
create function pg_temp.denied(p_sql text, p_name text) returns text language sql as $$
  select throws_ok(p_sql, 'P0001', 'FORBIDDEN', p_name) $$;

insert into auth.users (id, instance_id, aud, role, email, is_anonymous, raw_user_meta_data)
select pg_temp.id(who), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', mail, mail is null, '{"display_name":"Имя из запроса"}'
from (values ('guest', null), ('second', null), ('owner', 'g-owner@example.test'), ('other', 'g-other@example.test')) v(who, mail);

select pg_temp.act('owner');
select pg_temp.s('ws', public.create_workspace('Обычное', 'pgtap-usual', 'Europe/Moscow', gen_random_uuid()));
select pg_temp.s('general', (select id from public.channels where workspace_id = pg_temp.g('ws')));
select set_config('t.token', (select i.token from public.create_invite(pg_temp.g('ws'), 'member') i), true);
select pg_temp.denied($$ select * from public.start_guest() $$, 'обычному аккаунту пример гостя не создаётся');
select pg_temp.act('postgres');
select set_config('role', 'anon', true);
select throws_ok($$ select * from public.start_guest() $$, '42501', null, 'без входа функция закрыта');

-- Пространство с примером
select pg_temp.act('guest');
select lives_ok($$ select set_config('t.channel', s.channel_id::text, true), set_config('t.slug', s.slug, true) from public.start_guest() s $$, 'гость получает пространство');
select pg_temp.s('mine', (select id from public.workspaces));
select results_eq($$ select slug from public.start_guest() $$, $$ select current_setting('t.slug') $$, 'повторный вход возвращает то же пространство');
select is((select count(*)::int from public.workspaces), 1, 'гость видит одно пространство');
select matches(current_setting('t.slug'), '^demo-[0-9a-f]{12}$', 'адрес случайный');
select is((select display_name from public.profiles), 'Гость', 'имя гостя из запроса не берётся');
select is(private.member_role(pg_temp.g('mine')), 'owner', 'гость владеет своим пространством') from (select set_config('role', 'postgres', true)) r;
select pg_temp.act('guest');
select results_eq($$ select p.key, count(t.id)::int from public.projects p join public.tasks t on t.project_id = p.id group by 1 order by 1 $$,
  $$ values ('CAT', 8), ('WEB', 10) $$, 'в примере два проекта и восемнадцать задач');
select is((select count(distinct (project_id, status))::int from public.tasks), 8, 'в обоих проектах заняты все четыре колонки');
select is((select count(distinct assignee_id)::int from public.tasks), 3, 'исполнители разные');
select is_empty($$ select 1 from public.tasks t where not exists (select 1 from public.task_labels l where l.task_id = t.id) $$, 'у каждой задачи есть метка');
select is((select count(distinct task_id)::int from public.checklist_items), 3, 'у трёх задач есть чек-лист');
select is((select array_agg(due_date - (now() at time zone 'Europe/Moscow')::date order by due_date) from public.tasks
  where assignee_id = pg_temp.id('guest') and status <> 'done'), '{0,1,3,4,5}', 'сроки гостя считаются от дня входа');
select is((select count(*)::int from public.documents), 3, 'в примере три документа');
select is((select count(*)::int from public.messages), 14, 'в примере четырнадцать сообщений');
select is((select max(reply_count) from public.messages), 2, 'есть ветка с двумя ответами');
select is((select count(*)::int from public.messages m join public.channels c on c.id = m.channel_id where c.kind = 'direct'), 3, 'есть личный диалог');
select results_eq($$ select kind::text from public.notifications where read_at is null order by 1 $$, $$ values ('assignment'), ('direct'), ('mention') $$, 'гостя ждут три уведомления');
select is((select m.body from public.messages m where m.channel_id = pg_temp.g('channel') and m.parent_id is null order by m.created_at desc limit 1),
  'В письме о заказе не хватает адреса доставки.', 'последним в чате проекта говорит Тимур, без указаний');
select results_eq($$ select t.status::text from public.message_tasks x join public.tasks t on t.id = x.task_id order by 1 $$,
  $$ values ('done'), ('todo') $$, 'одно сообщение дошло до «Готово», у второго задача открыта');
select pg_temp.s('fresh', (select m.id from public.messages m where m.channel_id = pg_temp.g('channel') and m.parent_id is null
  order by m.created_at desc limit 1));
select pg_temp.s('project', (select id from public.projects where key = 'WEB'));
select lives_ok($$ select set_config('t.task', c.task_id::text, true) from public.create_task_from_message(pg_temp.g('fresh'), pg_temp.g('project'), 'Адрес в письме', null, null, gen_random_uuid()) c $$, 'третье сообщение гость превращает в задачу');
select lives_ok($$ select public.move_task(pg_temp.g('task'), 'done', null, 1) $$, 'и доводит её до «Готово»');
select lives_ok($$ select public.send_message(pg_temp.g('channel'), null, 'Привет', gen_random_uuid()) $$, 'гость пишет в чат');
select is((select count(distinct author_id)::int from public.messages where workspace_id = pg_temp.g('mine')), 3, 'в чате гость и двое коллег');

-- Второй гость
select pg_temp.act('second');
select is_empty($$ select 1 from public.workspaces $$, 'до запуска у второго гостя ничего нет');
select lives_ok($$ select pg_temp.s('channel2', s.channel_id) from public.start_guest() s $$, 'второй гость получает своё');
select is_empty($$ select 1 from public.workspaces where id in (pg_temp.g('mine'), pg_temp.g('ws')) $$, 'чужих пространств второй гость не видит');
select is_empty($$ select 1 from public.tasks where workspace_id = pg_temp.g('mine') union all select 1 from public.messages where workspace_id = pg_temp.g('mine')
  union all select 1 from public.documents where workspace_id = pg_temp.g('mine') union all select 1 from public.workspace_members where workspace_id = pg_temp.g('mine')
  union all select 1 from public.channels where workspace_id = pg_temp.g('mine') $$, 'ни задач, ни сообщений, ни документов первого');
select throws_ok($$ select * from public.list_members(pg_temp.g('mine')) $$, 'P0001', 'NOT_FOUND', 'список чужой команды закрыт');
select throws_ok($$ select * from public.search_workspace(pg_temp.g('mine'), 'заказ') $$, 'P0001', 'NOT_FOUND', 'поиск по чужому закрыт');
select throws_ok($$ select public.send_message(pg_temp.g('channel'), null, 'Чужой', gen_random_uuid()) $$, 'P0001', 'NOT_FOUND', 'в чужой чат не написать');
select throws_ok($$ select public.move_task(pg_temp.g('task'), 'todo', null, 2) $$, 'P0001', 'NOT_FOUND', 'чужую задачу не сдвинуть');
select pg_temp.act('owner');
select is((select count(*)::int from public.workspaces), 1, 'обычный человек гостевых пространств не видит');

-- Запреты
select pg_temp.act('guest');
select pg_temp.denied($$ select public.create_workspace('Ещё', 'pgtap-more', 'Europe/Moscow', gen_random_uuid()) $$, 'второе пространство');
select pg_temp.denied($$ select * from public.create_invite(pg_temp.g('mine'), 'member') $$, 'приглашать нельзя');
select pg_temp.denied($$ select public.accept_invite(current_setting('t.token')) $$, 'принять приглашение нельзя');
select pg_temp.denied($$ select public.transfer_ownership(pg_temp.g('mine'), '0de00000-0000-4000-8000-000000000001') $$, 'передать пространство нельзя');
select pg_temp.act('postgres');
select pg_temp.denied($$ select * from public.register_upload(pg_temp.id('guest'), pg_temp.g('channel'), 'a.png', 'image/png', 10) $$, 'файл в чат');
select pg_temp.denied($$ select * from public.register_object_upload(pg_temp.id('guest'), pg_temp.g('task'), null, 'a.png', 'image/png', 10) $$, 'файл в задачу');
select pg_temp.act('postgres');
select pg_temp.denied($$ select public.set_avatar(pg_temp.id('guest'), 'x/y') $$, 'фото профиля');
select pg_temp.denied($$ update auth.users set email = 'new@example.test' where id = pg_temp.id('guest') $$, 'почту не задать');
select pg_temp.denied($$ update auth.users set email_change = 'new@example.test' where id = pg_temp.id('guest') $$, 'смену почты не начать');
select pg_temp.denied($$ update auth.users set encrypted_password = 'x' where id = pg_temp.id('guest') $$, 'пароль не задать');
select pg_temp.denied($$ update auth.users set is_anonymous = false where id = pg_temp.id('guest') $$, 'признак гостя не снять');
select lives_ok($$ update auth.users set last_sign_in_at = now() where id = pg_temp.id('guest') $$, 'служебные поля входа обновляются');
select lives_ok($$ update auth.users set email = 'g-owner2@example.test' where id = pg_temp.id('owner') $$, 'обычный человек почту меняет');

-- Предел записей
select pg_temp.act('guest');
create function pg_temp.add_tasks(p_project uuid, p_count integer) returns void language plpgsql as $$
begin
  for i in 1..p_count loop perform public.create_task(p_project, 'Т' || i, '', 'todo', 'low', null, null, gen_random_uuid()); end loop;
end; $$;
select lives_ok($$ select pg_temp.add_tasks(pg_temp.g('project'), 99) $$, 'сто своих задач помещаются: пример в счёт не идёт');
select pg_temp.denied($$ select pg_temp.add_tasks(pg_temp.g('project'), 1) $$, 'больше ста своих задач не создать');
select throws_ok($$ delete from private.guest_samples $$, '42501', null, 'счёт примера гостю недоступен');
-- Гости, вошедшие до обновления, живут по прежнему счёту.
select pg_temp.act('postgres');
delete from private.guest_samples where workspace_id = (select id from public.workspaces where created_by = pg_temp.id('second'));
select pg_temp.act('second');
select pg_temp.s('project2', (select id from public.projects where key = 'WEB'));
select lives_ok($$ select pg_temp.add_tasks(pg_temp.g('project2'), 82) $$, 'без записи о примере считается всё пространство');
select pg_temp.denied($$ select pg_temp.add_tasks(pg_temp.g('project2'), 1) $$, 'и предел остаётся прежним');
select pg_temp.act('guest');
select throws_ok($$ select public.create_document(pg_temp.g('mine'), pg_temp.g('project'), null, 'Большой', jsonb_build_object('type', 'doc', 'content',
  jsonb_build_array(jsonb_build_object('type', 'paragraph', 'content', jsonb_build_array(jsonb_build_object('type', 'text', 'text', repeat('а', 40000)))))), gen_random_uuid()) $$,
  'P0001', 'FORBIDDEN', 'огромный документ не сохранить');

-- Коллеги из примера не могут войти
select pg_temp.act('postgres');
select is((select count(*)::int from auth.users where id::text like '0de00000-%' and email is null and encrypted_password is null and not is_anonymous
  and not exists (select 1 from auth.identities i where i.user_id = users.id)), 2, 'у коллег нет ни почты, ни пароля');

-- Очистка: стареют все, кроме второго гостя
update auth.users set created_at = now() - interval '25 hours' where id in (pg_temp.id('guest'), pg_temp.id('owner'), pg_temp.id('other'));
update auth.users set created_at = now() - interval '23 hours' where id = pg_temp.id('second');
select private.purge_expired();
select is_empty($$ select 1 from auth.users where id = pg_temp.id('guest') union all select 1 from public.workspaces where id = pg_temp.g('mine')
  union all select 1 from public.messages where workspace_id = pg_temp.g('mine') union all select 1 from public.tasks where workspace_id = pg_temp.g('mine')
  union all select 1 from private.search_entries where workspace_id = pg_temp.g('mine') $$, 'гость старше суток удалён со всеми данными');
select is((select count(*)::int from public.workspaces where created_by = pg_temp.id('second')), 1, 'свежий гость остаётся');
select is((select count(*)::int from auth.users where id in (pg_temp.id('owner'), pg_temp.id('other'))), 2, 'старые обычные аккаунты не тронуты');
select is((select count(*)::int from public.workspaces where id = pg_temp.g('ws')), 1, 'и их пространства тоже');
select ok((select command like '%private.purge_expired()%' and schedule = '17 * * * *' and active from cron.job where jobname = 'teamspace-maintenance'), 'уборка стоит в расписании каждый час');

select * from finish();
rollback;
