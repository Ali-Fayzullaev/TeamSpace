-- pgTAP: уведомления, напоминания, поиск, присутствие и аватары (этап 6).
begin;
select no_plan();

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
select id::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', mail, jsonb_build_object('display_name', mail)
from (values
  ('e1111111-1111-1111-1111-111111111111', 'e-owner@example.test'),
  ('e2222222-2222-2222-2222-222222222222', 'e-member@example.test'),
  ('e3333333-3333-3333-3333-333333333333', 'e-viewer@example.test'),
  ('e4444444-4444-4444-4444-444444444444', 'e-out@example.test'),
  ('e5555555-5555-5555-5555-555555555555', 'e-admin@example.test')) v(id, mail);

create or replace function pg_temp.u(p text) returns uuid language sql as $$
  select (case p when 'owner' then 'e1111111-1111-1111-1111-111111111111' when 'member' then 'e2222222-2222-2222-2222-222222222222'
    when 'viewer' then 'e3333333-3333-3333-3333-333333333333' when 'admin' then 'e5555555-5555-5555-5555-555555555555'
    else 'e4444444-4444-4444-4444-444444444444' end)::uuid $$;
create or replace function pg_temp.act(p text) returns void language plpgsql as $$
begin
  if p in ('postgres', 'service_role') then
    perform set_config('role', p, true);
    perform set_config('request.jwt.claims', '', true);
  else
    perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(p), 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
  end if;
end; $$;
create or replace function pg_temp.g(p text) returns uuid language sql as $$ select nullif(current_setting('t.' || p, true), '')::uuid $$;
create or replace function pg_temp.s(p text, v uuid) returns void language sql as $$ select set_config('t.' || p, v::text, true) $$;
create or replace function pg_temp.task(p text, p_title text, p_assignee uuid, p_due date, p_project text default 'project') returns void language sql as $$
  select set_config('t.' || p, c.task_id::text, true)
  from public.create_task(pg_temp.g(p_project), p_title, '', 'todo', 'normal', p_assignee, p_due, gen_random_uuid()) c $$;
create or replace function pg_temp.say(p text, p_body text, p_parent uuid default null) returns void language sql as $$
  select pg_temp.s(p, public.send_message(pg_temp.g('channel'), p_parent, p_body, gen_random_uuid())) $$;
create or replace function pg_temp.inbox() returns text language sql as $$
  select coalesce(string_agg(kind, ',' order by created_at), '') from public.notifications where workspace_id = pg_temp.g('ws') $$;

select pg_temp.act('outsider');
select pg_temp.s('ws2', public.create_workspace('Чужое', 'pgtap-personal-2', 'UTC', gen_random_uuid()));
select pg_temp.s('project2', public.create_project(pg_temp.g('ws2'), 'WEB', 'Чужой проект', 'blue', '', null, gen_random_uuid()));
select pg_temp.task('foreign', 'Чужая контрольная фраза', null, null, 'project2');
select pg_temp.act('owner');
select pg_temp.s('ws', public.create_workspace('Личное', 'pgtap-personal', 'Asia/Vladivostok', gen_random_uuid()));
select pg_temp.act('postgres');
insert into public.workspace_members (workspace_id, user_id, role) values
  (pg_temp.g('ws'), pg_temp.u('member'), 'member'), (pg_temp.g('ws'), pg_temp.u('viewer'), 'viewer'),
  (pg_temp.g('ws'), pg_temp.u('admin'), 'admin');
select pg_temp.act('owner');
select pg_temp.s('project', public.create_project(pg_temp.g('ws'), 'WEB', 'Сайт', 'blue', '', null, gen_random_uuid()));
select pg_temp.s('channel', id) from public.channels where workspace_id = pg_temp.g('ws') and kind = 'general';

