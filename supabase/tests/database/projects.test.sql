-- pgTAP: проекты, задачи, история и права (критерии A07, A08, A09, A10, A11 и инварианты раздела 7).
begin;
select plan(52);

-- Общая таблица для идентификаторов задач между шагами теста.
create temp table t_ids (name text primary key, id uuid, number int);
grant all on t_ids to authenticated;

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner3@example.test', '{"display_name":"Владелец"}'),
  ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'admin3@example.test', '{"display_name":"Администратор"}'),
  ('33333333-3333-3333-3333-333333333333', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'viewer3@example.test', '{"display_name":"Наблюдатель"}'),
  ('44444444-4444-4444-4444-444444444444', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'outsider3@example.test', '{"display_name":"Чужой"}'),
  ('55555555-5555-5555-5555-555555555555', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'member3@example.test', '{"display_name":"Участник"}');

create or replace function pg_temp.as_user(p_uid uuid)
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end;
$$;

create or replace function pg_temp.as_postgres()
returns void
language plpgsql
as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end;
$$;

-- Пространство владельца и четыре роли.
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select public.create_workspace('Проекты', 'projects-ws', 'Europe/Moscow', 'cccccccc-0000-0000-0000-000000000001');
select pg_temp.as_postgres();
insert into public.workspace_members (workspace_id, user_id, role)
select w.id, u.user_id, u.role::public.workspace_role
from public.workspaces w,
  (values
    ('22222222-2222-2222-2222-222222222222'::uuid, 'admin'),
    ('33333333-3333-3333-3333-333333333333'::uuid, 'viewer'),
    ('55555555-5555-5555-5555-555555555555'::uuid, 'member')
  ) as u(user_id, role)
where w.slug = 'projects-ws';

-- Владелец создаёт проект и получает канал проекта (A07 — основа).
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select lives_ok(
  $$ select public.create_project((select id from public.workspaces where slug = 'projects-ws'), 'PGTAP', 'Веб-сайт', 'blue', 'Сайт студии', null, 'dddddddd-0000-0000-0000-000000000001') $$,
  'владелец создаёт проект'
);
select throws_ok(
  $$ select public.create_project((select id from public.workspaces where slug = 'projects-ws'), 'web', 'Ошибка', 'blue', '', null, 'dddddddd-0000-0000-0000-000000000002') $$,
  null, 'INVALID_INPUT', 'ключ в нижнем регистре отклоняется'
);
select throws_ok(
  $$ select public.create_project((select id from public.workspaces where slug = 'projects-ws'), 'PGTAP', 'Дубликат', 'blue', '', null, 'dddddddd-0000-0000-0000-000000000003') $$,
  null, 'CONFLICT', 'повторный ключ в пространстве отклоняется'
);
select pg_temp.as_postgres();
select is(
  (select count(*)::int from public.channels c join public.projects p on p.id = c.project_id where p.key = 'PGTAP' and c.kind = 'project'),
  1,
  'создание проекта создаёт один канал проекта'
);

insert into t_ids select 'project', id, 0 from public.projects where key = 'PGTAP';

-- Матрица прав: участник не создаёт и не изменяет проекты.
select pg_temp.as_user('55555555-5555-5555-5555-555555555555');
select throws_ok(
  $$ select public.create_project((select id from public.workspaces where slug = 'projects-ws'), 'APP', 'Нельзя', 'blue', '', null, 'dddddddd-0000-0000-0000-000000000004') $$,
  null, 'FORBIDDEN', 'участник не создаёт проекты'
);
select throws_ok(
  $$ select public.update_project((select id from t_ids where name = 'project'), 1, 'Нельзя', 'blue', '', null) $$,
  null, 'FORBIDDEN', 'участник не изменяет проект'
);
select pg_temp.as_postgres();
select throws_ok(
  $$ update public.projects set key = 'NEW' where key = 'PGTAP' $$,
  null, 'INVALID_INPUT', 'ключ проекта фиксируется после создания'
);

