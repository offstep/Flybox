-- Playback duration and recent viewing history.
alter table public.watch_progress
  add column if not exists duration_seconds integer not null default 0
  check (duration_seconds >= 0);

create table if not exists public.watch_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title_id uuid not null references public.titles(id) on delete cascade,
  episode_id uuid references public.episodes(id) on delete cascade,
  watched_at timestamptz not null default now()
);
create index if not exists watch_history_user_watched_idx
  on public.watch_history(user_id, watched_at desc);
alter table public.watch_history enable row level security;
create policy "Users read own watch history" on public.watch_history
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users insert own watch history" on public.watch_history
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Users delete own watch history" on public.watch_history
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Only metadata is stored in Supabase. Encrypted media bytes stay on-device.
create table if not exists public.downloads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  media_type text not null check (media_type in ('movie','tv')),
  tmdb_id bigint not null check (tmdb_id > 0),
  season integer,
  episode integer,
  quality text not null default 'auto',
  status text not null default 'queued'
    check (status in ('queued','downloading','paused','completed','failed')),
  progress numeric(5,2) not null default 0 check (progress between 0 and 100),
  local_key_or_ref text,
  file_size bigint not null default 0 check (file_size >= 0),
  updated_at timestamptz not null default now(),
  constraint downloads_episode_fields check (
    (media_type = 'movie' and season is null and episode is null)
    or (media_type = 'tv' and season > 0 and episode > 0)
  )
);
create index if not exists downloads_user_updated_idx
  on public.downloads(user_id, updated_at desc);
alter table public.downloads enable row level security;
create policy "Users read own downloads" on public.downloads
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users create own downloads" on public.downloads
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Users update own downloads" on public.downloads
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "Users delete own downloads" on public.downloads
  for delete to authenticated using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.watch_history to authenticated;
grant select, insert, update, delete on public.downloads to authenticated;