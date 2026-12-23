-- Список чатов показывает последнее сообщение (текст, автора, вложение) и цвет проекта.
-- Набор колонок ответа меняется, поэтому функция создаётся заново. Права и счётчики прежние.

drop function public.list_channels(uuid);
create function public.list_channels(p_workspace uuid)
returns table (
  id uuid, name text, kind text, project_key text, archived boolean,
  last_read_at timestamptz, unread integer, peer_id uuid, last_message_at timestamptz,
  dormant boolean, last_author_id uuid, last_body text, last_deleted boolean, last_file text,
  project_color text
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
           l.author_id, l.body, l.deleted, l.file, p.color
    from public.channels c
    join public.workspace_members m on m.workspace_id = c.workspace_id and m.user_id = v_actor
    left join public.channel_reads r on r.channel_id = c.id and r.user_id = v_actor
    left join public.projects p on p.id = c.project_id
    left join lateral (
      select case when c.direct_low = v_actor then c.direct_high else c.direct_low end as peer_id
      where c.kind = 'direct') d on true
    left join public.profiles f on f.user_id = d.peer_id
    left join lateral (
      -- Текст скрытого сообщения в базе пуст, вложение скрыто: в список они не попадут.
      select x.created_at as at, x.author_id, left(x.body, 300) as body,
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
revoke all on function public.list_channels(uuid) from public, anon, authenticated;
grant execute on function public.list_channels(uuid) to authenticated;
