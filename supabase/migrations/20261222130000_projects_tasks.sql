-- Этап 3: проекты, каналы проектов, задачи, метки, чек-лист и история (раздел 5.2 и 7 ТЗ).
-- Все записи выполняются RPC. Блокировка проекта берётся первой во всех командах задач,
-- поэтому номера задач и позиции в колонках не конкурируют между собой и не образуют тупиков.

-- ---------------------------------------------------------------------------
-- Типы
-- ---------------------------------------------------------------------------

create type public.task_status as enum ('todo', 'in_progress', 'review', 'done');
create type public.task_priority as enum ('low', 'normal', 'high', 'urgent');

-- ---------------------------------------------------------------------------
-- Проекты
-- ---------------------------------------------------------------------------

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  key text not null check (key ~ '^[A-Z][A-Z0-9]{1,7}$'),
  name text not null check (char_length(name) between 1 and 80),
  description text not null default '' check (char_length(description) <= 2000),
  color text not null check (color in ('blue', 'green', 'amber', 'rose', 'violet', 'slate')),
  lead_id uuid,
  next_task_number integer not null default 1 check (next_task_number >= 1),
  archived_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  revision integer not null default 1,
  constraint projects_workspace_id_key unique (workspace_id, id),
  constraint projects_key_unique unique (workspace_id, key),
  constraint projects_lead_fkey foreign key (workspace_id, lead_id)
    references public.workspace_members (workspace_id, user_id) on delete set null (lead_id)
);

create trigger projects_touch_updated_at
  before update on public.projects
  for each row execute function public.touch_updated_at();

-- Ключ фиксируется после создания: номера задач уже привязаны к нему.
create or replace function private.projects_freeze_key()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.key is distinct from old.key then
    raise exception 'INVALID_INPUT' using detail = 'key_immutable';
  end if;
  return new;
end;
$$;

create trigger projects_freeze_key
  before update on public.projects
  for each row execute function private.projects_freeze_key();

-- Канал проекта: связан с проектом и с пространством составным ключом.
alter table public.channels
  add column project_id uuid,
  add constraint channels_project_fkey foreign key (workspace_id, project_id)
    references public.projects (workspace_id, id) on delete cascade,
  add constraint channels_kind_project_check check ((kind = 'project') = (project_id is not null));

create unique index channels_one_per_project
  on public.channels (project_id)
  where project_id is not null;

-- ---------------------------------------------------------------------------
-- Задачи и связанные таблицы
-- ---------------------------------------------------------------------------

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  project_id uuid not null,
  number integer not null check (number >= 1),
  title text not null check (char_length(title) between 1 and 160),
  description text not null default '' check (char_length(description) <= 20000),
  status public.task_status not null default 'todo',
  position double precision not null,
  priority public.task_priority not null default 'normal',
  assignee_id uuid,
  due_date date,
  completed_at timestamptz,
  completed_by uuid references auth.users (id) on delete set null,
  revision integer not null default 1,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tasks_workspace_id_key unique (workspace_id, id),
  constraint tasks_number_unique unique (project_id, number),
  constraint tasks_project_fkey foreign key (workspace_id, project_id)
    references public.projects (workspace_id, id) on delete cascade,
  constraint tasks_assignee_fkey foreign key (workspace_id, assignee_id)
    references public.workspace_members (workspace_id, user_id) on delete set null (assignee_id),
  constraint tasks_completion_check check ((status = 'done') = (completed_at is not null))
);

create index tasks_board_idx on public.tasks (project_id, status, position);
create index tasks_assignee_idx on public.tasks (project_id, assignee_id) where assignee_id is not null;
create index tasks_due_idx on public.tasks (project_id, due_date) where due_date is not null;
create index tasks_updated_idx on public.tasks (project_id, updated_at desc, id);

create trigger tasks_touch_updated_at
  before update on public.tasks
  for each row execute function public.touch_updated_at();

