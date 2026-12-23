-- pgTAP: личные сообщения. Владелец пространства здесь — посторонний для чужой переписки.
begin;
select plan(56);

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
select id::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', mail, jsonb_build_object('display_name', name)
from (values
  ('d1111111-1111-1111-1111-111111111111', 'd-owner@example.test', 'Владелец'),
  ('d2222222-2222-2222-2222-222222222222', 'd-anna@example.test', 'Анна'),
  ('d3333333-3333-3333-3333-333333333333', 'd-boris@example.test', 'Борис'),
  ('d4444444-4444-4444-4444-444444444444', 'd-viewer@example.test', 'Наблюдатель'),
  ('d5555555-5555-5555-5555-555555555555', 'd-out@example.test', 'Чужой')) v(id, mail, name);

create or replace function pg_temp.act(p text) returns void language plpgsql as $$
begin
  if p = 'postgres' or p = 'service_role' then
    perform set_config('role', p, true);
    perform set_config('request.jwt.claims', '', true);
  else
    perform set_config('request.jwt.claims', json_build_object('sub', case p
      when 'owner' then 'd1111111-1111-1111-1111-111111111111' when 'anna' then 'd2222222-2222-2222-2222-222222222222'
      when 'boris' then 'd3333333-3333-3333-3333-333333333333' when 'viewer' then 'd4444444-4444-4444-4444-444444444444'
      else 'd5555555-5555-5555-5555-555555555555' end,
      'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
  end if;
end; $$;
create or replace function pg_temp.g(p text) returns uuid language sql as $$ select nullif(current_setting('t.' || p, true), '')::uuid $$;
create or replace function pg_temp.s(p text, v uuid) returns void language sql as $$ select set_config('t.' || p, v::text, true) $$;

select pg_temp.act('owner');
select pg_temp.s('ws', public.create_workspace('Личное', 'pgtap-direct', 'Europe/Moscow', gen_random_uuid()));
select pg_temp.act('postgres');
insert into public.workspace_members (workspace_id, user_id, role) values
  (pg_temp.g('ws'), 'd2222222-2222-2222-2222-222222222222', 'member'),
  (pg_temp.g('ws'), 'd3333333-3333-3333-3333-333333333333', 'admin'),
  (pg_temp.g('ws'), 'd4444444-4444-4444-4444-444444444444', 'viewer');
select pg_temp.act('owner');
select pg_temp.s('project', public.create_project(pg_temp.g('ws'), 'DM', 'Проект', 'blue', '', null, gen_random_uuid()));

-- Открытие
select pg_temp.act('anna');
select lives_ok($$ select pg_temp.s('dm', public.open_direct(pg_temp.g('ws'), 'd3333333-3333-3333-3333-333333333333')) $$, 'участник открывает переписку');
select is(public.open_direct(pg_temp.g('ws'), 'd3333333-3333-3333-3333-333333333333'), pg_temp.g('dm'), 'повтор открывает ту же');
select throws_ok($$ select public.open_direct(pg_temp.g('ws'), 'd2222222-2222-2222-2222-222222222222') $$, null, 'INVALID_INPUT', 'с собой переписки нет');
select throws_ok($$ select public.open_direct(pg_temp.g('ws'), 'd5555555-5555-5555-5555-555555555555') $$, null, 'NOT_FOUND', 'человек не из пространства');
select is((select name from public.list_channels(pg_temp.g('ws')) where id = pg_temp.g('dm')), 'Борис', 'имя — собеседник');
select pg_temp.act('boris');
select is((select dormant from public.list_channels(pg_temp.g('ws')) where kind = 'direct'), true, 'пустая переписка собеседнику в списке не показывается');
select is(public.open_direct(pg_temp.g('ws'), 'd2222222-2222-2222-2222-222222222222'), pg_temp.g('dm'), 'встречный вызов открывает ту же');
select pg_temp.act('viewer');
select throws_ok($$ select public.open_direct(pg_temp.g('ws'), 'd2222222-2222-2222-2222-222222222222') $$, null, 'FORBIDDEN', 'наблюдатель не начинает переписку');
select pg_temp.act('outsider');
select throws_ok($$ select public.open_direct(pg_temp.g('ws'), 'd2222222-2222-2222-2222-222222222222') $$, null, 'NOT_FOUND', 'посторонний не видит пространство');

-- Сообщения, реакция, задача, файл
select pg_temp.act('anna');
select pg_temp.s('m1', public.send_message(pg_temp.g('dm'), null, 'Секретный пароль <@d1111111-1111-1111-1111-111111111111> <@d3333333-3333-3333-3333-333333333333>', gen_random_uuid()));
select pg_temp.s('m2', public.send_message(pg_temp.g('dm'), null, 'Второе секретное', gen_random_uuid()));
-- В одной транзакции время у всех строк одно, поэтому порядок задаётся явно.
select pg_temp.act('postgres');
update public.messages set created_at = now() + interval '1 second' where id = pg_temp.g('m2');
select pg_temp.act('anna');
select results_eq($$ select user_id from public.message_mentions where message_id = pg_temp.g('m1') $$, $$ values ('d3333333-3333-3333-3333-333333333333'::uuid) $$, 'третий человек не упоминается');
select pg_temp.act('service_role');
select set_config('t.up', upload_id::text, true), set_config('t.path', storage_path, true) from public.register_upload('d2222222-2222-2222-2222-222222222222', pg_temp.g('dm'), 'a.png', 'image/png', 10);
select throws_ok($$ select * from public.register_upload('d1111111-1111-1111-1111-111111111111', pg_temp.g('dm'), 'a.png', 'image/png', 10) $$, null, 'NOT_FOUND', 'владелец не загружает файл в чужую переписку');
select public.finish_upload(pg_temp.g('up'));

-- Входящие: одна запись на переписку
select pg_temp.act('boris');
select results_eq($$ select kind, amount, message_id from public.notifications where workspace_id = pg_temp.g('ws') $$, $$ select 'direct', 2, pg_temp.g('m2') $$, 'два сообщения — одна запись, упоминание её не дублирует');
select is((select unread from public.list_channels(pg_temp.g('ws')) where id = pg_temp.g('dm')), 2, 'непрочитанные посчитаны');
select is((select name from public.list_channels(pg_temp.g('ws')) where id = pg_temp.g('dm')), 'Анна', 'собеседник видит другое имя');
select public.mark_channel_read(pg_temp.g('dm'), pg_temp.g('m1'));
select is((select read_at is null from public.notifications where kind = 'direct'), true, 'прочитано не всё — запись остаётся новой');
select public.mark_channel_read(pg_temp.g('dm'), pg_temp.g('m2'));
select is((select read_at is null from public.notifications where kind = 'direct'), false, 'прочтение переписки закрывает запись');
select lives_ok($$ select public.set_reaction(pg_temp.g('m1'), '👍', true) $$, 'собеседник ставит реакцию');
select pg_temp.s('r1', public.send_message(pg_temp.g('dm'), pg_temp.g('m1'), 'Ответ в ветке', gen_random_uuid()));
select set_config('t.task', task_id::text, true) from public.create_task_from_message(pg_temp.g('m2'), pg_temp.g('project'), 'Из лички', null, null, gen_random_uuid());
select pg_temp.act('anna');
select pg_temp.s('m3', public.send_message(pg_temp.g('dm'), null, 'Файл', gen_random_uuid(), array[pg_temp.g('up')]));
select pg_temp.s('r2', public.send_message(pg_temp.g('dm'), pg_temp.g('m1'), 'Ещё ответ', gen_random_uuid()));
select results_eq($$ select kind from public.notifications where workspace_id = pg_temp.g('ws') $$, $$ values ('reply') $$, 'ответ в ветке уведомляет автора');
select pg_temp.act('boris');
select is((select amount from public.notifications where kind = 'direct'), 1, 'после прочтения счёт начинается заново');
select is((select count(*)::int from public.notifications where kind = 'reply'), 1, 'ответ в своей ветке доходит до собеседника');
select is((select count(*)::int from public.attachments where message_id = pg_temp.g('m3')), 1, 'собеседник видит файл');

-- Владелец пространства чужую переписку не видит
select pg_temp.act('owner');
select is((select count(*)::int from public.channels where kind = 'direct'), 0, 'владелец не видит канал');
select is((select count(*)::int from public.list_channels(pg_temp.g('ws')) where kind = 'direct'), 0, 'и в списке его нет');
select is((select count(*)::int from public.messages where channel_id = pg_temp.g('dm')), 0, 'сообщения закрыты');
select is((select count(*)::int from public.message_mentions where workspace_id = pg_temp.g('ws')), 0, 'упоминания закрыты');
select is((select count(*)::int from public.reactions where workspace_id = pg_temp.g('ws')), 0, 'реакции закрыты');
select is((select count(*)::int from public.attachments where message_id = pg_temp.g('m3')), 0, 'файлы закрыты');
select is((select count(*)::int from public.tasks where id = pg_temp.g('task')), 1, 'созданная задача общая');
select is((select count(*)::int from public.message_tasks where task_id = pg_temp.g('task')), 0, 'но её источник закрыт');
select is((select count(*)::int from public.notifications where workspace_id = pg_temp.g('ws')), 0, 'упомянутый третий ничего не получает');
select is((select count(*)::int from public.search_workspace(pg_temp.g('ws'), 'секретный')), 0, 'поиск не находит');
select is((select count(*)::int from public.search_workspace(pg_temp.g('ws'), 'секретный', null, null, null, pg_temp.g('dm'))), 0, 'поиск по id канала тоже');
select throws_ok($$ select public.send_message(pg_temp.g('dm'), null, 'x', gen_random_uuid()) $$, null, 'NOT_FOUND', 'писать нельзя');
select throws_ok($$ select public.hide_message(pg_temp.g('m1'), 'модерация') $$, null, 'NOT_FOUND', 'скрыть нельзя');
select throws_ok($$ select public.set_reaction(pg_temp.g('m1'), '👍', true) $$, null, 'NOT_FOUND', 'реагировать нельзя');
select throws_ok($$ select * from public.create_task_from_message(pg_temp.g('m1'), pg_temp.g('project'), 'x', null, null, gen_random_uuid()) $$, null, 'NOT_FOUND', 'задачу из чужого сообщения не создать');
select throws_ok($$ select public.mark_channel_read(pg_temp.g('dm'), pg_temp.g('m1')) $$, null, 'NOT_FOUND', 'отметить прочтение нельзя');
select throws_ok($$ select public.set_channel_archived(pg_temp.g('dm'), true) $$, null, 'NOT_FOUND', 'архивировать нельзя');
select is(private.can_use_topic('direct:' || pg_temp.g('dm')), false, 'сигнал «печатает» закрыт');
select pg_temp.act('service_role');
select is((select count(*)::int from public.attachment_access('d1111111-1111-1111-1111-111111111111', pg_temp.g('up'))), 0, 'ссылку на файл не получить');
select is((select count(*)::int from public.attachment_access('d3333333-3333-3333-3333-333333333333', pg_temp.g('up'))), 1, 'собеседник ссылку получает');

-- Собеседники
select pg_temp.act('boris');
select is(private.can_use_topic('direct:' || pg_temp.g('dm')), true, 'собеседнику сигнал открыт');
select results_eq($$ select peer_id, channel_name from public.search_workspace(pg_temp.g('ws'), 'секретный пароль') $$, $$ values ('d2222222-2222-2222-2222-222222222222'::uuid, null::text) $$, 'собеседник находит сообщение, вместо канала указан человек');
select throws_ok($$ select public.hide_message(pg_temp.g('m1'), 'модерация') $$, null, 'FORBIDDEN', 'администратор не скрывает чужое и в своей переписке');
select pg_temp.act('anna');
select lives_ok($$ select public.hide_message(pg_temp.g('m2')) $$, 'своё удаляется');
select pg_temp.act('postgres');
select is((select count(*)::int from private.audit_events where workspace_id = pg_temp.g('ws') and action like 'message.%'), 0, 'журнал пространства о переписке не знает');
select throws_ok($$ insert into public.channels (workspace_id, name, kind, direct_low, direct_high) values (pg_temp.g('ws'), 'x', 'direct', 'd3333333-3333-3333-3333-333333333333', 'd2222222-2222-2222-2222-222222222222') $$, '23514', null, 'порядок пары проверяет база');

-- Последнее сообщение в списке. Внутри теста время у всех одно, поэтому порядок задаём сами
create function pg_temp.last_line() returns text language sql as $$
  select concat_ws('|', last_author_id, last_body, last_deleted, last_file)
  from public.list_channels(pg_temp.g('ws')) where id = pg_temp.g('dm') $$;
select pg_temp.act('postgres');
update public.messages set created_at = now() + interval '1 minute' where id = pg_temp.g('m1');
update public.messages set created_at = now() + interval '3 minutes' where id = pg_temp.g('r2');
select pg_temp.act('boris');
select is(pg_temp.last_line(), 'd2222222-2222-2222-2222-222222222222|Секретный пароль <@d1111111-1111-1111-1111-111111111111> <@d3333333-3333-3333-3333-333333333333>|f', 'список показывает последнее сообщение, а не ответ в ветке');
select pg_temp.act('postgres');
update public.messages set created_at = now() + interval '2 minutes' where id = pg_temp.g('m3');
select pg_temp.act('boris');
select is(pg_temp.last_line(), 'd2222222-2222-2222-2222-222222222222|Файл|f|image/png', 'вложение видно в списке');
select pg_temp.act('anna');
select lives_ok($$ select public.hide_message(pg_temp.g('m3')) $$, 'последнее сообщение удаляется');
select is(pg_temp.last_line(), 'd2222222-2222-2222-2222-222222222222||t', 'текст и файл удалённого в список не попадают');

-- Отключённый вид уведомлений и уход собеседника
select pg_temp.act('boris');
select lives_ok($$ select public.set_notification_preference(pg_temp.g('ws'), 'direct', false) $$, 'личные уведомления отключаются');
select pg_temp.act('anna');
select public.send_message(pg_temp.g('dm'), null, 'Тихо', gen_random_uuid());
select pg_temp.act('boris');
select is((select amount from public.notifications where kind = 'direct'), 1, 'отключённый вид не растёт');
select pg_temp.act('owner');
select public.remove_member(pg_temp.g('ws'), 'd3333333-3333-3333-3333-333333333333');
select pg_temp.act('boris');
select is((select count(*)::int from public.messages where channel_id = pg_temp.g('dm')), 0, 'ушедший больше не читает переписку');
select pg_temp.act('anna');
select ok((select count(*) > 0 from public.messages where channel_id = pg_temp.g('dm')), 'у оставшегося история сохраняется');
select throws_ok($$ select public.send_message(pg_temp.g('dm'), null, 'x', gen_random_uuid()) $$, null, 'FORBIDDEN', 'ушедшему писать нельзя');

select * from finish();
rollback;
