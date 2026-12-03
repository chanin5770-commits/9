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
