-- Закреплённые чаты и сообщения, ответ с цитатой и отметка «прочитано» в личной переписке.

-- ---------------------------------------------------------------------------
-- Закреплённые чаты: у каждого человека свои
-- ---------------------------------------------------------------------------

create table public.channel_pins (
  workspace_id uuid not null,
  user_id uuid not null,
  channel_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, channel_id),
  foreign key (workspace_id, user_id)
    references public.workspace_members (workspace_id, user_id) on delete cascade,
  foreign key (workspace_id, channel_id)
    references public.channels (workspace_id, id) on delete cascade
);
create index channel_pins_channel_idx on public.channel_pins (channel_id);
alter table public.channel_pins enable row level security;
revoke all on public.channel_pins from anon, authenticated;
grant select on public.channel_pins to authenticated;
create policy channel_pins_select on public.channel_pins for select to authenticated
  using (user_id = (select auth.uid()) and private.is_member(workspace_id));

create function public.set_channel_pin(p_channel uuid, p_pinned boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.can_read_channel(p_channel) then
    raise exception 'NOT_FOUND';
  end if;
  if p_pinned then
    insert into public.channel_pins (workspace_id, user_id, channel_id)
    select c.workspace_id, (select auth.uid()), c.id from public.channels c where c.id = p_channel
    on conflict do nothing;
  else
    delete from public.channel_pins
    where user_id = (select auth.uid()) and channel_id = p_channel;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Закреплённые сообщения: общие для всех, кто видит чат
-- ---------------------------------------------------------------------------

-- Отметка лежит в самом сообщении: её изменение приходит тем же сигналом, что и правка.
alter table public.messages
  add column pinned_at timestamptz,
  add column pinned_by uuid references auth.users (id) on delete set null,
  add column quote_id uuid references public.messages (id) on delete set null,
  add constraint messages_pinned_visible
    check (pinned_at is null or (deleted_at is null and parent_id is null));
create index messages_pinned_idx on public.messages (channel_id, pinned_at desc)
  where pinned_at is not null;
create index messages_quote_idx on public.messages (quote_id) where quote_id is not null;

create function public.set_message_pin(p_message uuid, p_pinned boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_message public.messages;
begin
  v_message := private.message_for_write(p_message);
  if v_message.parent_id is not null or p_pinned is null then
    raise exception 'INVALID_INPUT' using detail = 'field';
  end if;
  if p_pinned = (v_message.pinned_at is not null) then
    return;
  end if;
  update public.messages
  set pinned_at = case when p_pinned then now() end,
      pinned_by = case when p_pinned then (select auth.uid()) end
  where id = p_message;
end;
$$;

-- Скрытое сообщение не остаётся закреплённым.
create function private.unpin_hidden_message()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.pinned_at := null;
  new.pinned_by := null;
  return new;
end;
$$;
create trigger messages_unpin_hidden before update of deleted_at on public.messages
  for each row when (new.deleted_at is not null) execute function private.unpin_hidden_message();

-- ---------------------------------------------------------------------------
-- Ответ с цитатой
-- ---------------------------------------------------------------------------

drop function public.send_message(uuid, uuid, text, uuid, uuid[]);
create function public.send_message(
  p_channel uuid,
  p_parent uuid,
  p_body text,
  p_client_id uuid,
  p_uploads uuid[] default '{}',
  p_quote uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_channel public.channels;
  v_parent public.messages;
  v_quote public.messages;
  v_body text := btrim(coalesce(p_body, ''), E' \t\r\n');
  v_uploads uuid[] := coalesce(p_uploads, '{}');
  v_hash text;
  v_root uuid;
  v_reply_to uuid;
  v_id uuid;
  v_published integer;
begin
  v_channel := private.channel_for_write(p_channel);
  if p_client_id is null then
    raise exception 'INVALID_INPUT' using detail = 'client_id';
  end if;
  if char_length(v_body) > 8000 or (v_body = '' and cardinality(v_uploads) = 0) then
    raise exception 'INVALID_INPUT' using detail = 'body';
  end if;
  if cardinality(v_uploads) > 5 then
    raise exception 'INVALID_INPUT' using detail = 'uploads_limit';
  end if;

  v_hash := md5(jsonb_build_array(p_channel, p_parent, v_body, to_jsonb(v_uploads))::text
    -- Без цитаты отпечаток прежний: повтор, начатый до обновления, остаётся повтором.
    || coalesce(p_quote::text, ''));
  v_id := private.command_replay('send_message', p_client_id, v_hash);
  if v_id is null then
    -- Уникальность действует и после очистки ключей повтора.
    select m.id into v_id from public.messages m
    where m.author_id = v_actor and m.client_id = p_client_id;
  end if;
  if v_id is not null then
    return v_id;
  end if;

  if p_parent is not null then
    select * into v_parent from public.messages where id = p_parent and channel_id = p_channel;
    if not found then
      raise exception 'NOT_FOUND' using detail = 'parent';
    end if;
    v_root := coalesce(v_parent.parent_id, v_parent.id);
    v_reply_to := case when v_parent.parent_id is not null then v_parent.author_id end;
  end if;
  if p_quote is not null then
    -- Цитата ведёт к сообщению той же ленты: главной или этой ветки вместе с её началом.
    select * into v_quote from public.messages q
    where q.id = p_quote and q.channel_id = p_channel
      and (q.parent_id is not distinct from v_root or q.id = v_root);
    if not found then
      raise exception 'NOT_FOUND' using detail = 'quote';
    end if;
    v_reply_to := coalesce(v_reply_to, v_quote.author_id);
  end if;

  insert into public.messages
    (workspace_id, channel_id, parent_id, author_id, reply_to_user_id, body, client_id, quote_id)
  values (v_channel.workspace_id, p_channel, v_root, v_actor, v_reply_to, v_body, p_client_id, p_quote)
  returning id into v_id;

  if cardinality(v_uploads) > 0 then
    -- Публикация файлов: свои, проверенные, непросроченные и загруженные в этот канал.
    insert into public.attachments
      (id, workspace_id, message_id, uploader_id, storage_path, name, mime, byte_size)
    select u.id, u.workspace_id, v_id, v_actor, u.storage_path, u.name, u.mime, u.byte_size
    from (
      select * from private.pending_uploads q
      where q.id = any (v_uploads) and q.uploader_id = v_actor and q.channel_id = p_channel
        and q.stored and q.expires_at > now()
      for update
    ) u;
    get diagnostics v_published = row_count;
    if v_published <> cardinality(v_uploads) then
      raise exception 'INVALID_INPUT' using detail = 'uploads';
    end if;
    delete from private.pending_uploads where id = any (v_uploads);
  end if;

  perform private.sync_mentions(v_channel.workspace_id, v_id, v_body);
  if v_root is not null then
    update public.messages set reply_count = reply_count + 1, last_reply_at = now() where id = v_root;
  end if;
  perform private.command_store('send_message', p_client_id, v_hash, v_id);
  return v_id;
end;
$$;

-- Автор процитированного сообщения узнаёт об ответе так же, как автор ветки.
drop trigger messages_notify_reply on public.messages;
create trigger messages_notify_reply after insert on public.messages
  for each row when (new.parent_id is not null or new.reply_to_user_id is not null)
  execute function private.notify_reply();

-- ---------------------------------------------------------------------------
-- «Прочитано» и список чатов
-- ---------------------------------------------------------------------------

-- Границу прочтения видит собеседник личной переписки. В каналах она по-прежнему только своя.
alter policy channel_reads_select on public.channel_reads
  using (private.is_member(workspace_id) and (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.channels c
      where c.id = channel_reads.channel_id and c.kind = 'direct'
        and (select auth.uid()) in (c.direct_low, c.direct_high))));

drop function public.list_channels(uuid);
create function public.list_channels(p_workspace uuid)
returns table (
  id uuid, name text, kind text, project_key text, archived boolean,
  last_read_at timestamptz, unread integer, peer_id uuid, last_message_at timestamptz,
  dormant boolean, last_author_id uuid, last_body text, last_deleted boolean, last_file text,
  project_color text, pinned_at timestamptz, peer_read_at timestamptz, peer_read_id uuid,
  last_message_id uuid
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
           c.kind = 'direct' and l.at is null and c.created_by is distinct from v_actor,
           l.author_id, l.body, l.deleted, l.file, p.color,
           n.created_at, pr.last_read_at, pr.last_read_id, l.id
    from public.channels c
    join public.workspace_members m on m.workspace_id = c.workspace_id and m.user_id = v_actor
    left join public.channel_reads r on r.channel_id = c.id and r.user_id = v_actor
    left join public.projects p on p.id = c.project_id
    left join lateral (
      select case when c.direct_low = v_actor then c.direct_high else c.direct_low end as peer_id
      where c.kind = 'direct') d on true
    left join public.profiles f on f.user_id = d.peer_id
    left join public.channel_pins n on n.channel_id = c.id and n.user_id = v_actor
    left join public.channel_reads pr on pr.channel_id = c.id and pr.user_id = d.peer_id
    left join lateral (
      -- Текст скрытого сообщения в базе пуст, вложение скрыто: в список они не попадут.
      select x.id, x.created_at as at, x.author_id, left(x.body, 300) as body,
             x.deleted_at is not null as deleted,
             (select a.mime from public.attachments a
              where a.message_id = x.id and a.state = 'active' order by a.created_at, a.id limit 1) as file
      from public.messages x
      where x.channel_id = c.id and x.parent_id is null
      order by x.created_at desc, x.id desc limit 1) l on true
    where c.workspace_id = p_workspace
      and (c.kind <> 'direct' or v_actor in (c.direct_low, c.direct_high))
    order by (c.kind = 'general') desc, (c.kind = 'project') desc,
      case when c.kind = 'direct' then coalesce(l.at, c.created_at) end desc nulls last, c.name, c.id;
end;
$$;

revoke all on function public.list_channels(uuid), public.set_channel_pin(uuid, boolean),
  public.set_message_pin(uuid, boolean), private.unpin_hidden_message(),
  public.send_message(uuid, uuid, text, uuid, uuid[], uuid) from public, anon, authenticated;
grant execute on function public.list_channels(uuid), public.set_channel_pin(uuid, boolean),
  public.set_message_pin(uuid, boolean),
  public.send_message(uuid, uuid, text, uuid, uuid[], uuid) to authenticated;
