-- משימת האור: התקנה מלאה. להדביק הכול ב-SQL Editor של Supabase וללחוץ Run.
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
-- =====================================================================
-- פונקציות שרת. כל החישובים (ציון, זכאות, מצב שער) נעשים כאן.
-- =====================================================================

-- ---------- עזר ----------

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(auth.role() = 'authenticated', false)
     and exists (select 1 from public.admins a where a.email = lower(coalesce(auth.jwt()->>'email','')));
$$;

create or replace function public._setting(k text, fallback jsonb) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select value from public.settings where key = k), fallback);
$$;

create or replace function public._hash(tok text) returns text
language sql immutable set search_path = public, extensions as $$
  select encode(extensions.digest(convert_to(tok, 'utf8'), 'sha256'), 'hex');
$$;

-- מזהה משתתף לפי אסימון. זורק שגיאה אם לא תקין.
create or replace function public._pid(tok text) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare p uuid;
begin
  if tok is null or char_length(tok) < 20 then raise exception 'bad_token' using errcode = 'P0001'; end if;
  select t.participant_id into p from public.participant_tokens t
    join public.participants pa on pa.id = t.participant_id
   where t.token_hash = public._hash(tok) and not pa.blocked;
  if p is null then raise exception 'bad_token' using errcode = 'P0001'; end if;
  return p;
end $$;

create or replace function public._new_token(p uuid) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare tok text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  insert into public.participant_tokens(token_hash, participant_id) values (public._hash(tok), p);
  return tok;
end $$;

create or replace function public._new_code() returns text
language plpgsql security definer set search_path = public, extensions as $$
declare
  alphabet text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  c text; b bytea; i int;
begin
  loop
    b := extensions.gen_random_bytes(6); c := '';
    for i in 0..5 loop c := c || substr(alphabet, (get_byte(b, i) % 31) + 1, 1); end loop;
    exit when not exists (select 1 from public.participants where login_code = c);
  end loop;
  return c;
end $$;

-- האם עכשיו שבת (לפי חלונות שמוגדרים בהגדרות)
create or replace function public._shabbat_now() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from jsonb_array_elements(public._setting('shabbat_windows','[]'::jsonb)) w
     where now() >= (w->>0)::timestamptz and now() < (w->>1)::timestamptz);
$$;

-- מצב שער: open / not_yet / shabbat / locked / empty
create or replace function public.day_state(d int) returns text
language plpgsql stable security definer set search_path = public as $$
declare r public.days; qn int;
begin
  select * into r from public.days where n = d;
  if r is null then return 'locked'; end if;
  select count(*) into qn from public.questions where day_n = d and active;
  if r.manual_state = 'locked' then return 'locked'; end if;
  if qn = 0 then return 'empty'; end if;
  if r.manual_state = 'open' then return 'open'; end if;
  if now() < r.open_at then return 'not_yet'; end if;
  if public._shabbat_now() then return 'shabbat'; end if;
  return 'open';
end $$;

-- התקדמות של משתתף (להחזרה לאתר)
create or replace function public._progress(p uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'profile', (select jsonb_build_object('nick', nickname, 'age', age_group, 'parent', parent_ok, 'code', login_code)
                  from public.participants where id = p),
    'lit', coalesce((select jsonb_object_agg('d' || day_n, true) from public.candles where participant_id = p), '{}'::jsonb),
    'progress', coalesce((select jsonb_object_agg('d' || day_n, jsonb_build_object('score', score, 'total', total))
                            from public.gate_results where participant_id = p), '{}'::jsonb),
    'tasks', coalesce((select jsonb_object_agg('d' || day_n, true) from public.tasks_done where participant_id = p), '{}'::jsonb),
    'correct', coalesce((select jsonb_agg(question_id) from public.answers where participant_id = p and correct), '[]'::jsonb)
  );
$$;

-- ---------- פונקציות ציבוריות (לאתר) ----------

-- תוכן השערים, בלי התשובות הנכונות
create or replace function public.get_content() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'shabbat', public._shabbat_now(),
    'days', coalesce((select jsonb_agg(jsonb_build_object(
        'n', d.n, 'title', d.title, 'lesson', d.lesson, 'bonus', d.bonus, 'task', d.task,
        'state', public.day_state(d.n),
        'questions', coalesce((select jsonb_agg(jsonb_build_object(
              'id', q.id, 'type', q.type, 'prompt', q.prompt, 'options', q.options) order by q.position, q.id)
            from public.questions q where q.day_n = d.n and q.active), '[]'::jsonb)
      ) order by d.n) from public.days d), '[]'::jsonb)
  );
$$;

create or replace function public.register(p_nick text, p_age text, p_parent boolean) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare p uuid; tok text; nick text := btrim(coalesce(p_nick, ''));
begin
  if char_length(nick) < 1 or char_length(nick) > 20 then raise exception 'bad_nick' using errcode = 'P0001'; end if;
  if p_parent is not true then raise exception 'parent_required' using errcode = 'P0001'; end if;
  insert into public.participants(nickname, age_group, parent_ok, login_code)
    values (nick, p_age, true, public._new_code()) returning id into p;
  insert into public.visits(participant_id) values (p);
  tok := public._new_token(p);
  return jsonb_build_object('token', tok) || public._progress(p);
end $$;

