-- pgTAP: документы, версии, дерево, связи с задачами и вложения (этап 5).
begin;
select plan(48);

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
select id::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', mail, jsonb_build_object('display_name', mail)
from (values
  ('d1111111-1111-1111-1111-111111111111', 'd-owner@example.test'),
  ('d2222222-2222-2222-2222-222222222222', 'd-member@example.test'),
  ('d3333333-3333-3333-3333-333333333333', 'd-viewer@example.test'),
  ('d4444444-4444-4444-4444-444444444444', 'd-out@example.test')) v(id, mail);

create or replace function pg_temp.act(p text) returns void language plpgsql as $$
begin
  if p in ('postgres', 'service_role') then
    perform set_config('role', p, true);
    perform set_config('request.jwt.claims', '', true);
  else
    perform set_config('request.jwt.claims', json_build_object('sub', case p
      when 'owner' then 'd1111111-1111-1111-1111-111111111111' when 'member' then 'd2222222-2222-2222-2222-222222222222'
      when 'viewer' then 'd3333333-3333-3333-3333-333333333333' else 'd4444444-4444-4444-4444-444444444444' end,
      'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
  end if;
end; $$;
create or replace function pg_temp.g(p text) returns uuid language sql as $$ select nullif(current_setting('t.' || p, true), '')::uuid $$;
create or replace function pg_temp.s(p text, v uuid) returns void language sql as $$ select set_config('t.' || p, v::text, true) $$;
create or replace function pg_temp.body(p text) returns jsonb language sql as $$
  select jsonb_build_object('type', 'doc', 'content', jsonb_build_array(jsonb_build_object('type', 'paragraph', 'content', jsonb_build_array(jsonb_build_object('type', 'text', 'text', p))))) $$;
create or replace function pg_temp.node(p jsonb) returns jsonb language sql as $$ select jsonb_build_object('type', 'doc', 'content', jsonb_build_array(p)) $$;

select pg_temp.act('outsider');
select pg_temp.s('ws2', public.create_workspace('Чужое', 'pgtap-docs-2', 'UTC', gen_random_uuid()));
select pg_temp.s('foreign', public.create_document(pg_temp.g('ws2'), null, null, 'Чужой', null, gen_random_uuid()));
select pg_temp.act('owner');
select pg_temp.s('ws', public.create_workspace('Документы', 'pgtap-docs', 'UTC', gen_random_uuid()));
select pg_temp.act('postgres');
insert into public.workspace_members (workspace_id, user_id, role) values
  (pg_temp.g('ws'), 'd2222222-2222-2222-2222-222222222222', 'member'),
  (pg_temp.g('ws'), 'd3333333-3333-3333-3333-333333333333', 'viewer');
select pg_temp.act('owner');
select pg_temp.s('project', public.create_project(pg_temp.g('ws'), 'PGDOC', 'Проект', 'blue', '', null, gen_random_uuid()));
select set_config('t.task', task_id::text, true) from public.create_task(pg_temp.g('project'), 'Задача', '', 'todo', 'normal', null, null, gen_random_uuid());

-- Создание и права
select pg_temp.act('member');
select lives_ok($$ select pg_temp.s('a', public.create_document(pg_temp.g('ws'), pg_temp.g('project'), null, 'Страница', pg_temp.body('один'), 'd0000000-0000-0000-0000-000000000001')) $$, 'участник создаёт документ');
select is(public.create_document(pg_temp.g('ws'), pg_temp.g('project'), null, 'Страница', pg_temp.body('один'), 'd0000000-0000-0000-0000-000000000001'), pg_temp.g('a'), 'повтор возвращает тот же документ');
select is((select plain_text from public.documents where id = pg_temp.g('a')), 'один', 'текст для поиска заполнен');
select throws_ok($$ update public.documents set title = 'x' $$, '42501', null, 'прямая запись запрещена');
select throws_ok($$ select public.create_document(pg_temp.g('ws'), null, pg_temp.g('foreign'), 'x', null, gen_random_uuid()) $$, null, 'NOT_FOUND', 'чужая страница не становится родителем');
select pg_temp.act('viewer');
select is((select count(*)::int from public.documents where workspace_id = pg_temp.g('ws')), 1, 'наблюдатель читает');
select throws_ok($$ select * from public.save_document(pg_temp.g('a'), 1, 'x', pg_temp.body('x'), true) $$, null, 'FORBIDDEN', 'наблюдатель не сохраняет');
select pg_temp.act('outsider');
select is((select count(*)::int from public.documents where workspace_id = pg_temp.g('ws')), 0, 'посторонний не видит документ');
select is((select count(*)::int from public.document_versions where workspace_id = pg_temp.g('ws')), 0, 'посторонний не видит версии');
select throws_ok($$ select * from public.save_document(pg_temp.g('a'), 1, 'x', pg_temp.body('x'), true) $$, null, 'NOT_FOUND', 'посторонний не сохраняет');
select throws_ok($$ select public.link_task_document(pg_temp.g('task'), pg_temp.g('foreign')) $$, null, 'NOT_FOUND', 'посторонний не связывает');

-- Сохранение и версии (A17, A18)
select pg_temp.act('member');
select is((select revision from public.save_document(pg_temp.g('a'), 1, 'Страница', pg_temp.body('два'), false)), 2, 'автосохранение повышает ревизию');
select is((select count(*)::int from public.document_versions where document_id = pg_temp.g('a')), 1, 'в течение пяти минут снимок не создаётся');
select is((select revision from public.save_document(pg_temp.g('a'), 2, 'Страница', pg_temp.body('два'), true)), 2, 'сохранение без правок не меняет ревизию');
select is((select count(*)::int from public.document_versions where document_id = pg_temp.g('a')), 2, 'явное сохранение создаёт снимок');
select public.save_document(pg_temp.g('a'), 2, 'Страница', pg_temp.body('два'), true);
select is((select count(*)::int from public.document_versions where document_id = pg_temp.g('a')), 2, 'одинаковая версия не повторяется');
select is((select revision from public.save_document(pg_temp.g('a'), 1, 'Страница', pg_temp.body('два'), false)), 2, 'повтор потерянного ответа не конфликтует');
select pg_temp.act('owner');
select throws_ok($$ select * from public.save_document(pg_temp.g('a'), 1, 'Страница', pg_temp.body('другое'), false) $$, null, 'CONFLICT', 'старая редакция не перезаписывает новую');
select is((select plain_text from public.documents where id = pg_temp.g('a')), 'два', 'первая редакция цела');
select pg_temp.act('postgres');
update public.document_versions set created_at = now() - interval '6 minutes' where document_id = pg_temp.g('a');
select pg_temp.act('owner');
select public.save_document(pg_temp.g('a'), 2, 'Страница', pg_temp.body('три'), false);
select is((select count(*)::int from public.document_versions where document_id = pg_temp.g('a')), 3, 'первая правка после пяти минут создаёт снимок');

-- Восстановление (A19)
select public.save_document(pg_temp.g('a'), 3, 'Страница', pg_temp.body('четыре'), false);
select is(public.restore_document(pg_temp.g('a'), 4, (select id from public.document_versions where document_id = pg_temp.g('a') and revision = 1)), 5, 'восстановление создаёт ревизию');
select is((select plain_text from public.documents where id = pg_temp.g('a')), 'один', 'содержимое восстановлено');
select ok(exists (select 1 from public.document_versions where document_id = pg_temp.g('a') and revision = 4), 'содержимое до восстановления сохранено');
select is(public.restore_document(pg_temp.g('a'), 5, (select id from public.document_versions where document_id = pg_temp.g('a') and revision = 4)), 6, 'возврат к предыдущей тоже новая ревизия');
select throws_ok($$ select public.restore_document(pg_temp.g('a'), 6, (select id from public.document_versions where document_id = pg_temp.g('foreign') limit 1)) $$, null, 'NOT_FOUND', 'чужая версия не восстанавливается');
do $$ begin for i in 6..65 loop perform public.save_document(pg_temp.g('a'), i, 'Страница', pg_temp.body('n' || i), true); end loop; end $$;
select is((select count(*)::int from public.document_versions where document_id = pg_temp.g('a')), 50, 'хранится 50 версий');

-- Проверка содержимого (A27)
select throws_ok($$ select * from public.save_document(pg_temp.g('a'), 66, 'x', pg_temp.node('{"type":"iframe"}'), true) $$, null, 'INVALID_INPUT', 'неизвестный узел отклонён');
select throws_ok($$ select * from public.save_document(pg_temp.g('a'), 66, 'x', pg_temp.node('{"type":"paragraph","attrs":{"onclick":"x"}}'), true) $$, null, 'INVALID_INPUT', 'лишний атрибут отклонён');
select throws_ok($$ select * from public.save_document(pg_temp.g('a'), 66, 'x', pg_temp.node('{"type":"paragraph","content":[{"type":"text","text":"x","marks":[{"type":"link","attrs":{"href":"javascript:alert(1)"}}]}]}'), true) $$, null, 'INVALID_INPUT', 'опасная ссылка отклонена');
select throws_ok($$ select * from public.save_document(pg_temp.g('a'), 66, 'x', pg_temp.node('{"type":"image","attrs":{"attachmentId":"d0000000-0000-0000-0000-0000000000ff"}}'), true) $$, null, 'INVALID_INPUT', 'изображение без вложения отклонено');
select throws_ok($$ select * from public.save_document(pg_temp.g('a'), 66, 'x', pg_temp.body(repeat('я', 600000)), true) $$, null, 'INVALID_INPUT', 'слишком большой документ отклонён');
select lives_ok($$ select * from public.save_document(pg_temp.g('a'), 66, 'x', pg_temp.node('{"type":"taskList","content":[{"type":"taskItem","attrs":{"checked":true},"content":[{"type":"paragraph","content":[{"type":"text","text":"x","marks":[{"type":"bold"},{"type":"link","attrs":{"href":"https://example.com"}}]}]}]}]}'), true) $$, 'разрешённые узлы приняты');

-- Дерево
select pg_temp.s('b', public.create_document(pg_temp.g('ws'), null, pg_temp.g('a'), 'Второй уровень', null, gen_random_uuid()));
select is((select project_id from public.documents where id = pg_temp.g('b')), pg_temp.g('project'), 'дочерняя страница наследует проект');
select pg_temp.s('c', public.create_document(pg_temp.g('ws'), null, pg_temp.g('b'), 'Третий уровень', null, gen_random_uuid()));
select throws_ok($$ select public.create_document(pg_temp.g('ws'), null, pg_temp.g('c'), 'Четвёртый', null, gen_random_uuid()) $$, null, 'INVALID_INPUT', 'четвёртый уровень запрещён');
select throws_ok($$ select public.move_document(pg_temp.g('a'), pg_temp.g('c'), null) $$, null, 'INVALID_INPUT', 'цикл запрещён');
select throws_ok($$ select public.move_document(pg_temp.g('b'), pg_temp.g('foreign'), null) $$, null, 'NOT_FOUND', 'перенос в другое пространство запрещён');
select lives_ok($$ select public.move_document(pg_temp.g('b'), null, null) $$, 'ветка вынесена наверх');
select is((select project_id from public.documents where id = pg_temp.g('c')), null, 'проект потомков обновлён');
select public.set_document_archived(pg_temp.g('b'), true);
select ok((select archived_at is not null from public.documents where id = pg_temp.g('c')), 'архив охватывает потомков');
select throws_ok($$ select * from public.save_document(pg_temp.g('c'), 1, 'x', pg_temp.body('x'), true) $$, null, 'FORBIDDEN', 'архивный документ не меняется');
select throws_ok($$ select public.set_document_archived(pg_temp.g('c'), false) $$, null, 'INVALID_INPUT', 'потомок не восстанавливается раньше родителя');

-- Связи (A20)
select pg_temp.act('postgres');
alter table public.tasks disable trigger tasks_touch_updated_at;
update public.tasks set updated_at = '2020-01-01' where id = pg_temp.g('task');
alter table public.tasks enable trigger tasks_touch_updated_at;
select pg_temp.act('member');
select public.link_task_document(pg_temp.g('task'), pg_temp.g('a'));
select public.link_task_document(pg_temp.g('task'), pg_temp.g('a'));
select ok((select updated_at > '2020-01-01' from public.tasks where id = pg_temp.g('task')), 'связь с документом обновляет время задачи для подписчиков');
select is((select count(*)::int from public.task_documents where task_id = pg_temp.g('task')), 1, 'повторная связь не дублируется');
select throws_ok($$ select public.link_task_document(pg_temp.g('task'), pg_temp.g('foreign')) $$, null, 'NOT_FOUND', 'документ другого пространства не связывается');

-- Вложения
select pg_temp.act('service_role');
select throws_ok($$ select * from public.register_object_upload('d3333333-3333-3333-3333-333333333333', pg_temp.g('task'), null, 'a.png', 'image/png', 5) $$, null, 'FORBIDDEN', 'наблюдатель не загружает');
select set_config('t.up', upload_id::text, true) from public.register_object_upload('d2222222-2222-2222-2222-222222222222', pg_temp.g('task'), null, 'a.pdf', 'application/pdf', 5);
select public.finish_upload(pg_temp.g('up'));
select is((select task_id from public.attachments where id = pg_temp.g('up')), pg_temp.g('task'), 'файл задачи опубликован');
select is((select count(*)::int from public.attachment_access('d4444444-4444-4444-4444-444444444444', pg_temp.g('up'))), 0, 'посторонний не получает файл задачи');
select pg_temp.act('member');
select public.remove_task_attachment(pg_temp.g('up'));
select is((select count(*)::int from public.attachments where id = pg_temp.g('up')), 0, 'удалённый файл не виден');

select * from finish();
rollback;
