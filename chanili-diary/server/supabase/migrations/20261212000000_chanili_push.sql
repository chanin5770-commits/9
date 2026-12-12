-- ChaniLi push server: stores ONLY a push endpoint and reminder times.
-- No names, phone numbers, kindergartens or screenshots ever reach the server.
create table if not exists public.chanili_devices (
  id uuid primary key default gen_random_uuid(),
  secret_hash text not null,                 -- sha256 of a random device secret (secret itself stays on the phone)
  subscription jsonb not null,               -- Web Push subscription (endpoint + keys)
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);
create table if not exists public.chanili_reminders (
  id bigserial primary key,
  device_id uuid not null references public.chanili_devices(id) on delete cascade,
  fire_at timestamptz not null,
  sent_at timestamptz,
  unique (device_id, fire_at)
);
create index if not exists chanili_reminders_due on public.chanili_reminders (fire_at) where sent_at is null;

-- Lock both tables: RLS on with NO policies => no access with the public anon key.
-- Only the edge function (service role) can read or write.
alter table public.chanili_devices enable row level security;
alter table public.chanili_reminders enable row level security;
revoke all on public.chanili_devices, public.chanili_reminders from anon, authenticated;