-- כניסה ממכשיר אחר: כינוי + קוד אישי
create or replace function public.login_with_code(p_nick text, p_code text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare p uuid; recent int;
begin
  select count(*) into recent from public.code_attempts where not ok and at > now() - interval '10 minutes';
  if recent > 200 then raise exception 'too_many_attempts' using errcode = 'P0001'; end if;
  select id into p from public.participants
   where login_code = upper(btrim(coalesce(p_code,''))) and nickname = btrim(coalesce(p_nick,'')) and not blocked;
  insert into public.code_attempts(ok) values (p is not null);
  if p is null then
    perform pg_sleep(0.6);
    raise exception 'bad_code' using errcode = 'P0001';
  end if;
  insert into public.visits(participant_id) values (p);
  update public.participants set last_seen_at = now() where id = p;
  return jsonb_build_object('token', public._new_token(p)) || public._progress(p);
end $$;

-- פתיחת האתר: רושם כניסה (כניסה חדשה אחרי 30 דקות בלי פעילות) ומחזיר התקדמות
create or replace function public.resume(p_token text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare p uuid := public._pid(p_token); v bigint;
begin
  select id into v from public.visits where participant_id = p and last_seen_at > now() - interval '30 minutes'
   order by last_seen_at desc limit 1;
  if v is null then insert into public.visits(participant_id) values (p);
  else update public.visits set last_seen_at = now() where id = v; end if;
  update public.participants set last_seen_at = now() where id = p;
  return public._progress(p);
end $$;

-- הנר נדלק רק דרך finish_day (אחרי 10 מתוך 10)
drop function if exists public.light_candle(text,int);

-- בדיקת תשובה בשרת. שגויה: מחזירה רק "לא נכון" בלי לחשוף את התשובה.
-- נכונה: ננעלת. הציון = מספר השאלות שנענו נכון בניסיון הראשון.
create or replace function public.check_answer(p_token text, p_question text, p_answer jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare p uuid := public._pid(p_token); q public.questions; ok boolean; prev public.answers;
begin
  select * into q from public.questions where id = p_question and active;
  if q is null then raise exception 'bad_question' using errcode = 'P0001'; end if;
  if public.day_state(q.day_n) <> 'open' then raise exception 'day_closed' using errcode = 'P0001'; end if;
  select * into prev from public.answers where participant_id = p and question_id = q.id for update;
  if prev.correct then return jsonb_build_object('correct', true, 'locked', true); end if;
  ok := (p_answer = q.answer);
  if prev is null then
    insert into public.answers(participant_id, question_id, answer, correct, first_correct, attempts, correct_at)
      values (p, q.id, p_answer, ok, ok, 1, case when ok then now() end);
  else
    update public.answers set answer = p_answer, correct = ok, attempts = attempts + 1, answered_at = now(),
           correct_at = case when ok then now() end
     where participant_id = p and question_id = q.id;
  end if;
  return jsonb_build_object('correct', ok);
end $$;

-- סיום שער: רק כשכל השאלות נענו נכון. מדליק את הנר, נכנס להגרלה היומית, ומחזיר סיכום עם התשובות.
create or replace function public.finish_day(p_token text, p_day int) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare p uuid := public._pid(p_token); v_total int; v_ok int; v_first int;
begin
  select count(*) into v_total from public.questions where day_n = p_day and active;
  select count(*) filter (where a.correct), count(*) filter (where a.first_correct) into v_ok, v_first
    from public.answers a join public.questions q on q.id = a.question_id
   where a.participant_id = p and q.day_n = p_day and q.active;
  if v_total = 0 or v_ok < v_total then raise exception 'not_finished' using errcode = 'P0001'; end if;
  insert into public.gate_results(participant_id, day_n, score, total) values (p, p_day, v_first, v_total)
    on conflict (participant_id, day_n) do nothing;
  insert into public.candles(participant_id, day_n) values (p, p_day) on conflict do nothing;
  return jsonb_build_object(
    'score', (select g.score from public.gate_results g where g.participant_id = p and g.day_n = p_day),
    'total', v_total,
    'summary', (select jsonb_agg(jsonb_build_object('id', q.id, 'type', q.type, 'prompt', q.prompt, 'options', q.options,
                  'answer', q.answer, 'explanation', q.explanation, 'source', q.source) order by q.position, q.id)
                from public.questions q where q.day_n = p_day and q.active));
end $$;

create or replace function public.complete_task(p_token text, p_day int) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare p uuid := public._pid(p_token);
begin
  if not exists (select 1 from public.gate_results where participant_id = p and day_n = p_day) then
    raise exception 'finish_gate_first' using errcode = 'P0001';
  end if;
  insert into public.tasks_done(participant_id, day_n) values (p, p_day) on conflict do nothing;
  return jsonb_build_object('ok', true);
end $$;

-- מד האור הקהילתי: נתונים מצטברים בלבד, בלי מידע אישי
create or replace function public.community_light() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'candles', (select count(*) from public.candles c join public.participants p on p.id = c.participant_id where not p.blocked),
    'participants', (select count(*) from public.participants where not blocked),
    'answers', (select count(*) from public.answers where correct),
    'tasks', (select count(*) from public.tasks_done));
$$;

-- ---------- זכאות להגרלה (בשרת): מי שהשלים 10/10 ביום מסוים נכנס להגרלה של אותו יום ----------
create or replace function public._eligible_days(p uuid) returns text
language sql stable security definer set search_path = public as $$
  select string_agg(g.day_n::text, ',' order by g.day_n) from public.gate_results g
    join public.participants pa on pa.id = g.participant_id where g.participant_id = p and not pa.blocked;
$$;

-- ---------- פונקציות מנהלים ----------
create or replace function public._require_admin() returns text
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not_admin' using errcode = '42501'; end if;
  return lower(auth.jwt()->>'email');
end $$;

create or replace function public.admin_participants() returns table (
  id uuid, nickname text, age_group text, login_code text, blocked boolean, registered_at timestamptz, last_seen_at timestamptz,
  visits bigint, candles bigint, candle_days text, questions_solved bigint, first_try_correct bigint, gates bigint,
  score bigint, total bigint, score_pct numeric, tasks bigint, eligible_days text, prizes text
)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public._require_admin();
  return query
  select pa.id, pa.nickname, pa.age_group, pa.login_code, pa.blocked, pa.created_at, pa.last_seen_at,
    (select count(*) from public.visits v where v.participant_id = pa.id),
    (select count(*) from public.candles c where c.participant_id = pa.id),
    (select string_agg(c.day_n::text, ',' order by c.day_n) from public.candles c where c.participant_id = pa.id),
    (select count(*) from public.answers a where a.participant_id = pa.id and a.correct),
    (select count(*) from public.answers a where a.participant_id = pa.id and a.first_correct),
    (select count(*) from public.gate_results g where g.participant_id = pa.id),
    (select coalesce(sum(g.score),0)::bigint from public.gate_results g where g.participant_id = pa.id),
    (select coalesce(sum(g.total),0)::bigint from public.gate_results g where g.participant_id = pa.id),
    (select round(coalesce(sum(g.score)::numeric * 100 / nullif(sum(g.total),0), 0), 1) from public.gate_results g where g.participant_id = pa.id),
    (select count(*) from public.tasks_done t where t.participant_id = pa.id),
    public._eligible_days(pa.id),
    (select string_agg(pr.name || case when w.delivered then ' (נמסר)' else ' (טרם נמסר)' end, '; ')
       from public.winners w join public.prizes pr on pr.id = w.prize_id where w.participant_id = pa.id)
  from public.participants pa order by pa.created_at;
end $$;

create or replace function public.admin_daily() returns table (
  day date, registrations bigint, visits bigint, unique_visitors bigint, candles bigint, answers bigint, gates bigint, tasks bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public._require_admin();
  return query
  with ds as (
    select g::date as day from generate_series(
      (least((select min(created_at) from public.participants), now()) at time zone 'Asia/Jerusalem')::date::timestamp,
      (now() at time zone 'Asia/Jerusalem')::date::timestamp, interval '1 day') g)
  select ds.day,
    (select count(*) from public.participants x where (x.created_at at time zone 'Asia/Jerusalem')::date = ds.day),
    (select count(*) from public.visits x where (x.started_at at time zone 'Asia/Jerusalem')::date = ds.day),
    (select count(distinct x.participant_id) from public.visits x where (x.started_at at time zone 'Asia/Jerusalem')::date = ds.day),
    (select count(*) from public.candles x where (x.lit_at at time zone 'Asia/Jerusalem')::date = ds.day),
    (select count(*) from public.answers x where (x.answered_at at time zone 'Asia/Jerusalem')::date = ds.day),
    (select count(*) from public.gate_results x where (x.completed_at at time zone 'Asia/Jerusalem')::date = ds.day),
    (select count(*) from public.tasks_done x where (x.done_at at time zone 'Asia/Jerusalem')::date = ds.day)
  from ds order by ds.day;
end $$;

-- הגרלה יומית: בוחר באקראי משתתף שהשלים את היום הזה (10/10) ועוד לא זכה
create or replace function public.admin_draw(p_prize bigint, p_day int, p_allow_repeat boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = public, extensions as $$
declare me text := public._require_admin(); pr public.prizes; used int; pick uuid; wid bigint;
begin
  select * into pr from public.prizes where id = p_prize for update;
  if pr is null or not pr.active then raise exception 'bad_prize' using errcode = 'P0001'; end if;
  select count(*) into used from public.winners where prize_id = p_prize;
  if used >= pr.quantity then raise exception 'prize_exhausted' using errcode = 'P0001'; end if;
  select pa.id into pick from public.participants pa
   where not pa.blocked
     and exists (select 1 from public.gate_results g where g.participant_id = pa.id and g.day_n = p_day)
     and not exists (select 1 from public.winners w where w.participant_id = pa.id and w.day_n = p_day)
     and (p_allow_repeat or not exists (select 1 from public.winners w where w.participant_id = pa.id))
   order by extensions.gen_random_uuid() limit 1;
  if pick is null then raise exception 'no_eligible' using errcode = 'P0001'; end if;
  insert into public.winners(participant_id, prize_id, day_n, drawn_by) values (pick, p_prize, p_day, me) returning id into wid;
  return (select jsonb_build_object('winner_id', wid, 'nickname', nickname, 'age_group', age_group, 'login_code', login_code, 'prize', pr.name, 'day', p_day)
            from public.participants where id = pick);
end $$;

-- דוח ליום אחד בלבד (להורדת CSV)
create or replace function public.admin_day_report(p_day int) returns table (
  nickname text, age_group text, login_code text, completed boolean, completed_at timestamptz,
  first_try_score int, total int, solved bigint, attempts bigint, candle_lit boolean, task_done boolean, prize text, delivered boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public._require_admin();
  return query
  select pa.nickname, pa.age_group, pa.login_code, g.participant_id is not null, g.completed_at, g.score, g.total,
    (select count(*) from public.answers a join public.questions q on q.id = a.question_id where a.participant_id = pa.id and q.day_n = p_day and a.correct),
    (select coalesce(sum(a.attempts),0)::bigint from public.answers a join public.questions q on q.id = a.question_id where a.participant_id = pa.id and q.day_n = p_day),
    exists (select 1 from public.candles c where c.participant_id = pa.id and c.day_n = p_day),
    exists (select 1 from public.tasks_done t where t.participant_id = pa.id and t.day_n = p_day),
    (select string_agg(pr.name, '; ') from public.winners w join public.prizes pr on pr.id = w.prize_id where w.participant_id = pa.id and w.day_n = p_day),
    (select bool_and(w.delivered) from public.winners w where w.participant_id = pa.id and w.day_n = p_day)
  from public.participants pa
  left join public.gate_results g on g.participant_id = pa.id and g.day_n = p_day
  where exists (select 1 from public.answers a join public.questions q on q.id = a.question_id where a.participant_id = pa.id and q.day_n = p_day)
  order by g.completed_at nulls last, pa.nickname;
end $$;

create or replace function public.admin_winners() returns table (
  id bigint, nickname text, age_group text, login_code text, prize text, day_n int, drawn_at timestamptz, drawn_by text,
  delivered boolean, delivered_at timestamptz, note text)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public._require_admin();
  return query select w.id, pa.nickname, pa.age_group, pa.login_code, pr.name, w.day_n, w.drawn_at, w.drawn_by, w.delivered, w.delivered_at, w.note
    from public.winners w join public.participants pa on pa.id = w.participant_id join public.prizes pr on pr.id = w.prize_id
   order by w.drawn_at desc;
end $$;

create or replace function public.admin_set_delivered(p_winner bigint, p_delivered boolean, p_note text default null) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  perform public._require_admin();
  update public.winners set delivered = p_delivered, delivered_at = case when p_delivered then now() end,
         note = coalesce(p_note, note) where id = p_winner;
end $$;

create or replace function public.admin_cancel_win(p_winner bigint) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  perform public._require_admin();
  delete from public.winners where id = p_winner;
end $$;

create or replace function public.admin_set_blocked(p_participant uuid, p_blocked boolean) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  perform public._require_admin();
  update public.participants set blocked = p_blocked where id = p_participant;
end $$;

-- ---------- חסימת הרשמה של מנהלים שאינם ברשימה ----------
create or replace function public._guard_admin_signup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.email is null or not exists (select 1 from public.admins where email = lower(new.email)) then
    raise exception 'signup_not_allowed';
  end if;
  return new;
end $$;

drop trigger if exists guard_admin_signup on auth.users;
create trigger guard_admin_signup before insert on auth.users
  for each row execute function public._guard_admin_signup();

-- ---------- הרשאות ----------
revoke all on all functions in schema public from public, anon, authenticated;

grant execute on function public.get_content(), public.register(text,text,boolean), public.login_with_code(text,text),
  public.resume(text), public.check_answer(text,text,jsonb), public.finish_day(text,int),
  public.complete_task(text,int), public.community_light()
  to anon, authenticated;

grant execute on function public.is_admin(), public.admin_participants(), public.admin_daily(), public.admin_day_report(int),
  public.admin_draw(bigint,int,boolean), public.admin_winners(), public.admin_set_delivered(bigint,boolean,text),
  public.admin_cancel_win(bigint), public.admin_set_blocked(uuid,boolean), public.day_state(int)
  to authenticated;

-- מנהלים עורכים ישירות: שאלות, ימים, פרסים, הגדרות (רק אם is_admin)
do $$
declare t text;
begin
  foreach t in array array['questions','days','prizes','settings'] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('drop policy if exists admin_all on public.%I', t);
    execute format('create policy admin_all on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
end $$;
grant usage, select on sequence public.prizes_id_seq to authenticated;

grant select on public.admins to authenticated;
drop policy if exists admin_read on public.admins;
create policy admin_read on public.admins for select to authenticated using (public.is_admin());
-- נתוני התחלה: 8 שערים, 80 השאלות מהאתר, הגדרות ומנהלים
begin;
insert into public.days(n,title,lesson,bonus,task,open_at) values (1,'מהו חג החנוכה?','חנוכה מתחיל בכ"ה בכסלו וחוגגים אותו שמונה ימים. כשהיוונים נכנסו להיכל הם טימאו את כל השמנים שבו. אחרי שבית חשמונאי ניצח, חיפשו שמן טהור ומצאו פך אחד חתום בחותם הכהן הגדול. היה בו שמן ליום אחד בלבד, ונעשה נס והדליקו ממנו שמונה ימים. בשנה שאחריה קבעו חכמים את הימים האלה ימי הלל והודאה.','לפי הגמרא, בימי חנוכה אין מספידים ואין מתענים.','ספרו לילד או להורה אחד את סיפור הפך בשלוש משפטים.','2026-12-04 08:00+02') on conflict (n) do update set title=excluded.title, lesson=excluded.lesson, bonus=excluded.bonus, task=excluded.task, open_at=excluded.open_at;
insert into public.days(n,title,lesson,bonus,task,open_at) values (2,'בית המקדש והמנורה','בבית המקדש עמדה מנורה מזהב טהור, עם שבעה קנים. הכוהנים, אהרן ובניו, הדליקו אותה בשמן זית זך, מערב עד בוקר. המנורה של חנוכה שונה: בחנוכייה יש שמונה נרות ושמש. חכמים אסרו לעשות בבית מנורה בת שבעה קנים כמו של המקדש.','בית המקדש הראשון נבנה בירושלים, בהר המוריה, בידי שלמה המלך.','ציירו מנורה של המקדש וחנוכייה, וספרו כמה קנים יש בכל אחת.','2026-12-05 18:30+02') on conflict (n) do update set title=excluded.title, lesson=excluded.lesson, bonus=excluded.bonus, task=excluded.task, open_at=excluded.open_at;
insert into public.days(n,title,lesson,bonus,task,open_at) values (3,'גזרות היוונים','בבית שני גזרו מלכי יוון גזרות על ישראל. הם ביטלו את דתם ולא הניחו להם לעסוק בתורה ובמצוות. הם נכנסו להיכל, פרצו בו פרצות וטימאו את הטהרות. צר להם לישראל מאוד ולחצו אותם לחץ גדול, עד שהקב"ה רחם עליהם והושיע אותם.','הרמב"ם מתאר שאחרי הניצחון נכנסו להיכל ולא מצאו שמן טהור אלא פך אחד.','דברו במשפחה: למה חשוב לנו ללמוד תורה ולקיים מצוות, ואיזו מצווה נקבל על עצמנו השנה?','2026-12-06 08:00+02') on conflict (n) do update set title=excluded.title, lesson=excluded.lesson, bonus=excluded.bonus, task=excluded.task, open_at=excluded.open_at;
insert into public.days(n,title,lesson,bonus,task,open_at) values (4,'מתתיהו והמכבים','בנוסח "ועל הנסים" אומרים: בימי מתתיהו בן יוחנן כהן גדול חשמונאי ובניו, כשעמדה מלכות יוון הרשעה על עמך ישראל. ה'' מסר גיבורים ביד חלשים ורבים ביד מעטים. לפי הרמב"ם, בני חשמונאי הכוהנים הגדולים גברו על היוונים, העמידו מלך מן הכוהנים, והמלכות חזרה לישראל יותר ממאתיים שנה עד החורבן השני.','בחנוכה אומרים "ועל הנסים" בתפילה.','שירו יחד שיר חנוכה אחד, וספרו מי היה מתתיהו בשתי מילים.','2026-12-07 08:00+02') on conflict (n) do update set title=excluded.title, lesson=excluded.lesson, bonus=excluded.bonus, task=excluded.task, open_at=excluded.open_at;
insert into public.days(n,title,lesson,bonus,task,open_at) values (5,'נס פך השמן','כשנכנסו היוונים להיכל הם טימאו את כל השמנים. אחרי הניצחון חיפשו שמן טהור ומצאו רק פך אחד, מונח בחותמו של כהן גדול, ובו שמן ליום אחד. נעשה נס, והשמן דלק שמונה ימים עד שכתשו זיתים והוציאו שמן טהור. בשנה שאחרי קבעו את הימים האלה ימים טובים בהלל והודאה.','הרמב"ם מונה את הניצחון בכ"ה בכסלו, והגמרא אומרת שבימים האלה אין מספידים ואין מתענים.','שימו על השולחן כוס קטנה עם שמן, ושאלו את המשפחה: אם היה לכם שמן ליום אחד, מה הייתם מרגישים כשהוא דולק שמונה ימים?','2026-12-08 08:00+02') on conflict (n) do update set title=excluded.title, lesson=excluded.lesson, bonus=excluded.bonus, task=excluded.task, open_at=excluded.open_at;
insert into public.days(n,title,lesson,bonus,task,open_at) values (6,'מצוות הדלקת נרות','מדליקים נרות חנוכה כדי לפרסם את הנס. בלילה הראשון מדליקים נר אחד ובכל לילה מוסיפים נר, ועוד שמש. מדליקים בנרות של אש, לא בנורות חשמל, ובמקום בטוח באחד הפתחים בבית, מול המזוזה. מברכים שתי ברכות, ובלילה הראשון מוסיפים "שהחיינו". את ההדלקה עושה מבוגר בלבד.','ביום שישי מדליקים את הנר לפני כניסת שבת והדלקת נרות שבת. במוצאי שבת מדליקים אחרי צאת שבת והבדלה.','לפני הדלקה הבאה, בדקו איפה עומדת החנוכייה: בגובה, מול המזוזה ובמקום בטוח.','2026-12-09 08:00+02') on conflict (n) do update set title=excluded.title, lesson=excluded.lesson, bonus=excluded.bonus, task=excluded.task, open_at=excluded.open_at;
insert into public.days(n,title,lesson,bonus,task,open_at) values (7,'מנהגי חנוכה','חכמים קבעו את חנוכה שמונה ימי שמחה והלל. אסור בהם הספד ותענית. הדלקת הנרות היא מצווה מדברי סופרים, כמו קריאת המגילה. הרמב"ם מתאר כמה נוהגים: מצוות הדלקה היא נר אחד לכל בית, המהדרים מדליקים נר לכל אחד מבני הבית, ובמנהג הפשוט בספרד מוסיפים נר בכל לילה עד שמונה.','מי שחייב בהדלקה מדליק. הרמב"ם כותב שנר שהדליק קטן לא עשה כלום, ולכן בבית מדליקים המבוגרים והילדים מסתכלים ושרים.','שירו ביחד "הנרות הללו" או שיר חנוכה אחר, והחליטו מי מבני המשפחה המבוגרים מדליק הערב.','2026-12-10 08:00+02') on conflict (n) do update set title=excluded.title, lesson=excluded.lesson, bonus=excluded.bonus, task=excluded.task, open_at=excluded.open_at;
insert into public.days(n,title,lesson,bonus,task,open_at) values (8,'האור שלנו','הרמב"ם כותב שמצוות נר חנוכה היא מצווה חביבה עד מאוד. מדליקים כדי להודיע את הנס ולהוסיף בשבח האל והודיה על הנסים. מדליקים על פתחי הבתים בכל לילה כדי להראות ולגלות את הנס. גם מי שאין לו מה לאכול מוצא דרך לקיים אותה.','הרמב"ם מלמד שאם צריך לבחור בין נר חנוכה ליין לקידוש, נר חנוכה קודם כי יש בו זכר הנס. ונר הבית קודם מהם משום שלום בית.','כל אחד אומר משפט אחד: איפה אני יכול להביא עוד אור, בבית, בכיתה או בנווה מיכאל? כתבו את התשובות על פתק משפחתי.','2026-12-11 08:00+02') on conflict (n) do update set title=excluded.title, lesson=excluded.lesson, bonus=excluded.bonus, task=excluded.task, open_at=excluded.open_at;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d1q1',1,1,'mcq','באיזה תאריך עברי מתחיל חג החנוכה?','["כ\"ה בכסלו", "ט\"ו בשבט", "י\"ד באדר", "כ\"ה בתשרי"]'::jsonb,'0'::jsonb,'חנוכה מתחיל בכ"ה בכסלו.','התלמוד הבבלי, מסכת שבת כא ע"ב (sefaria.org/Shabbat.21b)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d1q2',1,2,'mcq','כמה ימים נמשך חג החנוכה?','["שבעה", "שמונה", "עשרה", "חמישה"]'::jsonb,'1'::jsonb,'ימי החנוכה הם שמונה.','התלמוד הבבלי, מסכת שבת כא ע"ב (sefaria.org/Shabbat.21b)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d1q3',1,3,'mcq','מה עשו היוונים לשמנים שבהיכל?','["טימאו אותם", "לקחו אותם איתם", "שפכו אותם לנהר", "מכרו אותם"]'::jsonb,'0'::jsonb,'כשנכנסו היוונים להיכל הם טימאו את כל השמנים.','התלמוד הבבלי, מסכת שבת כא ע"ב (sefaria.org/Shabbat.21b)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d1q4',1,4,'mcq','מי ניצחו את היוונים לפי הגמרא?','["מלכות בית חשמונאי", "הפרסים", "הרומאים", "המצרים"]'::jsonb,'0'::jsonb,'מלכות בית חשמונאי גברה עליהם וניצחה אותם.','התלמוד הבבלי, מסכת שבת כא ע"ב (sefaria.org/Shabbat.21b)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d1q5',1,5,'mcq','מה מצאו כשחיפשו שמן טהור?','["פך אחד חתום בחותם הכהן הגדול", "עשרה חביות שמן", "מנורה חדשה", "שק מטבעות"]'::jsonb,'0'::jsonb,'הם מצאו פך אחד שהיה מונח בחותמו של כהן גדול.','התלמוד הבבלי, מסכת שבת כא ע"ב (sefaria.org/Shabbat.21b)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d1q6',1,6,'order','סדרו את המאורעות לפי הסדר, מהראשון לאחרון.','["היוונים נכנסים להיכל ומטמאים את השמנים", "בית חשמונאי מנצח את היוונים", "מוצאים פך שמן אחד טהור", "נעשה נס והשמן דולק שמונה ימים"]'::jsonb,'[0, 1, 2, 3]'::jsonb,'זה הסדר כפי שהגמרא מספרת.','התלמוד הבבלי, מסכת שבת כא ע"ב (sefaria.org/Shabbat.21b)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d1q7',1,7,'mcq','לכמה זמן הספיק השמן שבפך כשמצאו אותו?','["ליום אחד", "לשלושה ימים", "לשמונה ימים", "לשנה"]'::jsonb,'0'::jsonb,'היה בו שמן להדליק יום אחד, ונעשה נס והדליקו ממנו שמונה ימים.','התלמוד הבבלי, מסכת שבת כא ע"ב (sefaria.org/Shabbat.21b)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d1q8',1,8,'tf','נכון או לא נכון: חכמים קבעו את ימי החנוכה כימי הלל והודאה.','["נכון", "לא נכון"]'::jsonb,'0'::jsonb,'בשנה שאחרי הנס קבעו חכמים את הימים האלה ימים טובים בהלל והודאה.','התלמוד הבבלי, מסכת שבת כא ע"ב (sefaria.org/Shabbat.21b)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d1q9',1,9,'tf','נכון או לא נכון: בימי חנוכה אין מספידים ואין מתענים.','["נכון", "לא נכון"]'::jsonb,'0'::jsonb,'כך מובא בגמרא בשם מגילת תענית.','התלמוד הבבלי, מסכת שבת כא ע"ב (sefaria.org/Shabbat.21b)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d1q10',1,10,'tf','נכון או לא נכון: נורה חשמלית מספיקה לקיום מצוות נר חנוכה.','["נכון", "לא נכון"]'::jsonb,'1'::jsonb,'משתמשים בנרות של אש ולא בנורות חשמל. מהודר בשמן זית או בנרות שעווה.','בית חב"ד, "הדלקת נרות חנוכה 2026" (he.chabad.org/library/article_cdo/aid/4970454)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d2q1',2,1,'mcq','כמה נרות היו במנורת המקדש?','["חמישה", "שבעה", "שמונה", "תשעה"]'::jsonb,'1'::jsonb,'ציוו לעשות למנורה שבעה נרות: שישה קנים היוצאים מצדדיה והקנה האמצעי.','שמות כה, לא-לז (sefaria.org/Exodus.25.31-37)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d2q2',2,2,'mcq','ממה נעשתה המנורה?','["זהב טהור", "כסף", "נחושת", "עץ"]'::jsonb,'0'::jsonb,'המנורה נעשתה מקשה אחת מזהב טהור.','שמות כה, לא (sefaria.org/Exodus.25.31-37)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d2q3',2,3,'mcq','מי הדליקו את המנורה בבית המקדש?','["אהרן ובניו, הכוהנים", "המלך", "כל העם", "השרים"]'::jsonb,'0'::jsonb,'התורה אומרת שאהרן ובניו יערכו אותה.','שמות כז, כא (sefaria.org/Exodus.27.20-21)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d2q4',2,4,'mcq','באיזה שמן הדליקו את המנורה?','["שמן זית זך כתית", "שמן שומשום", "חמאה", "שמן דגים"]'::jsonb,'0'::jsonb,'התורה מצווה להביא שמן זית זך כתית למאור.','שמות כז, כ (sefaria.org/Exodus.27.20-21)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d2q5',2,5,'tf','נכון או לא נכון: המנורה דלקה מערב עד בוקר.','["נכון", "לא נכון"]'::jsonb,'0'::jsonb,'כתוב "מערב עד בוקר לפני ה''".','שמות כז, כא (sefaria.org/Exodus.27.20-21)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d2q6',2,6,'mcq','מי התחיל לבנות את בית המקדש הראשון?','["שלמה המלך", "יהודה המכבי", "מתתיהו", "הכהן הגדול"]'::jsonb,'0'::jsonb,'שלמה החל לבנות את בית ה'' בירושלים, בהר המוריה.','דברי הימים ב ג, א (sefaria.org/II_Chronicles.3.1)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d2q7',2,7,'mcq','באיזו עיר עמד בית המקדש?','["ירושלים", "חברון", "תל אביב", "צפת"]'::jsonb,'0'::jsonb,'שלמה בנה את בית ה'' בירושלים.','דברי הימים ב ג, א (sefaria.org/II_Chronicles.3.1)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d2q8',2,8,'mcq','כמה נרות מדליקים בנר השמיני של חנוכה, לא כולל השמש?','["שבעה", "שמונה", "תשעה", "עשרה"]'::jsonb,'1'::jsonb,'בנר השמיני מדליקים שמונה נרות ועוד שמש.','בית חב"ד, "הדלקת נרות חנוכה 2026" (he.chabad.org/library/article_cdo/aid/4970454)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d2q9',2,9,'mcq','מה ההבדל בין המנורה שבמקדש לחנוכייה?','["במנורה שבעה נרות, בחנוכייה שמונה נרות ושמש", "במנורה שמונה נרות, בחנוכייה שבעה", "אין הבדל", "החנוכייה עשויה מזהב בלבד"]'::jsonb,'0'::jsonb,'מנורת המקדש היא בת שבעה נרות, ובחנוכייה שמונה נרות ושמש.','שמות כה, לז; בית חב"ד, "הדלקת נרות חנוכה 2026" (he.chabad.org/library/article_cdo/aid/4970454)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d2q10',2,10,'tf','נכון או לא נכון: אסור לעשות מנורה בת שבעה קנים כמו של בית המקדש.','["נכון", "לא נכון"]'::jsonb,'0'::jsonb,'הברייתא קובעת: אין עושים מנורה של שבעה קנים, אבל מותר מנורה של חמישה, שישה או שמונה.','התלמוד הבבלי, מסכת מנחות כח ע"ב (sefaria.org/Menachot.28b)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d3q1',3,1,'mcq','מה עשו מלכי יוון לדת ישראל?','["ביטלו אותה", "למדו אותה", "חיזקו אותה", "כתבו אותה"]'::jsonb,'0'::jsonb,'הם ביטלו את דתם של ישראל.','רמב"ם, הלכות מגילה וחנוכה ג, א-ג (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.3)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d3q2',3,2,'mcq','במה לא הניחו היוונים ליהודים לעסוק?','["בתורה ובמצוות", "במסחר", "בחקלאות", "בספורט"]'::jsonb,'0'::jsonb,'הם לא הניחו להם לעסוק בתורה ובמצוות.','רמב"ם, הלכות מגילה וחנוכה ג, א-ג (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.3)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d3q3',3,3,'mcq','לאן נכנסו היוונים וגרמו נזק?','["להיכל", "לבית הספר", "לשוק", "לנמל"]'::jsonb,'0'::jsonb,'הם נכנסו להיכל ופרצו בו פרצות.','רמב"ם, הלכות מגילה וחנוכה ג, א-ג (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.3)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d3q4',3,4,'mcq','מה עשו היוונים לטהרות?','["טימאו אותן", "שמרו עליהן", "שרפו אותן", "חילקו אותן"]'::jsonb,'0'::jsonb,'הם טימאו את הטהרות.','רמב"ם, הלכות מגילה וחנוכה ג, א-ג (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.3)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d3q5',3,5,'tf','נכון או לא נכון: בזמן הגזרות היה קל ליהודים.','["נכון", "לא נכון"]'::jsonb,'1'::jsonb,'צר להם מאוד והיוונים לחצו אותם לחץ גדול.','רמב"ם, הלכות מגילה וחנוכה ג, א-ג (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.3)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d3q6',3,6,'mcq','לפי הרמב"ם, מי גברו על היוונים?','["בני חשמונאי הכוהנים הגדולים", "המצרים", "הרומאים", "הפרסים"]'::jsonb,'0'::jsonb,'גברו בני חשמונאי הכוהנים הגדולים והרגו אותם.','רמב"ם, הלכות מגילה וחנוכה ג, א-ג (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.3)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d3q7',3,7,'mcq','באיזה בית מדובר: "בבית שני כשמלכי יוון גזרו גזרות"?','["בית המקדש השני", "בית המקדש הראשון", "בית הכנסת", "בית העם"]'::jsonb,'0'::jsonb,'הרמב"ם פותח: "בבית שני כשמלכי יוון גזרו גזרות".','רמב"ם, הלכות מגילה וחנוכה ג, א-ג (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.3)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d3q8',3,8,'mcq','מה לא מצאו בהיכל אחרי הניצחון?','["שמן טהור", "מנורה", "מים", "לחם"]'::jsonb,'0'::jsonb,'לא מצאו שמן טהור במקדש אלא פך אחד.','רמב"ם, הלכות מגילה וחנוכה ג, א-ג (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.3)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d3q9',3,9,'order','סדרו את המאורעות לפי הרמב"ם.','["מלכי יוון גוזרים גזרות ומטמאים בהיכל", "בני חשמונאי גוברים ומושיעים את ישראל", "נכנסים להיכל ולא מוצאים שמן טהור", "מוצאים פך אחד ומדליקים ממנו שמונה ימים"]'::jsonb,'[0, 1, 2, 3]'::jsonb,'כך הרמב"ם מספר.','רמב"ם, הלכות מגילה וחנוכה ג, א-ג (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.3)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d3q10',3,10,'tf','נכון או לא נכון: היוונים נכנסו להיכל ופרצו בו פרצות.','["נכון", "לא נכון"]'::jsonb,'0'::jsonb,'כך כתוב בדברי הרמב"ם.','רמב"ם, הלכות מגילה וחנוכה ג, א-ג (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.3)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d4q1',4,1,'mcq','מי היה מתתיהו?','["כהן גדול ממשפחת חשמונאי", "מלך פרס", "שר יווני", "נביא בבבל"]'::jsonb,'0'::jsonb,'כתוב: "מתתיהו בן יוחנן כהן גדול חשמונאי".','נוסח "ועל הנסים", כפי שמובא בשיחת ש"פ מקץ תשל"ב (he.chabad.org/library/article_cdo/aid/5989889)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d4q2',4,2,'mcq','השלימו: "בימי מתתיהו בן יוחנן כהן גדול חשמונאי ___"','["ובניו", "ואחיו", "ושכניו", "ותלמידיו"]'::jsonb,'0'::jsonb,'כתוב "חשמונאי ובניו".','נוסח "ועל הנסים", כפי שמובא בשיחת ש"פ מקץ תשל"ב (he.chabad.org/library/article_cdo/aid/5989889)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d4q3',4,3,'mcq','איזו מלכות עמדה על עם ישראל בימים ההם?','["מלכות יוון", "מלכות רומא", "מלכות מצרים", "מלכות בבל"]'::jsonb,'0'::jsonb,'כתוב: "כשעמדה מלכות יון הרשעה על עמך ישראל".','נוסח "ועל הנסים", כפי שמובא בשיחת ש"פ מקץ תשל"ב (he.chabad.org/library/article_cdo/aid/5989889)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d4q4',4,4,'mcq','השלימו: "מסרת גיבורים ביד ___"','["חלשים", "מלכים", "עשירים", "זקנים"]'::jsonb,'0'::jsonb,'כתוב "גיבורים ביד חלשים".','נוסח "ועל הנסים", כפי שמובא בשיחת ש"פ מקץ תשל"ב (he.chabad.org/library/article_cdo/aid/5989889)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d4q5',4,5,'mcq','השלימו: "ורבים ביד ___"','["מעטים", "רבים", "חזקים", "כהנים"]'::jsonb,'0'::jsonb,'כתוב "ורבים ביד מעטים".','נוסח "ועל הנסים", כפי שמובא בשיחת ש"פ מקץ תשל"ב (he.chabad.org/library/article_cdo/aid/5989889)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d4q6',4,6,'mcq','מה עשו בני חשמונאי לפי הרמב"ם?','["גברו על היוונים והושיעו את ישראל", "ברחו מהארץ", "בנו אונייה", "סגרו את המקדש"]'::jsonb,'0'::jsonb,'גברו בני חשמונאי והרגו אותם והושיעו את ישראל מידם.','רמב"ם, הלכות מגילה וחנוכה ג, א-ג (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.3)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d4q7',4,7,'mcq','מי היו בני חשמונאי לפי הרמב"ם?','["הכוהנים הגדולים", "השופטים", "הנביאים", "השרים"]'::jsonb,'0'::jsonb,'הרמב"ם כותב: "בני חשמונאי הכהנים הגדולים".','רמב"ם, הלכות מגילה וחנוכה ג, א-ג (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.3)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d4q8',4,8,'mcq','את מי העמידו בני חשמונאי כמלך?','["מלך מן הכוהנים", "מלך יווני", "מלך מצרי", "שופט"]'::jsonb,'0'::jsonb,'הם העמידו מלך מן הכוהנים.','רמב"ם, הלכות מגילה וחנוכה ג, א-ג (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.3)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d4q9',4,9,'mcq','כמה זמן חזרה מלכות ישראל, לפי הרמב"ם?','["יותר ממאתיים שנה", "עשר שנים", "שבוע", "אלף שנה"]'::jsonb,'0'::jsonb,'חזרה מלכות לישראל יתר על מאתיים שנה עד החורבן השני.','רמב"ם, הלכות מגילה וחנוכה ג, א-ג (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.3)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d4q10',4,10,'tf','נכון או לא נכון: בחנוכה מוסיפים את "ועל הנסים" בתפילה.','["נכון", "לא נכון"]'::jsonb,'0'::jsonb,'בנוסח "ועל הנסים" מספרים בקצרה את סיפור הנס.','נוסח "ועל הנסים", כפי שמובא בשיחת ש"פ מקץ תשל"ב (he.chabad.org/library/article_cdo/aid/5989889)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d5q1',5,1,'mcq','כמה פכים של שמן טהור מצאו בהיכל?','["פך אחד", "שלושה", "שמונה", "מאה"]'::jsonb,'0'::jsonb,'לא מצאו אלא פך אחד של שמן.','התלמוד הבבלי, מסכת שבת כא ע"ב (sefaria.org/Shabbat.21b)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d5q2',5,2,'mcq','בחותמו של מי היה מונח הפך?','["כהן גדול", "מלך יוון", "שר צבא", "נביא"]'::jsonb,'0'::jsonb,'הפך היה מונח בחותמו של כהן גדול.','התלמוד הבבלי, מסכת שבת כא ע"ב (sefaria.org/Shabbat.21b)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d5q3',5,3,'mcq','לכמה זמן הספיק השמן שבפך?','["ליום אחד", "לשלושה ימים", "לשמונה ימים", "לחודש"]'::jsonb,'0'::jsonb,'לא היה בו אלא להדליק יום אחד.','התלמוד הבבלי, מסכת שבת כא ע"ב (sefaria.org/Shabbat.21b)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d5q4',5,4,'mcq','כמה ימים דלק השמן מהפך?','["שמונה ימים", "יום אחד", "שבעה ימים", "עשרה ימים"]'::jsonb,'0'::jsonb,'נעשה בו נס והדליקו ממנו שמונה ימים.','התלמוד הבבלי, מסכת שבת כא ע"ב (sefaria.org/Shabbat.21b)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d5q5',5,5,'mcq','באיזה תאריך עברי ניצחו וחזרו להיכל, לפי הרמב"ם?','["כ\"ה בכסלו", "י\"ד באדר", "ט\"ו בשבט", "כ\"ה בתשרי"]'::jsonb,'0'::jsonb,'הרמב"ם כותב שהיה זה בכ"ה בחודש כסלו.','רמב"ם, הלכות מגילה וחנוכה ג, א-ג (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.3)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d5q6',5,6,'mcq','מה עשו במשך שמונת הימים, לפי הרמב"ם?','["כתשו זיתים והוציאו שמן טהור", "קנו שמן מהיוונים", "כיבו את המנורה", "בנו מנורה חדשה"]'::jsonb,'0'::jsonb,'הדליקו שמונה ימים עד שכתשו זיתים והוציאו שמן טהור.','רמב"ם, הלכות מגילה וחנוכה ג, א-ג (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.3)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d5q7',5,7,'mcq','מה הדליקו מהשמן?','["נרות המערכה", "חנוכייה בבית", "מדורה", "לפידים"]'::jsonb,'0'::jsonb,'הרמב"ם: "והדליקו ממנו נרות המערכה שמונה ימים".','רמב"ם, הלכות מגילה וחנוכה ג, א-ג (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.3)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d5q8',5,8,'tf','נכון או לא נכון: בשנה שאחרי הנס קבעו חכמים את הימים האלה ימים טובים בהלל והודאה.','["נכון", "לא נכון"]'::jsonb,'0'::jsonb,'לשנה אחרת קבעום ועשאום ימים טובים בהלל והודאה.','התלמוד הבבלי, מסכת שבת כא ע"ב (sefaria.org/Shabbat.21b)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d5q9',5,9,'tf','נכון או לא נכון: בהיכל נמצאו הרבה פכים של שמן טהור.','["נכון", "לא נכון"]'::jsonb,'1'::jsonb,'נמצא פך אחד בלבד.','התלמוד הבבלי, מסכת שבת כא ע"ב (sefaria.org/Shabbat.21b)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d5q10',5,10,'order','סדרו לפי הגמרא את סיפור הפך.','["היוונים נכנסים להיכל ומטמאים את כל השמנים", "בית חשמונאי מנצח", "בודקים ומוצאים פך אחד בחותם כהן גדול", "נעשה נס והשמן דולק שמונה ימים"]'::jsonb,'[0, 1, 2, 3]'::jsonb,'כך הגמרא מספרת.','התלמוד הבבלי, מסכת שבת כא ע"ב (sefaria.org/Shabbat.21b)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d6q1',6,1,'mcq','לפי הרמב"ם, מי חייב בהדלקת נר חנוכה?','["כל מי שחייב בקריאת המגילה", "רק הכוהנים", "רק המבוגרים מעל 70", "רק מי שיש לו חנוכייה מכסף"]'::jsonb,'0'::jsonb,'כל שחייב בקריאת המגילה חייב בהדלקת נר חנוכה.','רמב"ם, הלכות מגילה וחנוכה ג, ד (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.3)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d6q2',6,2,'mcq','כמה ברכות מברכים לפני ההדלקה בלילה הראשון?','["שלוש", "אחת", "שתיים", "ארבע"]'::jsonb,'0'::jsonb,'בלילה הראשון שלוש ברכות, ובשאר הלילות שתיים.','רמב"ם, הלכות מגילה וחנוכה ג, ד (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.3)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d6q3',6,3,'mcq','איזו ברכה מוסיפים רק בלילה הראשון?','["שהחיינו", "המוציא", "בורא פרי העץ", "הגומל"]'::jsonb,'0'::jsonb,'ובפעם הראשונה מוסיפים שהחיינו וקיימנו והגיענו לזמן הזה.','בית חב"ד, "הדלקת נרות חנוכה 2026" (he.chabad.org/library/article_cdo/aid/4970454)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d6q4',6,4,'mcq','איפה מדליקים נרות חנוכה?','["במקום בטוח באחד הפתחים, מול המזוזה", "בתוך המקרר", "על הגג בלי השגחה", "בחדר השינה"]'::jsonb,'0'::jsonb,'מדליקים במקום בטוח באחד הפתחים בבית, מול המזוזה.','בית חב"ד, "הדלקת נרות חנוכה 2026" (he.chabad.org/library/article_cdo/aid/4970454)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d6q5',6,5,'mcq','מעל כמה ס"מ מהרצפה צריכה החנוכייה לעמוד?','["מעל 24 ס\"מ", "מעל 5 ס\"מ", "מעל 2 מטר", "על הרצפה"]'::jsonb,'0'::jsonb,'יש להציב את החנוכייה מעל 24 ס"מ מהרצפה.','בית חב"ד, "הדלקת נרות חנוכה 2026" (he.chabad.org/library/article_cdo/aid/4970454)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d6q6',6,6,'mcq','עד איזה גובה עדיף שהחנוכייה תעמוד?','["עד 80 ס\"מ", "עד 10 ס\"מ", "עד 3 מטר", "אין הגבלה"]'::jsonb,'0'::jsonb,'אם אפשר, עדיף שהחנוכייה תעמוד בגובה של עד 80 ס"מ מהרצפה.','בית חב"ד, "הדלקת נרות חנוכה 2026" (he.chabad.org/library/article_cdo/aid/4970454)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d6q7',6,7,'tf','נכון או לא נכון: אפשר לקיים את המצווה בנורות חשמל.','["נכון", "לא נכון"]'::jsonb,'1'::jsonb,'רק נרות של אש ולא נורות חשמל.','בית חב"ד, "הדלקת נרות חנוכה 2026" (he.chabad.org/library/article_cdo/aid/4970454)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d6q8',6,8,'mcq','מה מהודר לקיים את המצווה?','["שמן זית או נרות שעווה", "נורת לד", "גפרור בלבד", "נר ריחני מפלסטיק"]'::jsonb,'0'::jsonb,'מהודר בנרות של שמן זית או בנרות שעווה.','בית חב"ד, "הדלקת נרות חנוכה 2026" (he.chabad.org/library/article_cdo/aid/4970454)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d6q9',6,9,'mcq','מה מותר לעשות באור נרות חנוכה?','["לראותם בלבד", "לקרוא ספר לאורם", "לספור כסף", "לבשל לאורם"]'::jsonb,'0'::jsonb,'כותב הרמב"ם שאסור להשתמש לנר חנוכה. הנוסח "הנרות הללו" אומר: אין לנו רשות להשתמש בהם אלא לראותם בלבד.','רמב"ם, הלכות מגילה וחנוכה ד (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.4); בית חב"ד (he.chabad.org/library/article_cdo/aid/4970454)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d6q10',6,10,'mcq','מתי מדליקים נר שלישי ואילך?','["בשקיעת החמה", "בחצות", "בבוקר", "בצהריים"]'::jsonb,'0'::jsonb,'מנר שלישי ואילך מדליקים בשקיעה, בערך 16:40 בישראל. הרמב"ם: עם שקיעת החמה, לא מאחרים ולא מקדימים.','רמב"ם, הלכות מגילה וחנוכה ד (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.4); בית חב"ד (he.chabad.org/library/article_cdo/aid/4970454)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d7q1',7,1,'mcq','מה אסור לעשות בימי חנוכה?','["להספיד ולהתענות", "לשיר", "לאכול", "ללמוד"]'::jsonb,'0'::jsonb,'ימי חנוכה אסורים בהספד ותענית.','רמב"ם, הלכות מגילה וחנוכה ג, א-ג (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.3)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d7q2',7,2,'mcq','הדלקת נרות חנוכה היא מצווה מדברי מי?','["סופרים, כקריאת המגילה", "רק המלך", "רק הכוהנים", "אין בזה מצווה"]'::jsonb,'0'::jsonb,'הדלקת הנרות מצווה מדברי סופרים כקריאת המגילה.','רמב"ם, הלכות מגילה וחנוכה ג, א-ג (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.3)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d7q3',7,3,'mcq','מה המצווה הבסיסית לפי הרמב"ם בכמות הנרות?','["נר אחד לכל בית", "שמונה נרות לכל אדם", "עשרה נרות", "אין כמות"]'::jsonb,'0'::jsonb,'מצוותה שיהיה כל בית מדליק נר אחד.','רמב"ם, הלכות מגילה וחנוכה ד (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.4)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d7q4',7,4,'mcq','מה עושה המהדר, לפי הרמב"ם?','["מדליק נר לכל אחד מבני הבית", "לא מדליק", "מדליק רק בשבת", "מדליק בבוקר"]'::jsonb,'0'::jsonb,'המהדר מדליק נרות כמניין אנשי הבית, נר לכל אחד.','רמב"ם, הלכות מגילה וחנוכה ד (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.4)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d7q5',7,5,'mcq','מה היה המנהג הפשוט בערי ספרד לפי הרמב"ם?','["מוסיפים נר בכל לילה עד שמונה", "מדליקים שמונה נרות מהלילה הראשון", "מדליקים נר אחד בכל הלילות", "לא מדליקים בלילה"]'::jsonb,'0'::jsonb,'מדליקים נר אחד בלילה הראשון ומוסיפים בכל לילה, עד שמונה נרות בליל שמיני.','רמב"ם, הלכות מגילה וחנוכה ד (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.4)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d7q6',7,6,'tf','נכון או לא נכון: נר חנוכה שהדליק ילד קטן מקיים את המצווה.','["נכון", "לא נכון"]'::jsonb,'1'::jsonb,'הרמב"ם: נר שהדליק קטן לא עשה כלום עד שידליקנו מי שחייב בהדלקה.','רמב"ם, הלכות מגילה וחנוכה ד (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.4)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d7q7',7,7,'tf','נכון או לא נכון: מותר להדליק נר חנוכה מנר חנוכה.','["נכון", "לא נכון"]'::jsonb,'0'::jsonb,'הרמב"ם כותב: "ומותר להדליק נר חנוכה מנר חנוכה".','רמב"ם, הלכות מגילה וחנוכה ד (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.4)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d7q8',7,8,'mcq','למה חצר עם שני פתחים בשתי רוחות צריכה שני נרות?','["שלא יאמרו העוברים שלא הניח נר", "כי יש בה הרבה אנשים", "כי חשוך", "כי כך נוח"]'::jsonb,'0'::jsonb,'כדי שהעוברים ברוח השנייה לא יחשבו שלא הניחו נר חנוכה.','רמב"ם, הלכות מגילה וחנוכה ד (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.4)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d7q9',7,9,'tf','נכון או לא נכון: אורח שמדליקים עליו בביתו אינו צריך להדליק גם במקום שהוא מתארח בו.','["נכון", "לא נכון"]'::jsonb,'0'::jsonb,'כך כותב הרמב"ם, בתנאי שמדליקים עליו בביתו.','רמב"ם, הלכות מגילה וחנוכה ד (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.4)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d7q10',7,10,'mcq','כמה זמן צריך שהנר ידלק אחרי השקיעה, בערך?','["כמו חצי שעה או יותר", "דקה אחת", "שלוש שעות", "עד הבוקר"]'::jsonb,'0'::jsonb,'הרמב"ם: עד שתכלה רגל מן השוק, כמו חצי שעה או יותר.','רמב"ם, הלכות מגילה וחנוכה ד (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.4)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d8q1',8,1,'mcq','איזו מצווה היא "חביבה עד מאוד" לפי הרמב"ם?','["נר חנוכה", "שופר", "סוכה", "מצה"]'::jsonb,'0'::jsonb,'הרמב"ם: "מצוות נר חנוכה מצווה חביבה היא עד מאוד".','רמב"ם, הלכות מגילה וחנוכה ד (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.4)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d8q2',8,2,'mcq','למה צריך להיזהר במצווה הזאת?','["להודיע את הנס ולהוסיף בשבח האל והודיה", "כי היא ארוכה", "כי היא יקרה", "כי כולם מדליקים"]'::jsonb,'0'::jsonb,'כדי להודיע הנס ולהוסיף בשבח האל והודיה.','רמב"ם, הלכות מגילה וחנוכה ד (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.4)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d8q3',8,3,'mcq','מה עושה מי שאין לו מה לאכול?','["שואל מצדקה או מוכר את בגדו וקונה שמן ונרות", "לא מדליק", "מחכה לשנה הבאה", "מדליק נורה"]'::jsonb,'0'::jsonb,'אפילו אין לו מה יאכל, שואל מן הצדקה או מוכר כסותו ולוקח שמן ונרות.','רמב"ם, הלכות מגילה וחנוכה ד (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.4)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d8q4',8,4,'tf','נכון או לא נכון: מי שאין לו כסף פטור מהדלקת נר חנוכה.','["נכון", "לא נכון"]'::jsonb,'1'::jsonb,'הרמב"ם מלמד שגם הוא צריך להדליק.','רמב"ם, הלכות מגילה וחנוכה ד (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.4)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d8q5',8,5,'mcq','למה מדליקים על פתחי הבתים בכל לילה?','["להראות ולגלות את הנס", "כדי לראות בחושך", "כדי לחמם", "כדי לקשט"]'::jsonb,'0'::jsonb,'חכמים תיקנו להדליק "להראות ולגלות הנס".','רמב"ם, הלכות מגילה וחנוכה ג, א-ג (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.3)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d8q6',8,6,'mcq','מה קודם לפי הרמב"ם: נר הבית או נר חנוכה?','["נר הבית", "נר חנוכה", "שניהם שווים", "אף אחד"]'::jsonb,'0'::jsonb,'נר ביתו קודם משום שלום ביתו.','רמב"ם, הלכות מגילה וחנוכה ד (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.4)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d8q7',8,7,'mcq','מה גדול, לפי הרמב"ם בסוף הפרק?','["השלום", "הכוח", "הכסף", "הגובה"]'::jsonb,'0'::jsonb,'הרמב"ם: "גדול השלום", כי כל התורה ניתנה לעשות שלום בעולם.','רמב"ם, הלכות מגילה וחנוכה ד (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.4)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d8q8',8,8,'mcq','מה קודם כשיש רק פרוטה אחת: שמן לנר חנוכה או יין לקידוש?','["שמן לנר חנוכה", "יין לקידוש", "שניהם יחד", "אף אחד"]'::jsonb,'0'::jsonb,'מקדים לקנות שמן לנר חנוכה, כי יש בו זכר הנס.','רמב"ם, הלכות מגילה וחנוכה ד (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.4)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d8q9',8,9,'mcq','אם הנר מונח גבוה מעשרים אמה, מה הדין לפי הרמב"ם?','["לא עשה כלום, כי אינו ניכר", "מצוין", "מהודר", "צריך להוריד קצת"]'::jsonb,'0'::jsonb,'נר שהניחו למעלה מעשרים אמה לא עשה כלום לפי שאינו ניכר.','רמב"ם, הלכות מגילה וחנוכה ד (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.4)') on conflict (id) do nothing;
insert into public.questions(id,day_n,position,type,prompt,options,answer,explanation,source) values ('d8q10',8,10,'tf','נכון או לא נכון: לפי הרמב"ם מניחים את הנר בצד שמאל של הנכנס, כך שהמזוזה מימין.','["נכון", "לא נכון"]'::jsonb,'0'::jsonb,'מניחים בטפח הסמוך לפתח על שמאל הנכנס, כדי שתהיה מזוזה מימין ונר חנוכה משמאל.','רמב"ם, הלכות מגילה וחנוכה ד (sefaria.org/Mishneh_Torah,_Scroll_of_Esther_and_Hanukkah.4)') on conflict (id) do nothing;
insert into public.settings(key,value) values
 ('shabbat_windows','[["2026-12-04T15:30:00+02:00","2026-12-05T18:30:00+02:00"],["2026-12-11T15:30:00+02:00","2026-12-12T18:30:00+02:00"]]')
 on conflict (key) do nothing;
insert into public.admins(email,display_name) values ('chani.n5770@gmail.com','חני'),('ngbsk770@gmail.com','מנדי') on conflict (email) do nothing;
commit;