-- Задачи: последовательные номера (A07) и повтор того же запроса.
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
insert into t_ids
select 'first', task_id, task_number
from public.create_task(
  (select id from public.projects where key = 'PGTAP'), 'Первая задача', 'Описание', 'todo', 'normal', null, null,
  'eeeeeeee-0000-0000-0000-000000000001');
insert into t_ids
select 'second', task_id, task_number
from public.create_task(
  (select id from public.projects where key = 'PGTAP'), 'Вторая задача', '', 'todo', 'high', null, date '2026-12-30',
  'eeeeeeee-0000-0000-0000-000000000002');

select pg_temp.as_postgres();
select is((select number from t_ids where name = 'first'), 1, 'первая задача получает номер 1');
select is((select number from t_ids where name = 'second'), 2, 'вторая задача получает номер 2');

select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select is(
  (select task_number from public.create_task(
    (select id from public.projects where key = 'PGTAP'), 'Первая задача', 'Описание', 'todo', 'normal', null, null,
    'eeeeeeee-0000-0000-0000-000000000001')),
  1,
  'повтор с тем же ключом возвращает прежний номер'
);
select throws_ok(
  $$ select * from public.create_task((select id from public.projects where key = 'PGTAP'), 'Другая', '', 'todo', 'normal', null, null, 'eeeeeeee-0000-0000-0000-000000000001') $$,
  null, 'CONFLICT', 'тот же ключ с другими параметрами отклоняется'
);

-- Права: наблюдатель и посторонний.
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
select throws_ok(
  $$ select * from public.create_task((select id from public.projects where key = 'PGTAP'), 'Нельзя', '', 'todo', 'normal', null, null, 'eeeeeeee-0000-0000-0000-000000000003') $$,
  null, 'FORBIDDEN', 'наблюдатель не создаёт задачи'
);
select is(
  (select count(*)::int from public.tasks where workspace_id = (select id from public.workspaces where slug = 'projects-ws')), 2,
  'наблюдатель видит все задачи проекта'
);

select pg_temp.as_user('44444444-4444-4444-4444-444444444444');
select is((select count(*)::int from public.projects), 0, 'посторонний не видит проект');
select is((select count(*)::int from public.tasks), 0, 'посторонний не видит задачи');
select throws_ok(
  $$ select * from public.create_task((select id from t_ids where name = 'project'), 'Чужая', '', 'todo', 'normal', null, null, 'eeeeeeee-0000-0000-0000-000000000004') $$,
  null, 'NOT_FOUND', 'посторонний получает NOT_FOUND'
);

select throws_ok(
  $$ select * from public.move_task((select id from t_ids where name = 'first'), 'done', null, 1) $$,
  null, 'NOT_FOUND', 'посторонний не перемещает задачу по известному ID'
);

-- Перемещение и завершение (A09): автор перехода и отметка завершения.
select pg_temp.as_user('55555555-5555-5555-5555-555555555555');
select lives_ok(
  $$ select * from public.move_task((select id from t_ids where name = 'first'), 'done', null, 1) $$,
  'участник завершает задачу с ожидаемой ревизией'
);
select pg_temp.as_postgres();
select is(
  (select completed_by::text from public.tasks where id = (select id from t_ids where name = 'first')),
  '55555555-5555-5555-5555-555555555555',
  'отметка завершения сохраняет автора'
);
select is(
  (select revision from public.tasks where id = (select id from t_ids where name = 'first')), 2,
  'перемещение увеличивает ревизию'
);

-- Конфликт версий (A10): вторая вкладка отправляет старую ревизию.
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select throws_ok(
  $$ select * from public.move_task((select id from t_ids where name = 'first'), 'review', null, 1) $$,
  null, 'CONFLICT', 'устаревшая ревизия даёт конфликт'
);

