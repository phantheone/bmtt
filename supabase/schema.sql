-- ============================================================
-- BMT Lifeprint — Supabase Schema (Demo 2: Live Database)
-- Single-barber MVP with barber_id ready for multi-barber growth.
-- Safe to run more than once in the Supabase SQL Editor.
--
-- Tables:   barbers, services, bookings (5-min pending hold lock),
--           blocked_slots (walk-ins / holidays)
-- Security: RLS on every table; catalog is public-read only,
--           bookings + blocks are server-only (service_role).
-- RPC:      create_booking_hold(...) — atomic, race-safe hold.
-- ============================================================

create extension if not exists pgcrypto;

-- ------------------------------------------------------------
-- 1. Barbers (single default row for MVP)
-- ------------------------------------------------------------
create table if not exists public.barbers (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.barbers (slug, name, is_active)
values ('bmt-lead', 'BMT Lifeprint Lead Barber', true)
on conflict (slug) do nothing;

-- ------------------------------------------------------------
-- 2. Services catalog (IDs must match src/lib/config.ts)
-- ------------------------------------------------------------
create table if not exists public.services (
  id text primary key,
  name text not null,
  description text not null default '',
  price_inr integer not null check (price_inr > 0),
  duration_minutes integer not null check (duration_minutes > 0),
  slots_required integer not null check (slots_required between 1 and 6),
  requires_home_address boolean not null default false,
  is_active boolean not null default true,
  sort_order integer not null default 0
);

insert into public.services (id, name, description, price_inr, duration_minutes, slots_required, requires_home_address, is_active, sort_order)
values
  ('normal-haircut', 'Normal Haircut / Fade', 'Clean skin fade, taper, burst fade, or classic cut with crisp razor finish.', 250, 45, 1, false, true, 1),
  ('freestyle-cut', 'Haircut + Freestyle / Styling', 'Precision cut paired with custom freestyle razor design and textured styling.', 400, 45, 1, false, true, 2),
  ('braiding-color', 'Braiding / Hair Coloring', 'Cornrows, twists, or custom hair coloring session. Upfront base deposit secures 2 back-to-back slots.', 800, 90, 2, false, true, 3),
  ('wedding-home', 'Wedding Prep / Home Booking', 'Full grooming session at your location in Shillong for weddings, shoots, or events.', 1500, 135, 3, true, true, 4)
on conflict (id) do update set
  name = excluded.name,
  description = excluded.description,
  price_inr = excluded.price_inr,
  duration_minutes = excluded.duration_minutes,
  slots_required = excluded.slots_required,
  requires_home_address = excluded.requires_home_address,
  is_active = excluded.is_active,
  sort_order = excluded.sort_order;

-- ------------------------------------------------------------
-- 3. Bookings (5-minute pending hold lock + confirmed bookings)
--    occupied_slots holds every 45m grid slot the service needs:
--    45m = 1 slot, 90m = 2 slots, 135m = 3 slots (IST HH:mm).
-- ------------------------------------------------------------
create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  reference_code text unique not null,
  barber_id uuid not null references public.barbers(id) on delete restrict,
  service_id text not null references public.services(id) on delete restrict,
  service_name text not null,
  booking_date date not null,
  start_slot text not null,
  occupied_slots text[] not null,
  duration_minutes integer not null check (duration_minutes > 0),
  amount_inr integer not null check (amount_inr > 0),
  customer_name text not null,
  whatsapp_number text not null,
  style_note text not null default '',
  home_address text not null default '',
  reference_photos text[] not null default '{}',
  status text not null default 'pending'
    check (status in ('pending', 'confirmed', 'cancelled', 'expired')),
  expires_at timestamptz not null default (now() + interval '5 minutes'),
  razorpay_order_id text,
  razorpay_payment_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Upgrade safety if an older copy of the table already exists
alter table public.bookings add column if not exists updated_at timestamptz not null default now();

create index if not exists idx_bookings_barber_date
  on public.bookings (barber_id, booking_date);
create index if not exists idx_bookings_active_holds
  on public.bookings (booking_date, status, expires_at);
create index if not exists idx_bookings_occupied_slots
  on public.bookings using gin (occupied_slots);

-- ------------------------------------------------------------
-- 4. Manual blocked slots / holidays (from /admin)
--    slot_time = null  -> entire day closed
--    slot_time = HH:mm -> single 45-minute grid slot blocked
-- ------------------------------------------------------------
create table if not exists public.blocked_slots (
  id uuid primary key default gen_random_uuid(),
  barber_id uuid not null references public.barbers(id) on delete cascade,
  block_date date not null,
  slot_time text,
  reason text not null default 'Blocked by barber',
  created_at timestamptz not null default now()
);

create index if not exists idx_blocked_slots_date
  on public.blocked_slots (barber_id, block_date);

-- One block per barber/date/slot; NULL slot_time (full day) counts as a value.
create unique index if not exists uq_blocked_slots_barber_date_slot
  on public.blocked_slots (barber_id, block_date, slot_time) nulls not distinct;

-- ------------------------------------------------------------
-- 5. Row Level Security + table privileges
-- ------------------------------------------------------------
alter table public.barbers enable row level security;
alter table public.services enable row level security;
alter table public.bookings enable row level security;
alter table public.blocked_slots enable row level security;

-- Browser (anon / authenticated) may only read the active catalog.
-- Bookings and blocked slots have RLS enabled with no browser policies,
-- so they are reachable only through the server (service_role key).
drop policy if exists "public_read_services" on public.services;
create policy "public_read_services"
  on public.services for select
  using (is_active = true);

drop policy if exists "public_read_barbers" on public.barbers;
create policy "public_read_barbers"
  on public.barbers for select
  using (is_active = true);

revoke all on table public.barbers, public.services, public.bookings, public.blocked_slots
  from anon, authenticated;
grant select on table public.services, public.barbers to anon, authenticated;
grant all on table public.barbers, public.services, public.bookings, public.blocked_slots
  to service_role;

-- ------------------------------------------------------------
-- 6. Atomic 5-minute hold RPC
--    Serializes concurrent holds per barber + date with an advisory
--    lock, rejects blocked slots and overlapping confirmed bookings /
--    unexpired pending holds, then inserts a pending hold that expires
--    in exactly 5 minutes.
-- ------------------------------------------------------------
create or replace function public.create_booking_hold(
  p_reference_code text,
  p_service_id text,
  p_service_name text,
  p_booking_date date,
  p_start_slot text,
  p_occupied_slots text[],
  p_duration_minutes integer,
  p_amount_inr integer,
  p_customer_name text,
  p_whatsapp_number text,
  p_style_note text,
  p_home_address text,
  p_reference_photos text[] default '{}'
)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_barber_slug text := 'bmt-lead';
  v_barber_id uuid;
  v_conflict_count integer;
  v_block_count integer;
  v_booking public.bookings;
begin
  if p_occupied_slots is null or array_length(p_occupied_slots, 1) is null then
    raise exception 'INVALID_SLOTS';
  end if;

  -- Serialize concurrent requests for the same barber + date
  perform pg_advisory_xact_lock(hashtext(p_booking_date::text || ':' || v_barber_slug));

  select id into v_barber_id
  from public.barbers
  where slug = v_barber_slug and is_active = true
  limit 1;

  if v_barber_id is null then
    raise exception 'DEFAULT_BARBER_MISSING';
  end if;

  -- Tidy up stale holds for this date so the table stays clean
  update public.bookings
  set status = 'expired', updated_at = now()
  where barber_id = v_barber_id
    and booking_date = p_booking_date
    and status = 'pending'
    and expires_at <= now();

  -- Check manual blocks (full day or any overlapping slot)
  select count(*) into v_block_count
  from public.blocked_slots
  where barber_id = v_barber_id
    and block_date = p_booking_date
    and (slot_time is null or slot_time = any(p_occupied_slots));

  if v_block_count > 0 then
    raise exception 'SLOT_BLOCKED';
  end if;

  -- Check overlapping confirmed bookings or unexpired pending holds
  select count(*) into v_conflict_count
  from public.bookings
  where barber_id = v_barber_id
    and booking_date = p_booking_date
    and (status = 'confirmed' or (status = 'pending' and expires_at > now()))
    and occupied_slots && p_occupied_slots;

  if v_conflict_count > 0 then
    raise exception 'SLOT_CONFLICT';
  end if;

  insert into public.bookings (
    reference_code, barber_id, service_id, service_name, booking_date,
    start_slot, occupied_slots, duration_minutes, amount_inr,
    customer_name, whatsapp_number, style_note, home_address, reference_photos,
    status, expires_at
  ) values (
    p_reference_code, v_barber_id, p_service_id, p_service_name, p_booking_date,
    p_start_slot, p_occupied_slots, p_duration_minutes, p_amount_inr,
    p_customer_name, p_whatsapp_number, coalesce(p_style_note, ''), coalesce(p_home_address, ''),
    coalesce(p_reference_photos, '{}'),
    'pending', now() + interval '5 minutes'
  )
  returning * into v_booking;

  return v_booking;
end;
$$;

-- ------------------------------------------------------------
-- 7. Only the server (service_role) may execute the hold RPC
-- ------------------------------------------------------------
revoke all on function public.create_booking_hold(
  text, text, text, date, text, text[], integer, integer, text, text, text, text, text[]
) from public, anon, authenticated;

grant execute on function public.create_booking_hold(
  text, text, text, date, text, text[], integer, integer, text, text, text, text, text[]
) to service_role;

-- ------------------------------------------------------------
-- 8. Refresh PostgREST schema cache so the tables/RPC work immediately
-- ------------------------------------------------------------
notify pgrst, 'reload schema';
