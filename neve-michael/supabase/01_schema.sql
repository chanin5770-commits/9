-- =====================================================================
-- משימת האור – מדליקים את נווה מיכאל
-- סכמת מסד הנתונים (Supabase / Postgres)
-- כל הטבלאות מוגנות ב-RLS. משתתפים ניגשים רק דרך פונקציות RPC מאובטחות.
-- מנהלים (חני ומנדי) ניגשים דרך Supabase Auth + רשימת admins.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------- טבלאות ----------

create table if not exists public.admins (
  email text primary key check (email = lower(email)),
  display_name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.days (
  n int primary key check (n between 1 and 8),
  title text not null default '',
  lesson text not null default '',
  bonus text not null default '',
  task text not null default '',
  open_at timestamptz not null,
  manual_state text not null default 'auto' check (manual_state in ('auto','open','locked')),
  updated_at timestamptz not null default now()
);

create table if not exists public.questions (
  id text primary key,
  day_n int not null references public.days(n) on delete cascade,
  position int not null default 0,
  type text not null check (type in ('mcq','tf','order')),
  prompt text not null,
  options jsonb not null check (jsonb_typeof(options) = 'array'),
  answer jsonb not null,
  explanation text not null default '',
  source text not null default '',
  active boolean not null default true,
  updated_at timestamptz not null default now()
);
create index if not exists questions_day_idx on public.questions(day_n, position);

create table if not exists public.participants (
  id uuid primary key default gen_random_uuid(),
  nickname text not null check (char_length(nickname) between 1 and 20),
  age_group text not null check (age_group in ('עד גיל 6','7 עד 10','11 עד 14','נוער ומבוגרים')),
  parent_ok boolean not null check (parent_ok),
  login_code text not null unique,
  blocked boolean not null default false,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

-- כל מכשיר מקבל אסימון משלו. נשמר רק ה-hash, לא האסימון עצמו.
create table if not exists public.participant_tokens (
  token_hash text primary key,
  participant_id uuid not null references public.participants(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.visits (
  id bigserial primary key,
  participant_id uuid not null references public.participants(id) on delete cascade,
  started_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index if not exists visits_p_idx on public.visits(participant_id, last_seen_at desc);

create table if not exists public.candles (
  participant_id uuid not null references public.participants(id) on delete cascade,
  day_n int not null references public.days(n),
  lit_at timestamptz not null default now(),
  primary key (participant_id, day_n)
);

create table if not exists public.answers (
  participant_id uuid not null references public.participants(id) on delete cascade,
  question_id text not null references public.questions(id) on delete cascade,
  answer jsonb not null,             -- התשובה האחרונה שנשלחה
  correct boolean not null,          -- האם כבר נענתה נכון (ננעלת)
  first_correct boolean not null,    -- נכון בניסיון הראשון (לציון)
  attempts int not null default 1,
  answered_at timestamptz not null default now(),
  correct_at timestamptz,
  primary key (participant_id, question_id)
);

create table if not exists public.gate_results (
  participant_id uuid not null references public.participants(id) on delete cascade,
  day_n int not null references public.days(n),
  score int not null,
  total int not null,
  completed_at timestamptz not null default now(),
  primary key (participant_id, day_n)
);

create table if not exists public.tasks_done (
  participant_id uuid not null references public.participants(id) on delete cascade,
  day_n int not null references public.days(n),
  done_at timestamptz not null default now(),
  primary key (participant_id, day_n)
);

create table if not exists public.prizes (
  id bigserial primary key,
  name text not null,
  description text not null default '',
  quantity int not null default 1 check (quantity >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.winners (
  id bigserial primary key,
  participant_id uuid not null references public.participants(id) on delete cascade,
  prize_id bigint not null references public.prizes(id) on delete restrict,
  day_n int references public.days(n),
  drawn_at timestamptz not null default now(),
  drawn_by text not null,
  delivered boolean not null default false,
  delivered_at timestamptz,
  note text not null default ''
);

create table if not exists public.code_attempts (
  id bigserial primary key,
  at timestamptz not null default now(),
  ok boolean not null
);

-- ---------- RLS: הכול נעול כברירת מחדל ----------
do $$
declare t text;
begin
  foreach t in array array['admins','settings','days','questions','participants','participant_tokens',
    'visits','candles','answers','gate_results','tasks_done','prizes','winners','code_attempts']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
