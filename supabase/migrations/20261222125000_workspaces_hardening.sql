-- Исправления доступа этапа 2.
--
-- 1. create_invite, list_invites и revoke_invite сравнивали роль через NOT IN. Для постороннего роль
--    равна NULL, сравнение даёт NULL, и отказ не срабатывал: зная id пространства, можно было выпустить
--    себе приглашение. Проверка вынесена в одну функцию, где отсутствие роли — явный отказ.
-- 2. Роль проверяется после блокировки пространства: параллельное понижение или исключение учитывается.
-- 3. В архиве запрещены переименование, приглашения и смена ролей. Отзыв доступа остаётся возможным.
-- 4. Часовой пояс проверяется по списку IANA: неизвестная зона ломала вывод дат.
-- 5. Предпросмотр приглашения сообщает действующему участнику адрес его пространства.

-- ---------------------------------------------------------------------------
-- Общая проверка для команд управления
-- ---------------------------------------------------------------------------

create or replace function private.require_workspace_role(
  p_workspace uuid,
  p_roles public.workspace_role[],
  p_allow_archived boolean
)
returns public.workspace_role
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.workspace_role;
  v_archived timestamptz;
begin
  if (select auth.uid()) is null then
    raise exception 'SESSION_EXPIRED';
  end if;
  -- Посторонний не должен блокировать чужую строку, поэтому членство проверяется и до блокировки.
  if private.member_role(p_workspace) is null then
    raise exception 'NOT_FOUND';
  end if;

  select w.archived_at into v_archived
  from public.workspaces w where w.id = p_workspace for update;

  v_role := private.member_role(p_workspace);
  if v_role is null then
    raise exception 'NOT_FOUND';
  end if;
  if not (v_role = any (p_roles)) then
    raise exception 'FORBIDDEN';
  end if;
  if v_archived is not null and not p_allow_archived then
    raise exception 'FORBIDDEN' using detail = 'archived';
  end if;
  return v_role;
end;
$$;

revoke all on function private.require_workspace_role(uuid, public.workspace_role[], boolean)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Часовые пояса
-- ---------------------------------------------------------------------------

create or replace function private.is_timezone(p_name text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from pg_catalog.pg_timezone_names z
    where z.name = p_name
      and z.name not like 'posix/%'
      and z.name not like 'right/%'
      and z.name not in ('Factory', 'localtime', 'posixrules')
  );
$$;

create or replace function private.check_timezone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_timezone(new.timezone) then
    raise exception 'INVALID_INPUT' using detail = 'timezone';
  end if;
  return new;
end;
$$;

revoke all on function private.is_timezone(text) from public, anon, authenticated;
revoke all on function private.check_timezone() from public, anon, authenticated;

update public.profiles set timezone = 'Europe/Moscow' where not private.is_timezone(timezone);
update public.workspaces set timezone = 'Europe/Moscow' where not private.is_timezone(timezone);

create trigger profiles_check_timezone
  before insert or update of timezone on public.profiles
  for each row execute function private.check_timezone();

create trigger workspaces_check_timezone
  before insert or update of timezone on public.workspaces
  for each row execute function private.check_timezone();

-- ---------------------------------------------------------------------------
-- Команды управления
-- ---------------------------------------------------------------------------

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
begin
  perform private.require_workspace_role(p_workspace, '{owner,admin}', false);
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 80 then
    raise exception 'INVALID_INPUT' using detail = 'name';
  end if;
  update public.workspaces
  set name = btrim(p_name), timezone = p_timezone
  where id = p_workspace;
  perform private.write_audit(p_workspace, 'workspace.updated', p_workspace);
end;
$$;