create table public.labels (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  project_id uuid not null,
  name text not null check (char_length(name) between 1 and 40),
  color text not null check (color in ('blue', 'green', 'amber', 'rose', 'violet', 'slate')),
  created_at timestamptz not null default now(),
  constraint labels_workspace_id_key unique (workspace_id, id),
  constraint labels_project_name_unique unique (project_id, name),
  constraint labels_project_fkey foreign key (workspace_id, project_id)
    references public.projects (workspace_id, id) on delete cascade
);

create table public.task_labels (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  task_id uuid not null,
  label_id uuid not null,
  primary key (task_id, label_id),
  constraint task_labels_task_fkey foreign key (workspace_id, task_id)
    references public.tasks (workspace_id, id) on delete cascade,
  constraint task_labels_label_fkey foreign key (workspace_id, label_id)
    references public.labels (workspace_id, id) on delete cascade
);

create table public.checklist_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  task_id uuid not null,
  title text not null check (char_length(title) between 1 and 200),
  done boolean not null default false,
  position double precision not null,
  created_at timestamptz not null default now(),
  constraint checklist_items_task_fkey foreign key (workspace_id, task_id)
    references public.tasks (workspace_id, id) on delete cascade
);

create index checklist_items_task_idx on public.checklist_items (task_id, position);

create table public.task_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  task_id uuid not null,
  actor_id uuid references auth.users (id) on delete set null,
  event_type text not null check (
    event_type in ('created', 'title', 'description', 'status', 'assignee', 'due_date',
                   'priority', 'completed', 'reopened', 'labels')
  ),
  previous_value jsonb,
  next_value jsonb,
  task_revision integer not null,
  created_at timestamptz not null default now(),
  constraint task_events_task_fkey foreign key (workspace_id, task_id)
    references public.tasks (workspace_id, id) on delete cascade
);

create index task_events_task_idx on public.task_events (task_id, created_at, id);

-- ---------------------------------------------------------------------------
-- Права на чтение: только члены пространства (включая наблюдателей)
-- ---------------------------------------------------------------------------

alter table public.projects enable row level security;
alter table public.tasks enable row level security;
alter table public.labels enable row level security;
alter table public.task_labels enable row level security;
alter table public.checklist_items enable row level security;
alter table public.task_events enable row level security;

create policy projects_select_member on public.projects for select to authenticated
  using (private.is_member(workspace_id));
create policy tasks_select_member on public.tasks for select to authenticated
  using (private.is_member(workspace_id));
create policy labels_select_member on public.labels for select to authenticated
  using (private.is_member(workspace_id));
create policy task_labels_select_member on public.task_labels for select to authenticated
  using (private.is_member(workspace_id));
create policy checklist_items_select_member on public.checklist_items for select to authenticated
  using (private.is_member(workspace_id));
create policy task_events_select_member on public.task_events for select to authenticated
  using (private.is_member(workspace_id));

grant select on public.projects, public.tasks, public.labels, public.task_labels,
  public.checklist_items, public.task_events to authenticated;

-- Прогресс считается по задачам и нигде не хранится. security_invoker сохраняет RLS читателя.
create view public.project_progress
with (security_invoker = true)
as
  select t.workspace_id,
         t.project_id,
         (count(*) filter (where t.status = 'done'))::integer as done_count,
         count(*)::integer as total_count
  from public.tasks t
  group by t.workspace_id, t.project_id;

revoke all on public.project_progress from public, anon, authenticated;
grant select on public.project_progress to authenticated;

-- ---------------------------------------------------------------------------
-- Внутренние помощники
-- ---------------------------------------------------------------------------

