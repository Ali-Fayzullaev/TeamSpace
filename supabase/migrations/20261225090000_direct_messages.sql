-- Личные сообщения: закрытый канал двух участников пространства.
-- Переписку видят только они. Владелец и администратор не читают и не скрывают чужое,
-- поэтому каждая проверка «участник пространства» для сообщений становится проверкой канала.

alter table public.channels
  drop constraint channels_kind_check,
  add constraint channels_kind_check check (kind in ('general', 'project', 'custom', 'direct')),
  add column direct_low uuid references auth.users (id) on delete cascade,
  add column direct_high uuid references auth.users (id) on delete cascade,
  -- Порядок в паре фиксирован: у двух людей не может быть двух переписок.
  add constraint channels_direct_pair_check check (
    case when kind = 'direct'
      then direct_low is not null and direct_high is not null and direct_low < direct_high
      else direct_low is null and direct_high is null
    end);
create unique index channels_one_direct_per_pair
  on public.channels (workspace_id, direct_low, direct_high) where kind = 'direct';
create index channels_direct_high_idx on public.channels (direct_high) where kind = 'direct';

-- ---------------------------------------------------------------------------
-- Кто видит канал
-- ---------------------------------------------------------------------------

create or replace function private.can_see_channel(p_channel uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.channels c
    join public.workspace_members m on m.workspace_id = c.workspace_id and m.user_id = p_user
    where c.id = p_channel and (c.kind <> 'direct' or p_user in (c.direct_low, c.direct_high)));
$$;

