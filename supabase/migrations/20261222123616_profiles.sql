-- Профили пользователей (раздел 7.2 ТЗ): 1:1 с auth.users.
-- Email не хранится и не раскрывается через общие справочники.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 80),
  timezone text not null default 'Europe/Moscow' check (char_length(timezone) between 1 and 64),
  theme text not null default 'system' check (theme in ('system', 'light', 'dark')),
  avatar_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, timezone, theme) on public.profiles to authenticated;

create policy profiles_select_own
  on public.profiles for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy profiles_update_own
  on public.profiles for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function public.touch_updated_at();

-- Профиль создаётся сразу при регистрации. Имя берём из метаданных или из локальной части адреса.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  raw_name text := coalesce(new.raw_user_meta_data ->> 'display_name', '');
begin
  if char_length(btrim(raw_name)) = 0 then
    raw_name := split_part(coalesce(new.email, 'Участник'), '@', 1);
  end if;
  insert into public.profiles (user_id, display_name)
  values (new.id, left(btrim(raw_name), 80))
  on conflict (user_id) do nothing;
  return new;
end;
$$;

revoke all on function private.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();
