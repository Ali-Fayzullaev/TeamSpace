-- Файлы и документы задачи лежат в отдельных таблицах, а Realtime сообщает только о строке задачи.
-- Её время изменения обновляется вместе с ними. Метки и чек-лист это уже делают в своих командах.
create or replace function private.touch_task()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task uuid := case when tg_op = 'DELETE' then old.task_id else new.task_id end;
begin
  if v_task is not null then
    update public.tasks set updated_at = now() where id = v_task;
  end if;
  return null;
end;
$$;

revoke all on function private.touch_task() from public, anon, authenticated;

create trigger task_documents_touch_task
  after insert or delete on public.task_documents
  for each row execute function private.touch_task();
create trigger attachments_touch_task
  after insert or delete on public.attachments
  for each row execute function private.touch_task();