create or replace function public.set_workspace_archived(p_workspace uuid, p_archived boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_workspace_role(p_workspace, '{owner}', true);
  if p_archived is null then
    raise exception 'INVALID_INPUT' using detail = 'archived';
  end if;
  update public.workspaces
  set archived_at = case when p_archived then coalesce(archived_at, now()) else null end
  where id = p_workspace;
  perform private.write_audit(
    p_workspace,
    case when p_archived then 'workspace.archived' else 'workspace.restored' end,
    p_workspace
  );
end;
$$;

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
  v_actor_role := private.require_workspace_role(p_workspace, '{owner,admin}', false);
  if p_role is null then
    raise exception 'INVALID_INPUT' using detail = 'role';
  end if;

  select m.role into v_target_role
  from public.workspace_members m
  where m.workspace_id = p_workspace and m.user_id = p_user;
  if v_target_role is null then
    raise exception 'NOT_FOUND';
  end if;

  if p_role = 'owner' or v_target_role = 'owner' then
    raise exception 'FORBIDDEN' using detail = 'use_transfer_ownership';
  end if;
  if v_actor_role = 'admin'
     and (p_user = (select auth.uid()) or v_target_role = 'admin' or p_role = 'admin') then
    raise exception 'FORBIDDEN' using detail = 'admin_scope';
  end if;

  update public.workspace_members
  set role = p_role
  where workspace_id = p_workspace and user_id = p_user;

  perform private.write_audit(p_workspace, 'member.role_changed', p_user,
    jsonb_build_object('from', v_target_role, 'to', p_role));
end;
$$;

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
  v_actor_role := private.require_workspace_role(p_workspace, '{owner,admin}', true);

  select m.role into v_target_role
  from public.workspace_members m
  where m.workspace_id = p_workspace and m.user_id = p_user;
  if v_target_role is null then
    raise exception 'NOT_FOUND';
  end if;
  if v_target_role = 'owner' or p_user = (select auth.uid()) then
    raise exception 'FORBIDDEN';
  end if;
  if v_actor_role = 'admin' and v_target_role = 'admin' then
    raise exception 'FORBIDDEN' using detail = 'admin_scope';
  end if;

  delete from public.workspace_members
  where workspace_id = p_workspace and user_id = p_user;

  perform private.write_audit(p_workspace, 'member.removed', p_user,
    jsonb_build_object('role', v_target_role));
end;
$$;

create or replace function public.leave_workspace(p_workspace uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.require_workspace_role(p_workspace, '{owner,admin,member,viewer}', true) = 'owner' then
    raise exception 'FORBIDDEN' using detail = 'transfer_ownership_first';
  end if;
  delete from public.workspace_members
  where workspace_id = p_workspace and user_id = (select auth.uid());
  perform private.write_audit(p_workspace, 'member.left', (select auth.uid()));
end;
$$;

create or replace function public.transfer_ownership(p_workspace uuid, p_new_owner uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
begin
  perform private.require_workspace_role(p_workspace, '{owner}', true);
  if p_new_owner = v_actor then
    raise exception 'INVALID_INPUT' using detail = 'same_owner';
  end if;
  if not exists (
    select 1 from public.workspace_members m
    where m.workspace_id = p_workspace and m.user_id = p_new_owner
  ) then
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

-- ---------------------------------------------------------------------------
-- Приглашения
-- ---------------------------------------------------------------------------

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
  v_token text;
  v_expires timestamptz;
  v_id uuid;
begin
  perform private.require_workspace_role(p_workspace, '{owner,admin}', false);
  if p_role is null or p_role not in ('member', 'viewer') then
    raise exception 'INVALID_INPUT' using detail = 'invite_role';
  end if;
  if p_days is null or p_days not between 1 and 14 then
    raise exception 'INVALID_INPUT' using detail = 'invite_days';
  end if;

  -- Не более десяти за минуту на пользователя и пространство (раздел 8.1 ТЗ).
  if (select count(*) from private.invites i
      where i.created_by = v_actor
        and i.workspace_id = p_workspace
        and i.created_at > now() - interval '1 minute') >= 10 then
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
declare
  v_role public.workspace_role := private.member_role(p_workspace);
begin
  if v_role is null then
    raise exception 'NOT_FOUND';
  end if;
  if v_role not in ('owner', 'admin') then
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
  perform private.require_workspace_role(v_workspace, '{owner,admin}', true);
  update private.invites set revoked_at = coalesce(revoked_at, now()) where id = p_invite;
  perform private.write_audit(v_workspace, 'invite.revoked', p_invite);
end;
$$;

-- Состав результата меняется, поэтому функция пересоздаётся.
-- member_slug заполнен только для действующего участника: ему показываем переход.
drop function public.preview_invite(text);
create function public.preview_invite(p_token text)
returns table (
  workspace_name text,
  role public.workspace_role,
  is_valid boolean,
  member_slug text
)
language sql
stable
security definer
set search_path = ''
as $$
  select w.name, i.role,
         (i.revoked_at is null and i.used_at is null and i.expires_at > now() and w.archived_at is null),
         case when private.is_member(w.id) then w.slug end
  from private.invites i
  join public.workspaces w on w.id = i.workspace_id
  where i.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex');
$$;

revoke all on function public.preview_invite(text) from public, anon;
grant execute on function public.preview_invite(text) to authenticated;

-- Порядок блокировок как в revoke_invite (пространство, затем приглашение), иначе возможна взаимная.
create or replace function public.accept_invite(p_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_hash text := encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex');
  v_workspace uuid;
  v_archived timestamptz;
  v_invite private.invites%rowtype;
begin
  if v_actor is null then
    raise exception 'SESSION_EXPIRED';
  end if;

  select i.workspace_id into v_workspace from private.invites i where i.token_hash = v_hash;
  if v_workspace is null then
    raise exception 'INVITE_INVALID';
  end if;
  select w.archived_at into v_archived
  from public.workspaces w where w.id = v_workspace for update;
  select i.* into v_invite from private.invites i where i.token_hash = v_hash for update;

  if private.is_member(v_workspace) then
    return v_workspace;
  end if;
  if v_invite.revoked_at is not null or v_invite.used_at is not null or v_invite.expires_at <= now() then
    raise exception 'INVITE_INVALID';
  end if;
  if v_archived is not null then
    raise exception 'FORBIDDEN' using detail = 'archived';
  end if;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (v_workspace, v_actor, v_invite.role);
  update private.invites set used_by = v_actor, used_at = now() where id = v_invite.id;

  perform private.write_audit(v_workspace, 'member.joined', v_actor,
    jsonb_build_object('role', v_invite.role));
  return v_workspace;
end;
$$;
