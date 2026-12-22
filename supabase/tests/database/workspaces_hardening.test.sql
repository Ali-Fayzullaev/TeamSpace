-- pgTAP: посторонний и исключённый пользователь, архив, часовые пояса, повторное открытие приглашения.
-- Посторонний везде передаёт НАСТОЯЩИЙ id чужого пространства: иначе проверка ничего не доказывает.
begin;
select plan(26);

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
values
  ('a1111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'h-owner@example.test', '{"display_name":"Владелец"}'),
  ('a2222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'h-member@example.test', '{"display_name":"Участник"}'),
  ('a4444444-4444-4444-4444-444444444444', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'h-outsider@example.test', '{"display_name":"Чужой"}');

create or replace function pg_temp.as_user(p_uid uuid)
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end;
$$;

create or replace function pg_temp.ws() returns uuid language sql as
$$ select current_setting('t.ws')::uuid $$;

-- Владелец, пространство, участник по приглашению.
select pg_temp.as_user('a1111111-1111-1111-1111-111111111111');
select set_config('t.ws', public.create_workspace('Закрытая студия', 'closed-studio', 'Europe/Moscow', gen_random_uuid())::text, true);
select set_config('t.token', i.token, true), set_config('t.invite', i.invite_id::text, true)
from public.create_invite(pg_temp.ws(), 'member', 7) i;

select pg_temp.as_user('a2222222-2222-2222-2222-222222222222');
select is((select member_slug from public.preview_invite(current_setting('t.token'))), null,
  'до вступления адрес пространства не раскрывается');
select lives_ok($$ select public.accept_invite(current_setting('t.token')) $$, 'участник вступает');
select is((select member_slug from public.preview_invite(current_setting('t.token'))), 'closed-studio',
  'действующий участник получает адрес для перехода');
select throws_ok($$ select public.create_invite(pg_temp.ws(), 'member', 7) $$, null, 'FORBIDDEN', 'участник не приглашает');
select throws_ok($$ select * from public.list_invites(pg_temp.ws()) $$, null, 'FORBIDDEN', 'участник не видит приглашения');

-- Посторонний с настоящим id.
select pg_temp.as_user('a4444444-4444-4444-4444-444444444444');
select throws_ok($$ select public.create_invite(pg_temp.ws(), 'member', 7) $$, null, 'NOT_FOUND', 'посторонний не выпускает приглашение');
select throws_ok($$ select * from public.list_invites(pg_temp.ws()) $$, null, 'NOT_FOUND', 'посторонний не видит приглашения');
select throws_ok($$ select public.revoke_invite(current_setting('t.invite')::uuid) $$, null, 'NOT_FOUND', 'посторонний не отзывает приглашение');
select throws_ok($$ select public.update_workspace(pg_temp.ws(), 'x', 'Europe/Moscow') $$, null, 'NOT_FOUND', 'посторонний не переименовывает');
select throws_ok($$ select public.set_workspace_archived(pg_temp.ws(), true) $$, null, 'NOT_FOUND', 'посторонний не архивирует');
select throws_ok($$ select public.change_member_role(pg_temp.ws(), 'a2222222-2222-2222-2222-222222222222', 'viewer') $$, null, 'NOT_FOUND', 'посторонний не меняет роли');
select throws_ok($$ select public.remove_member(pg_temp.ws(), 'a2222222-2222-2222-2222-222222222222') $$, null, 'NOT_FOUND', 'посторонний не исключает');
select throws_ok($$ select public.transfer_ownership(pg_temp.ws(), 'a4444444-4444-4444-4444-444444444444') $$, null, 'NOT_FOUND', 'посторонний не забирает владение');
select throws_ok($$ select * from public.list_members(pg_temp.ws()) $$, null, 'NOT_FOUND', 'посторонний не видит состав');

-- Исключённый знает id, но вернуться сам не может.
select pg_temp.as_user('a1111111-1111-1111-1111-111111111111');
select lives_ok($$ select public.remove_member(pg_temp.ws(), 'a2222222-2222-2222-2222-222222222222') $$, 'владелец исключает участника');
select pg_temp.as_user('a2222222-2222-2222-2222-222222222222');
select throws_ok($$ select public.create_invite(pg_temp.ws(), 'member', 7) $$, null, 'NOT_FOUND', 'исключённый не приглашает сам себя');
select throws_ok($$ select public.accept_invite(current_setting('t.token')) $$, null, 'INVITE_INVALID', 'исключённый не входит по старой ссылке');

-- Часовые пояса.
select pg_temp.as_user('a1111111-1111-1111-1111-111111111111');
select throws_ok($$ select public.update_workspace(pg_temp.ws(), 'Студия', 'Mars/Olympus') $$, null, 'INVALID_INPUT', 'неизвестная зона пространства отклонена');
select throws_ok($$ update public.profiles set timezone = 'Mars/Olympus' where user_id = 'a1111111-1111-1111-1111-111111111111' $$, null, 'INVALID_INPUT', 'неизвестная зона профиля отклонена');
select lives_ok($$ update public.profiles set timezone = 'Asia/Tashkent' where user_id = 'a1111111-1111-1111-1111-111111111111' $$, 'зона IANA принимается');

-- Архив: изменения закрыты, отзыв доступа и восстановление работают.
select set_config('t.invite2', i.invite_id::text, true), set_config('t.token2', i.token, true)
from public.create_invite(pg_temp.ws(), 'viewer', 7) i;
select public.set_workspace_archived(pg_temp.ws(), true);
select throws_ok($$ select public.update_workspace(pg_temp.ws(), 'Новое имя', 'Europe/Moscow') $$, null, 'FORBIDDEN', 'архив нельзя переименовать');
select throws_ok($$ select public.create_invite(pg_temp.ws(), 'member', 7) $$, null, 'FORBIDDEN', 'в архив нельзя приглашать');
select pg_temp.as_user('a4444444-4444-4444-4444-444444444444');
select throws_ok($$ select public.accept_invite(current_setting('t.token2')) $$, null, 'FORBIDDEN', 'в архив нельзя вступить');
select pg_temp.as_user('a1111111-1111-1111-1111-111111111111');
select lives_ok($$ select public.revoke_invite(current_setting('t.invite2')::uuid) $$, 'ссылку архива можно отозвать');
select lives_ok($$ select public.set_workspace_archived(pg_temp.ws(), false) $$, 'владелец восстанавливает');
select lives_ok($$ select public.update_workspace(pg_temp.ws(), 'Новое имя', 'Europe/Moscow') $$, 'после восстановления изменения доступны');

select * from finish();
rollback;
