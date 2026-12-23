-- Гостевой вход: человек без почты и пароля получает своё пространство с примером на сутки.
-- Запреты стоят триггерами на таблицах, поэтому обойти их прямым запросом к API нельзя.

-- Признак берём из учётной записи, а не из токена: обработчик файлов токен в базу не передаёт.
create function private.is_guest(p_user uuid default auth.uid())
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from auth.users u where u.id = p_user and u.is_anonymous);
$$;

-- Вымышленные коллеги в примере. У них нет ни почты, ни пароля, войти ими нельзя.
create function private.guest_colleague(p_name text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid := case p_name
    when 'Ева Соколова' then '0de00000-0000-4000-8000-000000000001'::uuid
    when 'Тимур Ахметов' then '0de00000-0000-4000-8000-000000000002'::uuid end;
begin
  insert into auth.users (id, instance_id, aud, role, raw_app_meta_data, raw_user_meta_data,
    confirmation_token, recovery_token, email_change_token_new, email_change, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', '{}',
    jsonb_build_object('display_name', p_name), '', '', '', '', now(), now())
  on conflict (id) do nothing;
  return v_id;
end;
$$;

-- Имя гостя из запроса не берём.
create or replace function private.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  raw_name text := coalesce(new.raw_user_meta_data ->> 'display_name', '');
begin
  if new.is_anonymous then
    raw_name := 'Гость';
  elsif char_length(btrim(raw_name)) = 0 then
    raw_name := split_part(coalesce(new.email, 'Участник'), '@', 1);
  end if;
  insert into public.profiles (user_id, display_name)
  values (new.id, left(btrim(raw_name), 80))
  on conflict (user_id) do nothing;
  return new;
end;
$$;

-- Почта, пароль и сам признак гостя неизменны, пока вход не удалён.
create function private.freeze_guest_account()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  raise exception 'FORBIDDEN' using detail = 'guest';
end;
$$;
create trigger freeze_guest_account
  before update on auth.users
  for each row when (old.is_anonymous and (
    not new.is_anonymous
    or new.email is distinct from old.email
    or coalesce(new.email_change, '') <> coalesce(old.email_change, '')
    or new.phone is distinct from old.phone
    or coalesce(new.phone_change, '') <> coalesce(old.phone_change, '')
    or coalesce(new.encrypted_password, '') <> coalesce(old.encrypted_password, '')))
  execute function private.freeze_guest_account();

-- Одно пространство на гостя, и состоит он только в нём.
create function private.guard_guest_workspace()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if private.is_guest(new.created_by) and exists (
    select 1 from public.workspaces w where w.created_by = new.created_by) then
    raise exception 'FORBIDDEN' using detail = 'guest';
  end if;
  return new;
end;
$$;
create trigger guard_guest_workspace before insert on public.workspaces
  for each row execute function private.guard_guest_workspace();

create function private.guard_guest_member()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if private.is_guest(new.user_id) and not exists (
      select 1 from public.workspaces w where w.id = new.workspace_id and w.created_by = new.user_id) then
      raise exception 'FORBIDDEN' using detail = 'guest';
    end if;
    return new;
  end if;
  -- Гость остаётся владельцем: передать пространство или выйти из него нельзя.
  if old.user_id = (select auth.uid()) and private.is_guest() then
    raise exception 'FORBIDDEN' using detail = 'guest';
  end if;
  return case tg_op when 'DELETE' then old else new end;
end;
$$;
create trigger guard_guest_member before insert or update or delete on public.workspace_members
  for each row execute function private.guard_guest_member();

-- Приглашения, файлы и фото. Проверяем и того, кто действует, и того, на кого записано.
create function private.deny_guest()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if private.is_guest() or private.is_guest((to_jsonb(new) ->> tg_argv[0])::uuid) then
    raise exception 'FORBIDDEN' using detail = 'guest';
  end if;
  return new;
end;
$$;
create trigger deny_guest before insert on private.invites
  for each row execute function private.deny_guest('created_by');
create trigger deny_guest before insert on private.pending_uploads
  for each row execute function private.deny_guest('uploader_id');
create trigger deny_guest before insert on public.attachments
  for each row execute function private.deny_guest('uploader_id');
create trigger deny_guest before update of avatar_path on public.profiles
  for each row when (new.avatar_path is not null) execute function private.deny_guest('user_id');

-- Предел записей в гостевом пространстве: бесплатная база невелика.
create function private.limit_guest_rows()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_full boolean;
begin
  if not private.is_guest() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    execute format('select count(*) >= $2 from (select 1 from %I.%I where workspace_id = $1 limit $2) r',
      tg_table_schema, tg_table_name)
    into v_full using new.workspace_id, tg_argv[0]::integer;
  end if;
  if v_full or octet_length(to_jsonb(new)::text) > 60000 then
    raise exception 'FORBIDDEN' using detail = 'guest_limit';
  end if;
  return new;
end;
$$;

do $$
declare
  t record;
begin
  for t in
    select c.relname, case c.relname
      when 'projects' then 5 when 'channels' then 10 when 'documents' then 20
      when 'document_versions' then 100 when 'labels' then 50 when 'tasks' then 100
      when 'checklist_items' then 300 when 'messages' then 300 when 'task_comments' then 200
      else 1000 end as max_rows
    from pg_class c
    join pg_attribute a on a.attrelid = c.oid and a.attname = 'workspace_id' and not a.attisdropped
    where c.relkind = 'r' and c.relnamespace = 'public'::regnamespace and c.relname <> 'workspace_members'
  loop
    execute format('create trigger limit_guest_rows before insert or update on public.%I
      for each row execute function private.limit_guest_rows(%s)', t.relname, t.max_rows);
  end loop;
end;
$$;

/**
 * Пространство гостя с примером. Повторный вызов возвращает то же самое.
 * В чате проекта три сообщения: первое уже прошло путь до «Готово», у второго задача ещё открыта,
 * третье гость превращает в задачу сам.
 */
create function public.start_guest()
returns table (slug text, channel_id uuid)
language plpgsql security definer
set search_path = ''
as $$
declare
  v_guest uuid := (select auth.uid());
  v_claims text := current_setting('request.jwt.claims', true);
  v_sub text := current_setting('request.jwt.claim.sub', true);
  v_eva uuid;
  v_timur uuid;
  v_workspace uuid;
  v_slug text := 'demo-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
  v_project uuid;
  v_channel uuid;
  v_general uuid;
  v_open uuid;
  v_done uuid;
  v_id uuid;
begin
  if v_guest is null then
    raise exception 'SESSION_EXPIRED';
  end if;
  if not private.is_guest() then
    raise exception 'FORBIDDEN';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('guest:' || v_guest::text, 0));

  select w.id, w.slug into v_workspace, v_slug from public.workspaces w where w.created_by = v_guest;
  if found then
    return query
      select v_slug, (select c.id from public.channels c
        where c.workspace_id = v_workspace and c.kind = 'project' and c.archived_at is null
        order by c.created_at, c.id limit 1);
    return;
  end if;
  v_slug := 'demo-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
  -- Одновременных гостей не больше 300: остальные увидят просьбу зайти позже.
  if (select count(*) from (
        select 1 from public.workspaces w join auth.users u on u.id = w.created_by and u.is_anonymous
        limit 300) g) >= 300 then
    raise exception 'RATE_LIMITED' using detail = 'guests_full';
  end if;

  v_eva := private.guest_colleague('Ева Соколова');
  v_timur := private.guest_colleague('Тимур Ахметов');
  v_workspace := public.create_workspace('Студия Север', v_slug, 'Europe/Moscow', gen_random_uuid());
  insert into public.workspace_members (workspace_id, user_id, role)
  values (v_workspace, v_eva, 'member'), (v_workspace, v_timur, 'member');
  v_project := public.create_sample_project(v_workspace, gen_random_uuid());

  select c.id into v_channel from public.channels c where c.project_id = v_project;
  select c.id into v_general from public.channels c where c.workspace_id = v_workspace and c.kind = 'general';
  select m.id into v_open from public.messages m where m.channel_id = v_channel;

  -- Дальше говорят коллеги. Права проверяют те же функции, что и для обычных людей.
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_eva, 'role', 'authenticated')::text, true);
  v_done := public.send_message(v_channel, null,
    'Макет главной страницы готов, посмотрите, пожалуйста.', gen_random_uuid());
  v_id := public.send_message(v_general, null,
    'Привет! Это демо: создавайте задачи, пишите в чат, правьте документы. Пространство видите только вы, через сутки оно удалится.',
    gen_random_uuid());

  perform set_config('request.jwt.claims',
    json_build_object('sub', v_timur, 'role', 'authenticated')::text, true);
  v_id := public.send_message(v_channel, v_done, 'Согласовано, забираю в вёрстку.', gen_random_uuid());
  update public.messages m set created_at = now() - interval '26 hours' where m.id = v_id;
  v_id := public.send_message(v_channel, null,
    'В письме о заказе не хватает адреса доставки. Превратите это сообщение в задачу: кнопка появится рядом с ним.',
    gen_random_uuid());

  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  perform set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);

  update public.messages m set author_id = v_eva, created_at = now() - interval '3 hours' where m.id = v_open;
  update public.messages m set created_at = now() - interval '27 hours',
    last_reply_at = now() - interval '26 hours' where m.id = v_done;
  insert into public.message_tasks (message_id, task_id, workspace_id, created_by)
  select case when t.status = 'done' then v_done else v_open end, t.id, v_workspace, v_guest
  from public.tasks t
  where t.project_id = v_project and (t.status = 'done' or t.priority = 'urgent');
  update public.tasks t set assignee_id = v_timur
  where t.project_id = v_project and t.status in ('in_progress', 'review');
  return query select v_slug, v_channel;
end;
$$;

revoke all on function private.is_guest(uuid), private.guest_colleague(text),
  private.freeze_guest_account(), private.guard_guest_workspace(), private.guard_guest_member(),
  private.deny_guest(), private.limit_guest_rows(), public.start_guest()
  from public, anon, authenticated;
grant execute on function public.start_guest() to authenticated;

-- Каждый час вместе с остальной уборкой. Условие задевает только анонимные входы.
create or replace function private.purge_expired()
returns void
language sql security definer
set search_path = ''
as $$
  delete from private.invites where expires_at < now() - interval '30 days';
  delete from private.audit_events where created_at < now() - interval '90 days';
  delete from public.notifications where created_at < now() - interval '180 days';
  delete from public.workspaces w using auth.users u
  where u.id = w.created_by and u.is_anonymous and u.created_at < now() - interval '24 hours';
  delete from auth.users where is_anonymous and created_at < now() - interval '24 hours';
$$;