-- Повторное открытие снимает отметку и пишет историю.
select lives_ok(
  $$ select * from public.move_task((select id from t_ids where name = 'first'), 'in_progress', null, 2) $$,
  'задачу можно открыть повторно'
);
select pg_temp.as_postgres();
select is(
  (select completed_at is null from public.tasks where id = (select id from t_ids where name = 'first')),
  true,
  'при повторном открытии отметка завершения снята'
);
select is(
  (select count(*)::int from public.task_events where task_id = (select id from t_ids where name = 'first') and event_type = 'reopened'),
  1,
  'повторное открытие записано в историю'
);
select is(
  (select count(*)::int from public.task_events where task_id = (select id from t_ids where name = 'first') and event_type = 'status' and actor_id = '55555555-5555-5555-5555-555555555555'),
  1,
  'история хранит автора перехода статуса'
);

-- Позиция «перед» соседом внутри колонки.
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
insert into t_ids
select 'third', task_id, task_number
from public.create_task(
  (select id from public.projects where key = 'PGTAP'), 'Третья задача', '', 'todo', 'normal', null, null,
  'eeeeeeee-0000-0000-0000-000000000005');
select lives_ok(
  $$ select * from public.move_task((select id from t_ids where name = 'second'), 'todo', (select id from t_ids where name = 'third'), 1) $$,
  'карточка ставится перед другой в колонке'
);
select pg_temp.as_postgres();
select ok(
  (select position from public.tasks where id = (select id from t_ids where name = 'second'))
    < (select position from public.tasks where id = (select id from t_ids where name = 'third')),
  'вторая карточка стоит раньше третьей'
);
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select throws_ok(
  $$ select * from public.move_task((select id from t_ids where name = 'second'), 'bogus', null, 2) $$,
  null, 'INVALID_INPUT', 'неизвестный статус отклоняется'
);

-- Поля карточки: изменения пишутся в историю; статус через patch запрещён.
select lives_ok(
  $$ select public.update_task((select id from t_ids where name = 'second'), 2,
       jsonb_build_object('priority', 'urgent', 'assignee_id', '55555555-5555-5555-5555-555555555555', 'title', 'Вторая, уточнённая')) $$,
  'исполнитель, приоритет и заголовок меняются вместе'
);
select throws_ok(
  $$ select public.update_task((select id from t_ids where name = 'second'), 3, jsonb_build_object('status', 'done')) $$,
  null, 'INVALID_INPUT', 'статус нельзя менять через карточку'
);
select throws_ok(
  $$ select public.update_task((select id from t_ids where name = 'second'), 3, jsonb_build_object('assignee_id', '44444444-4444-4444-4444-444444444444')) $$,
  null, 'INVALID_INPUT', 'исполнитель не из пространства отклоняется'
);
select pg_temp.as_postgres();
select is(
  (select count(*)::int from public.task_events where task_id = (select id from t_ids where name = 'second') and event_type in ('priority', 'assignee', 'title')),
  3,
  'каждое изменение поля записано в историю'
);

select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select throws_ok(
  $$ select public.update_task((select id from t_ids where name = 'second'), 3, jsonb_build_object('assignee_id', '33333333-3333-3333-3333-333333333333')) $$,
  null, 'INVALID_INPUT', 'наблюдателя нельзя назначить исполнителем'
);
select throws_ok(
  $$ select public.update_task((select id from t_ids where name = 'second'), 3, jsonb_build_object('due_date', 'не дата')) $$,
  null, 'INVALID_INPUT', 'некорректный срок отклоняется как ошибка ввода'
);
select is(
  (select total_count from public.project_progress), 3,
  'прогресс считает все задачи проекта'
);
select pg_temp.as_user('44444444-4444-4444-4444-444444444444');
select is((select count(*)::int from public.project_progress), 0, 'посторонний не видит прогресс');

