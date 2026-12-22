-- Пространства, участники, каналы, приглашения и команды управления (разделы 2, 5.1, 7, 8, 9 ТЗ).
-- Запись выполняется только через функции PostgreSQL. Прямые INSERT/UPDATE/DELETE для authenticated закрыты.

create extension if not exists pgcrypto with schema extensions;

create type public.workspace_role as enum ('owner', 'admin', 'member', 'viewer');

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,47}$'),
  name text not null check (char_length(name) between 1 and 80),
  timezone text not null default 'Europe/Moscow' check (char_length(timezone) between 1 and 64),
  created_by uuid references auth.users (id) on delete set null,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger workspaces_touch_updated_at
  before update on public.workspaces
  for each row execute function public.touch_updated_at();

create table public.workspace_members (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.workspace_role not null,
  joined_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

-- Не больше одного владельца на пространство (частичный индекс).
-- Отложенный триггер в конце транзакции проверяет, что владелец есть ровно один.
create unique index workspace_members_one_owner
  on public.workspace_members (workspace_id)
  where role = 'owner';

create index workspace_members_user_idx on public.workspace_members (user_id);

create table public.channels (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  kind text not null check (kind in ('general', 'project', 'custom')),
  archived_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

-- Один общий канал на пространство (раздел 5.3 ТЗ).
create unique index channels_one_general
  on public.channels (workspace_id)
  where kind = 'general';

-- Служебные таблицы: схема private закрыта от Data API.
create table private.invites (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  token_hash text not null unique,
  role public.workspace_role not null check (role in ('member', 'viewer')),
  created_by uuid references auth.users (id) on delete set null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  used_by uuid references auth.users (id) on delete set null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create index invites_workspace_idx on private.invites (workspace_id, created_at desc);
create index invites_creator_idx on private.invites (created_by, created_at desc);

create table private.command_keys (
  actor_id uuid not null,
  action text not null,
  key uuid not null,
  payload_hash text not null,
  result_id uuid not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours',
  primary key (actor_id, action, key)
);

create table private.audit_events (
  id bigint generated always as identity primary key,
  workspace_id uuid,
  actor_id uuid,
  action text not null,
  target_id uuid,
  safe_metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index audit_events_workspace_idx on private.audit_events (workspace_id, created_at desc);

alter table private.invites enable row level security;
alter table private.command_keys enable row level security;
alter table private.audit_events enable row level security;
revoke all on all tables in schema private from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Проверки доступа. SECURITY DEFINER с фиксированным search_path:
-- политики членства не рекурсируют и не зависят от прав вызывающего.
-- ---------------------------------------------------------------------------

create or replace function private.member_role(p_workspace uuid)
returns public.workspace_role
language sql
stable
security definer
set search_path = ''
as $$
  select m.role
  from public.workspace_members m
  where m.workspace_id = p_workspace
    and m.user_id = (select auth.uid());
$$;

create or replace function private.is_member(p_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.member_role(p_workspace) is not null;
$$;

revoke all on function private.member_role(uuid) from public, anon;
revoke all on function private.is_member(uuid) from public, anon;
grant execute on function private.member_role(uuid) to authenticated;
grant execute on function private.is_member(uuid) to authenticated;

-- Владелец обязан быть ровно один: проверяется в конце транзакции.
create or replace function private.enforce_single_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_workspace uuid := coalesce(new.workspace_id, old.workspace_id);
  v_owners int;
begin
  if not exists (select 1 from public.workspaces w where w.id = v_workspace) then
    return null;
  end if;
  select count(*) into v_owners
  from public.workspace_members m
  where m.workspace_id = v_workspace and m.role = 'owner';
  if v_owners <> 1 then
    raise exception 'CONFLICT' using detail = 'owner_invariant';
  end if;
  return null;
end;
$$;

create constraint trigger workspace_members_single_owner
  after insert or update or delete on public.workspace_members
  deferrable initially deferred
  for each row execute function private.enforce_single_owner();

-- ---------------------------------------------------------------------------
-- Политики чтения. Запись закрыта: изменения идут только через функции ниже.
-- ---------------------------------------------------------------------------

alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.channels enable row level security;

revoke all on public.workspaces, public.workspace_members, public.channels from anon, authenticated;
grant select on public.workspaces, public.workspace_members, public.channels to authenticated;

create policy workspaces_select_member
  on public.workspaces for select to authenticated
  using (private.is_member(id));

create policy workspace_members_select_member
  on public.workspace_members for select to authenticated
  using (private.is_member(workspace_id));

create policy channels_select_member
  on public.channels for select to authenticated
  using (private.is_member(workspace_id));

-- ---------------------------------------------------------------------------
-- Команды
-- ---------------------------------------------------------------------------

create or replace function private.write_audit(
  p_workspace uuid,
  p_action text,
  p_target uuid,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into private.audit_events (workspace_id, actor_id, action, target_id, safe_metadata)
  values (p_workspace, (select auth.uid()), p_action, p_target, p_metadata);
$$;

revoke all on function private.write_audit(uuid, text, uuid, jsonb) from public, anon, authenticated;

-- Создание пространства: владелец, общий канал и начальные настройки в одной транзакции.
-- Повтор с тем же ключом возвращает результат первого вызова.
create or replace function public.create_workspace(
  p_name text,
  p_slug text,
  p_timezone text,
  p_command_key uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_hash text;
  v_result uuid;
  v_workspace uuid;
begin
  if v_actor is null then
    raise exception 'SESSION_EXPIRED';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 80 then
    raise exception 'INVALID_INPUT' using detail = 'name';
  end if;
  if coalesce(p_slug, '') !~ '^[a-z0-9][a-z0-9-]{1,47}$' then
    raise exception 'INVALID_INPUT' using detail = 'slug';
  end if;
  if char_length(coalesce(p_timezone, '')) not between 1 and 64 then
    raise exception 'INVALID_INPUT' using detail = 'timezone';
  end if;

  v_hash := md5(btrim(p_name) || '|' || p_slug || '|' || p_timezone);
  perform pg_advisory_xact_lock(hashtextextended(v_actor::text || ':' || p_command_key::text, 0));

  select ck.result_id, ck.payload_hash into v_result, v_hash
  from private.command_keys ck
  where ck.actor_id = v_actor and ck.action = 'create_workspace' and ck.key = p_command_key;

  if found then
    if v_hash <> md5(btrim(p_name) || '|' || p_slug || '|' || p_timezone) then
      raise exception 'CONFLICT' using detail = 'idempotency_payload';
    end if;
    return v_result;
  end if;

  v_hash := md5(btrim(p_name) || '|' || p_slug || '|' || p_timezone);

  begin
    insert into public.workspaces (slug, name, timezone, created_by)
    values (p_slug, btrim(p_name), p_timezone, v_actor)
    returning id into v_workspace;
  exception when unique_violation then
    raise exception 'CONFLICT' using detail = 'slug_taken';
  end;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (v_workspace, v_actor, 'owner');

  insert into public.channels (workspace_id, name, kind, created_by)
  values (v_workspace, 'Общий', 'general', v_actor);

  insert into private.command_keys (actor_id, action, key, payload_hash, result_id)
  values (v_actor, 'create_workspace', p_command_key, v_hash, v_workspace);

  perform private.write_audit(v_workspace, 'workspace.created', v_workspace);
  return v_workspace;
end;
$$;

-- Изменение названия и часового пояса: владелец или администратор.
create or replace function public.update_workspace(
  p_workspace uuid,
  p_name text,
  p_timezone text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.workspace_role;
begin
  v_role := private.member_role(p_workspace);
  if v_role is null then
    raise exception 'NOT_FOUND';
  end if;
  if v_role not in ('owner', 'admin') then
    raise exception 'FORBIDDEN';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 80 then
    raise exception 'INVALID_INPUT' using detail = 'name';
  end if;
  perform 1 from public.workspaces w where w.id = p_workspace for update;
  update public.workspaces
  set name = btrim(p_name), timezone = p_timezone
  where id = p_workspace;
  perform private.write_audit(p_workspace, 'workspace.updated', p_workspace);
end;
$$;

-- Архивирование: только владелец. Содержимое остаётся доступным для чтения.
create or replace function public.set_workspace_archived(p_workspace uuid, p_archived boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.member_role(p_workspace) is distinct from 'owner' then
    raise exception 'FORBIDDEN';
  end if;
  perform 1 from public.workspaces w where w.id = p_workspace for update;
  update public.workspaces
  set archived_at = case when p_archived then now() else null end
  where id = p_workspace;
  perform private.write_audit(
    p_workspace,
    case when p_archived then 'workspace.archived' else 'workspace.restored' end,
    p_workspace
  );
end;
$$;

-- Смена роли. Владелец меняет любую роль, кроме владельца (для этого передача прав).
-- Администратор меняет только участников и наблюдателей, себя не меняет, администраторов не назначает.
create or replace function public.change_member_role(
  p_workspace uuid,
  p_user uuid,
  p_role public.workspace_role
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_role public.workspace_role;
  v_target_role public.workspace_role;
begin
  v_actor_role := private.member_role(p_workspace);
  if v_actor_role is null then
    raise exception 'NOT_FOUND';
  end if;
  if v_actor_role not in ('owner', 'admin') then
    raise exception 'FORBIDDEN';
  end if;

  perform 1 from public.workspaces w where w.id = p_workspace for update;

  select m.role into v_target_role
  from public.workspace_members m
  where m.workspace_id = p_workspace and m.user_id = p_user;
  if v_target_role is null then
    raise exception 'NOT_FOUND';
  end if;

  if p_role = 'owner' or v_target_role = 'owner' then
    raise exception 'FORBIDDEN' using detail = 'use_transfer_ownership';
  end if;

  if v_actor_role = 'admin' then
    if p_user = (select auth.uid()) or v_target_role = 'admin' or p_role = 'admin' then
      raise exception 'FORBIDDEN' using detail = 'admin_scope';
    end if;
  end if;

  update public.workspace_members
  set role = p_role
  where workspace_id = p_workspace and user_id = p_user;

  perform private.write_audit(p_workspace, 'member.role_changed', p_user,
    jsonb_build_object('from', v_target_role, 'to', p_role));
end;
$$;

-- Исключение участника. Владельца исключить нельзя. Администратор исключает только участников и наблюдателей.
create or replace function public.remove_member(p_workspace uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_role public.workspace_role;
  v_target_role public.workspace_role;
begin
  v_actor_role := private.member_role(p_workspace);
  if v_actor_role is null then
    raise exception 'NOT_FOUND';
  end if;
  if v_actor_role not in ('owner', 'admin') then
    raise exception 'FORBIDDEN';
  end if;

  perform 1 from public.workspaces w where w.id = p_workspace for update;

  select m.role into v_target_role
  from public.workspace_members m
  where m.workspace_id = p_workspace and m.user_id = p_user;
  if v_target_role is null then
    raise exception 'NOT_FOUND';
  end if;
  if v_target_role = 'owner' or p_user = (select auth.uid()) then
    raise exception 'FORBIDDEN';
  end if;
  if v_actor_role = 'admin' and v_target_role not in ('member', 'viewer') then
    raise exception 'FORBIDDEN' using detail = 'admin_scope';
  end if;

  delete from public.workspace_members
  where workspace_id = p_workspace and user_id = p_user;

  perform private.write_audit(p_workspace, 'member.removed', p_user,
    jsonb_build_object('role', v_target_role));
end;
$$;

-- Выход из пространства. Владелец выйти не может, пока не передаст права.
create or replace function public.leave_workspace(p_workspace uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.workspace_role := private.member_role(p_workspace);
begin
  if v_role is null then
    raise exception 'NOT_FOUND';
  end if;
  if v_role = 'owner' then
    raise exception 'FORBIDDEN' using detail = 'transfer_ownership_first';
  end if;
  perform 1 from public.workspaces w where w.id = p_workspace for update;
  delete from public.workspace_members
  where workspace_id = p_workspace and user_id = (select auth.uid());
  perform private.write_audit(p_workspace, 'member.left', (select auth.uid()));
end;
$$;

-- Передача владения атомарно: прежний владелец становится администратором.
create or replace function public.transfer_ownership(p_workspace uuid, p_new_owner uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_target_role public.workspace_role;
begin
  if private.member_role(p_workspace) is distinct from 'owner' then
    raise exception 'FORBIDDEN';
  end if;
  if p_new_owner = v_actor then
    raise exception 'INVALID_INPUT' using detail = 'same_owner';
  end if;

  perform 1 from public.workspaces w where w.id = p_workspace for update;

  select m.role into v_target_role
  from public.workspace_members m
  where m.workspace_id = p_workspace and m.user_id = p_new_owner;
  if v_target_role is null then
    raise exception 'NOT_FOUND';
  end if;

  -- Порядок важен: сначала снимаем владельца, затем назначаем нового (частичный уникальный индекс).
  update public.workspace_members set role = 'admin'
  where workspace_id = p_workspace and user_id = v_actor;
  update public.workspace_members set role = 'owner'
  where workspace_id = p_workspace and user_id = p_new_owner;

  perform private.write_audit(p_workspace, 'workspace.ownership_transferred', p_new_owner,
    jsonb_build_object('previous_owner', v_actor));
end;
$$;

-- Приглашения. Токен генерируется на сервере, в базе хранится только SHA-256.
-- Лимит: не более 10 ссылок в минуту на пользователя.
create or replace function public.create_invite(
  p_workspace uuid,
  p_role public.workspace_role,
  p_days int default 7
)
returns table (invite_id uuid, token text, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_role public.workspace_role;
  v_token text;
  v_expires timestamptz;
  v_id uuid;
begin
  v_role := private.member_role(p_workspace);
  if v_role not in ('owner', 'admin') then
    raise exception 'FORBIDDEN';
  end if;
  if p_role not in ('member', 'viewer') then
    raise exception 'INVALID_INPUT' using detail = 'invite_role';
  end if;
  if p_days not between 1 and 14 then
    raise exception 'INVALID_INPUT' using detail = 'invite_days';
  end if;

  if (select count(*) from private.invites i
      where i.created_by = v_actor and i.created_at > now() - interval '1 minute') >= 10 then
    raise exception 'RATE_LIMITED' using detail = '60';
  end if;

  v_expires := now() + make_interval(days => p_days);
  v_token := translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/=', '-_');

  insert into private.invites (workspace_id, token_hash, role, created_by, expires_at)
  values (p_workspace, encode(extensions.digest(v_token, 'sha256'), 'hex'), p_role, v_actor, v_expires)
  returning id into v_id;

  perform private.write_audit(p_workspace, 'invite.created', v_id, jsonb_build_object('role', p_role));
  return query select v_id, v_token, v_expires;
end;
$$;

-- Список приглашений без токенов.
create or replace function public.list_invites(p_workspace uuid)
returns table (
  id uuid,
  role public.workspace_role,
  expires_at timestamptz,
  revoked_at timestamptz,
  used_at timestamptz,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if private.member_role(p_workspace) not in ('owner', 'admin') then
    raise exception 'FORBIDDEN';
  end if;
  return query
    select i.id, i.role, i.expires_at, i.revoked_at, i.used_at, i.created_at
    from private.invites i
    where i.workspace_id = p_workspace
    order by i.created_at desc;
end;
$$;

create or replace function public.revoke_invite(p_invite uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_workspace uuid;
begin
  select i.workspace_id into v_workspace from private.invites i where i.id = p_invite;
  if v_workspace is null then
    raise exception 'NOT_FOUND';
  end if;
  if private.member_role(v_workspace) not in ('owner', 'admin') then
    raise exception 'FORBIDDEN';
  end if;
  update private.invites set revoked_at = coalesce(revoked_at, now()) where id = p_invite;
  perform private.write_audit(v_workspace, 'invite.revoked', p_invite);
end;
$$;

-- Предпросмотр приглашения: название и роль до подтверждения, без изменения данных.
create or replace function public.preview_invite(p_token text)
returns table (workspace_name text, role public.workspace_role, is_valid boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select w.name, i.role,
         (i.revoked_at is null and i.used_at is null and i.expires_at > now() and w.archived_at is null)
  from private.invites i
  join public.workspaces w on w.id = i.workspace_id
  where i.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex');
$$;

-- Принятие: строка приглашения блокируется, поэтому при одновременных запросах принимает один.
-- Уже состоящий в пространстве получает переход без изменения роли.
create or replace function public.accept_invite(p_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_invite private.invites%rowtype;
  v_archived timestamptz;
begin
  if v_actor is null then
    raise exception 'SESSION_EXPIRED';
  end if;

  select i.* into v_invite
  from private.invites i
  where i.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
  for update;
  if not found then
    raise exception 'INVITE_INVALID';
  end if;

  if exists (
    select 1 from public.workspace_members m
    where m.workspace_id = v_invite.workspace_id and m.user_id = v_actor
  ) then
    return v_invite.workspace_id;
  end if;

  if v_invite.revoked_at is not null or v_invite.used_at is not null or v_invite.expires_at <= now() then
    raise exception 'INVITE_INVALID';
  end if;

  select w.archived_at into v_archived from public.workspaces w where w.id = v_invite.workspace_id;
  if v_archived is not null then
    raise exception 'FORBIDDEN' using detail = 'archived';
  end if;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (v_invite.workspace_id, v_actor, v_invite.role);

  update private.invites
  set used_by = v_actor, used_at = now()
  where id = v_invite.id;

  perform private.write_audit(v_invite.workspace_id, 'member.joined', v_actor,
    jsonb_build_object('role', v_invite.role));
  return v_invite.workspace_id;
end;
$$;

-- Список участников с отображаемыми именами. Email не возвращается.
create or replace function public.list_members(p_workspace uuid)
returns table (user_id uuid, display_name text, role public.workspace_role, joined_at timestamptz)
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
    select m.user_id, p.display_name, m.role, m.joined_at
    from public.workspace_members m
    join public.profiles p on p.user_id = m.user_id
    where m.workspace_id = p_workspace
    order by (m.role = 'owner') desc, (m.role = 'admin') desc, p.display_name;
end;
$$;

-- Права на выполнение: только authenticated. PUBLIC и anon не имеют доступа.
revoke all on function public.create_workspace(text, text, text, uuid) from public, anon;
revoke all on function public.update_workspace(uuid, text, text) from public, anon;
revoke all on function public.set_workspace_archived(uuid, boolean) from public, anon;
revoke all on function public.change_member_role(uuid, uuid, public.workspace_role) from public, anon;
revoke all on function public.remove_member(uuid, uuid) from public, anon;
revoke all on function public.leave_workspace(uuid) from public, anon;
revoke all on function public.transfer_ownership(uuid, uuid) from public, anon;
revoke all on function public.create_invite(uuid, public.workspace_role, int) from public, anon;
revoke all on function public.list_invites(uuid) from public, anon;
revoke all on function public.revoke_invite(uuid) from public, anon;
revoke all on function public.preview_invite(text) from public, anon;
revoke all on function public.accept_invite(text) from public, anon;
revoke all on function public.list_members(uuid) from public, anon;

grant execute on function public.create_workspace(text, text, text, uuid) to authenticated;
grant execute on function public.update_workspace(uuid, text, text) to authenticated;
grant execute on function public.set_workspace_archived(uuid, boolean) to authenticated;
grant execute on function public.change_member_role(uuid, uuid, public.workspace_role) to authenticated;
grant execute on function public.remove_member(uuid, uuid) to authenticated;
grant execute on function public.leave_workspace(uuid) to authenticated;
grant execute on function public.transfer_ownership(uuid, uuid) to authenticated;
grant execute on function public.create_invite(uuid, public.workspace_role, int) to authenticated;
grant execute on function public.list_invites(uuid) to authenticated;
grant execute on function public.revoke_invite(uuid) to authenticated;
grant execute on function public.preview_invite(text) to authenticated;
grant execute on function public.accept_invite(text) to authenticated;
grant execute on function public.list_members(uuid) to authenticated;