-- Назначение, ответ, упоминание (A22)
select pg_temp.task('t1', 'Кнопка оформления заказа', pg_temp.u('member'), '2031-03-11');
select pg_temp.task('t2', 'Назначил себе', pg_temp.u('owner'), null);
select is(pg_temp.inbox(), '', 'о своём действии уведомления нет');
select pg_temp.act('member');
select is(pg_temp.inbox(), 'assignment', 'исполнитель узнаёт о назначении');
select pg_temp.say('root', 'Кто проверит макет?');
select pg_temp.act('owner');
select pg_temp.say('reply', '<@' || pg_temp.u('member') || '> я проверю, <@' || pg_temp.u('viewer') || '> посмотри', pg_temp.g('root'));
select pg_temp.act('member');
select is(pg_temp.inbox(), 'assignment,mention', 'ответ с упоминанием — одно уведомление');
select pg_temp.say('back', 'Спасибо', pg_temp.g('reply'));
select pg_temp.act('owner');
select is(pg_temp.inbox(), 'reply', 'адресат ответа в ветке уведомлён');
select pg_temp.act('viewer');
select is(pg_temp.inbox(), 'mention', 'наблюдателя можно упомянуть');
select is((select count(*)::int from public.notifications), 1, 'чужие уведомления не видны');
select throws_ok($$ update public.notifications set read_at = now() $$, '42501', null, 'прямая запись запрещена');
select pg_temp.act('outsider');
select throws_ok($$ select public.mark_notifications(pg_temp.g('ws')) $$, null, 'NOT_FOUND', 'посторонний не отмечает');
select pg_temp.act('member');
select is(public.mark_notifications(pg_temp.g('ws'), array[(select id from public.notifications where kind = 'mention')]), 1, 'одно отмечено');
select is(public.mark_notifications(pg_temp.g('ws')), 1, 'отмечены остальные');
select is(public.mark_notifications(pg_temp.g('ws')), 0, 'повтор ничего не меняет');
select is(public.mark_notifications(pg_temp.g('ws'), (select array_agg(id) from public.notifications), false), 2, 'можно вернуть в непрочитанные');
select pg_temp.act('owner');
select public.edit_message(pg_temp.g('reply'), 1, 'передумал, <@' || pg_temp.u('member') || '>');
select public.hide_message(pg_temp.g('reply'));
select pg_temp.act('member');
select is((select count(*)::int from public.notifications where kind = 'mention'), 1, 'правка не создаёт второе уведомление');
select isnt((select read_at from public.notifications where kind = 'mention'), null, 'скрытое сообщение снимает счётчик');

-- Настройки применяются до записи
select public.set_notification_preference(pg_temp.g('ws'), 'reply', false);
select public.set_notification_preference(pg_temp.g('ws'), 'due', false);
select throws_ok($$ select public.set_notification_preference(pg_temp.g('ws'), 'unassigned', false) $$, null, 'INVALID_INPUT', 'служебное уведомление не отключается');
select pg_temp.act('owner');
select pg_temp.say('muted', 'Ещё ответ', pg_temp.g('root'));
select is((select count(*)::int from public.notification_preferences), 0, 'чужие настройки не видны');
select pg_temp.act('member');
select is((select count(*)::int from public.notifications where kind = 'reply'), 0, 'отключённый тип не создаётся');
select public.set_notification_preference(pg_temp.g('ws'), 'due', true);

-- Напоминания (A23): во Владивостоке 09:00 наступает в 23:00 UTC предыдущего дня
select pg_temp.act('owner');
select pg_temp.task('done', 'Готовая', pg_temp.u('member'), '2031-03-11');
select public.move_task(pg_temp.g('done'), 'done', null, 1);
select pg_temp.task('later', 'На завтра', pg_temp.u('member'), '2031-03-12');
select pg_temp.task('nobody', 'Без исполнителя', null, '2031-03-11');
select pg_temp.s('old', public.create_project(pg_temp.g('ws'), 'OLD', 'Архивный', 'blue', '', null, gen_random_uuid()));
select pg_temp.task('archived', 'В архиве', pg_temp.u('member'), '2031-03-11', 'old');
select public.set_project_archived(pg_temp.g('old'), true);
select pg_temp.act('postgres');
select is(private.send_due_reminders('2031-03-10 22:59:00+00'), 0, 'до 09:00 напоминаний нет');
select is(private.send_due_reminders('2031-03-11 08:30:00+00'), 1, 'пропуск догоняется в тот же день, только подходящая задача');
select is(private.send_due_reminders('2031-03-11 09:00:00+00'), 0, 'повторный запуск не создаёт дубль');
select is((select task_id from public.notifications where kind = 'due' and workspace_id = pg_temp.g('ws')), pg_temp.g('t1'), 'напоминание о нужной задаче');
select is(private.send_due_reminders('2031-03-11 14:30:00+00'), 0, 'на следующий день старый срок не догоняется');
select private.run_job('reminders', 'select 1/0');
select is((select last_error_code from private.job_runs where job = 'reminders'), '22012', 'сбой задания записан кодом');
update private.job_runs set last_success_at = now() - interval '16 minutes' where job = 'reminders';
select pg_temp.act('admin');
select is((select reminders_late from public.operator_status(pg_temp.g('ws'))), true, 'администратор видит задержку');
select pg_temp.act('member');
select throws_ok($$ select * from public.operator_status(pg_temp.g('ws')) $$, null, 'FORBIDDEN', 'участнику диагностика закрыта');
select throws_ok($$ select private.send_due_reminders() $$, '42501', null, 'задание нельзя запустить из API');

