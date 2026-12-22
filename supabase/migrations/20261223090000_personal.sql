-- Этап 6: уведомления, напоминания, поиск, присутствие, аватары (разделы 5.5, 7.3, 8 и 9.2 ТЗ).

create extension if not exists pg_trgm with schema extensions;

-- ---------------------------------------------------------------------------
-- Уведомления
-- ---------------------------------------------------------------------------

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  recipient_id uuid not null,
  actor_id uuid references auth.users (id) on delete set null,
  kind text not null check (kind in ('assignment', 'mention', 'reply', 'due', 'unassigned')),
  task_id uuid,
  message_id uuid,
  -- Число задач без исполнителя после ухода участника.
  amount integer,
  event_key text not null,
  read_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  constraint notifications_event_unique unique (recipient_id, event_key),
  constraint notifications_object_check check (
    case kind
      when 'unassigned' then amount is not null and task_id is null and message_id is null
      when 'assignment' then task_id is not null and message_id is null
      when 'due' then task_id is not null and message_id is null
      else message_id is not null and task_id is null
    end),
  -- С уходом из пространства уведомления получателя удаляются.
  foreign key (workspace_id, recipient_id)
    references public.workspace_members (workspace_id, user_id) on delete cascade,
  foreign key (workspace_id, task_id) references public.tasks (workspace_id, id) on delete cascade,
  foreign key (workspace_id, message_id)
    references public.messages (workspace_id, id) on delete cascade
);
create index notifications_feed_idx
  on public.notifications (recipient_id, workspace_id, created_at desc, id desc);
create index notifications_unread_idx
  on public.notifications (recipient_id, workspace_id) where read_at is null;
create index notifications_task_idx on public.notifications (task_id) where task_id is not null;
create index notifications_message_idx on public.notifications (message_id) where message_id is not null;

-- Строка есть только у изменённых настроек: по умолчанию всё включено.
create table public.notification_preferences (
  workspace_id uuid not null,
  user_id uuid not null,
  kind text not null check (kind in ('assignment', 'mention', 'reply', 'due')),
  enabled boolean not null,
  primary key (user_id, workspace_id, kind),
  foreign key (workspace_id, user_id)
    references public.workspace_members (workspace_id, user_id) on delete cascade
);

-- Недавно открытые документы для раздела «Сегодня».
create table public.document_visits (
  workspace_id uuid not null,
  user_id uuid not null,
  document_id uuid not null,
  visited_at timestamptz not null default now(),
  primary key (user_id, document_id),
  foreign key (workspace_id, user_id)
    references public.workspace_members (workspace_id, user_id) on delete cascade,
  foreign key (workspace_id, document_id)
    references public.documents (workspace_id, id) on delete cascade
);
create index document_visits_recent_idx
  on public.document_visits (user_id, workspace_id, visited_at desc);

alter table public.notifications enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.document_visits enable row level security;
revoke all on public.notifications, public.notification_preferences, public.document_visits
  from anon, authenticated;
grant select on public.notifications, public.notification_preferences, public.document_visits
  to authenticated;

create policy notifications_select on public.notifications for select to authenticated
  using (recipient_id = (select auth.uid()) and private.is_member(workspace_id));
create policy notification_preferences_select on public.notification_preferences
  for select to authenticated
  using (user_id = (select auth.uid()) and private.is_member(workspace_id));
create policy document_visits_select on public.document_visits for select to authenticated
  using (user_id = (select auth.uid()) and private.is_member(workspace_id));

alter publication supabase_realtime add table
  public.notifications, public.workspaces, public.workspace_members, public.projects;

-- Одно событие — одно уведомление. Настройка проверяется до записи.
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

create or replace function private.notify_assignment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.assignee_id is not null
     and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id) then
    perform private.notify(new.workspace_id, new.assignee_id, 'assignment', (select auth.uid()),
      new.id, null, 'assignment:' || new.id || ':' || new.revision);
  end if;
  return null;
end;
$$;
create trigger tasks_notify_assignment
  after insert or update of assignee_id on public.tasks
  for each row execute function private.notify_assignment();

