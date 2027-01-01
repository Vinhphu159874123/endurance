begin;

create table public.study_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  is_admin boolean not null default false,
  requested_at timestamptz not null default now(),
  decided_at timestamptz
);

create table public.study_owner_setup (
  singleton boolean primary key default true check (singleton),
  code_digest text not null check (code_digest ~ '^[a-f0-9]{64}$')
);

alter table public.study_members enable row level security;
alter table public.study_owner_setup enable row level security;
revoke all on public.study_members, public.study_owner_setup from public, anon, authenticated;
grant select on public.study_members to authenticated;

create function public.study_is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.study_members
    where user_id = (select auth.uid()) and status = 'approved' and is_admin
  );
$$;

create function public.study_is_approved()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.study_members
    where user_id = (select auth.uid()) and status = 'approved'
  );
$$;

create policy "Read own or administer study membership" on public.study_members
  for select to authenticated
  using ((select auth.uid()) = user_id or (select public.study_is_admin()));

create policy "Approved members can access progress" on public.study_progress as restrictive
  for all to authenticated using ((select public.study_is_approved()))
  with check ((select public.study_is_approved()));

create policy "Approved members can access private materials" on storage.objects as restrictive
  for all to authenticated
  using (bucket_id <> 'private-materials' or (select public.study_is_approved()))
  with check (bucket_id <> 'private-materials' or (select public.study_is_approved()));

create function public.register_study_member()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.email is not null then
    insert into public.study_members(user_id, email, requested_at)
    values (new.id, new.email, coalesce(new.created_at, now()))
    on conflict (user_id) do update set email = excluded.email;
  end if;
  return new;
end;
$$;

create trigger register_study_member
after insert or update of email on auth.users
for each row execute function public.register_study_member();

insert into public.study_members(user_id, email, requested_at)
select id, email, coalesce(created_at, now()) from auth.users where email is not null
on conflict (user_id) do nothing;

create function public.get_study_access()
returns table (status text, is_admin boolean, owner_setup_available boolean)
language sql stable security definer set search_path = '' as $$
  select member.status, member.is_admin, exists (select 1 from public.study_owner_setup)
  from public.study_members as member
  where member.user_id = (select auth.uid());
$$;

create function public.claim_study_owner(setup_code text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := (select auth.uid());
begin
  if not exists (select 1 from public.study_members where user_id = caller_id) then
    raise exception 'Sign in with a study account before claiming ownership.';
  end if;
  delete from public.study_owner_setup
  where code_digest = pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(setup_code, 'UTF8')), 'hex');
  if not found then
    raise exception 'The setup code is invalid or has already been used.';
  end if;
  update public.study_members set status = 'approved', is_admin = true, decided_at = now()
  where user_id = caller_id;
end;
$$;

create function public.decide_study_member(member_id uuid, decision text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.study_is_admin() then
    raise exception 'Study owner access required.' using errcode = '42501';
  end if;
  if decision is null or decision not in ('approved', 'declined') then
    raise exception 'Choose approved or declined.';
  end if;
  update public.study_members set status = decision, decided_at = now()
  where user_id = member_id and not is_admin;
  if not found then
    raise exception 'The study account could not be changed.';
  end if;
end;
$$;

revoke execute on function public.register_study_member() from public, anon, authenticated;
revoke execute on function public.study_is_admin(), public.study_is_approved(),
  public.get_study_access(), public.claim_study_owner(text), public.decide_study_member(uuid, text)
  from public, anon;
grant execute on function public.study_is_admin(), public.study_is_approved(),
  public.get_study_access(), public.claim_study_owner(text), public.decide_study_member(uuid, text)
  to authenticated;

commit;