-- Поиск (A21, A04, A16)
select is((select title from public.search_workspace(pg_temp.g('ws'), 'web-1') limit 1), 'Кнопка оформления заказа', 'номер находит задачу первой');
select is((select title from public.search_workspace(pg_temp.g('ws'), 'кнопки') limit 1), 'Кнопка оформления заказа', 'другая форма слова');
select is((select title from public.search_workspace(pg_temp.g('ws'), 'оформ') limit 1), 'Кнопка оформления заказа', 'начало слова');
select is((select object_id from public.search_workspace(pg_temp.g('ws'), 'макет')), pg_temp.g('root'), 'фрагмент сообщения');
select matches((select snippet from public.search_workspace(pg_temp.g('ws'), 'макет')), chr(2) || 'макет' || chr(3), 'совпадение отмечено');
select is((select count(*)::int from public.search_workspace(pg_temp.g('ws'), 'контрольная фраза')), 0, 'чужое пространство не находится');
select is((select count(*)::int from public.search_workspace(pg_temp.g('ws'), 'к')), 0, 'одной буквы мало');
select is((select count(*)::int from public.search_workspace(pg_temp.g('ws'), 'и на')), 0, 'служебные слова не выдают всё');
select lives_ok($$ select * from public.search_workspace(pg_temp.g('ws'), $q$ '"):*&|!<@%_\ $q$) $$, 'знаки запроса безопасны');
select is((select count(*)::int from public.search_workspace(pg_temp.g('ws'), 'передумал')), 0, 'скрытое сообщение не находится');
select is((select count(*)::int from public.search_workspace(pg_temp.g('ws'), 'готовая', array['message'])), 0, 'фильтр по типу');
select is((select archived from public.search_workspace(pg_temp.g('ws'), 'в архиве', null, pg_temp.g('old')) limit 1), true, 'фильтр по проекту и признак архива');
select throws_ok($$ select * from public.search_workspace(pg_temp.g('ws2'), 'контрольная') $$, null, 'NOT_FOUND', 'поиск в чужом пространстве');
select throws_ok($$ select * from public.search_workspace(pg_temp.g('ws'), 'макет', p_cursor => '["x"]') $$, null, 'INVALID_INPUT', 'повреждённый курсор');
select throws_ok($$ select * from private.search_entries $$, '42501', null, 'индекс закрыт для API');
select pg_temp.s('doc', public.create_document(pg_temp.g('ws'), pg_temp.g('project'), null, 'Приёмка', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Проверить ещё раз клавиатуру"}]}]}', gen_random_uuid()));
select is((select object_id from public.search_workspace(pg_temp.g('ws'), 'еще клавиатура')), pg_temp.g('doc'), 'содержимое документа, «ё» и «е» равны');
select public.save_document(pg_temp.g('doc'), 1, 'Приёмка', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Новый текст"}]}]}', false);
select is((select count(*)::int from public.search_workspace(pg_temp.g('ws'), 'клавиатура')), 0, 'индекс обновлён вместе с текстом');
select pg_temp.say('p' || n, 'страница поиска ' || n) from generate_series(1, 7) n;
select results_eq($$
  with recursive pages as (
    select 1 as page, array_agg(object_id) as ids, (array_agg(cursor order by ord desc))[1] as cur
    from public.search_workspace(pg_temp.g('ws'), 'страница', p_limit => 3) with ordinality r(object_id, kind, title, snippet, project_key, number, status, author_id, channel_id, channel_name, parent_id, updated_at, archived, cursor, peer_id, ord)
    union all
    select p.page + 1, n.ids, n.cur from pages p, lateral (
      select array_agg(object_id) as ids, (array_agg(cursor order by ord desc))[1] as cur
      from public.search_workspace(pg_temp.g('ws'), 'страница', p_cursor => p.cur, p_limit => 3) with ordinality r(object_id, kind, title, snippet, project_key, number, status, author_id, channel_id, channel_name, parent_id, updated_at, archived, cursor, peer_id, ord)
    ) n where p.page < 5 and n.ids is not null)
  select count(*)::int, count(distinct id)::int from pages, unnest(ids) id $$,
  $$ values (7, 7) $$, 'страницы не повторяют и не теряют строки');

-- Посещения документов
select public.visit_document(pg_temp.g('doc'));
select is((select count(*)::int from public.document_visits), 1, 'посещение записано');
select pg_temp.act('outsider');
select throws_ok($$ select public.visit_document(pg_temp.g('doc')) $$, null, 'NOT_FOUND', 'чужой документ не отмечается');

-- Избранное и пример
select throws_ok($$ select public.set_project_favorite(pg_temp.g('project'), true) $$, null, 'NOT_FOUND', 'чужой проект не попадает в избранное');
select throws_ok($$ select public.create_sample_project(pg_temp.g('ws'), gen_random_uuid()) $$, null, 'NOT_FOUND', 'пример в чужом пространстве не создаётся');
select pg_temp.s('ws3', public.create_workspace('Первый запуск', 'pgtap-personal-3', 'UTC', gen_random_uuid()));
select pg_temp.s('sample', public.create_sample_project(pg_temp.g('ws3'), 'eeeeeeee-0000-0000-0000-000000000001'));
select is(public.create_sample_project(pg_temp.g('ws3'), 'eeeeeeee-0000-0000-0000-000000000001'), pg_temp.g('sample'), 'повтор возвращает тот же пример');
select is((select count(*)::int from public.tasks where project_id = pg_temp.g('sample')), 5, 'в примере пять задач без дублей');
select is((select count(*)::int from public.task_documents where workspace_id = pg_temp.g('ws3')), 1, 'документ примера связан с задачей');
select pg_temp.act('viewer');
select throws_ok($$ select public.create_sample_project(pg_temp.g('ws'), gen_random_uuid()) $$, null, 'FORBIDDEN', 'наблюдатель не создаёт пример');
select public.set_project_favorite(pg_temp.g('project'), true);
select public.set_project_favorite(pg_temp.g('project'), true);
select is((select count(*)::int from public.project_favorites), 1, 'избранное не дублируется');
select pg_temp.act('owner');
select is((select count(*)::int from public.project_favorites), 0, 'чужое избранное не видно');

-- Аватары
select pg_temp.act('service_role');
select public.set_avatar(pg_temp.u('member'), 'e2/one');
select public.set_avatar(pg_temp.u('member'), 'e2/two');
select is((select bucket from public.take_storage_garbage(1000) where storage_path = 'e2/one'), 'avatars', 'прежний файл встал в уборку');
select pg_temp.act('owner');
select is(private.can_see_avatar('e2/two'), true, 'коллега видит аватар');
select throws_ok($$ select public.set_avatar(pg_temp.u('member'), 'x') $$, '42501', null, 'аватар меняет только обработчик');
select pg_temp.act('outsider');
select is(private.can_see_avatar('e2/two'), false, 'посторонний не видит аватар');

-- Уход участника: тема меняется, управляющие уведомлены
select pg_temp.act('postgres');
select set_config('t.topic', 'presence:' || id || ':' || presence_topic, true) from public.workspaces where id = pg_temp.g('ws');
select pg_temp.act('member');
select is(private.can_use_topic(current_setting('t.topic')), true, 'участник входит в тему');
select pg_temp.act('outsider');
select is(private.can_use_topic(current_setting('t.topic')), false, 'посторонний не входит в тему');
select pg_temp.act('admin');
select public.remove_member(pg_temp.g('ws'), pg_temp.u('member'));
select is((select amount from public.notifications where kind = 'unassigned'), 2, 'администратор видит число задач без исполнителя');
select is(private.can_use_topic(current_setting('t.topic')), false, 'прежняя тема закрыта');
select pg_temp.act('member');
select is((select count(*)::int from public.notifications where workspace_id = pg_temp.g('ws')), 0, 'уведомления ушедшего недоступны');
select throws_ok($$ select * from public.search_workspace(pg_temp.g('ws'), 'кнопка') $$, null, 'NOT_FOUND', 'поиск после исключения закрыт');

-- Участник стал наблюдателем: незавершённые задачи сняты
select pg_temp.act('owner');
select pg_temp.task('demoted', 'Проверить', pg_temp.u('admin'), null);
select public.change_member_role(pg_temp.g('ws'), pg_temp.u('admin'), 'viewer');
select is((select assignee_id from public.tasks where id = pg_temp.g('demoted')), null, 'наблюдатель снят с задачи');
select is((select count(*)::int from public.notifications where kind = 'unassigned'), 2, 'владелец уведомлён');

select * from finish();
rollback;