-- Метки проекта и чек-лист.
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select lives_ok(
  $$ select public.create_label((select id from public.projects where key = 'PGTAP'), 'Баг', 'rose') $$,
  'метка создаётся в проекте'
);
select lives_ok(
  $$ select public.set_task_labels((select id from t_ids where name = 'second'),
       array[(select id from public.labels where name = 'Баг')]) $$,
  'метка ставится на задачу'
);
select pg_temp.as_postgres();
select is(
  (select count(*)::int from public.task_labels where task_id = (select id from t_ids where name = 'second')),
  1,
  'связь задачи и метки сохранена'
);

select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select lives_ok(
  $$ select public.add_checklist_item((select id from t_ids where name = 'second'), 'Проверить вёрстку') $$,
  'пункт чек-листа добавляется'
);
select pg_temp.as_postgres();
select is(
  (select count(*)::int from public.checklist_items where task_id = (select id from t_ids where name = 'second')),
  1,
  'пункт чек-листа сохранён'
);

-- Архив (A11): владелец архивирует, участник не может; запись в архиве запрещена, чтение открыто.
select pg_temp.as_user('55555555-5555-5555-5555-555555555555');
select throws_ok(
  $$ select public.set_project_archived((select id from public.projects where key = 'PGTAP'), true) $$,
  null, 'FORBIDDEN', 'участник не архивирует проект'
);
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select lives_ok(
  $$ select public.set_project_archived((select id from public.projects where key = 'PGTAP'), true) $$,
  'владелец архивирует проект'
);
select throws_ok(
  $$ select * from public.move_task((select id from t_ids where name = 'second'), 'done', null, 3) $$,
  null, 'FORBIDDEN', 'в архивном проекте задачу нельзя переместить'
);
select throws_ok(
  $$ select public.update_task((select id from t_ids where name = 'second'), 3, jsonb_build_object('title', 'Правка')) $$,
  null, 'FORBIDDEN', 'в архивном проекте карточку нельзя изменить'
);
select pg_temp.as_postgres();
select is(
  (select count(*)::int from public.channels c join public.projects p on p.id = c.project_id where p.key = 'PGTAP' and c.archived_at is not null),
  1,
  'архив проекта закрывает его канал'
);
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
select is(
  (select title from public.tasks where id = (select id from t_ids where name = 'second')),
  'Вторая, уточнённая',
  'архивная задача остаётся доступна для чтения по ссылке'
);

-- Исключение участника снимает его с незавершённых задач и пишет историю.
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select public.remove_member((select id from public.workspaces where slug = 'projects-ws'), '55555555-5555-5555-5555-555555555555');
select pg_temp.as_postgres();
select is(
  (select assignee_id from public.tasks where id = (select id from t_ids where name = 'second')), null::uuid,
  'исключённый участник снят с незавершённой задачи'
);
select is(
  (select count(*)::int from public.task_events where task_id = (select id from t_ids where name = 'second') and event_type = 'assignee' and next_value is null),
  1, 'снятие исполнителя записано в историю'
);

-- Прямые записи из Data API закрыты.
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select throws_ok(
  $$ insert into public.tasks (workspace_id, project_id, number, title, position) values ((select id from public.workspaces where slug = 'projects-ws'), (select id from public.projects where key = 'PGTAP'), 99, 'Прямая', 1) $$,
  '42501', null, 'прямая вставка задачи запрещена'
);

select pg_temp.as_postgres();
select is(
  (select count(*)::int from public.tasks where workspace_id = (select id from public.workspaces where slug = 'projects-ws') and status = 'done' and completed_at is null), 0,
  'инвариант: завершённые задачи имеют отметку времени'
);
select is(
  (select count(*)::int from public.tasks t join public.task_events e on e.task_id = t.id where t.workspace_id = (select id from public.workspaces where slug = 'projects-ws') and e.event_type = 'created'),
  3,
  'каждая задача имеет событие создания'
);

select * from finish();
rollback;
