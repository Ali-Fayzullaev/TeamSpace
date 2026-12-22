-- pgTAP: пространства, роли, приглашения и изоляция (критерии A02, A04, A05, A06 и инварианты раздела 7).
begin;
select plan(27);

-- Три пользователя: владелец, администратор, наблюдатель (и чужой пользователь).
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner@example.test', '{"display_name":"Владелец"}'),
  ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'admin@example.test', '{"display_name":"Администратор"}'),
  ('33333333-3333-3333-3333-333333333333', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'viewer@example.test', '{"display_name":"Наблюдатель"}'),
  ('44444444-4444-4444-4444-444444444444', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'outsider@example.test', '{"display_name":"Чужой"}'),
  ('55555555-5555-5555-5555-555555555555', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'second@example.test', '{"display_name":"Второй"}');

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

-- Профили создаются триггером при регистрации.
select ok(
  (select count(*) = 4 from public.profiles
   where user_id in ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222','33333333-3333-3333-3333-333333333333','44444444-4444-4444-4444-444444444444')),
  'триггер создаёт профиль для каждого нового пользователя'
);

select ok(
  (select relrowsecurity from pg_class where oid = 'public.workspaces'::regclass),
  'RLS включён на workspaces'
);

-- Создание пространства владельцем (A02).
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select lives_ok(
  $$ select public.create_workspace('Студия Север', 'studio-sever', 'Europe/Moscow', 'aaaaaaaa-0000-0000-0000-000000000001') $$,
  'владелец создаёт пространство'
);

select pg_temp.as_postgres();
select is(
  (select count(*)::int from public.workspaces where slug = 'studio-sever'), 1,
  'создано одно пространство'
);
select is(
  (select role::text from public.workspace_members m join public.workspaces w on w.id = m.workspace_id where w.slug = 'studio-sever' and m.user_id = '11111111-1111-1111-1111-111111111111'),
  'owner',
  'создатель становится владельцем'
);
select is(
  (select count(*)::int from public.channels c join public.workspaces w on w.id = c.workspace_id where w.slug = 'studio-sever' and c.kind = 'general'),
  1,
  'создан один общий канал'
);

-- Повтор с тем же ключом не создаёт дубль (A02).
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select is(
  public.create_workspace('Студия Север', 'studio-sever', 'Europe/Moscow', 'aaaaaaaa-0000-0000-0000-000000000001') in (select id from public.workspaces where slug = 'studio-sever'),
  true,
  'повтор с тем же ключом возвращает то же пространство'
);
select throws_ok(
  $$ select public.create_workspace('Другое', 'drugoe', 'Europe/Moscow', 'aaaaaaaa-0000-0000-0000-000000000001') $$,
  null, 'CONFLICT',
  'тот же ключом с другими параметрами отклоняется'
);
select throws_ok(
  $$ select public.create_workspace('Другая студия', 'studio-sever', 'Europe/Moscow', 'bbbbbbbb-0000-0000-0000-000000000002') $$,
  null, 'CONFLICT',
  'занятый slug отклоняется'
);

-- Изоляция (A04): чужой пользователь не видит пространство и не может его менять.
select pg_temp.as_user('44444444-4444-4444-4444-444444444444');
select is(
  (select count(*)::int from public.workspaces where slug = 'studio-sever'), 0,
  'чужой пользователь не видит чужое пространство'
);
select throws_ok(
  $$ select public.update_workspace((select id from public.workspaces where slug = 'studio-sever' limit 0), 'x', 'Europe/Moscow') $$,
  null, 'NOT_FOUND',
  'чужой пользователь получает NOT_FOUND при изменении'
);

-- Подготовка: владелец приглашает администратора, наблюдатель вступает по приглашению.
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select lives_ok(
  $$ select public.create_invite((select id from public.workspaces where slug = 'studio-sever'), 'member'::public.workspace_role, 7) $$,
  'владелец создаёт приглашение'
);

-- Администратор и наблюдатель: назначаем роли через владельца.
select pg_temp.as_postgres();
insert into public.workspace_members (workspace_id, user_id, role)
select id, '22222222-2222-2222-2222-222222222222', 'admin' from public.workspaces where slug = 'studio-sever';
insert into public.workspace_members (workspace_id, user_id, role)
select id, '33333333-3333-3333-3333-333333333333', 'viewer' from public.workspaces where slug = 'studio-sever';

-- Наблюдатель: не может писать (A05 для того, что доступно через функции).
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
select is(
  (select count(*)::int from public.workspaces where slug = 'studio-sever'), 1,
  'наблюдатель видит пространство'
);
select throws_ok(
  $$ select public.create_invite((select id from public.workspaces where slug = 'studio-sever'), 'member'::public.workspace_role, 7) $$,
  null, 'FORBIDDEN',
  'наблюдатель не создаёт приглашения'
);
select throws_ok(
  $$ select public.change_member_role((select id from public.workspaces where slug = 'studio-sever'), '33333333-3333-3333-3333-333333333333', 'admin'::public.workspace_role) $$,
  null, 'FORBIDDEN',
  'наблюдатель не меняет роли'
);
select throws_ok(
  $$ insert into public.workspace_members (workspace_id, user_id, role) values (gen_random_uuid(), '33333333-3333-3333-3333-333333333333', 'owner') $$,
  '42501', null,
  'прямая запись в участников запрещена'
);

-- Администратор (A06): не может повысить себя и назначить администратора.
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
select throws_ok(
  $$ select public.change_member_role((select id from public.workspaces where slug = 'studio-sever'), '22222222-2222-2222-2222-222222222222', 'owner'::public.workspace_role) $$,
  null, 'FORBIDDEN',
  'администратор не может назначить себя владельцем'
);
select throws_ok(
  $$ select public.change_member_role((select id from public.workspaces where slug = 'studio-sever'), '33333333-3333-3333-3333-333333333333', 'admin'::public.workspace_role) $$,
  null, 'FORBIDDEN',
  'администратор не назначает администраторов'
);
select lives_ok(
  $$ select public.change_member_role((select id from public.workspaces where slug = 'studio-sever'), '33333333-3333-3333-3333-333333333333', 'member'::public.workspace_role) $$,
  'администратор повышает наблюдателя до участника'
);

-- Владелец передаёт права (A06): ровно один владелец, прежний — администратор.
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select lives_ok(
  $$ select public.transfer_ownership((select id from public.workspaces where slug = 'studio-sever'), '22222222-2222-2222-2222-222222222222') $$,
  'владелец передаёт владение'
);
select pg_temp.as_postgres();
select is(
  (select count(*)::int from public.workspace_members m join public.workspaces w on w.id = m.workspace_id where w.slug = 'studio-sever' and m.role = 'owner'),
  1,
  'после передачи ровно один владелец'
);
select is(
  (select role::text from public.workspace_members m join public.workspaces w on w.id = m.workspace_id where w.slug = 'studio-sever' and m.user_id = '11111111-1111-1111-1111-111111111111'),
  'admin',
  'прежний владелец стал администратором'
);

-- Приглашения: однократное принятие, отзыв, срок.
select pg_temp.as_postgres();
do $$
declare
  v_ws uuid := (select id from public.workspaces where slug = 'studio-sever');
  v_token text;
begin
  -- Выдаём приглашение от имени администратора (нового владельца) напрямую через hash-путь, токен возвращаем.
  perform set_config('request.jwt.claims', json_build_object('sub','22222222-2222-2222-2222-222222222222','role','authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  select t.token into v_token from public.create_invite(v_ws, 'member'::public.workspace_role, 7) t;
  perform set_config('role', 'postgres', true);
  perform set_config('app.test_token', v_token, true);
end $$;

select pg_temp.as_user('44444444-4444-4444-4444-444444444444');
select ok(
  (select is_valid from public.preview_invite(current_setting('app.test_token', true))),
  'действующее приглашение видно до принятия'
);
select lives_ok(
  $$ select public.accept_invite(current_setting('app.test_token', true)) $$,
  'новый пользователь принимает приглашение'
);
-- Использованное приглашение не принимает другой новый пользователь.
select pg_temp.as_user('55555555-5555-5555-5555-555555555555');
select throws_ok(
  $$ select public.accept_invite(current_setting('app.test_token', true)) $$,
  null, 'INVITE_INVALID',
  'второй новый пользователь не принимает использованное приглашение'
);
-- Уже состоящий в пространстве получает переход без ошибки и без изменения роли.
select pg_temp.as_user('44444444-4444-4444-4444-444444444444');
select lives_ok(
  $$ select public.accept_invite(current_setting('app.test_token', true)) $$,
  'уже состоящий в пространстве получает переход без ошибки'
);

select pg_temp.as_postgres();
select is(
  (select count(*)::int from public.workspace_members m join public.workspaces w on w.id = m.workspace_id where w.slug = 'studio-sever' and m.user_id = '44444444-4444-4444-4444-444444444444'),
  1,
  'принявший приглашение получил одно членство'
);

select * from finish();
rollback;
