-- Этап 5: документы, версии, связи с задачами, вложения документов и задач (разделы 5.4, 7 и 8 ТЗ).

-- ---------------------------------------------------------------------------
-- Таблицы
-- ---------------------------------------------------------------------------

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  project_id uuid,
  parent_id uuid,
  title text not null check (char_length(title) between 1 and 160),
  content_json jsonb not null,
  -- Меняется только вместе с содержимым: по нему строится поиск.
  plain_text text not null default '',
  revision integer not null default 1,
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  constraint documents_workspace_id_key unique (workspace_id, id),
  constraint documents_project_fkey foreign key (workspace_id, project_id)
    references public.projects (workspace_id, id) on delete cascade,
  -- Составной ключ не даёт сделать родителем страницу другого пространства.
  constraint documents_parent_fkey foreign key (workspace_id, parent_id)
    references public.documents (workspace_id, id) on delete cascade,
  constraint documents_not_own_parent check (parent_id is distinct from id)
);
create index documents_tree_idx on public.documents (workspace_id, parent_id, title);
create index documents_project_idx on public.documents (project_id);
create index documents_recent_idx on public.documents (workspace_id, updated_at desc, id);

create table public.document_versions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  document_id uuid not null,
  revision integer not null,
  title text not null,
  content_json jsonb not null,
  author_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  unique (document_id, revision),
  foreign key (workspace_id, document_id)
    references public.documents (workspace_id, id) on delete cascade
);

create table public.task_documents (
  workspace_id uuid not null,
  task_id uuid not null,
  document_id uuid not null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (task_id, document_id),
  foreign key (workspace_id, task_id) references public.tasks (workspace_id, id) on delete cascade,
  foreign key (workspace_id, document_id)
    references public.documents (workspace_id, id) on delete cascade
);
create index task_documents_document_idx on public.task_documents (document_id);

-- Вложение принадлежит ровно одному объекту: сообщению, задаче или документу.
alter table public.attachments
  alter column message_id drop not null,
  add column task_id uuid,
  add column document_id uuid,
  add foreign key (workspace_id, task_id) references public.tasks (workspace_id, id) on delete cascade,
  add foreign key (workspace_id, document_id)
    references public.documents (workspace_id, id) on delete cascade,
  add constraint attachments_one_owner check (num_nonnulls(message_id, task_id, document_id) = 1);
create index attachments_task_idx on public.attachments (task_id) where task_id is not null;
create index attachments_document_idx on public.attachments (document_id) where document_id is not null;
grant select (task_id, document_id) on public.attachments to authenticated;

alter table private.pending_uploads
  alter column channel_id drop not null,
  add column task_id uuid references public.tasks (id) on delete cascade,
  add column document_id uuid references public.documents (id) on delete cascade,
  add constraint pending_uploads_one_target check (num_nonnulls(channel_id, task_id, document_id) = 1);

alter table public.documents enable row level security;
alter table public.document_versions enable row level security;
alter table public.task_documents enable row level security;
revoke all on public.documents, public.document_versions, public.task_documents from anon, authenticated;
create policy documents_select on public.documents for select to authenticated
  using (private.is_member(workspace_id));
create policy document_versions_select on public.document_versions for select to authenticated
  using (private.is_member(workspace_id));
create policy task_documents_select on public.task_documents for select to authenticated
  using (private.is_member(workspace_id));
grant select on public.documents, public.document_versions, public.task_documents to authenticated;

-- ---------------------------------------------------------------------------
-- Проверка содержимого
-- ---------------------------------------------------------------------------

-- Обходит узел, отклоняет всё вне разрешённого списка и возвращает текст для поиска.
create or replace function private.document_node_text(p_workspace uuid, p_node jsonb, p_depth integer)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_type text;
  v_attrs jsonb;
  v_allowed text[];
  v_mark jsonb;
  v_child jsonb;
  v_text text := '';
