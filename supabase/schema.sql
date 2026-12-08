-- Rental brokerage marketplace schema (Supabase / Postgres)
-- Paste into the Supabase SQL editor and run.

-- ============ ENUMS ============
create type user_role      as enum ('tenant', 'landlord', 'admin');
create type property_type  as enum ('apartment', 'house', 'condominium', 'villa', 'studio', 'room', 'commercial');
create type listing_status as enum ('draft', 'pending', 'published', 'rented', 'archived');
create type viewing_status as enum ('requested', 'confirmed', 'completed', 'cancelled');
create type lease_status   as enum ('pending', 'active', 'ended', 'cancelled');
create type payment_status as enum ('pending', 'paid', 'failed', 'refunded');
create type payment_kind   as enum ('deposit', 'rent', 'commission');

-- ============ PROFILES ============
-- One row per auth user. Created automatically by trigger below.
create table profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  role        user_role not null default 'tenant',
  full_name   text,
  phone       text,
  telegram_id text,
  avatar_url  text,
  verified    boolean not null default false,   -- set by admin after ID check
  created_at  timestamptz not null default now()
);

-- ============ LISTINGS ============
create table listings (
  id            uuid primary key default gen_random_uuid(),
  landlord_id   uuid not null references profiles(id) on delete cascade,
  title         text not null,
  description   text,
  property_type property_type not null,
  status        listing_status not null default 'draft',

  price_monthly numeric(12,2) not null check (price_monthly >= 0),
  currency      text not null default 'ETB',
  deposit       numeric(12,2),

  bedrooms      smallint,
  bathrooms     smallint,
  area_sqm      numeric(8,2),
  furnished     boolean default false,
  amenities     text[] default '{}',            -- e.g. {'parking','wifi','water_tank'}

  city          text not null default 'Addis Ababa',
  sub_city      text,
  neighborhood  text,
  address       text,
  lat           double precision,
  lng           double precision,

  available_from date,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index listings_status_idx   on listings(status);
create index listings_landlord_idx on listings(landlord_id);
create index listings_search_idx   on listings(city, sub_city, price_monthly);
create index listings_fts_idx      on listings
  using gin (to_tsvector('simple', coalesce(title,'') || ' ' || coalesce(description,'') || ' ' || coalesce(neighborhood,'')));
-- Later, for radius search: enable PostGIS and add a geography(point) column.

create table listing_photos (
  id          uuid primary key default gen_random_uuid(),
  listing_id  uuid not null references listings(id) on delete cascade,
  url         text not null,                    -- Supabase Storage public URL
  position    smallint not null default 0,
  created_at  timestamptz not null default now()
);
create index listing_photos_listing_idx on listing_photos(listing_id, position);

create table favorites (
  user_id     uuid not null references profiles(id) on delete cascade,
  listing_id  uuid not null references listings(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (user_id, listing_id)
);

-- ============ INQUIRIES + MESSAGES ============
-- Conversation between tenant and landlord about a listing.
-- Admin (you, the broker) can read and join every thread.
create table inquiries (
  id          uuid primary key default gen_random_uuid(),
  listing_id  uuid not null references listings(id) on delete cascade,
  tenant_id   uuid not null references profiles(id) on delete cascade,
  created_at  timestamptz not null default now(),
  unique (listing_id, tenant_id)
);

create table messages (
  id          uuid primary key default gen_random_uuid(),
  inquiry_id  uuid not null references inquiries(id) on delete cascade,
  sender_id   uuid not null references profiles(id) on delete cascade,
  body        text not null,
  created_at  timestamptz not null default now()
);
create index messages_inquiry_idx on messages(inquiry_id, created_at);

-- ============ VIEWINGS ============
create table viewings (
  id            uuid primary key default gen_random_uuid(),
  listing_id    uuid not null references listings(id) on delete cascade,
  tenant_id     uuid not null references profiles(id) on delete cascade,
  scheduled_at  timestamptz not null,
  status        viewing_status not null default 'requested',
  notes         text,
  created_at    timestamptz not null default now()
);
create index viewings_listing_idx on viewings(listing_id);
create index viewings_tenant_idx  on viewings(tenant_id);

-- ============ LEASES (the "deal" you broker) ============
create table leases (
  id                 uuid primary key default gen_random_uuid(),
  listing_id         uuid not null references listings(id),
  tenant_id          uuid not null references profiles(id),
  landlord_id        uuid not null references profiles(id),
  start_date         date not null,
  end_date           date,
  monthly_rent       numeric(12,2) not null,
  deposit            numeric(12,2),
  commission_percent numeric(5,2) not null default 5.00,   -- your cut
  commission_amount  numeric(12,2),
  status             lease_status not null default 'pending',
  contract_url       text,                                  -- signed PDF in Storage
  created_at         timestamptz not null default now()
);
create index leases_tenant_idx   on leases(tenant_id);
create index leases_landlord_idx on leases(landlord_id);

-- ============ PAYMENTS ============
create table payments (
  id            uuid primary key default gen_random_uuid(),
  lease_id      uuid not null references leases(id) on delete cascade,
  kind          payment_kind not null,
  amount        numeric(12,2) not null,
  currency      text not null default 'ETB',
  status        payment_status not null default 'pending',
  provider      text,                           -- 'chapa', 'telebirr', 'manual'
  provider_ref  text,                           -- transaction id from provider
  paid_at       timestamptz,
  created_at    timestamptz not null default now()
);
create index payments_lease_idx on payments(lease_id);

-- ============ REVIEWS ============
create table reviews (
  id           uuid primary key default gen_random_uuid(),
  lease_id     uuid not null references leases(id) on delete cascade,
  reviewer_id  uuid not null references profiles(id) on delete cascade,
  reviewee_id  uuid not null references profiles(id) on delete cascade,
  rating       smallint not null check (rating between 1 and 5),
  comment      text,
  created_at   timestamptz not null default now(),
  unique (lease_id, reviewer_id)
);

-- ============ TRIGGERS ============
-- Auto-create profile on signup. Users may pick tenant or landlord, never admin.
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, full_name, role)
  values (
    new.id,
    new.raw_user_meta_data->>'full_name',
    case when new.raw_user_meta_data->>'role' = 'landlord'
         then 'landlord'::user_role else 'tenant'::user_role end
  );
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

create or replace function set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

create trigger listings_updated_at
  before update on listings
  for each row execute function set_updated_at();

-- ============ ROW LEVEL SECURITY ============
create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin');
$$;

alter table profiles       enable row level security;
alter table listings       enable row level security;
alter table listing_photos enable row level security;
alter table favorites      enable row level security;
alter table inquiries      enable row level security;
alter table messages       enable row level security;
alter table viewings       enable row level security;
alter table leases         enable row level security;
alter table payments       enable row level security;
alter table reviews        enable row level security;

-- profiles: readable by logged-in users; you edit only your own (role/verified locked down below)
create policy "profiles read"   on profiles for select to authenticated using (true);
create policy "profiles update" on profiles for update to authenticated
  using (id = auth.uid() or is_admin())
  with check (id = auth.uid() or is_admin());

-- Stop users promoting themselves or self-verifying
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
create trigger profiles_protect before update on profiles
  for each row execute function protect_profile_fields();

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
create trigger listings_protect_status before insert or update on listings
  for each row execute function protect_listing_status();

-- listings: public sees published; landlord manages own; admin sees and edits all
create policy "listings public read" on listings for select
  using (status = 'published' or landlord_id = auth.uid() or is_admin());
create policy "listings landlord insert" on listings for insert to authenticated
  with check (landlord_id = auth.uid());
create policy "listings landlord update" on listings for update to authenticated
  using (landlord_id = auth.uid() or is_admin());
create policy "listings landlord delete" on listings for delete to authenticated
  using (landlord_id = auth.uid() or is_admin());

-- photos: follow the listing
create policy "photos read" on listing_photos for select using (
  exists (select 1 from listings l where l.id = listing_id
          and (l.status = 'published' or l.landlord_id = auth.uid() or is_admin())));
create policy "photos write" on listing_photos for all to authenticated using (
  exists (select 1 from listings l where l.id = listing_id
          and (l.landlord_id = auth.uid() or is_admin())));

-- favorites: own only
create policy "favorites own" on favorites for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- inquiries: tenant, listing's landlord, or admin
create policy "inquiries read" on inquiries for select to authenticated using (
  tenant_id = auth.uid() or is_admin()
  or exists (select 1 from listings l where l.id = listing_id and l.landlord_id = auth.uid()));
create policy "inquiries create" on inquiries for insert to authenticated
  with check (tenant_id = auth.uid());

-- messages: participants of the inquiry, or admin
create policy "messages read" on messages for select to authenticated using (
  is_admin() or exists (
    select 1 from inquiries i join listings l on l.id = i.listing_id
    where i.id = inquiry_id and (i.tenant_id = auth.uid() or l.landlord_id = auth.uid())));
create policy "messages send" on messages for insert to authenticated with check (
  sender_id = auth.uid() and (is_admin() or exists (
    select 1 from inquiries i join listings l on l.id = i.listing_id
    where i.id = inquiry_id and (i.tenant_id = auth.uid() or l.landlord_id = auth.uid()))));

-- viewings: tenant, listing's landlord, or admin
create policy "viewings read" on viewings for select to authenticated using (
  tenant_id = auth.uid() or is_admin()
  or exists (select 1 from listings l where l.id = listing_id and l.landlord_id = auth.uid()));
create policy "viewings create" on viewings for insert to authenticated
  with check (tenant_id = auth.uid());
create policy "viewings update" on viewings for update to authenticated using (
  tenant_id = auth.uid() or is_admin()
  or exists (select 1 from listings l where l.id = listing_id and l.landlord_id = auth.uid()));

-- leases: parties read; only admin writes (you control the deal)
create policy "leases read" on leases for select to authenticated
  using (tenant_id = auth.uid() or landlord_id = auth.uid() or is_admin());
create policy "leases admin write" on leases for all to authenticated
  using (is_admin()) with check (is_admin());

-- payments: parties read; writes happen server-side via service role / admin
create policy "payments read" on payments for select to authenticated using (
  is_admin() or exists (select 1 from leases l where l.id = lease_id
                        and (l.tenant_id = auth.uid() or l.landlord_id = auth.uid())));
create policy "payments admin write" on payments for all to authenticated
  using (is_admin()) with check (is_admin());

-- reviews: public read; only lease parties can write their own
create policy "reviews read" on reviews for select using (true);
create policy "reviews write" on reviews for insert to authenticated with check (
  reviewer_id = auth.uid() and exists (
    select 1 from leases l where l.id = lease_id
    and (l.tenant_id = auth.uid() or l.landlord_id = auth.uid())));

-- ============ STORAGE (create in dashboard or here) ============
insert into storage.buckets (id, name, public)
values ('listing-photos', 'listing-photos', true) on conflict (id) do nothing;
create policy "listing photo uploads" on storage.objects for insert to authenticated
  with check (bucket_id = 'listing-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
    and exists (select 1 from public.listings l
      where l.id::text = (storage.foldername(name))[2] and l.landlord_id = auth.uid()));
create policy "listing photo removal" on storage.objects for delete to authenticated
  using (bucket_id = 'listing-photos' and (storage.foldername(name))[1] = auth.uid()::text);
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

-- ============ MAKE YOURSELF ADMIN (run once after you sign up) ============
-- update profiles set role = 'admin' where id = '<your-auth-user-uuid>';
