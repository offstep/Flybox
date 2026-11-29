-- FlyBox initial backend schema
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated, service_role;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  avatar_path text,
  role text not null default 'user' check (role in ('user','admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.genres (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  created_at timestamptz not null default now()
);
create table public.titles (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('movie','series')),
  status text not null default 'draft' check (status in ('draft','published','archived')),
  title text not null,
  slug text not null unique,
  synopsis text,
  release_year smallint check (release_year between 1888 and 2200),
  duration_minutes integer check (duration_minutes is null or duration_minutes > 0),
  age_rating text,
  poster_path text,
  backdrop_path text,
  featured boolean not null default false,
  published_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.title_genres (
  title_id uuid not null references public.titles(id) on delete cascade,
  genre_id uuid not null references public.genres(id) on delete cascade,
  primary key (title_id, genre_id)
);
create table public.seasons (
  id uuid primary key default gen_random_uuid(),
  title_id uuid not null references public.titles(id) on delete cascade,
  season_number smallint not null check (season_number > 0),
  name text,
  unique (title_id, season_number)
);
create table public.episodes (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons(id) on delete cascade,
  episode_number smallint not null check (episode_number > 0),
  title text not null,
  synopsis text,
  duration_minutes integer check (duration_minutes is null or duration_minutes > 0),
  thumbnail_path text,
  unique (season_id, episode_number)
);
create table public.title_people (
  id uuid primary key default gen_random_uuid(),
  title_id uuid not null references public.titles(id) on delete cascade,
  person_name text not null,
  credit_role text not null check (credit_role in ('director','writer','cast','producer')),
  character_name text,
  sort_order integer not null default 0
);
create table public.favorites (
  user_id uuid not null references public.profiles(id) on delete cascade,
  title_id uuid not null references public.titles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, title_id)
);
create table public.watch_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title_id uuid not null references public.titles(id) on delete cascade,
  episode_id uuid references public.episodes(id) on delete cascade,
  position_seconds integer not null default 0 check (position_seconds >= 0),
  completed boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint watch_progress_unique_episode unique (user_id, title_id, episode_id)
);
create unique index watch_progress_movie_unique on public.watch_progress(user_id, title_id) where episode_id is null;
create table public.user_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  autoplay boolean not null default true,
  subtitles_enabled boolean not null default false,
  preferred_quality text not null default 'auto' check (preferred_quality in ('auto','480p','720p','1080p','4k')),
  language_code text not null default 'fr',
  updated_at timestamptz not null default now()
);
create table private.video_sources (
  id uuid primary key default gen_random_uuid(),
  title_id uuid references public.titles(id) on delete cascade,
  episode_id uuid references public.episodes(id) on delete cascade,
  provider text not null,
  playback_url text not null,
  is_active boolean not null default true,
  priority smallint not null default 0,
  created_at timestamptz not null default now(),
  constraint video_source_target_check check (
    (title_id is not null and episode_id is null) or
    (title_id is null and episode_id is not null)
  )
);

create index titles_status_published_idx on public.titles(status, published_at desc);
create index titles_featured_idx on public.titles(featured) where status = 'published';
create index episodes_season_idx on public.episodes(season_id, episode_number);
create index favorites_user_created_idx on public.favorites(user_id, created_at desc);
create index watch_progress_user_updated_idx on public.watch_progress(user_id, updated_at desc);
create index video_sources_title_idx on private.video_sources(title_id, priority desc) where is_active;
create index video_sources_episode_idx on private.video_sources(episode_id, priority desc) where is_active;

create or replace function private.is_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'admin'
  );
$$;
revoke all on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated, service_role;

create or replace function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', new.raw_user_meta_data ->> 'full_name'))
  on conflict (id) do nothing;
  return new;
end;
$$;
revoke all on function private.handle_new_user() from public, anon, authenticated;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure private.handle_new_user();

alter table public.profiles enable row level security;
alter table public.genres enable row level security;
alter table public.titles enable row level security;
alter table public.title_genres enable row level security;
alter table public.seasons enable row level security;
alter table public.episodes enable row level security;
alter table public.title_people enable row level security;
alter table public.favorites enable row level security;
alter table public.watch_progress enable row level security;
alter table public.user_settings enable row level security;
alter table private.video_sources enable row level security;

create policy "profiles_read_own" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "profiles_insert_own" on public.profiles for insert to authenticated with check (id = (select auth.uid()) and role = 'user');
create policy "profiles_update_own" on public.profiles for update to authenticated using (id = (select auth.uid()) and role = 'user') with check (id = (select auth.uid()) and role = 'user');
create policy "profiles_admin_all" on public.profiles for all to authenticated using (private.is_admin()) with check (private.is_admin());

create policy "genres_public_read" on public.genres for select to anon, authenticated using (true);
create policy "genres_admin_all" on public.genres for all to authenticated using (private.is_admin()) with check (private.is_admin());
create policy "published_titles_read" on public.titles for select to anon, authenticated using (status = 'published');
create policy "titles_admin_all" on public.titles for all to authenticated using (private.is_admin()) with check (private.is_admin());
create policy "title_genres_public_read" on public.title_genres for select to anon, authenticated using (exists (select 1 from public.titles t where t.id = title_id and t.status = 'published'));
create policy "title_genres_admin_all" on public.title_genres for all to authenticated using (private.is_admin()) with check (private.is_admin());
create policy "seasons_public_read" on public.seasons for select to anon, authenticated using (exists (select 1 from public.titles t where t.id = title_id and t.status = 'published'));
create policy "seasons_admin_all" on public.seasons for all to authenticated using (private.is_admin()) with check (private.is_admin());
create policy "episodes_public_read" on public.episodes for select to anon, authenticated using (
  exists (select 1 from public.seasons s join public.titles t on t.id = s.title_id where s.id = season_id and t.status = 'published')
);
create policy "episodes_admin_all" on public.episodes for all to authenticated using (private.is_admin()) with check (private.is_admin());
create policy "title_people_public_read" on public.title_people for select to anon, authenticated using (exists (select 1 from public.titles t where t.id = title_id and t.status = 'published'));
create policy "title_people_admin_all" on public.title_people for all to authenticated using (private.is_admin()) with check (private.is_admin());
create policy "favorites_own_all" on public.favorites for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "watch_progress_own_all" on public.watch_progress for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "user_settings_own_all" on public.user_settings for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select on public.genres, public.titles, public.title_genres, public.seasons, public.episodes, public.title_people to anon, authenticated;
grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.genres, public.titles, public.title_genres, public.seasons, public.episodes, public.title_people to authenticated;
grant select, insert, delete on public.favorites to authenticated;
grant select, insert, update, delete on public.watch_progress to authenticated;
grant select, insert, update, delete on public.user_settings to authenticated;
revoke all on private.video_sources from anon, authenticated;
grant all on private.video_sources to service_role;
create policy "video_sources_service_role_all" on private.video_sources for all to service_role using (true) with check (true);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('flybox-posters', 'flybox-posters', true, 10485760, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
create policy "flybox_admin_manage_posters" on storage.objects for all to authenticated
using (bucket_id = 'flybox-posters' and private.is_admin())
with check (bucket_id = 'flybox-posters' and private.is_admin());
