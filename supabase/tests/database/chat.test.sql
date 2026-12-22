-- pgTAP: сообщения, ветки, реакции, прочтение, вложения, модерация, задачи из сообщений (этап 4).
begin;
select plan(55);

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
select id::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', mail, jsonb_build_object('display_name', name)
from (values
  ('c1111111-1111-1111-1111-111111111111', 'c-owner@example.test', 'Владелец'),
  ('c2222222-2222-2222-2222-222222222222', 'c-member@example.test', 'Участник'),
  ('c3333333-3333-3333-3333-333333333333', 'c-viewer@example.test', 'Наблюдатель'),
  ('c4444444-4444-4444-4444-444444444444', 'c-out@example.test', 'Чужой')) v(id, mail, name);

create or replace function pg_temp.act(p text) returns void language plpgsql as $$
begin
  if p = 'postgres' or p = 'service_role' then
    perform set_config('role', p, true);
    perform set_config('request.jwt.claims', '', true);
  else
    perform set_config('request.jwt.claims', json_build_object('sub', case p
      when 'owner' then 'c1111111-1111-1111-1111-111111111111' when 'member' then 'c2222222-2222-2222-2222-222222222222'
      when 'viewer' then 'c3333333-3333-3333-3333-333333333333' else 'c4444444-4444-4444-4444-444444444444' end,
      'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
  end if;
end; $$;
create or replace function pg_temp.g(p text) returns uuid language sql as $$ select nullif(current_setting('t.' || p, true), '')::uuid $$;
create or replace function pg_temp.s(p text, v uuid) returns void language sql as $$ select set_config('t.' || p, v::text, true) $$;

select pg_temp.act('owner');
select pg_temp.s('ws', public.create_workspace('Чат', 'pgtap-chat', 'Europe/Moscow', gen_random_uuid()));
select pg_temp.act('postgres');
insert into public.workspace_members (workspace_id, user_id, role) values
  (pg_temp.g('ws'), 'c2222222-2222-2222-2222-222222222222', 'member'),
  (pg_temp.g('ws'), 'c3333333-3333-3333-3333-333333333333', 'viewer');
select pg_temp.act('owner');
select pg_temp.s('general', (select id from public.channels where workspace_id = pg_temp.g('ws') and kind = 'general'));
select pg_temp.s('project', public.create_project(pg_temp.g('ws'), 'PGTAP', 'Проект', 'blue', '', null, gen_random_uuid()));

-- Каналы
select lives_ok($$ select pg_temp.s('custom', public.create_channel(pg_temp.g('ws'), 'дизайн', 'c0000000-0000-0000-0000-000000000001')) $$, 'владелец создаёт канал');
select is(public.create_channel(pg_temp.g('ws'), 'дизайн', 'c0000000-0000-0000-0000-000000000001'), pg_temp.g('custom'), 'повтор возвращает тот же канал');
select throws_ok($$ select public.set_channel_archived(pg_temp.g('general'), true) $$, null, 'FORBIDDEN', 'общий канал нельзя архивировать');
select pg_temp.act('member');
select throws_ok($$ select public.create_channel(pg_temp.g('ws'), 'мой', gen_random_uuid()) $$, null, 'FORBIDDEN', 'участник не создаёт каналы');

-- Отправка и повтор (A12)
select lives_ok($$ select pg_temp.s('m1', public.send_message(pg_temp.g('general'), null, ' Привет, <@c1111111-1111-1111-1111-111111111111> и <@c4444444-4444-4444-4444-444444444444> ', 'c0000000-0000-0000-0000-000000000002')) $$, 'участник пишет');
select is(public.send_message(pg_temp.g('general'), null, ' Привет, <@c1111111-1111-1111-1111-111111111111> и <@c4444444-4444-4444-4444-444444444444> ', 'c0000000-0000-0000-0000-000000000002'), pg_temp.g('m1'), 'повтор с тем же client_id возвращает то же сообщение');
select throws_ok($$ select public.send_message(pg_temp.g('general'), null, 'другой текст', 'c0000000-0000-0000-0000-000000000002') $$, null, 'CONFLICT', 'тот же client_id с другим текстом отклонён');
select is((select count(*)::int from public.messages where channel_id = pg_temp.g('general')), 1, 'в базе одно сообщение');
select results_eq($$ select user_id from public.message_mentions where message_id = pg_temp.g('m1') $$, $$ values ('c1111111-1111-1111-1111-111111111111'::uuid) $$, 'упомянут только участник пространства');
select throws_ok($$ select public.send_message(pg_temp.g('general'), null, E' \n ', gen_random_uuid()) $$, null, 'INVALID_INPUT', 'пустое сообщение отклонено');
select throws_ok($$ select public.send_message(pg_temp.g('general'), null, repeat('а', 8001), gen_random_uuid()) $$, null, 'INVALID_INPUT', 'длинное сообщение отклонено');
select throws_ok($$ insert into public.messages (workspace_id, channel_id, author_id, body, client_id) values (pg_temp.g('ws'), pg_temp.g('general'), 'c1111111-1111-1111-1111-111111111111', 'x', gen_random_uuid()) $$, '42501', null, 'прямая запись запрещена');

-- Ветки одноуровневые
select pg_temp.act('owner');
select pg_temp.s('r1', public.send_message(pg_temp.g('general'), pg_temp.g('m1'), 'Ответ', gen_random_uuid()));
select pg_temp.act('member');
select pg_temp.s('r2', public.send_message(pg_temp.g('general'), pg_temp.g('r1'), 'Ответ на ответ', gen_random_uuid()));
select is((select parent_id from public.messages where id = pg_temp.g('r2')), pg_temp.g('m1'), 'ответ на ответ остаётся в исходной ветке');
select is((select reply_to_user_id from public.messages where id = pg_temp.g('r2')), 'c1111111-1111-1111-1111-111111111111'::uuid, 'адресат ответа сохранён');
select is((select reply_count from public.messages where id = pg_temp.g('m1')), 2, 'счётчик ветки верный');
select throws_ok($$ select public.send_message(pg_temp.g('custom'), pg_temp.g('m1'), 'x', gen_random_uuid()) $$, null, 'NOT_FOUND', 'родитель из другого канала отклонён');

-- Посторонний и наблюдатель (A04, A05)
select pg_temp.act('outsider');
select is((select count(*)::int from public.messages where workspace_id = pg_temp.g('ws')), 0, 'посторонний не видит сообщения');
select throws_ok($$ select public.send_message(pg_temp.g('general'), null, 'x', gen_random_uuid()) $$, null, 'NOT_FOUND', 'посторонний не пишет');
select throws_ok($$ select public.hide_message(pg_temp.g('m1'), 'причина') $$, null, 'NOT_FOUND', 'посторонний не скрывает');
select throws_ok($$ select public.mark_channel_read(pg_temp.g('general'), pg_temp.g('m1')) $$, null, 'NOT_FOUND', 'посторонний не отмечает прочтение');
select throws_ok($$ select * from public.list_channels(pg_temp.g('ws')) $$, null, 'NOT_FOUND', 'посторонний не видит каналы');
select pg_temp.act('viewer');
select throws_ok($$ select public.send_message(pg_temp.g('general'), null, 'x', gen_random_uuid()) $$, null, 'FORBIDDEN', 'наблюдатель не пишет');
select throws_ok($$ select public.set_reaction(pg_temp.g('m1'), '👍', true) $$, null, 'FORBIDDEN', 'наблюдатель не ставит реакции');
select is((select unread from public.list_channels(pg_temp.g('ws')) where kind = 'general'), 1, 'наблюдатель видит непрочитанное');
select lives_ok($$ select public.mark_channel_read(pg_temp.g('general'), pg_temp.g('m1')) $$, 'наблюдатель отмечает своё прочтение');
select is((select unread from public.list_channels(pg_temp.g('ws')) where kind = 'general'), 0, 'счётчик обнулился');

-- Граница прочтения не откатывается
select pg_temp.act('postgres');
insert into public.messages (id, workspace_id, channel_id, author_id, body, client_id, created_at)
values ('c0000000-0000-0000-0000-0000000000aa', pg_temp.g('ws'), pg_temp.g('general'), 'c2222222-2222-2222-2222-222222222222', 'старое', gen_random_uuid(), now() - interval '1 day');
select pg_temp.act('viewer');
select public.mark_channel_read(pg_temp.g('general'), 'c0000000-0000-0000-0000-0000000000aa');
select is((select last_read_id from public.channel_reads where channel_id = pg_temp.g('general')), pg_temp.g('m1'), 'граница движется только вперёд');
select pg_temp.act('owner');
select is((select count(*)::int from public.channel_reads where workspace_id = pg_temp.g('ws')), 0, 'чужие отметки прочтения не видны');

-- Реакции
select lives_ok($$ select public.set_reaction(pg_temp.g('m1'), '👍', true) $$, 'реакция поставлена');
select public.set_reaction(pg_temp.g('m1'), '👍', false);
select is((select active from public.reactions where message_id = pg_temp.g('m1')), false, 'реакция снята');
select throws_ok($$ select public.set_reaction(pg_temp.g('m1'), '<b>', true) $$, null, 'INVALID_INPUT', 'посторонний символ отклонён');

-- Правка
select throws_ok($$ select public.edit_message(pg_temp.g('m1'), 1, 'чужая правка') $$, null, 'FORBIDDEN', 'владелец не меняет чужой текст');
select pg_temp.act('member');
select is(public.edit_message(pg_temp.g('m1'), 1, 'Секретный текст'), 2, 'автор правит своё');
select throws_ok($$ select public.edit_message(pg_temp.g('m1'), 1, 'старая версия') $$, null, 'CONFLICT', 'правка старой версии отклонена');
select ok((select edited_at is not null from public.messages where id = pg_temp.g('m1')), 'правка отмечена');

-- Задача из сообщения (A14)
select lives_ok($$ select set_config('t.task', task_id::text, true) from public.create_task_from_message(pg_temp.g('m1'), pg_temp.g('project'), 'Из чата', null, null, gen_random_uuid()) $$, 'задача создана из сообщения');
select pg_temp.act('owner');
select results_eq($$ select task_id, already_existed from public.create_task_from_message(pg_temp.g('m1'), pg_temp.g('project'), 'Другая', null, null, gen_random_uuid()) $$, $$ select pg_temp.g('task'), true $$, 'второй получает ту же карточку');
select is((select count(*)::int from public.tasks where project_id = pg_temp.g('project')), 1, 'карточка одна');

-- Вложения
select throws_ok($$ select * from public.register_upload('c1111111-1111-1111-1111-111111111111', pg_temp.g('general'), 'a.png', 'image/png', 10) $$, '42501', null, 'клиент не регистрирует загрузку в обход обработчика');
select pg_temp.act('service_role');
select throws_ok($$ select * from public.register_upload('c3333333-3333-3333-3333-333333333333', pg_temp.g('general'), 'a.png', 'image/png', 10) $$, null, 'FORBIDDEN', 'наблюдатель не загружает файлы');
select set_config('t.up', upload_id::text, true), set_config('t.path', storage_path, true) from public.register_upload('c2222222-2222-2222-2222-222222222222', pg_temp.g('general'), 'a.png', 'image/png', 10);
select set_config('t.up2', upload_id::text, true), set_config('t.path2', storage_path, true) from public.register_upload('c2222222-2222-2222-2222-222222222222', pg_temp.g('general'), 'b.png', 'image/png', 10);
select pg_temp.act('member');
select throws_ok($$ select public.send_message(pg_temp.g('general'), null, 'файл', gen_random_uuid(), array[pg_temp.g('up')]) $$, null, 'INVALID_INPUT', 'незавершённая загрузка не публикуется');
select pg_temp.act('service_role');
select public.finish_upload(pg_temp.g('up'));
select pg_temp.act('owner');
select throws_ok($$ select public.send_message(pg_temp.g('general'), null, 'чужой файл', gen_random_uuid(), array[pg_temp.g('up')]) $$, null, 'INVALID_INPUT', 'чужая загрузка не публикуется');
select pg_temp.act('member');
select lives_ok($$ select pg_temp.s('mf', public.send_message(pg_temp.g('general'), null, 'Тайна', gen_random_uuid(), array[pg_temp.g('up')])) $$, 'сообщение с файлом опубликовано');
select throws_ok($$ select storage_path from public.attachments $$, '42501', null, 'путь в хранилище клиенту закрыт');
select pg_temp.act('service_role');
select is((select count(*)::int from public.attachment_access('c3333333-3333-3333-3333-333333333333', pg_temp.g('up'))), 1, 'наблюдатель скачивает файл');
select is((select count(*)::int from public.attachment_access('c4444444-4444-4444-4444-444444444444', pg_temp.g('up'))), 0, 'посторонний не скачивает файл');

-- Модерация (A16)
select pg_temp.act('owner');
select throws_ok($$ select public.hide_message(pg_temp.g('mf')) $$, null, 'INVALID_INPUT', 'чужое скрывается только с причиной');
select lives_ok($$ select public.hide_message(pg_temp.g('mf'), 'Персональные данные') $$, 'владелец скрывает сообщение');
select is((select body from public.messages where id = pg_temp.g('mf')), '', 'текст стёрт');
select is((select count(*)::int from public.attachments where message_id = pg_temp.g('mf')), 0, 'вложение больше не видно');
select pg_temp.act('postgres');
select is((select count(*)::int from public.attachment_access('c1111111-1111-1111-1111-111111111111', pg_temp.g('up'))), 0, 'новая ссылка не выдаётся');
select is((select safe_metadata ->> 'reason' from private.audit_events where target_id = pg_temp.g('mf')), 'Персональные данные', 'причина записана в журнал');

-- Уборка: файл скрытого сообщения и просроченная загрузка, действующие файлы не трогаем
select pg_temp.act('postgres');
update private.pending_uploads set expires_at = now() - interval '1 second' where id = pg_temp.g('up2');
select is((select count(*)::int from public.take_storage_garbage(1000) g where g.storage_path in (current_setting('t.path'), current_setting('t.path2'))), 2, 'оба файла попали в уборку');
select is((select count(*)::int from private.storage_garbage where storage_path = current_setting('t.path')), 1, 'без подтверждения строка остаётся для повтора');

-- Архив
select pg_temp.act('owner');
select public.set_project_archived(pg_temp.g('project'), true);
select throws_ok($$ select public.send_message((select id from public.channels where project_id = pg_temp.g('project')), null, 'x', gen_random_uuid()) $$, null, 'FORBIDDEN', 'в архивный канал писать нельзя');

select * from finish();
rollback;
