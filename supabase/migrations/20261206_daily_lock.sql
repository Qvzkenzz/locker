-- Daily Lock: one 4-digit safe code a day, the same for everyone (UK days, new code at midnight).
-- The code never leaves the server until you've finished: it is made from the date and a secret salt,
-- and the only way in is through the functions below. Lock #1 is 6 December 2026.

create table if not exists locker_private.daily_secret(
  id int primary key default 1 check (id = 1),
  salt text not null default md5(random()::text || clock_timestamp()::text) || md5(random()::text || clock_timestamp()::text)
);
insert into locker_private.daily_secret(id) values (1) on conflict do nothing;
revoke all on locker_private.daily_secret from public, anon, authenticated;

create table if not exists public.locker_daily(
  user_id uuid not null references public.locker_profiles(id) on delete cascade,
  day date not null,
  guesses text[] not null default '{}',
  solved boolean not null default false,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  primary key (user_id, day)
);
create index if not exists locker_daily_day on public.locker_daily(day) where solved;
alter table public.locker_daily enable row level security;   -- no policies: reached only through the functions
revoke all on public.locker_daily from anon, authenticated;

create or replace function locker_private.daily_today() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'Europe/London')::date $$;

-- 4 different digits from the date + salt
create or replace function locker_private.daily_code(d date) returns text
language plpgsql stable security definer set search_path = '' as $$
declare s text; h bytea; i int := 0; c text; code text := '';
begin
  select x.salt into s from locker_private.daily_secret x where x.id = 1;
  h := decode(md5(d::text || ':' || s), 'hex');
  while length(code) < 4 loop
    if i = 16 then h := decode(md5(encode(h, 'hex') || s), 'hex'); i := 0; end if;
    c := (get_byte(h, i) % 10)::text; i := i + 1;
    if position(c in code) = 0 then code := code || c; end if;
  end loop;
  return code;
end $$;

-- [right digit right spot, right digit wrong spot]
create or replace function locker_private.daily_pins(g text, code text) returns int[]
language plpgsql immutable set search_path = '' as $$
declare b int := 0; t int := 0; k int; dg text;
begin
  for k in 1..4 loop if substr(g, k, 1) = substr(code, k, 1) then b := b + 1; end if; end loop;
  for dg in select distinct x from regexp_split_to_table(g, '') x loop
    if position(dg in code) > 0 then t := t + 1; end if;   -- the code has no repeats, so each digit counts once
  end loop;
  return array[b, t - b];
end $$;

create or replace function locker_private.daily_json(uid uuid, d date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r public.locker_daily; code text := locker_private.daily_code(d); done boolean; streak int := 0; k date;
  me public.locker_profiles; played int; rnk int; gs jsonb;
begin
  select * into r from public.locker_daily where user_id = uid and day = d;
  select * into me from public.locker_profiles where id = uid;
  done := coalesce(r.solved, false) or coalesce(cardinality(r.guesses), 0) >= 8;
  k := case when coalesce(r.solved, false) then d else d - 1 end;
  while exists (select 1 from public.locker_daily x where x.user_id = uid and x.day = k and x.solved) loop
    streak := streak + 1; k := k - 1;
  end loop;
  select count(*) into played from public.locker_daily x join public.locker_profiles p on p.id = x.user_id
    where x.day = d and x.solved and p.school = me.school;
  if r.solved then
    select count(*) + 1 into rnk from public.locker_daily x join public.locker_profiles p on p.id = x.user_id
      where x.day = d and x.solved and p.school = me.school and x.user_id <> uid
        and (cardinality(x.guesses) < cardinality(r.guesses)
          or (cardinality(x.guesses) = cardinality(r.guesses) and x.finished_at - x.started_at < r.finished_at - r.started_at));
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('g', g, 'p', to_jsonb(locker_private.daily_pins(g, code))) order by n), '[]'::jsonb)
    into gs from unnest(coalesce(r.guesses, '{}')) with ordinality t(g, n);
  return jsonb_build_object(
    'day', d, 'no', d - date '2026-12-05', 'max', 8,
    'guesses', gs, 'started', r.started_at is not null, 'solved', coalesce(r.solved, false), 'done', done,
    'elapsed', case when r.started_at is null then null
      else (extract(epoch from coalesce(r.finished_at, now()) - r.started_at) * 1000)::bigint end,
    'code', case when done then code end,
    'streak', streak, 'played', played, 'rank', rnk);
end $$;

-- today's state; start => (first open) starts your clock
create or replace function public.locker_daily_state(start boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d date := locker_private.daily_today();
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if start and not locker_private.is_banned() then
    insert into public.locker_daily(user_id, day) values (auth.uid(), d) on conflict do nothing;
  end if;
  return locker_private.daily_json(auth.uid(), d);
end $$;

create or replace function public.locker_daily_guess(g text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d date := locker_private.daily_today(); r public.locker_daily; code text; n int;
begin
  if auth.uid() is null or locker_private.is_banned() then raise exception 'not allowed' using errcode = '42501'; end if;
  if g is null or g !~ '^[0-9]{4}$' then raise exception 'bad guess' using errcode = '22023'; end if;
  insert into public.locker_daily(user_id, day) values (auth.uid(), d) on conflict do nothing;
  select * into r from public.locker_daily where user_id = auth.uid() and day = d for update;
  n := cardinality(r.guesses);
  if not r.solved and n < 8 then
    code := locker_private.daily_code(d);
    update public.locker_daily set guesses = guesses || g, solved = (g = code),
      finished_at = case when g = code or n + 1 >= 8 then now() end
      where user_id = auth.uid() and day = d;
  end if;
  return locker_private.daily_json(auth.uid(), d);
end $$;

-- today's best at your school ('school') or in your year at your school ('year')
create or replace function public.locker_daily_board(scope text default 'school') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare d date := locker_private.daily_today(); me public.locker_profiles; res jsonb;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select * into me from public.locker_profiles where id = auth.uid();
  select coalesce(jsonb_agg(to_jsonb(x) order by x.tries, x.ms), '[]'::jsonb) into res from (
    select p.id, p.name, p.username, p.avatar_path, p.year, cardinality(l.guesses) as tries,
      (extract(epoch from l.finished_at - l.started_at) * 1000)::bigint as ms
    from public.locker_daily l join public.locker_profiles p on p.id = l.user_id
    where l.day = d and l.solved and p.school = me.school and (scope <> 'year' or p.year = me.year)
      and not exists (select 1 from public.locker_bans b where b.user_id = p.id)
    order by tries, ms limit 30) x;
  return res;
end $$;

revoke all on function public.locker_daily_state(boolean), public.locker_daily_guess(text), public.locker_daily_board(text) from public, anon;
grant execute on function public.locker_daily_state(boolean), public.locker_daily_guess(text), public.locker_daily_board(text) to authenticated;
revoke all on function locker_private.daily_code(date), locker_private.daily_json(uuid, date) from public, anon, authenticated;
