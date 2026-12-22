-- Этап 4: каналы, сообщения, ветки, реакции, упоминания, прочтение, вложения, задачи из сообщений
-- и комментарии к задачам (разделы 5.3, 7, 8.2 и 9 ТЗ).
-- Записи меняются только функциями. Реакции не удаляются физически: событие DELETE в Realtime
-- не проходит через RLS, поэтому снятая реакция — это обновление строки.

-- ---------------------------------------------------------------------------
-- Таблицы
-- ---------------------------------------------------------------------------

alter table public.channels add constraint channels_workspace_id_key unique (workspace_id, id);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  channel_id uuid not null,
  parent_id uuid,
  author_id uuid references auth.users (id) on delete set null,
  -- Кому отвечают внутри ветки: ветки одноуровневые, адресат хранится отдельно.
  reply_to_user_id uuid references auth.users (id) on delete set null,
  body text not null default '' check (char_length(body) <= 8000),
  client_id uuid not null,
  reply_count integer not null default 0,
  last_reply_at timestamptz,
  revision integer not null default 1,
  edited_at timestamptz,
  deleted_at timestamptz,
  moderated boolean not null default false,
  created_at timestamptz not null default now(),
  constraint messages_channel_id_key unique (channel_id, id),
  constraint messages_workspace_id_key unique (workspace_id, id),
  constraint messages_client_unique unique (author_id, client_id),
  constraint messages_channel_fkey foreign key (workspace_id, channel_id)
    references public.channels (workspace_id, id) on delete cascade,
  constraint messages_parent_fkey foreign key (channel_id, parent_id)
    references public.messages (channel_id, id) on delete cascade,
  -- Текст скрытого сообщения не хранится: его не может вернуть ни один запрос.
  constraint messages_hidden_empty check (deleted_at is null or body = '')
);

create index messages_feed_idx on public.messages (channel_id, created_at desc, id desc)
  where parent_id is null;
create index messages_thread_idx on public.messages (parent_id, created_at, id)
  where parent_id is not null;

create table public.message_mentions (
  workspace_id uuid not null,
  message_id uuid not null,
  user_id uuid not null,
  primary key (message_id, user_id),
  foreign key (workspace_id, message_id)
    references public.messages (workspace_id, id) on delete cascade,
  foreign key (workspace_id, user_id)
    references public.workspace_members (workspace_id, user_id) on delete cascade
);
create index message_mentions_user_idx on public.message_mentions (user_id, workspace_id);

create table public.reactions (
  workspace_id uuid not null,
  message_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  emoji text not null check (emoji in ('👍', '❤️', '🎉', '👀', '✅', '😂')),
  active boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (message_id, user_id, emoji),
  foreign key (workspace_id, message_id)
    references public.messages (workspace_id, id) on delete cascade
);

create table public.channel_reads (
  workspace_id uuid not null,
  user_id uuid not null,
  channel_id uuid not null,
  last_read_at timestamptz not null,
  last_read_id uuid not null,
  primary key (user_id, channel_id),
  foreign key (workspace_id, channel_id)
    references public.channels (workspace_id, id) on delete cascade,
  foreign key (workspace_id, user_id)
    references public.workspace_members (workspace_id, user_id) on delete cascade
);

create table public.message_tasks (
  message_id uuid primary key,
  task_id uuid not null unique,
  workspace_id uuid not null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (workspace_id, message_id)
    references public.messages (workspace_id, id) on delete cascade,
  foreign key (workspace_id, task_id)
    references public.tasks (workspace_id, id) on delete cascade
);

create table public.attachments (
  id uuid primary key,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  message_id uuid not null,
  uploader_id uuid references auth.users (id) on delete set null,
  storage_path text not null unique,
  name text not null check (char_length(name) between 1 and 200),
  mime text not null check (mime in ('image/png', 'image/jpeg', 'image/webp', 'application/pdf')),
  byte_size integer not null check (byte_size between 1 and 10485760),
  state text not null default 'active' check (state in ('active', 'hidden')),
  created_at timestamptz not null default now(),
  foreign key (workspace_id, message_id)
    references public.messages (workspace_id, id) on delete cascade
);
create index attachments_message_idx on public.attachments (message_id);

