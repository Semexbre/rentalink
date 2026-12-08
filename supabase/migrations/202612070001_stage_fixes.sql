-- Apply to a database that already has schema.sql installed.
-- Run as the database owner in the Supabase SQL editor.
begin;
create or replace function protect_profile_fields() returns trigger
language plpgsql as $$
begin
  -- Trusted SQL editor / service-role operations can bootstrap the first admin.
  if current_user not in ('postgres', 'service_role', 'supabase_admin')
     and not is_admin() and (new.role <> old.role or new.verified <> old.verified) then
    raise exception 'Not allowed to change role or verified status';
  end if;
  return new;
end $$;

-- Owners cannot bypass the broker's approval by writing directly to the API.
create or replace function protect_listing_status() returns trigger
language plpgsql as $$
begin
  if current_user in ('postgres', 'service_role', 'supabase_admin') or is_admin() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.status not in ('draft', 'pending') then
      raise exception 'Only admins can publish listings';
    end if;
  elsif new.status is distinct from old.status and new.status = 'published' then
    raise exception 'Only admins can publish listings';
  end if;
  return new;
end $$;
drop trigger if exists listings_protect_status on public.listings;
create trigger listings_protect_status before insert or update on listings
  for each row execute function protect_listing_status();

insert into storage.buckets (id, name, public)
values ('listing-photos', 'listing-photos', true) on conflict (id) do nothing;
drop policy if exists "listing photo uploads" on storage.objects;
create policy "listing photo uploads" on storage.objects for insert to authenticated
  with check (bucket_id = 'listing-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
    and exists (select 1 from public.listings l
      where l.id::text = (storage.foldername(name))[2] and l.landlord_id = auth.uid()));
drop policy if exists "listing photo removal" on storage.objects;
create policy "listing photo removal" on storage.objects for delete to authenticated
  using (bucket_id = 'listing-photos' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "listing photo owner read" on storage.objects;
create policy "listing photo owner read" on storage.objects for select to authenticated
  using (bucket_id = 'listing-photos' and (storage.foldername(name))[1] = auth.uid()::text);
-- insert into storage.buckets (id, name, public) values ('contracts', 'contracts', false);

-- Required by MessageThread's postgres_changes subscription.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages') then
    alter publication supabase_realtime add table public.messages;
  end if;
end $$;


commit;