-- Ответ получают автор ветки и адресат ответа.
create or replace function private.notify_reply()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_root uuid := (select m.author_id from public.messages m where m.id = new.parent_id);
begin
  perform private.notify(new.workspace_id, v_root, 'reply', new.author_id,
    null, new.id, 'message:' || new.id);
  if new.reply_to_user_id is distinct from v_root then
    perform private.notify(new.workspace_id, new.reply_to_user_id, 'reply', new.author_id,
      null, new.id, 'message:' || new.id);
  end if;
  return null;
end;
$$;
create trigger messages_notify_reply after insert on public.messages
  for each row when (new.parent_id is not null) execute function private.notify_reply();

create or replace function private.notify_mention()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.notify(new.workspace_id, new.user_id, 'mention',
    (select m.author_id from public.messages m where m.id = new.message_id),
    null, new.message_id, 'message:' || new.message_id);
  return null;
end;
$$;
create trigger message_mentions_notify after insert on public.message_mentions
  for each row execute function private.notify_mention();

-- Скрытое сообщение больше не требует внимания.
create or replace function private.settle_hidden_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.notifications set read_at = now() where message_id = new.id and read_at is null;
  return null;
end;
$$;
create trigger messages_settle_hidden after update of deleted_at on public.messages
  for each row when (new.deleted_at is not null and old.deleted_at is null)
  execute function private.settle_hidden_message();

-- Уход участника: к снятию с задач добавлено уведомление управляющих (раздел 2 ТЗ).
-- То же происходит, когда участник становится наблюдателем и больше не может работать с задачами.
create or replace function private.unassign_removed_member()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if not exists (select 1 from public.workspaces w where w.id = old.workspace_id) then
    return old;
  end if;
  perform 1 from public.projects p
  where p.workspace_id = old.workspace_id
    and exists (select 1 from public.tasks t where t.project_id = p.id and t.assignee_id = old.user_id)
  order by p.id
  for update;

  with changed as (
    update public.tasks t
    set assignee_id = null, revision = t.revision + 1
    where t.workspace_id = old.workspace_id and t.assignee_id = old.user_id and t.status <> 'done'
    returning t.id, t.workspace_id, t.project_id, t.revision
  ), logged as (
    insert into public.task_events (workspace_id, task_id, actor_id, event_type, previous_value, next_value, task_revision)
    select c.workspace_id, c.id, (select auth.uid()), 'assignee', to_jsonb(old.user_id), null, c.revision
    from changed c
  )
  -- В архивных проектах новый исполнитель не нужен.
  select count(*) into v_count
  from changed c join public.projects p on p.id = c.project_id and p.archived_at is null;

  if v_count > 0 then
    insert into public.notifications (workspace_id, recipient_id, actor_id, kind, amount, event_key)
    select old.workspace_id, m.user_id, (select auth.uid()), 'unassigned', v_count,
           'unassigned:' || old.user_id || ':' || txid_current()
    from public.workspace_members m
    where m.workspace_id = old.workspace_id and m.role in ('owner', 'admin')
      and m.user_id <> old.user_id
    on conflict do nothing;
  end if;
  return old;
end;
$$;
create trigger workspace_members_unassign_viewer
  after update of role on public.workspace_members
  for each row when (new.role = 'viewer' and old.role <> 'viewer')
  execute function private.unassign_removed_member();