create table public.task_comments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  task_id uuid not null,
  author_id uuid references auth.users (id) on delete set null,
  body text not null check (char_length(body) <= 8000),
  client_id uuid not null,
  edited_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (author_id, client_id),
  foreign key (workspace_id, task_id) references public.tasks (workspace_id, id) on delete cascade,
  check (deleted_at is null or body = '')
);
create index task_comments_task_idx on public.task_comments (task_id, created_at, id);

create table private.pending_uploads (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  channel_id uuid not null references public.channels (id) on delete cascade,
  uploader_id uuid not null references auth.users (id) on delete cascade,
  storage_path text not null unique,
  name text not null,
  mime text not null,
  byte_size integer not null,
  stored boolean not null default false,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours'
);
create index pending_uploads_expiry_idx on private.pending_uploads (expires_at);

-- Объекты на удаление. Строка исчезает только после подтверждённого удаления из Storage.
create table private.storage_garbage (
  storage_path text primary key,
  attempts integer not null default 0,
  created_at timestamptz not null default now()
);

-- Пространство или канал могут удалиться каскадом: файл не должен остаться без учёта.
create or replace function private.collect_storage_path()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.attachments a where a.storage_path = old.storage_path) then
    insert into private.storage_garbage (storage_path) values (old.storage_path)
    on conflict do nothing;
  end if;
  return null;
end;
$$;
create trigger attachments_collect after delete on public.attachments
  for each row execute function private.collect_storage_path();
create trigger pending_uploads_collect after delete on private.pending_uploads
  for each row execute function private.collect_storage_path();

alter table private.pending_uploads enable row level security;
alter table private.storage_garbage enable row level security;
revoke all on private.pending_uploads, private.storage_garbage from public, anon, authenticated;
revoke all on function private.collect_storage_path() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Чтение
-- ---------------------------------------------------------------------------

alter table public.messages enable row level security;
alter table public.message_mentions enable row level security;
alter table public.reactions enable row level security;
alter table public.channel_reads enable row level security;
alter table public.message_tasks enable row level security;
alter table public.attachments enable row level security;
alter table public.task_comments enable row level security;

revoke all on public.messages, public.message_mentions, public.reactions, public.channel_reads,
  public.message_tasks, public.attachments, public.task_comments from anon, authenticated;

create policy messages_select on public.messages for select to authenticated
  using (private.is_member(workspace_id));
create policy message_mentions_select on public.message_mentions for select to authenticated
  using (private.is_member(workspace_id));
create policy reactions_select on public.reactions for select to authenticated
  using (private.is_member(workspace_id));
create policy message_tasks_select on public.message_tasks for select to authenticated
  using (private.is_member(workspace_id));
create policy task_comments_select on public.task_comments for select to authenticated
  using (private.is_member(workspace_id));
create policy channel_reads_select on public.channel_reads for select to authenticated
  using (user_id = (select auth.uid()) and private.is_member(workspace_id));
create policy attachments_select on public.attachments for select to authenticated
  using (state = 'active' and private.is_member(workspace_id));

grant select on public.messages, public.message_mentions, public.reactions, public.channel_reads,
  public.message_tasks, public.task_comments to authenticated;
-- Путь в хранилище клиенту не нужен: ссылку выдаёт обработчик вложений.
grant select (id, workspace_id, message_id, uploader_id, name, mime, byte_size, state, created_at)
  on public.attachments to authenticated;

alter publication supabase_realtime add table
  public.messages, public.reactions, public.message_tasks, public.channel_reads, public.tasks,
  public.channels, public.task_comments;