create or replace function private.can_read_channel(p_channel uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.can_see_channel(p_channel, (select auth.uid()));
$$;

-- Каналы, открытые текущему человеку. Политика считает этот набор один раз на запрос,
-- а не для каждой строки: на ленте в 5000 сообщений это в несколько раз быстрее.
create or replace function private.readable_channels()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select c.id
  from public.workspace_members m
  join public.channels c on c.workspace_id = m.workspace_id
  where m.user_id = (select auth.uid())
    and (c.kind <> 'direct' or m.user_id in (c.direct_low, c.direct_high));
$$;

revoke all on function private.can_see_channel(uuid, uuid), private.can_read_channel(uuid),
  private.readable_channels() from public, anon, authenticated;
grant execute on function private.readable_channels() to authenticated;

alter policy channels_select_member on public.channels
  using (private.is_member(workspace_id)
    and (kind <> 'direct' or (select auth.uid()) in (direct_low, direct_high)));
alter policy messages_select on public.messages
  using (channel_id in (select private.readable_channels()));
-- Всё, что привязано к сообщению, видно ровно тогда, когда видно оно само.
alter policy message_mentions_select on public.message_mentions
  using (exists (select 1 from public.messages m where m.id = message_mentions.message_id));
alter policy reactions_select on public.reactions
  using (exists (select 1 from public.messages m where m.id = reactions.message_id));
alter policy message_tasks_select on public.message_tasks
  using (exists (select 1 from public.messages m where m.id = message_tasks.message_id));
alter policy attachments_select on public.attachments
  using (state = 'active' and case when message_id is null
    then private.is_member(workspace_id)
    else exists (select 1 from public.messages m where m.id = attachments.message_id) end);

-- «Печатает…» в личной переписке идёт отдельной темой: общая тема пространства
-- показала бы всем, кто с кем переписывается.
create or replace function private.can_use_topic(p_topic text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.workspaces w
    where p_topic = 'presence:' || w.id || ':' || w.presence_topic and private.is_member(w.id))
    or exists (
      select 1 from public.channels c
      where p_topic = 'direct:' || c.id and c.kind = 'direct' and private.can_read_channel(c.id));
$$;

-- ---------------------------------------------------------------------------
-- Запись
-- ---------------------------------------------------------------------------

-- Постороннему личная переписка неотличима от несуществующей.
-- Когда собеседник ушёл из пространства, история остаётся, но писать уже некому.
create or replace function private.channel_for_write(p_channel uuid)
returns public.channels
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_channel public.channels;
  v_role public.workspace_role;
begin
  if (select auth.uid()) is null then
    raise exception 'SESSION_EXPIRED';
  end if;
  select * into v_channel from public.channels where id = p_channel;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  v_role := private.member_role(v_channel.workspace_id);
  if v_role is null or not private.can_read_channel(p_channel) then
    raise exception 'NOT_FOUND';
  end if;
  if v_role = 'viewer' then
    raise exception 'FORBIDDEN';
  end if;
  -- Архивация ждёт завершения записи, запись после архивации получает отказ.
  select * into v_channel from public.channels where id = p_channel for share;
  if v_channel.archived_at is not null or private.workspace_is_archived(v_channel.workspace_id) then
    raise exception 'FORBIDDEN' using detail = 'archived';
  end if;
  if v_channel.kind = 'direct' and (
    select count(*) from public.workspace_members m
    where m.workspace_id = v_channel.workspace_id
      and m.user_id in (v_channel.direct_low, v_channel.direct_high)) < 2 then
    raise exception 'FORBIDDEN' using detail = 'peer_left';
  end if;
  return v_channel;
end;
$$;

-- Упомянуть можно только того, кто видит канал.
create or replace function private.sync_mentions(p_workspace uuid, p_message uuid, p_body text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.message_mentions where message_id = p_message;
  insert into public.message_mentions (workspace_id, message_id, user_id)
  select distinct p_workspace, p_message, m.user_id
  from regexp_matches(p_body, '<@([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})>', 'g') t(hit)
  join public.workspace_members m on m.workspace_id = p_workspace and m.user_id = (t.hit[1])::uuid
  where private.can_see_channel(
    (select x.channel_id from public.messages x where x.id = p_message), m.user_id);
end;
$$;

-- Повторный вызов и встречный вызов собеседника открывают одну и ту же переписку.
create or replace function public.open_direct(p_workspace uuid, p_user uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_id uuid;
begin
  if private.member_role(p_workspace) is null then
    raise exception 'NOT_FOUND';
  end if;
  if p_user is null or p_user = v_actor then
    raise exception 'INVALID_INPUT' using detail = 'peer';
  end if;
  select c.id into v_id from public.channels c
  where c.workspace_id = p_workspace and c.kind = 'direct'
    and c.direct_low = least(v_actor, p_user) and c.direct_high = greatest(v_actor, p_user);
  if found then
    return v_id;
  end if;

  perform private.require_workspace_role(p_workspace, '{owner,admin,member}', false);
  if not exists (
    select 1 from public.workspace_members m
    where m.workspace_id = p_workspace and m.user_id = p_user
  ) then
    raise exception 'NOT_FOUND' using detail = 'peer';
  end if;
  insert into public.channels (workspace_id, name, kind, direct_low, direct_high, created_by)
  values (p_workspace, 'Личная переписка', 'direct',
    least(v_actor, p_user), greatest(v_actor, p_user), v_actor)
  on conflict (workspace_id, direct_low, direct_high) where kind = 'direct' do nothing;
  -- Строку мог создать встречный вызов: она видна после ожидания блокировки.
  select c.id into strict v_id from public.channels c
  where c.workspace_id = p_workspace and c.kind = 'direct'
    and c.direct_low = least(v_actor, p_user) and c.direct_high = greatest(v_actor, p_user);
  return v_id;
end;
$$;
revoke all on function public.open_direct(uuid, uuid) from public, anon, authenticated;
grant execute on function public.open_direct(uuid, uuid) to authenticated;

create or replace function public.set_channel_archived(p_channel uuid, p_archived boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_channel public.channels;
begin
  select * into v_channel from public.channels where id = p_channel;
  if not found or v_channel.kind = 'direct' then
    raise exception 'NOT_FOUND';
  end if;
  perform private.require_workspace_role(v_channel.workspace_id, '{owner,admin}', false);
  if v_channel.kind <> 'custom' then
    raise exception 'FORBIDDEN' using detail = 'channel_kind';
  end if;
  update public.channels
  set archived_at = case when p_archived then coalesce(archived_at, now()) end
  where id = p_channel;
  perform private.write_audit(v_channel.workspace_id,
    case when p_archived then 'channel.archived' else 'channel.restored' end, p_channel);
end;
$$;

-- В личной переписке каждый удаляет только своё. Журнал пространства о ней не знает.
create or replace function public.hide_message(p_message uuid, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_message public.messages;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_own boolean;
  v_direct boolean;
begin
  v_message := private.message_for_write(p_message);
  v_own := v_message.author_id is not distinct from (select auth.uid());
  v_direct := exists (
    select 1 from public.channels c where c.id = v_message.channel_id and c.kind = 'direct');
  if not v_own then
    if v_direct or private.member_role(v_message.workspace_id) not in ('owner', 'admin') then
      raise exception 'FORBIDDEN';
    end if;
    if char_length(v_reason) not between 3 and 500 then
      raise exception 'INVALID_INPUT' using detail = 'reason';
    end if;
  end if;

  update public.messages
  set body = '', deleted_at = now(), moderated = not v_own, revision = revision + 1
  where id = p_message;
  delete from public.message_mentions where message_id = p_message;
  update public.reactions set active = false, updated_at = now() where message_id = p_message and active;
  insert into private.storage_garbage (storage_path)
  select a.storage_path from public.attachments a where a.message_id = p_message
  on conflict do nothing;
  update public.attachments set state = 'hidden' where message_id = p_message;

  if not v_direct then
    perform private.write_audit(v_message.workspace_id,
      case when v_own then 'message.deleted' else 'message.moderated' end, p_message,
      case when v_own then '{}'::jsonb else jsonb_build_object('reason', v_reason) end);
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Список каналов и прочтение
-- ---------------------------------------------------------------------------

-- Имя личной переписки — имя собеседника. Пустая переписка, которую открыл другой, помечена
-- dormant: в списке её нет, но по адресу она открывается.
drop function public.list_channels(uuid);
create function public.list_channels(p_workspace uuid)
returns table (
  id uuid, name text, kind text, project_key text, archived boolean,
  last_read_at timestamptz, unread integer, peer_id uuid, last_message_at timestamptz,
  dormant boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
begin
  if private.member_role(p_workspace) is null then
    raise exception 'NOT_FOUND';
  end if;
  return query
    select c.id, coalesce(f.display_name, c.name), c.kind, p.key, c.archived_at is not null,
           coalesce(r.last_read_at, m.joined_at),
           (select count(*)::integer from (
              select 1 from public.messages x
              where x.channel_id = c.id and x.parent_id is null and x.deleted_at is null
                and x.author_id is distinct from v_actor
                and (x.created_at, x.id) > (
                  coalesce(r.last_read_at, m.joined_at),
                  coalesce(r.last_read_id, '00000000-0000-0000-0000-000000000000'::uuid))
              limit 100) limited),
           d.peer_id, l.at,
           c.kind = 'direct' and l.at is null and c.created_by is distinct from v_actor
    from public.channels c
    join public.workspace_members m on m.workspace_id = c.workspace_id and m.user_id = v_actor
    left join public.channel_reads r on r.channel_id = c.id and r.user_id = v_actor
    left join public.projects p on p.id = c.project_id
    left join lateral (
      select case when c.direct_low = v_actor then c.direct_high else c.direct_low end as peer_id
      where c.kind = 'direct') d on true
    left join public.profiles f on f.user_id = d.peer_id
    left join lateral (
      select x.created_at as at from public.messages x
      where x.channel_id = c.id and x.parent_id is null
      order by x.created_at desc, x.id desc limit 1) l on true
    where c.workspace_id = p_workspace
      and (c.kind <> 'direct' or v_actor in (c.direct_low, c.direct_high))
    order by (c.kind = 'general') desc, (c.kind = 'project') desc,
      case when c.kind = 'direct' then coalesce(l.at, c.created_at) end desc nulls last, c.name, c.id;
end;
$$;
revoke all on function public.list_channels(uuid) from public, anon, authenticated;
grant execute on function public.list_channels(uuid) to authenticated;

create or replace function public.mark_channel_read(p_channel uuid, p_message uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_message public.messages;
begin
  select * into v_message from public.messages
  where id = p_message and channel_id = p_channel and parent_id is null;
  if not found or not private.can_read_channel(p_channel) then
    raise exception 'NOT_FOUND';
  end if;
  insert into public.channel_reads as r (workspace_id, user_id, channel_id, last_read_at, last_read_id)
  values (v_message.workspace_id, (select auth.uid()), p_channel, v_message.created_at, v_message.id)
  on conflict (user_id, channel_id) do update
  set last_read_at = excluded.last_read_at, last_read_id = excluded.last_read_id
  where (r.last_read_at, r.last_read_id) < (excluded.last_read_at, excluded.last_read_id);
  -- Прочитанная переписка не должна оставаться во входящих.
  update public.notifications n set read_at = now()
  where n.recipient_id = (select auth.uid()) and n.event_key = 'direct:' || p_channel
    and n.read_at is null
    and exists (
      select 1 from public.messages x
      where x.id = n.message_id
        and (x.created_at, x.id) <= (v_message.created_at, v_message.id));
end;
$$;

-- ---------------------------------------------------------------------------
-- Уведомления
-- ---------------------------------------------------------------------------

alter table public.notifications
  drop constraint notifications_kind_check,
  add constraint notifications_kind_check
    check (kind in ('assignment', 'mention', 'reply', 'due', 'unassigned', 'direct'));
alter table public.notification_preferences
  drop constraint notification_preferences_kind_check,
  add constraint notification_preferences_kind_check
    check (kind in ('assignment', 'mention', 'reply', 'due', 'direct'));

create or replace function public.set_notification_preference(
  p_workspace uuid, p_kind text, p_enabled boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.member_role(p_workspace) is null then
    raise exception 'NOT_FOUND';
  end if;
  if p_enabled is null or coalesce(p_kind, '') not in ('assignment', 'mention', 'reply', 'due', 'direct') then
    raise exception 'INVALID_INPUT' using detail = 'field';
  end if;
  insert into public.notification_preferences (workspace_id, user_id, kind, enabled)
  values (p_workspace, (select auth.uid()), p_kind, p_enabled)
  on conflict (user_id, workspace_id, kind) do update set enabled = excluded.enabled;
end;
$$;

-- Последняя преграда: о сообщении узнаёт только тот, кто может его прочитать.
create or replace function private.notify(
  p_workspace uuid, p_recipient uuid, p_kind text, p_actor uuid,
  p_task uuid, p_message uuid, p_key text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_recipient is null or p_recipient is not distinct from p_actor
     or not exists (
       select 1 from public.workspace_members m
       where m.workspace_id = p_workspace and m.user_id = p_recipient)
     or (p_message is not null and not private.can_see_channel(
       (select x.channel_id from public.messages x where x.id = p_message), p_recipient))
     or exists (
       select 1 from public.notification_preferences f
       where f.workspace_id = p_workspace and f.user_id = p_recipient
         and f.kind = p_kind and not f.enabled) then
    return;
  end if;
  insert into public.notifications as n
    (workspace_id, recipient_id, actor_id, kind, task_id, message_id, event_key)
  values (p_workspace, p_recipient, p_actor, p_kind, p_task, p_message, p_key)
  -- Ответ с упоминанием того же человека остаётся одной записью, упоминание важнее.
  on conflict (recipient_id, event_key) do update set kind = 'mention'
  where n.kind = 'reply' and excluded.kind = 'mention';
end;
$$;

-- Переписка даёт одну запись во входящих, пока её не прочитают: число сообщений растёт в ней же.
-- Ответ в ветке приходит отдельно, потому что лента и её счётчик ветки не показывают.
create or replace function private.notify_direct()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_peer uuid;
begin
  select case when c.direct_low = new.author_id then c.direct_high else c.direct_low end into v_peer
  from public.channels c where c.id = new.channel_id and c.kind = 'direct';
  if not found then
    return null;
  end if;
  if new.parent_id is not null then
    perform private.notify(new.workspace_id, v_peer, 'reply', new.author_id,
      null, new.id, 'message:' || new.id);
    return null;
  end if;
  if not private.can_see_channel(new.channel_id, v_peer) or exists (
    select 1 from public.notification_preferences f
    where f.workspace_id = new.workspace_id and f.user_id = v_peer
      and f.kind = 'direct' and not f.enabled) then
    return null;
  end if;
  insert into public.notifications as n
    (workspace_id, recipient_id, actor_id, kind, message_id, amount, event_key)
  values (new.workspace_id, v_peer, new.author_id, 'direct', new.id, 1, 'direct:' || new.channel_id)
  on conflict (recipient_id, event_key) do update
  set message_id = excluded.message_id, created_at = excluded.created_at, read_at = null,
      amount = case when n.read_at is null then n.amount + 1 else 1 end;
  return null;
end;
$$;
revoke all on function private.notify_direct() from public, anon, authenticated;
create trigger messages_notify_direct after insert on public.messages
  for each row execute function private.notify_direct();

create or replace function private.notify_reply()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_root uuid := (select m.author_id from public.messages m where m.id = new.parent_id);
begin
  if exists (select 1 from public.channels c where c.id = new.channel_id and c.kind = 'direct') then
    return null;
  end if;
  perform private.notify(new.workspace_id, v_root, 'reply', new.author_id,
    null, new.id, 'message:' || new.id);
  if new.reply_to_user_id is distinct from v_root then
    perform private.notify(new.workspace_id, new.reply_to_user_id, 'reply', new.author_id,
      null, new.id, 'message:' || new.id);
  end if;
  return null;
end;
$$;

create or replace function private.notify_mention()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.messages m join public.channels c on c.id = m.channel_id
    where m.id = new.message_id and c.kind = 'direct'
  ) then
    return null;
  end if;
  perform private.notify(new.workspace_id, new.user_id, 'mention',
    (select m.author_id from public.messages m where m.id = new.message_id),
    null, new.message_id, 'message:' || new.message_id);
  return null;
end;
$$;

create or replace function private.settle_hidden_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.notifications set read_at = now() where message_id = new.id and read_at is null
    and (kind <> 'direct' or amount = 1);
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Поиск и файлы
-- ---------------------------------------------------------------------------

-- Для личной переписки вместо названия канала возвращается собеседник.
drop function public.search_workspace(uuid, text, text[], uuid, uuid, uuid, jsonb, integer);
create function public.search_workspace(
  p_workspace uuid,
  p_query text,
  p_types text[] default null,
  p_project uuid default null,
  p_author uuid default null,
  p_channel uuid default null,
  p_cursor jsonb default null,
  p_limit integer default 25
)
returns table (
  object_id uuid, kind text, title text, snippet text, project_key text, number integer,
  status text, author_id uuid, channel_id uuid, channel_name text, parent_id uuid,
  updated_at timestamptz, archived boolean, cursor jsonb, peer_id uuid
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_text text := btrim(private.search_words(left(p_query, 200)));
  v_query tsquery;
  v_match text[] := regexp_match(btrim(upper(coalesce(p_query, ''))), '^(?:([A-Z][A-Z0-9]{1,7})-)?([0-9]{1,9})$');
  v_like text;
  v_rank integer;
  v_score numeric;
  v_at timestamptz;
  v_id uuid;
begin
  if private.member_role(p_workspace) is null then
    raise exception 'NOT_FOUND';
  end if;
  if char_length(v_text) < 2 and v_match is null then
    return;
  end if;
  begin
    v_rank := (p_cursor ->> 0)::integer;
    v_score := (p_cursor ->> 1)::numeric;
    v_at := (p_cursor ->> 2)::timestamptz;
    v_id := (p_cursor ->> 3)::uuid;
  exception when others then
    raise exception 'INVALID_INPUT' using detail = 'cursor';
  end;
  v_query := private.search_query(p_query);
  v_like := '%' || v_text || '%';

  return query
  with found as (
    select s.object_id as id, s.kind, s.updated_at as at,
      case
        when v_match is not null and s.number = v_match[2]::integer
          and (v_match[1] is null or exists (
            select 1 from public.projects p where p.id = s.project_id and p.key = v_match[1])) then 3
        when s.title <> '' and s.title like v_like then 2
        else 1
      end as rank,
      round(ts_rank(s.vector, v_query)::numeric, 5) as score
    from private.search_entries s
    where s.workspace_id = p_workspace
      and not exists (
        select 1 from public.channels x
        where x.id = s.channel_id and x.kind = 'direct'
          and v_actor not in (x.direct_low, x.direct_high))
      and (s.vector @@ v_query or (s.title <> '' and s.title like v_like)
        or (v_match is not null and s.number = v_match[2]::integer
          and (v_match[1] is null or exists (
            select 1 from public.projects p where p.id = s.project_id and p.key = v_match[1]))))
      and (p_types is null or s.kind = any (p_types))
      and (p_project is null or s.project_id = p_project)
      and (p_author is null or s.author_id = p_author)
      and (p_channel is null or s.channel_id = p_channel)
  ), page as (
    select f.* from found f
    where v_id is null or (f.rank, f.score, f.at, f.id) < (v_rank, v_score, v_at, v_id)
    order by f.rank desc, f.score desc, f.at desc, f.id desc
    limit least(greatest(coalesce(p_limit, 25), 1), 50)
  )
  select g.id, g.kind, coalesce(t.title, d.title),
    -- Границы совпадения — управляющие символы: клиент режет по ним строку и не вставляет HTML.
    nullif(ts_headline('russian',
      translate(left(case g.kind
        when 'task' then t.description
        when 'document' then d.plain_text
        else private.readable_message(m.body) end, 50000), chr(2) || chr(3), ''),
      v_query,
      'StartSel=' || chr(2) || ', StopSel=' || chr(3) || ', MaxFragments=1, MaxWords=26, MinWords=10'), ''),
    p.key, t.number, t.status::text, coalesce(m.author_id, d.created_by, t.created_by),
    m.channel_id, case when c.kind <> 'direct' then c.name end, m.parent_id, g.at,
    coalesce(p.archived_at, d.archived_at, c.archived_at) is not null,
    jsonb_build_array(g.rank, g.score, g.at, g.id),
    case when c.direct_low = v_actor then c.direct_high else c.direct_low end
  from page g
  left join public.tasks t on g.kind = 'task' and t.id = g.id
  left join public.documents d on g.kind = 'document' and d.id = g.id
  left join public.messages m on g.kind = 'message' and m.id = g.id
  left join public.channels c on c.id = m.channel_id
  left join public.projects p on p.id = coalesce(t.project_id, d.project_id, c.project_id)
  order by g.rank desc, g.score desc, g.at desc, g.id desc;
end;
$$;
revoke all on function public.search_workspace(uuid, text, text[], uuid, uuid, uuid, jsonb, integer)
  from public, anon, authenticated;
grant execute on function
  public.search_workspace(uuid, text, text[], uuid, uuid, uuid, jsonb, integer) to authenticated;

create or replace function public.attachment_access(p_user uuid, p_attachment uuid)
returns table (storage_path text, name text, mime text)
language sql
stable
security definer
set search_path = ''
as $$
  select a.storage_path, a.name, a.mime
  from public.attachments a
  join public.workspace_members w on w.workspace_id = a.workspace_id and w.user_id = p_user
  left join public.messages m on m.id = a.message_id
  where a.id = p_attachment and a.state = 'active' and m.deleted_at is null
    and (m.id is null or private.can_see_channel(m.channel_id, p_user));
$$;
