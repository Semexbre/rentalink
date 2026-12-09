-- Apply after schema.sql and the earlier stage-fixes migration.
begin;
alter table public.profiles add column if not exists verification_status text not null default 'none'
  check (verification_status in ('none', 'pending', 'approved', 'rejected'));
update public.profiles set verification_status = 'approved' where verified and verification_status = 'none';

create table if not exists public.profile_private (
  id uuid primary key references public.profiles(id) on delete cascade,
  id_document_path text,
  telegram_id text,
  telegram_link_code text,
  telegram_link_expires_at timestamptz,
  check (id_document_path is null or split_part(id_document_path, '/', 1) = id::text)
);
-- Also support an earlier manually created private table.
alter table public.profile_private add column if not exists telegram_link_expires_at timestamptz;
create unique index if not exists profile_private_telegram_code_idx
  on public.profile_private(telegram_link_code) where telegram_link_code is not null;
alter table public.profile_private enable row level security;
revoke all on public.profile_private from anon, authenticated;
grant select on public.profile_private to authenticated;
grant all on public.profile_private to service_role;
drop policy if exists "private profile read" on public.profile_private;
create policy "private profile read" on public.profile_private for select to authenticated
  using (id = auth.uid() or public.is_admin());
-- Writes stay server-only; a logged-in user cannot assign Telegram IDs or document paths.

create or replace function public.protect_profile_fields() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user not in ('postgres', 'service_role', 'supabase_admin') and not public.is_admin() then
    if new.role is distinct from old.role or new.verified is distinct from old.verified then
      raise exception 'Not allowed to change role or verified status';
    end if;
    if new.verification_status is distinct from old.verification_status then
      if new.verification_status <> 'pending' or old.verification_status not in ('none', 'rejected')
        or not exists (select 1 from public.profile_private p
          where p.id = new.id and p.id_document_path is not null) then
        raise exception 'Not allowed to change verification status';
      end if;
    end if;
  end if;
  return new;
end $$;

insert into storage.buckets(id, name, public) values ('id-documents', 'id-documents', false)
  on conflict (id) do update set public = false;
drop policy if exists "id document upload" on storage.objects;
create policy "id document upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'id-documents' and (storage.foldername(name))[1] = auth.uid()::text
    and exists (select 1 from public.profiles p where p.id = auth.uid()
      and p.verification_status in ('none', 'rejected')));
drop policy if exists "id document read" on storage.objects;
create policy "id document read" on storage.objects for select to authenticated
  using (bucket_id = 'id-documents' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
drop policy if exists "id document cleanup" on storage.objects;
create policy "id document cleanup" on storage.objects for delete to authenticated
  using (bucket_id = 'id-documents' and (storage.foldername(name))[1] = auth.uid()::text
    and exists (select 1 from public.profiles p where p.id = auth.uid()
      and p.verification_status in ('none', 'rejected')));
commit;