-- ---------------------------------------------------------------------------
-- Внутренние проверки
-- ---------------------------------------------------------------------------

-- Канал для записи: роль не ниже участника, канал и пространство не в архиве.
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
  if v_role is null then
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
  return v_channel;
end;
$$;

-- Сообщение для изменения: строка блокируется, скрытое сообщение неотличимо от отсутствующего.
create or replace function private.message_for_write(p_message uuid)
returns public.messages
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_message public.messages;
begin
  select * into v_message from public.messages where id = p_message;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  perform private.channel_for_write(v_message.channel_id);
  select * into v_message from public.messages where id = p_message for update;
  if v_message.deleted_at is not null then
    raise exception 'NOT_FOUND' using detail = 'deleted';
  end if;
  return v_message;
end;
$$;

-- Упоминания берутся из текста (<@uuid>) и сохраняются только для участников пространства.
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
  join public.workspace_members m on m.workspace_id = p_workspace and m.user_id = (t.hit[1])::uuid;
end;
$$;

revoke all on function private.channel_for_write(uuid) from public, anon, authenticated;
revoke all on function private.message_for_write(uuid) from public, anon, authenticated;
revoke all on function private.sync_mentions(uuid, uuid, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Каналы
-- ---------------------------------------------------------------------------

create or replace function public.create_channel(p_workspace uuid, p_name text, p_command_key uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_hash text := md5(jsonb_build_array(p_workspace, v_name)::text);
  v_id uuid;
begin
  perform private.require_workspace_role(p_workspace, '{owner,admin}', false);
  if char_length(v_name) not between 1 and 80 then
    raise exception 'INVALID_INPUT' using detail = 'name';
  end if;
  v_id := private.command_replay('create_channel', p_command_key, v_hash);
  if v_id is not null then
    return v_id;
  end if;
  insert into public.channels (workspace_id, name, kind, created_by)
  values (p_workspace, v_name, 'custom', (select auth.uid()))
  returning id into v_id;
  perform private.command_store('create_channel', p_command_key, v_hash, v_id);
  perform private.write_audit(p_workspace, 'channel.created', v_id);
  return v_id;
end;
$$;

-- Общий канал архивировать нельзя, канал проекта архивируется вместе с проектом.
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
  if not found then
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

-- Каналы с числом непрочитанных чужих сообщений в ленте. Без отметки счёт идёт с даты вступления.
create or replace function public.list_channels(p_workspace uuid)
returns table (
  id uuid, name text, kind text, project_key text, archived boolean,
  last_read_at timestamptz, unread integer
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
    select c.id, c.name, c.kind, p.key, c.archived_at is not null,
           coalesce(r.last_read_at, m.joined_at),
           (select count(*)::integer from (
              select 1 from public.messages x
              where x.channel_id = c.id and x.parent_id is null and x.deleted_at is null
                and x.author_id is distinct from v_actor
                and (x.created_at, x.id) > (
                  coalesce(r.last_read_at, m.joined_at),
                  coalesce(r.last_read_id, '00000000-0000-0000-0000-000000000000'::uuid))
              limit 100) limited)
    from public.channels c
    join public.workspace_members m on m.workspace_id = c.workspace_id and m.user_id = v_actor
    left join public.channel_reads r on r.channel_id = c.id and r.user_id = v_actor
    left join public.projects p on p.id = c.project_id
    where c.workspace_id = p_workspace
    order by (c.kind = 'general') desc, (c.kind = 'project') desc, c.name, c.id;
end;
$$;

-- Граница прочтения движется только вперёд.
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
  if not found or not private.is_member(v_message.workspace_id) then
    raise exception 'NOT_FOUND';
  end if;
  insert into public.channel_reads as r (workspace_id, user_id, channel_id, last_read_at, last_read_id)
  values (v_message.workspace_id, (select auth.uid()), p_channel, v_message.created_at, v_message.id)
  on conflict (user_id, channel_id) do update
  set last_read_at = excluded.last_read_at, last_read_id = excluded.last_read_id
  where (r.last_read_at, r.last_read_id) < (excluded.last_read_at, excluded.last_read_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Сообщения
-- ---------------------------------------------------------------------------

create or replace function public.send_message(
  p_channel uuid,
  p_parent uuid,
  p_body text,
  p_client_id uuid,
  p_uploads uuid[] default '{}'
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

  v_hash := md5(jsonb_build_array(p_channel, p_parent, v_body, to_jsonb(v_uploads))::text);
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

  insert into public.messages
    (workspace_id, channel_id, parent_id, author_id, reply_to_user_id, body, client_id)
  values (v_channel.workspace_id, p_channel, v_root, v_actor, v_reply_to, v_body, p_client_id)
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

create or replace function public.edit_message(p_message uuid, p_expected_revision integer, p_body text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_message public.messages;
  v_body text := btrim(coalesce(p_body, ''), E' \t\r\n');
begin
  v_message := private.message_for_write(p_message);
  if v_message.author_id is distinct from (select auth.uid()) then
    raise exception 'FORBIDDEN';
  end if;
  if v_message.revision is distinct from p_expected_revision then
    raise exception 'CONFLICT' using detail = 'revision';
  end if;
  if char_length(v_body) not between 1 and 8000 then
    raise exception 'INVALID_INPUT' using detail = 'body';
  end if;
  if v_body = v_message.body then
    return v_message.revision;
  end if;
  update public.messages
  set body = v_body, edited_at = now(), revision = revision + 1
  where id = p_message;
  perform private.sync_mentions(v_message.workspace_id, p_message, v_body);
  return v_message.revision + 1;
end;
$$;

-- Автор удаляет своё, владелец и администратор скрывают чужое с причиной.
-- Текст стирается, файлы сразу закрываются и встают в очередь удаления, ветка сохраняется.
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
begin
  v_message := private.message_for_write(p_message);
  v_own := v_message.author_id is not distinct from (select auth.uid());
  if not v_own then
    if private.member_role(v_message.workspace_id) not in ('owner', 'admin') then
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

  perform private.write_audit(v_message.workspace_id,
    case when v_own then 'message.deleted' else 'message.moderated' end, p_message,
    case when v_own then '{}'::jsonb else jsonb_build_object('reason', v_reason) end);
end;
$$;

create or replace function public.set_reaction(p_message uuid, p_emoji text, p_active boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_message public.messages;
begin
  v_message := private.message_for_write(p_message);
  if p_active is null or coalesce(p_emoji, '') not in ('👍', '❤️', '🎉', '👀', '✅', '😂') then
    raise exception 'INVALID_INPUT' using detail = 'emoji';
  end if;
  insert into public.reactions as r (workspace_id, message_id, user_id, emoji, active)
  values (v_message.workspace_id, p_message, (select auth.uid()), p_emoji, p_active)
  on conflict (message_id, user_id, emoji) do update
  set active = excluded.active, updated_at = now()
  where r.active is distinct from excluded.active;
end;
$$;

-- Задача и связь создаются вместе. Блокировка сообщения не даёт двум людям создать две карточки.
create or replace function public.create_task_from_message(
  p_message uuid,
  p_project uuid,
  p_title text,
  p_assignee uuid,
  p_due_date date,
  p_command_key uuid
)
returns table (task_id uuid, task_number integer, already_existed boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_message public.messages;
  v_task uuid;
  v_number integer;
begin
  v_message := private.message_for_write(p_message);

  select t.id, t.number into v_task, v_number
  from public.message_tasks l join public.tasks t on t.id = l.task_id
  where l.message_id = p_message;
  if found then
    return query select v_task, v_number, true;
    return;
  end if;

  if not exists (
    select 1 from public.projects p
    where p.id = p_project and p.workspace_id = v_message.workspace_id
  ) then
    raise exception 'NOT_FOUND' using detail = 'project';
  end if;

  select c.task_id, c.task_number into v_task, v_number
  from public.create_task(p_project, p_title, '', 'todo', 'normal', p_assignee, p_due_date, p_command_key) c;
  insert into public.message_tasks (message_id, task_id, workspace_id, created_by)
  values (p_message, v_task, v_message.workspace_id, (select auth.uid()));
  return query select v_task, v_number, false;
end;
$$;

-- ---------------------------------------------------------------------------
-- Комментарии к задаче
-- ---------------------------------------------------------------------------

create or replace function public.add_task_comment(p_task uuid, p_body text, p_client_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.tasks;
  v_body text := btrim(coalesce(p_body, ''), E' \t\r\n');
  v_id uuid;
begin
  v_task := private.task_for_write(p_task);
  if p_client_id is null or char_length(v_body) not between 1 and 8000 then
    raise exception 'INVALID_INPUT' using detail = 'body';
  end if;
  insert into public.task_comments (workspace_id, task_id, author_id, body, client_id)
  values (v_task.workspace_id, p_task, (select auth.uid()), v_body, p_client_id)
  on conflict (author_id, client_id) do nothing
  returning id into v_id;
  if v_id is null then
    select c.id into v_id from public.task_comments c
    where c.author_id = (select auth.uid()) and c.client_id = p_client_id and c.task_id = p_task;
    if v_id is null then
      raise exception 'CONFLICT' using detail = 'idempotency_payload';
    end if;
  end if;
  return v_id;
end;
$$;

create or replace function public.delete_task_comment(p_comment uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_comment public.task_comments;
begin
  select * into v_comment from public.task_comments where id = p_comment;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  perform private.task_for_write(v_comment.task_id);
  if v_comment.author_id is distinct from (select auth.uid()) then
    raise exception 'FORBIDDEN';
  end if;
  update public.task_comments set body = '', deleted_at = coalesce(deleted_at, now())
  where id = p_comment;
end;
$$;

-- ---------------------------------------------------------------------------
-- Вложения: функции обработчика (service_role) и проверка доступа к скачиванию
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('attachments', 'attachments', false, 10485760,
        '{image/png,image/jpeg,image/webp,application/pdf}')
on conflict (id) do nothing;

-- Запись появляется до файла: объект без учёта возникнуть не может.
create or replace function public.register_upload(
  p_user uuid, p_channel uuid, p_name text, p_mime text, p_byte_size integer
)
returns table (upload_id uuid, storage_path text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := gen_random_uuid();
  v_path text;
  v_channel public.channels;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  v_channel := private.channel_for_write(p_channel);
  if (select count(*) from private.pending_uploads u
      where u.uploader_id = p_user and u.created_at > now() - interval '1 minute') >= 30 then
    raise exception 'RATE_LIMITED' using detail = '60';
  end if;
  v_path := v_channel.workspace_id || '/' || v_id || '/' || gen_random_uuid();
  insert into private.pending_uploads
    (id, workspace_id, channel_id, uploader_id, storage_path, name, mime, byte_size)
  values (v_id, v_channel.workspace_id, p_channel, p_user, v_path, p_name, p_mime, p_byte_size);
  return query select v_id, v_path;
end;
$$;

create or replace function public.finish_upload(p_upload uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update private.pending_uploads set stored = true where id = p_upload;
$$;

-- Пользователя определяет обработчик по проверенной сессии: членство, состояние файла и сообщения проверяются заново.
create or replace function public.attachment_access(p_user uuid, p_attachment uuid)
returns table (storage_path text, name text, mime text)
language sql
stable
security definer
set search_path = ''
as $$
  select a.storage_path, a.name, a.mime
  from public.attachments a
  join public.messages m on m.id = a.message_id and m.deleted_at is null
  join public.workspace_members w on w.workspace_id = a.workspace_id and w.user_id = p_user
  where a.id = p_attachment and a.state = 'active';
$$;

-- Порция на удаление: просроченные загрузки и файлы скрытых сообщений.
create or replace function public.take_storage_garbage(p_limit integer default 100)
returns table (storage_path text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from private.pending_uploads where expires_at <= now();
  return query
    update private.storage_garbage g
    set attempts = g.attempts + 1
    where g.storage_path in (
      select q.storage_path from private.storage_garbage q
      where not exists (
        select 1 from public.attachments a
        where a.storage_path = q.storage_path and a.state = 'active')
      order by q.attempts, q.created_at
      limit least(greatest(coalesce(p_limit, 100), 1), 1000)
      for update skip locked)
    returning g.storage_path;
end;
$$;

create or replace function public.confirm_storage_garbage(p_paths text[])
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.storage_garbage where storage_path = any (p_paths);
$$;

-- ---------------------------------------------------------------------------
-- Ежечасная уборка: Cron вызывает обработчик, адрес и ключ лежат в Vault
-- ---------------------------------------------------------------------------

create extension if not exists pg_cron;
create extension if not exists pg_net;

create or replace function public.configure_maintenance(p_url text, p_key text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from vault.secrets where name in ('maintenance_url', 'maintenance_key');
  perform vault.create_secret(p_url, 'maintenance_url');
  perform vault.create_secret(p_key, 'maintenance_key');
end;
$$;

create or replace function private.run_maintenance()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text := (select decrypted_secret from vault.decrypted_secrets where name = 'maintenance_url');
  v_key text := (select decrypted_secret from vault.decrypted_secrets where name = 'maintenance_key');
begin
  delete from private.command_keys where expires_at <= now();
  if v_url is null or v_key is null then
    return;
  end if;
  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object('content-type', 'application/json', 'x-maintenance-key', v_key),
    body := '{}'::jsonb
  );
end;
$$;

revoke all on function private.run_maintenance() from public, anon, authenticated;
select cron.schedule('teamspace-maintenance', '17 * * * *', 'select private.run_maintenance()');

-- ---------------------------------------------------------------------------
-- Права на выполнение
-- ---------------------------------------------------------------------------

revoke all on function
  public.create_channel(uuid, text, uuid),
  public.set_channel_archived(uuid, boolean),
  public.list_channels(uuid),
  public.mark_channel_read(uuid, uuid),
  public.send_message(uuid, uuid, text, uuid, uuid[]),
  public.edit_message(uuid, integer, text),
  public.hide_message(uuid, text),
  public.set_reaction(uuid, text, boolean),
  public.create_task_from_message(uuid, uuid, text, uuid, date, uuid),
  public.add_task_comment(uuid, text, uuid),
  public.delete_task_comment(uuid),
  public.register_upload(uuid, uuid, text, text, integer),
  public.finish_upload(uuid),
  public.attachment_access(uuid, uuid),
  public.take_storage_garbage(integer),
  public.confirm_storage_garbage(text[]),
  public.configure_maintenance(text, text)
from public, anon, authenticated;

grant execute on function
  public.create_channel(uuid, text, uuid),
  public.set_channel_archived(uuid, boolean),
  public.list_channels(uuid),
  public.mark_channel_read(uuid, uuid),
  public.send_message(uuid, uuid, text, uuid, uuid[]),
  public.edit_message(uuid, integer, text),
  public.hide_message(uuid, text),
  public.set_reaction(uuid, text, boolean),
  public.create_task_from_message(uuid, uuid, text, uuid, date, uuid),
  public.add_task_comment(uuid, text, uuid),
  public.delete_task_comment(uuid)
to authenticated;

grant execute on function
  public.register_upload(uuid, uuid, text, text, integer),
  public.finish_upload(uuid),
  public.attachment_access(uuid, uuid),
  public.take_storage_garbage(integer),
  public.confirm_storage_garbage(text[]),
  public.configure_maintenance(text, text)
to service_role;
