create table public.study_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('attempt', 'word', 'settings')),
  id text not null,
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  revision bigint not null,
  primary key (user_id, kind, id)
);

alter table public.study_progress enable row level security;
revoke all on public.study_progress from anon, authenticated;
grant select, insert, update on public.study_progress to authenticated;

create policy "Read own progress" on public.study_progress for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Insert own progress" on public.study_progress for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Update own progress" on public.study_progress for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create function public.save_study_progress(
  record_kind text, record_id text, record_payload jsonb, record_revision bigint
) returns void language sql security invoker set search_path = '' as $$
  insert into public.study_progress(user_id, kind, id, payload, revision)
  values ((select auth.uid()), record_kind, record_id, record_payload, record_revision)
  on conflict (user_id, kind, id) do update
    set payload = excluded.payload, revision = excluded.revision
    where study_progress.revision < excluded.revision;
$$;
revoke execute on function public.save_study_progress(text, text, jsonb, bigint) from public, anon;
grant execute on function public.save_study_progress(text, text, jsonb, bigint) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit)
values ('private-materials', 'private-materials', false, 52428800);

create policy "Read own study assets" on storage.objects for select to authenticated
  using (bucket_id = 'private-materials' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Create own study assets" on storage.objects for insert to authenticated
  with check (bucket_id = 'private-materials' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Update own study assets" on storage.objects for update to authenticated
  using (bucket_id = 'private-materials' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'private-materials' and (storage.foldername(name))[1] = (select auth.uid())::text);
