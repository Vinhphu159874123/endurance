begin;

create table public.study_source_books (
  volume smallint primary key check (volume between 12 and 21),
  pages smallint not null check (pages > 0),
  pdf_bytes bigint not null check (pdf_bytes > 0),
  text_pages smallint not null default 0 check (text_pages between 0 and pages),
  source_url text not null check (source_url like 'https://onthiielts.com.vn/%'),
  updated_at timestamptz not null default now()
);

alter table public.study_source_books enable row level security;
revoke all on public.study_source_books from public, anon, authenticated;
grant select, insert, update on public.study_source_books to authenticated;

create policy "Approved members can browse the source library" on public.study_source_books
  for select to authenticated using ((select public.study_is_approved()));
create policy "Study owner can add a source book" on public.study_source_books
  for insert to authenticated with check ((select public.study_is_admin()));
create policy "Study owner can update a source book" on public.study_source_books
  for update to authenticated
  using ((select public.study_is_admin())) with check ((select public.study_is_admin()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('study-source-books', 'study-source-books', false, 52428800, array['application/pdf', 'text/plain']);

create policy "Approved members can read the source library" on storage.objects
  for select to authenticated
  using (bucket_id = 'study-source-books' and (select public.study_is_approved()));
create policy "Study owner can add a source file" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'study-source-books' and (select public.study_is_admin()));
create policy "Study owner can update a source file" on storage.objects
  for update to authenticated
  using (bucket_id = 'study-source-books' and (select public.study_is_admin()))
  with check (bucket_id = 'study-source-books' and (select public.study_is_admin()));

commit;
