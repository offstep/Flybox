-- Tune foreign-key indexes and keep read/admin policies separate.
create index if not exists favorites_title_id_idx on public.favorites(title_id);
create index if not exists title_genres_genre_id_idx on public.title_genres(genre_id);
create index if not exists title_people_title_id_idx on public.title_people(title_id);
create index if not exists titles_created_by_idx on public.titles(created_by);
create index if not exists watch_progress_episode_id_idx on public.watch_progress(episode_id);
create index if not exists watch_progress_title_id_idx on public.watch_progress(title_id);

drop policy if exists "profiles_read_own" on public.profiles;
drop policy if exists "profiles_insert_own" on public.profiles;
drop policy if exists "profiles_update_own" on public.profiles;
drop policy if exists "profiles_admin_all" on public.profiles;
create policy "profiles_select_own_or_admin" on public.profiles for select to authenticated using (id = (select auth.uid()) or private.is_admin());
create policy "profiles_insert_own_or_admin" on public.profiles for insert to authenticated with check ((id = (select auth.uid()) and role = 'user') or private.is_admin());
create policy "profiles_update_own_or_admin" on public.profiles for update to authenticated using ((id = (select auth.uid()) and role = 'user') or private.is_admin()) with check ((id = (select auth.uid()) and role = 'user') or private.is_admin());
create policy "profiles_delete_admin" on public.profiles for delete to authenticated using (private.is_admin());

drop policy if exists "genres_admin_all" on public.genres;
create policy "genres_admin_insert" on public.genres for insert to authenticated with check (private.is_admin());
create policy "genres_admin_update" on public.genres for update to authenticated using (private.is_admin()) with check (private.is_admin());
create policy "genres_admin_delete" on public.genres for delete to authenticated using (private.is_admin());

drop policy if exists "titles_admin_all" on public.titles;
drop policy if exists "published_titles_read" on public.titles;
create policy "published_titles_anon_read" on public.titles for select to anon using (status = 'published');
create policy "published_titles_or_admin_read" on public.titles for select to authenticated using (status = 'published' or private.is_admin());
create policy "titles_admin_insert" on public.titles for insert to authenticated with check (private.is_admin());
create policy "titles_admin_update" on public.titles for update to authenticated using (private.is_admin()) with check (private.is_admin());
create policy "titles_admin_delete" on public.titles for delete to authenticated using (private.is_admin());

drop policy if exists "title_genres_admin_all" on public.title_genres;
drop policy if exists "title_genres_public_read" on public.title_genres;
create policy "title_genres_anon_read" on public.title_genres for select to anon using (exists (select 1 from public.titles t where t.id = title_id and t.status = 'published'));
create policy "title_genres_auth_read" on public.title_genres for select to authenticated using (private.is_admin() or exists (select 1 from public.titles t where t.id = title_id and t.status = 'published'));
create policy "title_genres_admin_insert" on public.title_genres for insert to authenticated with check (private.is_admin());
create policy "title_genres_admin_update" on public.title_genres for update to authenticated using (private.is_admin()) with check (private.is_admin());
create policy "title_genres_admin_delete" on public.title_genres for delete to authenticated using (private.is_admin());

drop policy if exists "seasons_admin_all" on public.seasons;
drop policy if exists "seasons_public_read" on public.seasons;
create policy "seasons_anon_read" on public.seasons for select to anon using (exists (select 1 from public.titles t where t.id = title_id and t.status = 'published'));
create policy "seasons_auth_read" on public.seasons for select to authenticated using (private.is_admin() or exists (select 1 from public.titles t where t.id = title_id and t.status = 'published'));
create policy "seasons_admin_insert" on public.seasons for insert to authenticated with check (private.is_admin());
create policy "seasons_admin_update" on public.seasons for update to authenticated using (private.is_admin()) with check (private.is_admin());
create policy "seasons_admin_delete" on public.seasons for delete to authenticated using (private.is_admin());

drop policy if exists "episodes_admin_all" on public.episodes;
drop policy if exists "episodes_public_read" on public.episodes;
create policy "episodes_anon_read" on public.episodes for select to anon using (exists (select 1 from public.seasons s join public.titles t on t.id = s.title_id where s.id = season_id and t.status = 'published'));
create policy "episodes_auth_read" on public.episodes for select to authenticated using (private.is_admin() or exists (select 1 from public.seasons s join public.titles t on t.id = s.title_id where s.id = season_id and t.status = 'published'));
create policy "episodes_admin_insert" on public.episodes for insert to authenticated with check (private.is_admin());
create policy "episodes_admin_update" on public.episodes for update to authenticated using (private.is_admin()) with check (private.is_admin());
create policy "episodes_admin_delete" on public.episodes for delete to authenticated using (private.is_admin());

drop policy if exists "title_people_admin_all" on public.title_people;
drop policy if exists "title_people_public_read" on public.title_people;
create policy "title_people_anon_read" on public.title_people for select to anon using (exists (select 1 from public.titles t where t.id = title_id and t.status = 'published'));
create policy "title_people_auth_read" on public.title_people for select to authenticated using (private.is_admin() or exists (select 1 from public.titles t where t.id = title_id and t.status = 'published'));
create policy "title_people_admin_insert" on public.title_people for insert to authenticated with check (private.is_admin());
create policy "title_people_admin_update" on public.title_people for update to authenticated using (private.is_admin()) with check (private.is_admin());
create policy "title_people_admin_delete" on public.title_people for delete to authenticated using (private.is_admin());
