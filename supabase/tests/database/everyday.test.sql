-- pgTAP: закреплённые чаты и сообщения, ответ с цитатой, «прочитано» в личной переписке.
begin;
select plan(33);

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
select id::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', mail, jsonb_build_object('display_name', name)
from (values
  ('e1111111-1111-1111-1111-111111111111', 'e-owner@example.test', 'Владелец'),
  ('e2222222-2222-2222-2222-222222222222', 'e-anna@example.test', 'Анна'),
  ('e3333333-3333-3333-3333-333333333333', 'e-boris@example.test', 'Борис'),
  ('e4444444-4444-4444-4444-444444444444', 'e-viewer@example.test', 'Наблюдатель'),
  ('e5555555-5555-5555-5555-555555555555', 'e-out@example.test', 'Чужой')) v(id, mail, name);

create or replace function pg_temp.act(p text) returns void language plpgsql as $$
begin
  if p = 'postgres' or p = 'service_role' then
    perform set_config('role', p, true);
    perform set_config('request.jwt.claims', '', true);
  else
    perform set_config('request.jwt.claims', json_build_object('sub', case p
      when 'owner' then 'e1111111-1111-1111-1111-111111111111' when 'anna' then 'e2222222-2222-2222-2222-222222222222'
      when 'boris' then 'e3333333-3333-3333-3333-333333333333' when 'viewer' then 'e4444444-4444-4444-4444-444444444444'
      else 'e5555555-5555-5555-5555-555555555555' end,
      'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
  end if;
end; $$;
create or replace function pg_temp.g(p text) returns uuid language sql as $$ select nullif(current_setting('t.' || p, true), '')::uuid $$;
create or replace function pg_temp.s(p text, v uuid) returns void language sql as $$ select set_config('t.' || p, v::text, true) $$;
create function pg_temp.say(k text, ch text, p text, q text) returns void language sql as $$
  select pg_temp.s(k, public.send_message(pg_temp.g(ch), pg_temp.g(p), k, gen_random_uuid(), '{}', pg_temp.g(q))) $$;

select pg_temp.act('owner');
select pg_temp.s('ws', public.create_workspace('Каждый день', 'pgtap-everyday', 'Europe/Moscow', gen_random_uuid()));
select pg_temp.act('postgres');
insert into public.workspace_members (workspace_id, user_id, role) values
  (pg_temp.g('ws'), 'e2222222-2222-2222-2222-222222222222', 'member'),
  (pg_temp.g('ws'), 'e3333333-3333-3333-3333-333333333333', 'member'),
  (pg_temp.g('ws'), 'e4444444-4444-4444-4444-444444444444', 'viewer');
select pg_temp.act('owner');
select pg_temp.s('general', (select id from public.channels where workspace_id = pg_temp.g('ws') and kind = 'general'));
select pg_temp.act('anna');
select pg_temp.s('dm', public.open_direct(pg_temp.g('ws'), 'e3333333-3333-3333-3333-333333333333'));

-- Закреплённые чаты
select lives_ok($$ select public.set_channel_pin(pg_temp.g('dm'), true) $$, 'свой чат закрепляется');
select lives_ok($$ select public.set_channel_pin(pg_temp.g('dm'), true) $$, 'повтор ничего не ломает');
select is((select count(*)::int from public.list_channels(pg_temp.g('ws')) where pinned_at is not null), 1, 'в списке закреплён один чат');
select pg_temp.act('boris');
select is((select count(*)::int from public.list_channels(pg_temp.g('ws')) where pinned_at is not null), 0, 'собеседник чужого закрепления не видит');
select is((select count(*)::int from public.channel_pins), 0, 'и прямым запросом тоже');
select pg_temp.act('viewer');
select lives_ok($$ select public.set_channel_pin(pg_temp.g('general'), true) $$, 'наблюдатель закрепляет у себя');
select throws_ok($$ select public.set_channel_pin(pg_temp.g('dm'), true) $$, null, 'NOT_FOUND', 'чужая переписка не закрепляется');
select throws_ok($$ insert into public.channel_pins (workspace_id, user_id, channel_id) values (pg_temp.g('ws'), 'e4444444-4444-4444-4444-444444444444', pg_temp.g('dm')) $$, '42501', null, 'запись в обход функции закрыта');
select pg_temp.act('outsider');
select throws_ok($$ select public.set_channel_pin(pg_temp.g('general'), true) $$, null, 'NOT_FOUND', 'посторонний не закрепляет');
select pg_temp.act('anna');
select public.set_channel_pin(pg_temp.g('dm'), false);
select is((select count(*)::int from public.channel_pins), 0, 'чат открепляется');

-- Цитаты
select pg_temp.say('a1', 'general', null, null);
select pg_temp.say('d1', 'dm', null, null);
select pg_temp.act('boris');
select lives_ok($$ select pg_temp.say('b1', 'general', null, 'a1') $$, 'ответ с цитатой в ленте');
select is((select quote_id from public.messages where id = pg_temp.g('b1')), pg_temp.g('a1'), 'цитата сохранена');
select is((select parent_id from public.messages where id = pg_temp.g('b1')), null, 'ответ остаётся в ленте, а не в ветке');
select throws_ok($$ select pg_temp.say('x', 'general', null, 'd1') $$, null, 'NOT_FOUND', 'цитата из другого чата отклонена');
select lives_ok($$ select pg_temp.say('t1', 'general', 'a1', 'a1') $$, 'в ветке цитируется её начало');
select lives_ok($$ select pg_temp.say('t2', 'general', 'a1', 't1') $$, 'и ответ этой ветки');
select throws_ok($$ select pg_temp.say('x', 'general', null, 't1') $$, null, 'NOT_FOUND', 'ответ из ветки не цитируется в ленте');
select throws_ok($$ select pg_temp.say('x', 'general', 'b1', 'a1') $$, null, 'NOT_FOUND', 'и в чужой ветке');
select is(public.send_message(pg_temp.g('general'), null, 'раз', 'e0000000-0000-0000-0000-000000000001', '{}', pg_temp.g('a1')),
  public.send_message(pg_temp.g('general'), null, 'раз', 'e0000000-0000-0000-0000-000000000001', '{}', pg_temp.g('a1')), 'повтор с цитатой не создаёт копию');
select throws_ok($$ select public.send_message(pg_temp.g('general'), null, 'раз', 'e0000000-0000-0000-0000-000000000001') $$, null, 'CONFLICT', 'тот же ключ без цитаты — другая команда');
select pg_temp.act('anna');
select is((select count(*)::int from public.notifications where kind = 'reply' and message_id = pg_temp.g('b1')), 1, 'автор цитаты узнаёт об ответе');

-- Закреплённые сообщения
select lives_ok($$ select public.set_message_pin(pg_temp.g('b1'), true) $$, 'участник закрепляет сообщение');
select pg_temp.act('viewer');
select is((select pinned_by from public.messages where id = pg_temp.g('b1')), 'e2222222-2222-2222-2222-222222222222'::uuid, 'закреплённое видят все');
select throws_ok($$ select public.set_message_pin(pg_temp.g('b1'), false) $$, null, 'FORBIDDEN', 'наблюдатель не открепляет');
select throws_ok($$ select public.set_message_pin(pg_temp.g('d1'), true) $$, null, 'NOT_FOUND', 'чужая переписка закрыта');
select pg_temp.act('boris');
select throws_ok($$ select public.set_message_pin(pg_temp.g('t1'), true) $$, null, 'INVALID_INPUT', 'ответ в ветке не закрепляется');
select public.hide_message(pg_temp.g('b1'));
select is((select pinned_at from public.messages where id = pg_temp.g('b1')), null, 'удалённое сообщение открепляется');

-- Прочитано
select pg_temp.act('anna');
select is((select peer_read_id from public.list_channels(pg_temp.g('ws')) where id = pg_temp.g('dm')), null, 'пока не прочитано, границы нет');
select pg_temp.act('boris');
select public.mark_channel_read(pg_temp.g('dm'), pg_temp.g('d1'));
select public.mark_channel_read(pg_temp.g('general'), pg_temp.g('a1'));
select pg_temp.act('anna');
select is((select peer_read_id from public.list_channels(pg_temp.g('ws')) where id = pg_temp.g('dm')), pg_temp.g('d1'), 'автор видит, что собеседник прочитал');
select is((select last_message_id from public.list_channels(pg_temp.g('ws')) where id = pg_temp.g('dm')), pg_temp.g('d1'), 'и к какому сообщению относится отметка');
select is((select count(*)::int from public.channel_reads where user_id = 'e3333333-3333-3333-3333-333333333333'), 1, 'в каналах чужое прочтение скрыто');
select pg_temp.act('owner');
select is((select count(*)::int from public.channel_reads), 0, 'владелец не видит, кто что прочитал');
select is((select count(*)::int from public.list_channels(pg_temp.g('ws')) where peer_read_at is not null), 0, 'и в списке чатов тоже');

select * from finish();
rollback;