-- Ответ на повтор команды. Возвращает результат первого вызова или null.
create or replace function private.command_replay(p_action text, p_key uuid, p_hash text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_row private.command_keys%rowtype;
begin
  perform pg_advisory_xact_lock(hashtextextended(v_actor::text || ':' || p_action || ':' || p_key::text, 0));
  select * into v_row from private.command_keys
  where actor_id = v_actor and action = p_action and key = p_key;
  if not found then
    return null;
  end if;
  if v_row.payload_hash <> p_hash then
    raise exception 'CONFLICT' using detail = 'idempotency_payload';
  end if;
  return v_row.result_id;
end;
$$;

create or replace function private.command_store(p_action text, p_key uuid, p_hash text, p_result uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into private.command_keys (actor_id, action, key, payload_hash, result_id)
  values ((select auth.uid()), p_action, p_key, p_hash, p_result);
$$;

create or replace function private.workspace_is_archived(p_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.workspaces w where w.id = p_workspace and w.archived_at is not null
  );
$$;

-- Исполнителем может быть только участник с правом редактирования (раздел 2 ТЗ).
create or replace function private.assert_assignee(p_workspace uuid, p_user uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_user is not null and not exists (
    select 1 from public.workspace_members m
    where m.workspace_id = p_workspace and m.user_id = p_user and m.role <> 'viewer'
  ) then
    raise exception 'INVALID_INPUT' using detail = 'assignee';
  end if;
end;
$$;

-- Проект для записи: роль не ниже участника, проект не в архиве.
-- Для посторонних объект неотличим от отсутствующего (NOT_FOUND).
create or replace function private.project_for_write(p_project uuid)
returns public.projects
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project public.projects;
  v_role public.workspace_role;
begin
  if (select auth.uid()) is null then
    raise exception 'SESSION_EXPIRED';
  end if;
  select * into v_project from public.projects where id = p_project for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  v_role := private.member_role(v_project.workspace_id);
  if v_role is null then
    raise exception 'NOT_FOUND';
  end if;
  if v_role = 'viewer' then
    raise exception 'FORBIDDEN';
  end if;
  if v_project.archived_at is not null or private.workspace_is_archived(v_project.workspace_id) then
    raise exception 'FORBIDDEN' using detail = 'archived';
  end if;
  return v_project;
end;
$$;

-- Задача для записи: блокировка проекта берётся раньше, чем строка задачи.
create or replace function private.task_for_write(p_task uuid)
returns public.tasks
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.tasks;
begin
  select * into v_task from public.tasks where id = p_task;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  perform private.project_for_write(v_task.project_id);
  select * into v_task from public.tasks where id = p_task;
  return v_task;
end;
$$;

create or replace function private.record_task_event(
  p_task uuid,
  p_type text,
  p_previous jsonb,
  p_next jsonb,
  p_revision integer
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.task_events (workspace_id, task_id, actor_id, event_type, previous_value, next_value, task_revision)
  select t.workspace_id, t.id, (select auth.uid()), p_type, p_previous, p_next, p_revision
  from public.tasks t where t.id = p_task;
$$;

-- Перенумерация колонки с шагом 1000, когда между соседями не осталось места.
create or replace function private.renumber_column(p_project uuid, p_status public.task_status, p_exclude uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  with ordered as (
    select id, (row_number() over (order by position, id)) * 1000.0 as pos
    from public.tasks
    where project_id = p_project and status = p_status and id <> p_exclude
  )
  update public.tasks t set position = o.pos
  from ordered o
  where t.id = o.id;
$$;

revoke all on function private.command_replay(text, uuid, text) from public, anon, authenticated;
revoke all on function private.command_store(text, uuid, text, uuid) from public, anon, authenticated;
revoke all on function private.workspace_is_archived(uuid) from public, anon, authenticated;
revoke all on function private.assert_assignee(uuid, uuid) from public, anon, authenticated;
revoke all on function private.project_for_write(uuid) from public, anon, authenticated;
revoke all on function private.task_for_write(uuid) from public, anon, authenticated;
revoke all on function private.record_task_event(uuid, text, jsonb, jsonb, integer) from public, anon, authenticated;
revoke all on function private.renumber_column(uuid, public.task_status, uuid) from public, anon, authenticated;

-- При исключении участник снимается с незавершённых задач с записью в истории (раздел 2 ТЗ).
create or replace function private.unassign_removed_member()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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
    returning t.id, t.workspace_id, t.revision
  )
  insert into public.task_events (workspace_id, task_id, actor_id, event_type, previous_value, next_value, task_revision)
  select c.workspace_id, c.id, (select auth.uid()), 'assignee', to_jsonb(old.user_id), null, c.revision
  from changed c;
  return old;
end;
$$;

create trigger workspace_members_unassign_tasks
  before delete on public.workspace_members
  for each row execute function private.unassign_removed_member();

revoke all on function private.unassign_removed_member() from public, anon, authenticated;
revoke all on function private.projects_freeze_key() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Команды по проектам
-- ---------------------------------------------------------------------------

create or replace function public.create_project(
  p_workspace uuid,
  p_key text,
  p_name text,
  p_color text,
  p_description text,
  p_lead uuid,
  p_command_key uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_role public.workspace_role;
  v_name text := btrim(coalesce(p_name, ''));
  v_description text := coalesce(p_description, '');
  v_hash text;
  v_result uuid;
  v_project uuid;
begin
  if v_actor is null then
    raise exception 'SESSION_EXPIRED';
  end if;
  v_role := private.member_role(p_workspace);
  if v_role is null then
    raise exception 'NOT_FOUND';
  end if;
  if v_role not in ('owner', 'admin') then
    raise exception 'FORBIDDEN';
  end if;
  if private.workspace_is_archived(p_workspace) then
    raise exception 'FORBIDDEN' using detail = 'archived';
  end if;
  if coalesce(p_key, '') !~ '^[A-Z][A-Z0-9]{1,7}$' then
    raise exception 'INVALID_INPUT' using detail = 'key';
  end if;
  if char_length(v_name) not between 1 and 80 then
    raise exception 'INVALID_INPUT' using detail = 'name';
  end if;
  if coalesce(p_color, '') not in ('blue', 'green', 'amber', 'rose', 'violet', 'slate') then
    raise exception 'INVALID_INPUT' using detail = 'color';
  end if;
  if char_length(v_description) > 2000 then
    raise exception 'INVALID_INPUT' using detail = 'description';
  end if;

  v_hash := md5(jsonb_build_array(p_workspace, p_key, v_name, p_color, v_description, p_lead)::text);
  v_result := private.command_replay('create_project', p_command_key, v_hash);
  if v_result is not null then
    return v_result;
  end if;

  begin
    insert into public.projects (workspace_id, key, name, color, description, lead_id, created_by)
    values (p_workspace, p_key, v_name, p_color, v_description, p_lead, v_actor)
    returning id into v_project;
  exception
    when unique_violation then
      raise exception 'CONFLICT' using detail = 'key_taken';
    when foreign_key_violation then
      raise exception 'INVALID_INPUT' using detail = 'lead';
  end;

  insert into public.channels (workspace_id, name, kind, project_id, created_by)
  values (p_workspace, v_name, 'project', v_project, v_actor);

  perform private.command_store('create_project', p_command_key, v_hash, v_project);
  perform private.write_audit(p_workspace, 'project.created', v_project);
  return v_project;
end;
$$;

create or replace function public.update_project(
  p_project uuid,
  p_expected_revision integer,
  p_name text,
  p_color text,
  p_description text,
  p_lead uuid
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project public.projects;
  v_name text := btrim(coalesce(p_name, ''));
  v_description text := coalesce(p_description, '');
begin
  v_project := private.project_for_write(p_project);
  if private.member_role(v_project.workspace_id) not in ('owner', 'admin') then
    raise exception 'FORBIDDEN';
  end if;
  if v_project.revision <> p_expected_revision then
    raise exception 'CONFLICT' using detail = 'revision';
  end if;
  if char_length(v_name) not between 1 and 80 then
    raise exception 'INVALID_INPUT' using detail = 'name';
  end if;
  if coalesce(p_color, '') not in ('blue', 'green', 'amber', 'rose', 'violet', 'slate') then
    raise exception 'INVALID_INPUT' using detail = 'color';
  end if;
  if char_length(v_description) > 2000 then
    raise exception 'INVALID_INPUT' using detail = 'description';
  end if;

  begin
    update public.projects
    set name = v_name,
        color = p_color,
        description = v_description,
        lead_id = p_lead,
        revision = revision + 1
    where id = p_project;
  exception when foreign_key_violation then
    raise exception 'INVALID_INPUT' using detail = 'lead';
  end;

  update public.channels set name = v_name where project_id = p_project;
  perform private.write_audit(v_project.workspace_id, 'project.updated', p_project);
  return v_project.revision + 1;
end;
$$;

-- Архив: владелец или администратор. Задачи остаются доступными для чтения.
create or replace function public.set_project_archived(p_project uuid, p_archived boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project public.projects;
  v_role public.workspace_role;
begin
  select * into v_project from public.projects where id = p_project for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  v_role := private.member_role(v_project.workspace_id);
  if v_role is null then
    raise exception 'NOT_FOUND';
  end if;
  if v_role not in ('owner', 'admin') then
    raise exception 'FORBIDDEN';
  end if;

  if private.workspace_is_archived(v_project.workspace_id) then
    raise exception 'FORBIDDEN' using detail = 'archived';
  end if;

  update public.projects
  set archived_at = case when p_archived then coalesce(archived_at, now()) else null end
  where id = p_project;
  update public.channels
  set archived_at = case when p_archived then coalesce(archived_at, now()) else null end
  where project_id = p_project;

  perform private.write_audit(
    v_project.workspace_id,
    case when p_archived then 'project.archived' else 'project.restored' end,
    p_project
  );
end;
$$;

create or replace function public.create_label(p_project uuid, p_name text, p_color text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project public.projects;
  v_name text := btrim(coalesce(p_name, ''));
  v_id uuid;
begin
  v_project := private.project_for_write(p_project);
  if char_length(v_name) not between 1 and 40 then
    raise exception 'INVALID_INPUT' using detail = 'name';
  end if;
  if coalesce(p_color, '') not in ('blue', 'green', 'amber', 'rose', 'violet', 'slate') then
    raise exception 'INVALID_INPUT' using detail = 'color';
  end if;
  begin
    insert into public.labels (workspace_id, project_id, name, color)
    values (v_project.workspace_id, p_project, v_name, p_color)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'CONFLICT' using detail = 'name_taken';
  end;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Команды по задачам
-- ---------------------------------------------------------------------------

create or replace function public.create_task(
  p_project uuid,
  p_title text,
  p_description text,
  p_status text,
  p_priority text,
  p_assignee uuid,
  p_due_date date,
  p_command_key uuid
)
returns table (task_id uuid, task_number integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project public.projects;
  v_title text := btrim(coalesce(p_title, ''));
  v_description text := coalesce(p_description, '');
  v_status public.task_status;
  v_priority public.task_priority;
  v_hash text;
  v_result uuid;
  v_task uuid;
  v_number integer;
  v_position double precision;
begin
  v_project := private.project_for_write(p_project);

  if char_length(v_title) not between 1 and 160 then
    raise exception 'INVALID_INPUT' using detail = 'title';
  end if;
  if char_length(v_description) > 20000 then
    raise exception 'INVALID_INPUT' using detail = 'description';
  end if;
  begin
    v_status := p_status::public.task_status;
    v_priority := p_priority::public.task_priority;
  exception when invalid_text_representation then
    raise exception 'INVALID_INPUT' using detail = 'status_or_priority';
  end;

  v_hash := md5(jsonb_build_array(p_project, v_title, v_description, v_status, v_priority, p_assignee, p_due_date)::text);
  v_result := private.command_replay('create_task', p_command_key, v_hash);
  if v_result is not null then
    return query select t.id, t.number from public.tasks t where t.id = v_result;
    return;
  end if;

  perform private.assert_assignee(v_project.workspace_id, p_assignee);

  v_number := v_project.next_task_number;
  update public.projects set next_task_number = v_number + 1 where id = p_project;

  select coalesce(max(t.position), 0) + 1000 into v_position
  from public.tasks t where t.project_id = p_project and t.status = v_status;

  insert into public.tasks (
      workspace_id, project_id, number, title, description, status, position, priority,
      assignee_id, due_date, completed_at, completed_by, created_by
    )
    values (
      v_project.workspace_id, p_project, v_number, v_title, v_description, v_status, v_position, v_priority,
      p_assignee, p_due_date,
      case when v_status = 'done' then now() end,
      case when v_status = 'done' then (select auth.uid()) end,
      (select auth.uid())
    )
    returning id into v_task;

  perform private.record_task_event(v_task, 'created', null,
    jsonb_build_object('number', v_number, 'status', v_status), 1);
  perform private.command_store('create_task', p_command_key, v_hash, v_task);

  return query select v_task, v_number;
end;
$$;

-- Изменение полей карточки (без статуса). Каждое изменение пишется в историю.
create or replace function public.update_task(
  p_task uuid,
  p_expected_revision integer,
  p_patch jsonb
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.tasks;
  v_title text;
  v_description text;
  v_priority public.task_priority;
  v_assignee uuid;
  v_due date;
  v_changed boolean := false;
  v_revision integer;
  v_key text;
begin
  v_task := private.task_for_write(p_task);
  if v_task.revision <> p_expected_revision then
    raise exception 'CONFLICT' using detail = 'revision';
  end if;

  for v_key in select jsonb_object_keys(coalesce(p_patch, '{}'::jsonb)) loop
    if v_key not in ('title', 'description', 'priority', 'assignee_id', 'due_date') then
      raise exception 'INVALID_INPUT' using detail = 'field';
    end if;
  end loop;

  v_title := case when p_patch ? 'title' then btrim(coalesce(p_patch->>'title', '')) else v_task.title end;
  v_description := case when p_patch ? 'description' then coalesce(p_patch->>'description', '') else v_task.description end;
  begin
    v_assignee := case when p_patch ? 'assignee_id' then nullif(p_patch->>'assignee_id', '')::uuid else v_task.assignee_id end;
    v_due := case when p_patch ? 'due_date' then nullif(p_patch->>'due_date', '')::date else v_task.due_date end;
    v_priority := case when p_patch ? 'priority' then (p_patch->>'priority')::public.task_priority else v_task.priority end;
  exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
    raise exception 'INVALID_INPUT' using detail = 'field';
  end;
  if v_priority is null then
    raise exception 'INVALID_INPUT' using detail = 'field';
  end if;

  if char_length(v_title) not between 1 and 160 then
    raise exception 'INVALID_INPUT' using detail = 'title';
  end if;
  if char_length(v_description) > 20000 then
    raise exception 'INVALID_INPUT' using detail = 'description';
  end if;

  v_changed := v_title is distinct from v_task.title
    or v_description is distinct from v_task.description
    or v_priority is distinct from v_task.priority
    or v_assignee is distinct from v_task.assignee_id
    or v_due is distinct from v_task.due_date;

  if not v_changed then
    return v_task.revision;
  end if;

  if v_assignee is distinct from v_task.assignee_id then
    perform private.assert_assignee(v_task.workspace_id, v_assignee);
  end if;

  update public.tasks
  set title = v_title,
      description = v_description,
      priority = v_priority,
      assignee_id = v_assignee,
      due_date = v_due,
      revision = revision + 1
  where id = p_task;

  v_revision := v_task.revision + 1;

  if v_title is distinct from v_task.title then
    perform private.record_task_event(p_task, 'title', to_jsonb(v_task.title), to_jsonb(v_title), v_revision);
  end if;
  if v_description is distinct from v_task.description then
    perform private.record_task_event(p_task, 'description', null, null, v_revision);
  end if;
  if v_priority is distinct from v_task.priority then
    perform private.record_task_event(p_task, 'priority', to_jsonb(v_task.priority), to_jsonb(v_priority), v_revision);
  end if;
  if v_assignee is distinct from v_task.assignee_id then
    perform private.record_task_event(p_task, 'assignee', to_jsonb(v_task.assignee_id), to_jsonb(v_assignee), v_revision);
  end if;
  if v_due is distinct from v_task.due_date then
    perform private.record_task_event(p_task, 'due_date', to_jsonb(v_task.due_date), to_jsonb(v_due), v_revision);
  end if;

  return v_revision;
end;
$$;

-- Перемещение: статус, позиция и ревизия меняются одной командой.
create or replace function public.move_task(
  p_task uuid,
  p_status text,
  p_before uuid,
  p_expected_revision integer
)
returns table (new_revision integer, new_status text, new_position double precision)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.tasks;
  v_status public.task_status;
  v_before_pos double precision;
  v_prev_pos double precision;
  v_position double precision;
  v_completed_at timestamptz;
  v_completed_by uuid;
  v_revision integer;
begin
  v_task := private.task_for_write(p_task);
  if v_task.revision <> p_expected_revision then
    raise exception 'CONFLICT' using detail = 'revision';
  end if;

  begin
    v_status := p_status::public.task_status;
  exception when invalid_text_representation then
    raise exception 'INVALID_INPUT' using detail = 'status';
  end;

  if p_before is not null then
    if p_before = p_task then
      raise exception 'INVALID_INPUT' using detail = 'before';
    end if;
    select t.position into v_before_pos from public.tasks t
    where t.id = p_before and t.project_id = v_task.project_id and t.status = v_status;
    if not found then
      raise exception 'INVALID_INPUT' using detail = 'before';
    end if;
    select max(t.position) into v_prev_pos from public.tasks t
    where t.project_id = v_task.project_id and t.status = v_status
      and t.id <> p_task and t.position < v_before_pos;
    if v_prev_pos is not null and v_before_pos - v_prev_pos < 0.000001 then
      perform private.renumber_column(v_task.project_id, v_status, p_task);
      select t.position into v_before_pos from public.tasks t where t.id = p_before;
      select max(t.position) into v_prev_pos from public.tasks t
      where t.project_id = v_task.project_id and t.status = v_status
        and t.id <> p_task and t.position < v_before_pos;
    end if;
    v_position := case when v_prev_pos is null then v_before_pos - 1000 else (v_prev_pos + v_before_pos) / 2 end;
  else
    select coalesce(max(t.position), 0) + 1000 into v_position
    from public.tasks t
    where t.project_id = v_task.project_id and t.status = v_status and t.id <> p_task;
  end if;

  v_completed_at := v_task.completed_at;
  v_completed_by := v_task.completed_by;
  if v_status = 'done' and v_task.status <> 'done' then
    v_completed_at := now();
    v_completed_by := (select auth.uid());
  elsif v_status <> 'done' then
    v_completed_at := null;
    v_completed_by := null;
  end if;

  v_revision := v_task.revision + 1;
  update public.tasks
  set status = v_status,
      position = v_position,
      completed_at = v_completed_at,
      completed_by = v_completed_by,
      revision = v_revision
  where id = p_task;

  if v_status is distinct from v_task.status then
    perform private.record_task_event(p_task, 'status',
      to_jsonb(v_task.status), to_jsonb(v_status), v_revision);
  end if;
  if v_status = 'done' and v_task.status <> 'done' then
    perform private.record_task_event(p_task, 'completed', null, null, v_revision);
  elsif v_task.status = 'done' and v_status <> 'done' then
    perform private.record_task_event(p_task, 'reopened', null, null, v_revision);
  end if;

  return query select v_revision, v_status::text, v_position;
end;
$$;

-- Метки карточки: только метки того же проекта, не больше десяти.
create or replace function public.set_task_labels(p_task uuid, p_labels uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.tasks;
  v_labels uuid[] := coalesce(p_labels, '{}');
  v_previous text[];
  v_next text[];
  v_count integer;
begin
  v_task := private.task_for_write(p_task);
  select count(distinct x) into v_count from unnest(v_labels) as x;
  if v_count > 10 then
    raise exception 'INVALID_INPUT' using detail = 'labels_limit';
  end if;
  if v_count > 0 and (
    select count(*) from public.labels l
    where l.id = any (v_labels) and l.project_id = v_task.project_id
  ) <> v_count then
    raise exception 'INVALID_INPUT' using detail = 'label';
  end if;

  select array_agg(l.name order by l.name) into v_previous
  from public.task_labels tl join public.labels l on l.id = tl.label_id
  where tl.task_id = p_task;

  delete from public.task_labels where task_id = p_task;
  insert into public.task_labels (workspace_id, task_id, label_id)
  select v_task.workspace_id, p_task, l.id
  from public.labels l
  where l.id = any (v_labels) and l.project_id = v_task.project_id;

  select array_agg(l.name order by l.name) into v_next
  from public.task_labels tl join public.labels l on l.id = tl.label_id
  where tl.task_id = p_task;

  if v_previous is distinct from v_next then
    update public.tasks set updated_at = now() where id = p_task;
    perform private.record_task_event(p_task, 'labels', to_jsonb(v_previous), to_jsonb(v_next), v_task.revision);
  end if;
end;
$$;

create or replace function public.add_checklist_item(p_task uuid, p_title text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.tasks;
  v_title text := btrim(coalesce(p_title, ''));
  v_count integer;
  v_position double precision;
  v_id uuid;
begin
  v_task := private.task_for_write(p_task);
  if char_length(v_title) not between 1 and 200 then
    raise exception 'INVALID_INPUT' using detail = 'title';
  end if;
  select count(*), coalesce(max(position), 0) + 1000 into v_count, v_position
  from public.checklist_items where task_id = p_task;
  if v_count >= 50 then
    raise exception 'INVALID_INPUT' using detail = 'limit';
  end if;
  insert into public.checklist_items (workspace_id, task_id, title, position)
  values (v_task.workspace_id, p_task, v_title, v_position)
  returning id into v_id;
  update public.tasks set updated_at = now() where id = p_task;
  return v_id;
end;
$$;

create or replace function public.set_checklist_item_done(p_item uuid, p_done boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task_id uuid;
begin
  select task_id into v_task_id from public.checklist_items where id = p_item;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  perform private.task_for_write(v_task_id);
  update public.checklist_items set done = p_done where id = p_item;
  update public.tasks set updated_at = now() where id = v_task_id;
end;
$$;

create or replace function public.delete_checklist_item(p_item uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task_id uuid;
begin
  select task_id into v_task_id from public.checklist_items where id = p_item;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  perform private.task_for_write(v_task_id);
  delete from public.checklist_items where id = p_item;
  update public.tasks set updated_at = now() where id = v_task_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Права на выполнение: только authenticated
-- ---------------------------------------------------------------------------

revoke all on function public.create_project(uuid, text, text, text, text, uuid, uuid) from public, anon;
revoke all on function public.update_project(uuid, integer, text, text, text, uuid) from public, anon;
revoke all on function public.set_project_archived(uuid, boolean) from public, anon;
revoke all on function public.create_label(uuid, text, text) from public, anon;
revoke all on function public.create_task(uuid, text, text, text, text, uuid, date, uuid) from public, anon;
revoke all on function public.update_task(uuid, integer, jsonb) from public, anon;
revoke all on function public.move_task(uuid, text, uuid, integer) from public, anon;
revoke all on function public.set_task_labels(uuid, uuid[]) from public, anon;
revoke all on function public.add_checklist_item(uuid, text) from public, anon;
revoke all on function public.set_checklist_item_done(uuid, boolean) from public, anon;
revoke all on function public.delete_checklist_item(uuid) from public, anon;

grant execute on function public.create_project(uuid, text, text, text, text, uuid, uuid) to authenticated;
grant execute on function public.update_project(uuid, integer, text, text, text, uuid) to authenticated;
grant execute on function public.set_project_archived(uuid, boolean) to authenticated;
grant execute on function public.create_label(uuid, text, text) to authenticated;
grant execute on function public.create_task(uuid, text, text, text, text, uuid, date, uuid) to authenticated;
grant execute on function public.update_task(uuid, integer, jsonb) to authenticated;
grant execute on function public.move_task(uuid, text, uuid, integer) to authenticated;
grant execute on function public.set_task_labels(uuid, uuid[]) to authenticated;
grant execute on function public.add_checklist_item(uuid, text) to authenticated;
grant execute on function public.set_checklist_item_done(uuid, boolean) to authenticated;
grant execute on function public.delete_checklist_item(uuid) to authenticated;