begin
  if p_depth > 24 or jsonb_typeof(p_node) is distinct from 'object'
     or p_node - '{type,attrs,content,marks,text}'::text[] <> '{}'::jsonb then
    raise exception 'INVALID_INPUT' using detail = 'content';
  end if;
  v_type := p_node ->> 'type';
  v_attrs := coalesce(nullif(p_node -> 'attrs', 'null'::jsonb), '{}'::jsonb);
  v_allowed := case v_type
    when 'heading' then '{level}'
    when 'orderedList' then '{start,type}'
    when 'taskItem' then '{checked}'
    when 'codeBlock' then '{language}'
    when 'image' then '{attachmentId,alt}'
    when 'doc' then '{}' when 'paragraph' then '{}' when 'text' then '{}'
    when 'bulletList' then '{}' when 'listItem' then '{}' when 'taskList' then '{}'
    when 'blockquote' then '{}' when 'horizontalRule' then '{}' when 'hardBreak' then '{}'
  end::text[];
  if v_allowed is null or (v_type = 'doc') <> (p_depth = 0)
     or jsonb_typeof(v_attrs) <> 'object' or v_attrs - v_allowed <> '{}'::jsonb then
    raise exception 'INVALID_INPUT' using detail = 'content';
  end if;
  if v_type = 'heading' and coalesce(v_attrs ->> 'level', '') not in ('1', '2', '3') then
    raise exception 'INVALID_INPUT' using detail = 'content';
  end if;
  if v_type = 'image' and not exists (
    select 1 from public.attachments a
    where a.id::text = v_attrs ->> 'attachmentId' and a.workspace_id = p_workspace
      and a.document_id is not null and a.state = 'active' and a.mime like 'image/%'
  ) then
    raise exception 'INVALID_INPUT' using detail = 'document_image';
  end if;

  if p_node ? 'marks' then
    if jsonb_typeof(p_node -> 'marks') <> 'array' then
      raise exception 'INVALID_INPUT' using detail = 'content';
    end if;
    for v_mark in select value from jsonb_array_elements(p_node -> 'marks') loop
      if jsonb_typeof(v_mark) <> 'object' or v_mark - '{type,attrs}'::text[] <> '{}'::jsonb then
        raise exception 'INVALID_INPUT' using detail = 'content';
      end if;
      if v_mark ->> 'type' = 'link' then
        -- Только адреса, которые не могут выполнить код.
        if coalesce(v_mark #>> '{attrs,href}', '') !~* '^(https?://|mailto:)[^[:space:][:cntrl:]]+$'
           or (v_mark -> 'attrs') - 'href' <> '{}'::jsonb then
          raise exception 'INVALID_INPUT' using detail = 'document_link';
        end if;
      elsif coalesce(v_mark ->> 'type', '') not in ('bold', 'italic', 'strike', 'underline', 'code')
            or coalesce(nullif(v_mark -> 'attrs', 'null'::jsonb), '{}'::jsonb) <> '{}'::jsonb then
        raise exception 'INVALID_INPUT' using detail = 'content';
      end if;
    end loop;
  end if;

  if v_type = 'text' then
    if jsonb_typeof(p_node -> 'text') is distinct from 'string' or p_node ? 'content' then
      raise exception 'INVALID_INPUT' using detail = 'content';
    end if;
    return p_node ->> 'text';
  end if;
  if p_node ? 'text' then
    raise exception 'INVALID_INPUT' using detail = 'content';
  end if;
  if v_type = 'hardBreak' then
    return E'\n';
  end if;
  if v_type = 'image' then
    return coalesce(v_attrs ->> 'alt', '') || E'\n';
  end if;
  if p_node ? 'content' then
    if jsonb_typeof(p_node -> 'content') <> 'array' then
      raise exception 'INVALID_INPUT' using detail = 'content';
    end if;
    for v_child in select value from jsonb_array_elements(p_node -> 'content') loop
      v_text := v_text || private.document_node_text(p_workspace, v_child, p_depth + 1);
    end loop;
  end if;
  return case when v_type in ('paragraph', 'heading', 'codeBlock') then v_text || E'\n' else v_text end;
end;
$$;

create or replace function private.document_text(p_workspace uuid, p_content jsonb)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_content is null or octet_length(p_content::text) > 1000000 then
    raise exception 'INVALID_INPUT' using detail = 'content_size';
  end if;
  return btrim(private.document_node_text(p_workspace, p_content, 0), E' \t\r\n');
end;
$$;

-- ---------------------------------------------------------------------------
-- Внутренние помощники
-- ---------------------------------------------------------------------------

-- Место в дереве: родитель и проект действуют, глубина не больше трёх уровней.
-- Изменения дерева одного пространства идут по очереди, поэтому два переноса не образуют цикл.
create or replace function private.lock_document_tree(p_workspace uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  select pg_advisory_xact_lock(hashtextextended('documents:' || p_workspace::text, 0));
$$;

create or replace function private.document_level(p_document uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  with recursive up as (
    select d.id, d.parent_id, 1 as level from public.documents d where d.id = p_document
    union all
    select d.id, d.parent_id, up.level + 1
    from up join public.documents d on d.id = up.parent_id
    where up.level < 10
  )
  select coalesce(max(level), 0) from up;
$$;

create or replace function private.document_for_write(p_document uuid, p_allow_archived boolean default false)
returns public.documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_document public.documents;
  v_role public.workspace_role;
begin
  if (select auth.uid()) is null then
    raise exception 'SESSION_EXPIRED';
  end if;
  select * into v_document from public.documents where id = p_document;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  v_role := private.member_role(v_document.workspace_id);
  if v_role is null then
    raise exception 'NOT_FOUND';
  end if;
  if v_role = 'viewer' then
    raise exception 'FORBIDDEN';
  end if;
  if private.workspace_is_archived(v_document.workspace_id) then
    raise exception 'FORBIDDEN' using detail = 'archived';
  end if;
  if v_document.project_id is not null then
    perform private.project_for_write(v_document.project_id);
  end if;
  select * into v_document from public.documents where id = p_document for update;
  if v_document.archived_at is not null and not p_allow_archived then
    raise exception 'FORBIDDEN' using detail = 'archived';
  end if;
  return v_document;
end;
$$;

-- Снимок текущего содержимого. Одинаковые подряд версии не создаются, хранится 50 последних.
create or replace function private.snapshot_document(p_document uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_document public.documents;
begin
  select * into v_document from public.documents where id = p_document;
  if exists (
    select 1 from (
      select v.title, v.content_json from public.document_versions v
      where v.document_id = p_document order by v.revision desc limit 1
    ) last
    where last.title = v_document.title and last.content_json = v_document.content_json
  ) then
    return;
  end if;
  insert into public.document_versions
    (workspace_id, document_id, revision, title, content_json, author_id)
  values (v_document.workspace_id, p_document, v_document.revision, v_document.title,
          v_document.content_json, v_document.updated_by)
  on conflict (document_id, revision) do nothing;
  delete from public.document_versions v
  where v.document_id = p_document and v.revision not in (
    select k.revision from public.document_versions k
    where k.document_id = p_document order by k.revision desc limit 50
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Команды
-- ---------------------------------------------------------------------------

create or replace function public.create_document(
  p_workspace uuid, p_project uuid, p_parent uuid, p_title text, p_content jsonb, p_command_key uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_title text := btrim(coalesce(p_title, ''));
  v_content jsonb := coalesce(p_content, '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb);
  v_project uuid := p_project;
  v_parent public.documents;
  v_role public.workspace_role;
  v_hash text;
  v_id uuid;
begin
  if v_actor is null then
    raise exception 'SESSION_EXPIRED';
  end if;
  v_role := private.member_role(p_workspace);
  if v_role is null then
    raise exception 'NOT_FOUND';
  end if;
  if v_role = 'viewer' then
    raise exception 'FORBIDDEN';
  end if;
  if private.workspace_is_archived(p_workspace) then
    raise exception 'FORBIDDEN' using detail = 'archived';
  end if;
  if p_command_key is null or char_length(v_title) not between 1 and 160 then
    raise exception 'INVALID_INPUT' using detail = 'title';
  end if;
  v_hash := md5(jsonb_build_array(p_workspace, p_project, p_parent, v_title, v_content)::text);
  v_id := private.command_replay('create_document', p_command_key, v_hash);
  if v_id is not null then
    return v_id;
  end if;

  if p_parent is not null then
    perform private.lock_document_tree(p_workspace);
    v_parent := private.document_for_write(p_parent);
    if v_parent.workspace_id <> p_workspace then
      raise exception 'NOT_FOUND';
    end if;
    if private.document_level(p_parent) >= 3 then
      raise exception 'INVALID_INPUT' using detail = 'document_depth';
    end if;
    -- Вложенная страница всегда относится к проекту родителя.
    v_project := v_parent.project_id;
  elsif v_project is not null then
    if (private.project_for_write(v_project)).workspace_id <> p_workspace then
      raise exception 'NOT_FOUND';
    end if;
  end if;

  insert into public.documents
    (workspace_id, project_id, parent_id, title, content_json, plain_text, created_by, updated_by)
  values (p_workspace, v_project, p_parent, v_title, v_content,
          private.document_text(p_workspace, v_content), v_actor, v_actor)
  returning id into v_id;
  perform private.snapshot_document(v_id);
  perform private.command_store('create_document', p_command_key, v_hash, v_id);
  return v_id;
end;
$$;

create or replace function public.save_document(
  p_document uuid, p_expected_revision integer, p_title text, p_content jsonb, p_explicit boolean
)
returns table (revision integer, saved_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_document public.documents;
  v_title text := btrim(coalesce(p_title, ''));
  v_last timestamptz;
begin
  v_document := private.document_for_write(p_document);
  if v_document.revision is distinct from p_expected_revision then
    -- Ответ на прошлое сохранение мог потеряться: то же содержимое конфликтом не считается.
    if v_document.title = v_title and v_document.content_json = p_content
       and v_document.updated_by = (select auth.uid()) then
      return query select v_document.revision, v_document.updated_at;
      return;
    end if;
    raise exception 'CONFLICT' using detail = 'revision';
  end if;
  if char_length(v_title) not between 1 and 160 then
    raise exception 'INVALID_INPUT' using detail = 'title';
  end if;

  if v_document.title <> v_title or v_document.content_json <> p_content then
    update public.documents d
    set title = v_title, content_json = p_content,
        plain_text = private.document_text(v_document.workspace_id, p_content),
        revision = d.revision + 1, updated_by = (select auth.uid()), updated_at = now()
    where d.id = p_document
    returning * into v_document;
  end if;
  select max(v.created_at) into v_last from public.document_versions v where v.document_id = p_document;
  if coalesce(p_explicit, false) or v_last is null or v_last < now() - interval '5 minutes' then
    perform private.snapshot_document(p_document);
  end if;
  return query select v_document.revision, v_document.updated_at;
end;
$$;

create or replace function public.restore_document(
  p_document uuid, p_expected_revision integer, p_version uuid
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_document public.documents;
  v_version public.document_versions;
begin
  v_document := private.document_for_write(p_document);
  if v_document.revision is distinct from p_expected_revision then
    raise exception 'CONFLICT' using detail = 'revision';
  end if;
  select * into v_version from public.document_versions
  where id = p_version and document_id = p_document;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  if v_version.title = v_document.title and v_version.content_json = v_document.content_json then
    return v_document.revision;
  end if;
  perform private.snapshot_document(p_document);
  update public.documents d
  set title = v_version.title, content_json = v_version.content_json,
      plain_text = private.document_text(v_document.workspace_id, v_version.content_json),
      revision = d.revision + 1, updated_by = (select auth.uid()), updated_at = now()
  where d.id = p_document;
  perform private.snapshot_document(p_document);
  return v_document.revision + 1;
end;
$$;

-- Перенос ветки целиком: дочерние страницы получают проект новой вершины.
create or replace function public.move_document(p_document uuid, p_parent uuid, p_project uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_document public.documents;
  v_parent public.documents;
  v_project uuid := p_project;
  v_tree uuid[];
  v_height integer;
begin
  -- Членство проверяется раньше общей блокировки: посторонний не должен задерживать чужое дерево.
  perform private.document_for_write(p_document);
  select * into v_document from public.documents where id = p_document;
  perform private.lock_document_tree(v_document.workspace_id);

  with recursive down as (
    select d.id, 1 as level from public.documents d where d.id = p_document
    union all
    select d.id, down.level + 1 from down join public.documents d on d.parent_id = down.id
    where down.level < 10
  )
  select array_agg(id), max(level) into v_tree, v_height from down;

  if p_parent is not null then
    if p_parent = any (v_tree) then
      raise exception 'INVALID_INPUT' using detail = 'document_cycle';
    end if;
    v_parent := private.document_for_write(p_parent);
    if v_parent.workspace_id <> v_document.workspace_id then
      raise exception 'NOT_FOUND';
    end if;
    if private.document_level(p_parent) + v_height > 3 then
      raise exception 'INVALID_INPUT' using detail = 'document_depth';
    end if;
    v_project := v_parent.project_id;
  elsif v_project is not null then
    if (private.project_for_write(v_project)).workspace_id <> v_document.workspace_id then
      raise exception 'NOT_FOUND';
    end if;
  end if;
  update public.documents set parent_id = p_parent where id = p_document;
  update public.documents set project_id = v_project
  where id = any (v_tree) and project_id is distinct from v_project;
end;
$$;

create or replace function public.set_document_archived(p_document uuid, p_archived boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_document public.documents;
begin
  v_document := private.document_for_write(p_document, true);
  perform private.lock_document_tree(v_document.workspace_id);
  if not p_archived and exists (
    select 1 from public.documents d where d.id = v_document.parent_id and d.archived_at is not null
  ) then
    raise exception 'INVALID_INPUT' using detail = 'document_parent_archived';
  end if;
  with recursive down as (
    select d.id, 1 as level from public.documents d where d.id = p_document
    union all
    select d.id, down.level + 1 from down join public.documents d on d.parent_id = down.id
    where down.level < 10
  )
  update public.documents d
  set archived_at = case when p_archived then coalesce(d.archived_at, now()) end
  from down where d.id = down.id;
  perform private.write_audit(v_document.workspace_id,
    case when p_archived then 'document.archived' else 'document.restored' end, p_document);
end;
$$;

create or replace function public.link_task_document(p_task uuid, p_document uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.tasks;
  v_document public.documents;
begin
  v_task := private.task_for_write(p_task);
  select * into v_document from public.documents
  where id = p_document and workspace_id = v_task.workspace_id;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  if v_document.archived_at is not null then
    raise exception 'FORBIDDEN' using detail = 'archived';
  end if;
  insert into public.task_documents (workspace_id, task_id, document_id, created_by)
  values (v_task.workspace_id, p_task, p_document, (select auth.uid()))
  on conflict (task_id, document_id) do nothing;
end;
$$;

create or replace function public.unlink_task_document(p_task uuid, p_document uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.task_for_write(p_task);
  delete from public.task_documents where task_id = p_task and document_id = p_document;
end;
$$;

-- ---------------------------------------------------------------------------
-- Вложения задач и документов
-- ---------------------------------------------------------------------------

create or replace function public.register_object_upload(
  p_user uuid, p_task uuid, p_document uuid, p_name text, p_mime text, p_byte_size integer
)
returns table (upload_id uuid, storage_path text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := gen_random_uuid();
  v_workspace uuid;
  v_path text;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  if num_nonnulls(p_task, p_document) <> 1 then
    raise exception 'NOT_FOUND';
  end if;
  if p_task is not null then
    v_workspace := (private.task_for_write(p_task)).workspace_id;
    if (select count(*) from public.attachments a where a.task_id = p_task and a.state = 'active') >= 20 then
      raise exception 'INVALID_INPUT' using detail = 'task_files_limit';
    end if;
  else
    v_workspace := (private.document_for_write(p_document)).workspace_id;
    if p_mime not like 'image/%' then
      raise exception 'UNSUPPORTED_TYPE' using detail = 'image_only';
    end if;
  end if;
  if (select count(*) from private.pending_uploads u
      where u.uploader_id = p_user and u.created_at > now() - interval '1 minute') >= 30 then
    raise exception 'RATE_LIMITED' using detail = '60';
  end if;
  v_path := v_workspace || '/' || v_id || '/' || gen_random_uuid();
  insert into private.pending_uploads
    (id, workspace_id, task_id, document_id, uploader_id, storage_path, name, mime, byte_size)
  values (v_id, v_workspace, p_task, p_document, p_user, v_path, p_name, p_mime, p_byte_size);
  return query select v_id, v_path;
end;
$$;

-- Файл задачи или документа публикуется сразу после загрузки: его владелец уже существует.
create or replace function public.finish_upload(p_upload uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_upload private.pending_uploads;
begin
  update private.pending_uploads set stored = true
  where id = p_upload and expires_at > now() returning * into v_upload;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  if v_upload.channel_id is null then
    insert into public.attachments
      (id, workspace_id, task_id, document_id, uploader_id, storage_path, name, mime, byte_size)
    values (v_upload.id, v_upload.workspace_id, v_upload.task_id, v_upload.document_id,
            v_upload.uploader_id, v_upload.storage_path, v_upload.name, v_upload.mime, v_upload.byte_size);
    delete from private.pending_uploads where id = p_upload;
  end if;
end;
$$;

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
  where a.id = p_attachment and a.state = 'active' and m.deleted_at is null;
$$;

create or replace function public.remove_task_attachment(p_attachment uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_file public.attachments;
begin
  select * into v_file from public.attachments
  where id = p_attachment and task_id is not null and state = 'active';
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  perform private.task_for_write(v_file.task_id);
  if v_file.uploader_id is distinct from (select auth.uid())
     and private.member_role(v_file.workspace_id) not in ('owner', 'admin') then
    raise exception 'FORBIDDEN';
  end if;
  update public.attachments set state = 'hidden' where id = p_attachment;
  insert into private.storage_garbage (storage_path) values (v_file.storage_path) on conflict do nothing;
end;
$$;

-- ---------------------------------------------------------------------------
-- Права на выполнение
-- ---------------------------------------------------------------------------

revoke all on function
  private.document_node_text(uuid, jsonb, integer), private.document_text(uuid, jsonb),
  private.lock_document_tree(uuid), private.document_level(uuid),
  private.document_for_write(uuid, boolean), private.snapshot_document(uuid),
  public.create_document(uuid, uuid, uuid, text, jsonb, uuid),
  public.save_document(uuid, integer, text, jsonb, boolean),
  public.restore_document(uuid, integer, uuid),
  public.move_document(uuid, uuid, uuid),
  public.set_document_archived(uuid, boolean),
  public.link_task_document(uuid, uuid),
  public.unlink_task_document(uuid, uuid),
  public.remove_task_attachment(uuid),
  public.register_object_upload(uuid, uuid, uuid, text, text, integer)
from public, anon, authenticated;
grant execute on function
  public.create_document(uuid, uuid, uuid, text, jsonb, uuid),
  public.save_document(uuid, integer, text, jsonb, boolean),
  public.restore_document(uuid, integer, uuid),
  public.move_document(uuid, uuid, uuid),
  public.set_document_archived(uuid, boolean),
  public.link_task_document(uuid, uuid),
  public.unlink_task_document(uuid, uuid),
  public.remove_task_attachment(uuid)
to authenticated;
grant execute on function public.register_object_upload(uuid, uuid, uuid, text, text, integer) to service_role;