create or replace function public.mark_notifications(
  p_workspace uuid, p_ids uuid[] default null, p_read boolean default true
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if private.member_role(p_workspace) is null then
    raise exception 'NOT_FOUND';
  end if;
  -- Без списка отмечаются все: так работает «Прочитать всё».
  update public.notifications n
  set read_at = case when p_read then now() end
  where n.workspace_id = p_workspace and n.recipient_id = (select auth.uid())
    and (p_ids is null or n.id = any (p_ids))
    and (n.read_at is null) = p_read;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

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
  if p_enabled is null or coalesce(p_kind, '') not in ('assignment', 'mention', 'reply', 'due') then
    raise exception 'INVALID_INPUT' using detail = 'field';
  end if;
  insert into public.notification_preferences (workspace_id, user_id, kind, enabled)
  values (p_workspace, (select auth.uid()), p_kind, p_enabled)
  on conflict (user_id, workspace_id, kind) do update set enabled = excluded.enabled;
end;
$$;

create or replace function public.visit_document(p_document uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_workspace uuid := (select d.workspace_id from public.documents d where d.id = p_document);
begin
  if v_workspace is null or private.member_role(v_workspace) is null then
    raise exception 'NOT_FOUND';
  end if;
  insert into public.document_visits (workspace_id, user_id, document_id)
  values (v_workspace, (select auth.uid()), p_document)
  on conflict (user_id, document_id) do update set visited_at = now();
end;
$$;

-- ---------------------------------------------------------------------------
-- Напоминания и состояние фоновых заданий
-- ---------------------------------------------------------------------------

create table private.job_runs (
  job text primary key,
  last_success_at timestamptz,
  last_error_at timestamptz,
  -- Только код SQLSTATE: текст ошибки может содержать данные.
  last_error_code text
);
alter table private.job_runs enable row level security;
revoke all on private.job_runs from public, anon, authenticated;
insert into private.job_runs (job, last_success_at) values ('reminders', now()), ('maintenance', now());

create index tasks_reminders_idx on public.tasks (workspace_id, due_date)
  where assignee_id is not null and status <> 'done';
create index tasks_mine_idx on public.tasks (assignee_id, workspace_id, due_date)
  where assignee_id is not null;

-- С 09:00 по времени пространства и до конца того же дня. Ключ события не даёт повториться.
create or replace function private.send_due_reminders(p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row record;
  v_before bigint := (select count(*) from public.notifications where kind = 'due');
begin
  for v_row in
    select t.id, t.workspace_id, t.assignee_id, t.due_date
    from public.workspaces w
    join public.tasks t on t.workspace_id = w.id
      and t.due_date = (p_now at time zone w.timezone)::date
      and t.assignee_id is not null and t.status <> 'done'
    join public.projects p on p.id = t.project_id and p.archived_at is null
    where w.archived_at is null and (p_now at time zone w.timezone)::time >= time '09:00'
      and not exists (
        select 1 from public.notifications n
        where n.recipient_id = t.assignee_id and n.event_key = 'due:' || t.id || ':' || t.due_date)
  loop
    perform private.notify(v_row.workspace_id, v_row.assignee_id, 'due', null, v_row.id, null,
      'due:' || v_row.id || ':' || v_row.due_date);
  end loop;
  return (select count(*) from public.notifications where kind = 'due') - v_before;
end;
$$;

create or replace function private.run_job(p_job text, p_command text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    execute p_command;
    insert into private.job_runs as j (job, last_success_at) values (p_job, now())
    on conflict (job) do update set last_success_at = now();
  exception when others then
    insert into private.job_runs as j (job, last_error_at, last_error_code)
    values (p_job, now(), sqlstate)
    on conflict (job) do update set last_error_at = now(), last_error_code = excluded.last_error_code;
  end;
end;
$$;

-- Уборка по срокам хранения из раздела 8.2: приглашения 30 дней, журнал 90 дней.
create or replace function private.purge_expired()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.invites where expires_at < now() - interval '30 days';
  delete from private.audit_events where created_at < now() - interval '90 days';
  delete from public.notifications where created_at < now() - interval '180 days';
$$;

select cron.unschedule('teamspace-maintenance');
select cron.schedule('teamspace-maintenance', '17 * * * *', $$
  select private.run_job('maintenance', 'select private.purge_expired(), private.run_maintenance()')
$$);
select cron.schedule('teamspace-reminders', '*/5 * * * *', $$
  select private.run_job('reminders', 'select private.send_due_reminders()')
$$);

-- Диагностика для владельца и администратора: задержка заданий и зависшие загрузки.
create or replace function public.operator_status(p_workspace uuid)
returns table (reminders_at timestamptz, reminders_late boolean, maintenance_at timestamptz,
  maintenance_late boolean, stuck_uploads integer)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_workspace_role(p_workspace, '{owner,admin}', true);
  return query
    select r.last_success_at, r.last_success_at is null or r.last_success_at < now() - interval '15 minutes',
           m.last_success_at, m.last_success_at is null or m.last_success_at < now() - interval '2 hours',
           (select count(*)::integer from private.pending_uploads u
            where u.workspace_id = p_workspace and u.expires_at < now() - interval '2 hours')
    from private.job_runs r, private.job_runs m
    where r.job = 'reminders' and m.job = 'maintenance';
end;
$$;

-- ---------------------------------------------------------------------------
-- Поиск
-- ---------------------------------------------------------------------------

-- Отдельная таблица: готовый вектор ускоряет ранжирование и не попадает в события Realtime.
create table private.search_entries (
  object_id uuid primary key,
  kind text not null check (kind in ('task', 'message', 'document')),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  project_id uuid,
  channel_id uuid,
  author_id uuid,
  number integer,
  title text not null default '',
  vector tsvector not null,
  updated_at timestamptz not null
);
create index search_entries_vector_idx on private.search_entries using gin (vector);
create index search_entries_title_idx on private.search_entries
  using gin (title extensions.gin_trgm_ops);
create index search_entries_recent_idx on private.search_entries (workspace_id, updated_at desc);
create index search_entries_number_idx on private.search_entries (workspace_id, number)
  where number is not null;
alter table private.search_entries enable row level security;
revoke all on private.search_entries from public, anon, authenticated;

-- Один вид слов для индекса и запроса: без знаков, «ё» как «е». Предел 250 тысяч символов
-- не даёт очень длинному документу превысить размер tsvector и сорвать сохранение.
create or replace function private.search_words(p_text text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select regexp_replace(
    translate(lower(left(coalesce(p_text, ''), 250000)), 'ё', 'е'), '[^[:alnum:]]+', ' ', 'g');
$$;

create or replace function private.index_task()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.search_entries as s
    (object_id, kind, workspace_id, project_id, author_id, number, title, vector, updated_at)
  values (new.id, 'task', new.workspace_id, new.project_id, new.created_by, new.number,
    btrim(private.search_words(new.title)),
    setweight(to_tsvector('russian', private.search_words(new.title)), 'A')
      || setweight(to_tsvector('russian', private.search_words(new.description)), 'C'),
    new.updated_at)
  on conflict (object_id) do update
  set title = excluded.title, vector = excluded.vector, updated_at = excluded.updated_at;
  return null;
end;
$$;

create or replace function private.index_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.deleted_at is not null then
    delete from private.search_entries where object_id = new.id;
    return null;
  end if;
  insert into private.search_entries
    (object_id, kind, workspace_id, project_id, channel_id, author_id, vector, updated_at)
  values (new.id, 'message', new.workspace_id,
    (select c.project_id from public.channels c where c.id = new.channel_id),
    new.channel_id, new.author_id,
    setweight(to_tsvector('russian',
      private.search_words(regexp_replace(new.body, '<@[0-9a-f-]{36}>', ' ', 'g'))), 'B'),
    new.created_at)
  on conflict (object_id) do update set vector = excluded.vector;
  return null;
end;
$$;

create or replace function private.index_document()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.search_entries
    (object_id, kind, workspace_id, project_id, author_id, title, vector, updated_at)
  values (new.id, 'document', new.workspace_id, new.project_id, new.created_by,
    btrim(private.search_words(new.title)),
    setweight(to_tsvector('russian', private.search_words(new.title)), 'A')
      || setweight(to_tsvector('russian', private.search_words(new.plain_text)), 'B'),
    new.updated_at)
  on conflict (object_id) do update
  set project_id = excluded.project_id, title = excluded.title, vector = excluded.vector,
      updated_at = excluded.updated_at;
  return null;
end;
$$;

create or replace function private.unindex()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from private.search_entries where object_id = old.id;
  return null;
end;
$$;

create trigger tasks_index after insert or update of title, description on public.tasks
  for each row execute function private.index_task();
create trigger tasks_unindex after delete on public.tasks
  for each row execute function private.unindex();
create trigger messages_index after insert or update of body, deleted_at on public.messages
  for each row execute function private.index_message();
create trigger messages_unindex after delete on public.messages
  for each row execute function private.unindex();
create trigger documents_index after insert or update of title, plain_text, project_id
  on public.documents for each row execute function private.index_document();
create trigger documents_unindex after delete on public.documents
  for each row execute function private.unindex();

-- Существующие записи попадают в индекс тем же триггером. Время изменения и события не трогаем.
alter table public.tasks disable trigger tasks_touch_updated_at;
update public.tasks set title = title;
alter table public.tasks enable trigger tasks_touch_updated_at;
update public.messages set body = body;
update public.documents set title = title;

create or replace function private.search_query(p_query text)
returns tsquery
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_words text[] := (regexp_split_to_array(btrim(private.search_words(p_query)), ' '))[1:10];
  v_query tsquery := ''::tsquery;
  v_part tsquery;
  v_word text;
begin
  foreach v_word in array v_words loop
    if v_word <> '' then
      -- Служебные слова словарь отбрасывает: они не должны обнулять запрос.
      v_part := to_tsquery('russian', quote_literal(v_word)
        || case when v_word = v_words[cardinality(v_words)] then ':*' else '' end);
      if numnode(v_part) > 0 then
        v_query := case when numnode(v_query) = 0 then v_part else v_query && v_part end;
      end if;
    end if;
  end loop;
  return v_query;
end;
$$;

-- Упоминания в выдаче заменяются именами.
create or replace function private.readable_message(p_body text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_text text := p_body;
  v_hit text[];
begin
  for v_hit in select distinct regexp_matches(p_body, '<@([0-9a-f-]{36})>', 'g') loop
    v_text := replace(v_text, '<@' || v_hit[1] || '>', '@' || coalesce(
      (select p.display_name from public.profiles p where p.user_id::text = v_hit[1]), 'участник'));
  end loop;
  return v_text;
end;
$$;

-- Порядок: точный номер, совпадение в названии, релевантность текста, свежесть.
-- Фрагменты строятся только для строк, прошедших проверку пространства и попавших на страницу.
create or replace function public.search_workspace(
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
  updated_at timestamptz, archived boolean, cursor jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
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
    m.channel_id, c.name, m.parent_id, g.at,
    coalesce(p.archived_at, d.archived_at, c.archived_at) is not null,
    jsonb_build_array(g.rank, g.score, g.at, g.id)
  from page g
  left join public.tasks t on g.kind = 'task' and t.id = g.id
  left join public.documents d on g.kind = 'document' and d.id = g.id
  left join public.messages m on g.kind = 'message' and m.id = g.id
  left join public.channels c on c.id = m.channel_id
  left join public.projects p on p.id = coalesce(t.project_id, d.project_id, c.project_id)
  order by g.rank desc, g.score desc, g.at desc, g.id desc;
end;
$$;

-- ---------------------------------------------------------------------------
-- Присутствие: приватная тема меняется при каждом уходе участника
-- ---------------------------------------------------------------------------

alter table public.workspaces add column presence_topic uuid not null default gen_random_uuid();

create or replace function private.can_use_topic(p_topic text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.workspaces w
    where p_topic = 'presence:' || w.id || ':' || w.presence_topic and private.is_member(w.id));
$$;

create policy presence_read on realtime.messages for select to authenticated
  using (extension in ('presence', 'broadcast') and private.can_use_topic((select realtime.topic())));
create policy presence_write on realtime.messages for insert to authenticated
  with check (extension in ('presence', 'broadcast') and private.can_use_topic((select realtime.topic())));

create or replace function private.rotate_presence_topic()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_topic uuid := (select w.presence_topic from public.workspaces w where w.id = old.workspace_id);
begin
  if v_topic is null then
    return null;
  end if;
  update public.workspaces set presence_topic = gen_random_uuid() where id = old.workspace_id;
  -- Последний сигнал в старую тему без содержимого: каждый клиент заново проверит свой доступ.
  perform realtime.send('{}'::jsonb, 'members', 'presence:' || old.workspace_id || ':' || v_topic, true);
  return null;
end;
$$;
create trigger workspace_members_rotate_topic after delete on public.workspace_members
  for each row execute function private.rotate_presence_topic();

-- ---------------------------------------------------------------------------
-- Аватары
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 2097152, '{image/png,image/jpeg,image/webp}')
on conflict (id) do nothing;

create or replace function private.can_see_avatar(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.avatar_path = p_path
      and (p.user_id = (select auth.uid()) or exists (
        select 1 from public.workspace_members a
        join public.workspace_members b on b.workspace_id = a.workspace_id
        where a.user_id = (select auth.uid()) and b.user_id = p.user_id)));
$$;
create unique index profiles_avatar_idx on public.profiles (avatar_path) where avatar_path is not null;

create policy avatars_read on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and private.can_see_avatar(name));

alter table private.storage_garbage add column bucket text not null default 'attachments';

-- Вызывает обработчик файлов после проверки изображения. Прежний файл встаёт в очередь удаления.
create or replace function public.set_avatar(p_user uuid, p_path text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old text;
begin
  select p.avatar_path into v_old from public.profiles p where p.user_id = p_user for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  update public.profiles set avatar_path = p_path where user_id = p_user;
  if v_old is not null and v_old is distinct from p_path then
    insert into private.storage_garbage (storage_path, bucket) values (v_old, 'avatars')
    on conflict do nothing;
  end if;
end;
$$;

drop function public.take_storage_garbage(integer);
create function public.take_storage_garbage(p_limit integer default 100)
returns table (storage_path text, bucket text)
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
        and not exists (select 1 from public.profiles p where p.avatar_path = q.storage_path)
      order by q.attempts, q.created_at
      limit least(greatest(coalesce(p_limit, 100), 1), 1000)
      for update skip locked)
    returning g.storage_path, g.bucket;
end;
$$;

drop function public.list_members(uuid);
create function public.list_members(p_workspace uuid)
returns table (user_id uuid, display_name text, role public.workspace_role, joined_at timestamptz,
  avatar_path text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if private.member_role(p_workspace) is null then
    raise exception 'NOT_FOUND';
  end if;
  return query
    select m.user_id, p.display_name, m.role, m.joined_at, p.avatar_path
    from public.workspace_members m
    join public.profiles p on p.user_id = m.user_id
    where m.workspace_id = p_workspace
    order by (m.role = 'owner') desc, (m.role = 'admin') desc, p.display_name;
end;
$$;

-- ---------------------------------------------------------------------------
-- Права на выполнение
-- ---------------------------------------------------------------------------

revoke all on function
  private.notify(uuid, uuid, text, uuid, uuid, uuid, text), private.notify_assignment(),
  private.notify_reply(), private.notify_mention(), private.settle_hidden_message(),
  private.send_due_reminders(timestamptz), private.run_job(text, text), private.purge_expired(),
  private.search_words(text), private.index_task(), private.index_message(),
  private.index_document(), private.unindex(), private.search_query(text),
  private.readable_message(text), private.rotate_presence_topic(),
  private.can_use_topic(text), private.can_see_avatar(text),
  public.mark_notifications(uuid, uuid[], boolean),
  public.set_notification_preference(uuid, text, boolean),
  public.visit_document(uuid), public.operator_status(uuid),
  public.search_workspace(uuid, text, text[], uuid, uuid, uuid, jsonb, integer),
  public.set_avatar(uuid, text), public.take_storage_garbage(integer), public.list_members(uuid)
from public, anon, authenticated;

grant execute on function private.can_use_topic(text), private.can_see_avatar(text) to authenticated;
grant execute on function
  public.mark_notifications(uuid, uuid[], boolean),
  public.set_notification_preference(uuid, text, boolean),
  public.visit_document(uuid), public.operator_status(uuid),
  public.search_workspace(uuid, text, text[], uuid, uuid, uuid, jsonb, integer),
  public.list_members(uuid)
to authenticated;
grant execute on function public.set_avatar(uuid, text), public.take_storage_garbage(integer)
to service_role;

-- ---------------------------------------------------------------------------
-- Избранные проекты и пример для первого запуска
-- ---------------------------------------------------------------------------

create table public.project_favorites (
  workspace_id uuid not null,
  user_id uuid not null,
  project_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, project_id),
  foreign key (workspace_id, user_id)
    references public.workspace_members (workspace_id, user_id) on delete cascade,
  foreign key (workspace_id, project_id)
    references public.projects (workspace_id, id) on delete cascade
);
create index project_favorites_project_idx on public.project_favorites (project_id);
alter table public.project_favorites enable row level security;
revoke all on public.project_favorites from anon, authenticated;
grant select on public.project_favorites to authenticated;
create policy project_favorites_select on public.project_favorites for select to authenticated
  using (user_id = (select auth.uid()) and private.is_member(workspace_id));

create or replace function public.set_project_favorite(p_project uuid, p_favorite boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_workspace uuid := (select p.workspace_id from public.projects p where p.id = p_project);
begin
  if v_workspace is null or private.member_role(v_workspace) is null then
    raise exception 'NOT_FOUND';
  end if;
  if p_favorite then
    insert into public.project_favorites (workspace_id, user_id, project_id)
    values (v_workspace, (select auth.uid()), p_project)
    on conflict do nothing;
  else
    delete from public.project_favorites
    where user_id = (select auth.uid()) and project_id = p_project;
  end if;
end;
$$;

-- Пример создаётся только по явному выбору и теми же командами, что и обычная работа.
create or replace function public.create_sample_project(p_workspace uuid, p_command_key uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_hash text := md5(p_workspace::text);
  v_project uuid;
  v_task uuid;
  v_document uuid;
  v_today date;
  v_item text;
begin
  perform private.require_workspace_role(p_workspace, '{owner,admin}', false);
  v_project := private.command_replay('create_sample', p_command_key, v_hash);
  if v_project is not null then
    return v_project;
  end if;
  select (now() at time zone w.timezone)::date into v_today
  from public.workspaces w where w.id = p_workspace;

  v_project := public.create_project(p_workspace, 'WEB', 'Запуск сайта', 'blue',
    'Пример проекта. Меняйте его как угодно или отправьте в архив.', v_actor, gen_random_uuid());

  perform public.create_task(v_project, 'Согласовать макет главной страницы', '', 'done', 'normal',
    v_actor, v_today - 2, gen_random_uuid());
  perform public.create_task(v_project, 'Проверить форму оплаты', 'Пройти оплату тестовой картой.',
    'review', 'high', v_actor, v_today + 1, gen_random_uuid());
  perform public.create_task(v_project, 'Сократить меню до пяти разделов', '', 'in_progress', 'normal',
    v_actor, v_today + 3, gen_random_uuid());
  perform public.create_task(v_project, 'Подготовить тексты раздела «Доставка»', '', 'todo', 'low',
    null, null, gen_random_uuid());
  select c.task_id into v_task from public.create_task(v_project,
    'Показать кнопку оформления заказа на телефоне',
    'На узком экране кнопка скрывается за нижней панелью.', 'todo', 'urgent',
    v_actor, v_today, gen_random_uuid()) c;
  foreach v_item in array array['Экран 360 px', 'Открытая клавиатура', 'Увеличенный шрифт'] loop
    perform public.add_checklist_item(v_task, v_item);
  end loop;

  v_document := public.create_document(p_workspace, v_project, null, 'Оформление заказа на телефоне',
    jsonb_build_object('type', 'doc', 'content', jsonb_build_array(
      jsonb_build_object('type', 'heading', 'attrs', jsonb_build_object('level', 2),
        'content', jsonb_build_array(jsonb_build_object('type', 'text', 'text', 'Что проверяем'))),
      jsonb_build_object('type', 'paragraph', 'content', jsonb_build_array(jsonb_build_object(
        'type', 'text', 'text',
        'Кнопка оформления видна на узком экране, при открытой клавиатуре и при увеличенном шрифте.'))))),
    gen_random_uuid());
  perform public.link_task_document(v_task, v_document);
  perform public.send_message(c.id, null,
    'На телефоне кнопка оформления заказа скрывается за нижней панелью.', gen_random_uuid())
  from public.channels c where c.project_id = v_project;

  perform private.command_store('create_sample', p_command_key, v_hash, v_project);
  return v_project;
end;
$$;

revoke all on function public.set_project_favorite(uuid, boolean),
  public.create_sample_project(uuid, uuid) from public, anon, authenticated;
grant execute on function public.set_project_favorite(uuid, boolean),
  public.create_sample_project(uuid, uuid) to authenticated;
