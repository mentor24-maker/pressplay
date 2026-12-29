-- PressPlay Today — Phase One schema
-- Run in the Supabase SQL editor. Every statement is safe to run again.
-- Copyright posture (since PP-3, 2026-11-09): the PUBLIC `stories` table holds
-- ONLY headline, snippet, attribution, timestamp, and link. Never full text.
-- Full text from the outlets switched on (PP-79) lives ONLY in the private
-- `story_bodies` table below, for 30 days, readable by the service role alone.

-- Ingestion deletes stories published more than 14 days ago on every run
-- (src/lib/ingest.js, STORY_RETENTION_DAYS), except any a game or a
-- prediction points to (those cascade from a story) and any picked for
-- Today's Five (`todays_five`, which refuses the delete instead).
create table if not exists stories (
  id            bigint generated always as identity primary key,
  guid          text not null unique,          -- upsert key from the feed
  title         text not null,
  url           text not null,
  source        text not null,                 -- attribution, always shown
  category      text not null default 'top',   -- top|pol|biz|tec|spt|ent|sci|loc|str
  snippet       text not null default '',
  published_at  timestamptz not null,
  attention     int  not null default 0,       -- 0–100, refreshed each ingest
  created_at    timestamptz not null default now()
);
-- PP-56: staff can hide a story from the public site. Empty means shown.
alter table stories add column if not exists hidden_at timestamptz;
create index if not exists stories_attention_idx on stories (attention desc, published_at desc);
create index if not exists stories_category_idx  on stories (category, published_at desc);

-- Full copy, PRIVATE. One row per story, only for feeds whose
-- data/feeds.json entry says fullCopy.allowed = true. Never shown on the site.
-- Ingestion deletes rows older than 30 days on every run.
create table if not exists story_bodies (
  story_guid  text primary key references stories(guid) on delete cascade,
  body        text not null,                   -- full article text; NEVER public
  method      text not null check (method in ('feed','page')),
  source      text not null,
  fetched_at  timestamptz not null default now()
);
create index if not exists story_bodies_fetched_idx on story_bodies (fetched_at);

-- Failed article links, PRIVATE (PP-18). A "page"-method link whose fetch
-- failed, that robots.txt refused, or that came back teaser-length is left
-- alone for 24 hours (src/lib/fullCopy.js, FAILED_LINK_RETRY_HOURS) instead
-- of being asked for again every 20 minutes. Only the link, the outlet, a
-- short reason (the wording of the run's error line) and the time: NEVER any
-- page text. Ingestion deletes rows older than the wait on every run that
-- fetches pages.
create table if not exists failed_links (
  url        text primary key,
  source     text not null,
  reason     text not null,
  failed_at  timestamptz not null default now()
);
create index if not exists failed_links_failed_idx on failed_links (failed_at);

-- Events, PRIVATE (PP-4). Stories from different outlets about the same news
-- event share one event, so the next step can write one fact sheet per event
-- from all its sources. Grouping is a plain word-matching rule run by the
-- ingester (src/lib/events.js). An event's key is the guid of the story that
-- started it, and a story keeps its event once linked, so re-running
-- ingestion never duplicates either table. The rule is a first pass: the
-- fact-sheet step (PP-5) checks each event and can move a story to another
-- event or split it off (moveStory). Never shown on the site.
create table if not exists events (
  id                  bigint generated always as identity primary key,
  key                 text not null unique,     -- guid of the story that started the event ('split:<guid>' for one split off later)
  first_published_at  timestamptz not null,
  created_at          timestamptz not null default now()
);

-- Each story's event: one row per story, kept apart from the public
-- `stories` table so the link stays private too.
create table if not exists story_events (
  story_guid  text primary key references stories(guid) on delete cascade,
  event_key   text not null references events(key) on delete cascade,
  -- who placed it: 'rule' = ingestion's word rule; 'check' = moved later by
  -- the fact-sheet step's check (moveStory), which ingestion never undoes
  linked_by   text not null default 'rule' check (linked_by in ('rule','check')),
  linked_at   timestamptz not null default now()
);
create index if not exists story_events_event_idx on story_events (event_key);

-- Fact sheets, PRIVATE (PP-5). One per event, written by Claude from the full
-- copy (story_bodies) of every outlet in the event (src/lib/factSheets.js):
-- neutral facts, each naming the outlets that report it, and the points where
-- outlets disagree. The input for drafting games. Never shown on the site.
create table if not exists fact_sheets (
  event_key      text primary key references events(key) on delete cascade,
  event          text  not null,               -- one neutral sentence: what happened
  facts          jsonb not null,               -- [{fact, sources: [{source, guid}]}]
  disagreements  jsonb not null default '[]',  -- [{about, accounts: [{claim, sources: [{source, guid}]}]}]
  story_guids    text[] not null,              -- the stories it was written from
  sources        text[] not null,              -- their outlets
  story_set      text  not null,               -- fingerprint of story_guids, to tell when the event has changed
  model          text  not null,
  cost_usd       numeric(10,6) not null default 0,
  written_at     timestamptz not null default now()
);

-- AI spending, PRIVATE (PP-5). Every call to Claude is booked here BEFORE it
-- is made, at its worst possible cost (reserved_usd); when the reply comes
-- back, cost_usd holds what it really cost. A month's spend is each row's
-- cost_usd, or its reserved_usd while cost_usd is empty. The fact-sheet step
-- stops when that passes $10 for the month (UTC); the local quiz, poll and satire round share that $10.
create table if not exists ai_spend (
  id             bigint generated always as identity primary key,
  month          text not null,                -- 'YYYY-MM', UTC
  purpose        text not null,                -- 'fact_sheet' | 'local_quiz' | 'local_poll' | 'local_satire' | 'local_headline' (src/lib/local*.js)
  event_key      text,
  story_set      text,
  story_guids    text[],                       -- the stories sent; only a NEW story makes the event due again
  model          text not null,
  reserved_usd   numeric(10,6) not null,
  cost_usd       numeric(10,6),
  input_tokens   int,
  output_tokens  int,
  -- booked | written | no_sheet | invalid | kept_fuller | no_answer | write_failed | api_error | over_cap
  outcome        text not null default 'booked',
  created_at     timestamptz not null default now()
);
-- For a table made before story_guids was added (safe to run again).
alter table ai_spend add column if not exists story_guids text[];
create index if not exists ai_spend_month_idx on ai_spend (month);
create index if not exists ai_spend_event_idx on ai_spend (event_key);

-- Today's Five (PP-24). One row per day and slot (1 to 5): the story an
-- editor picked for that slot, who picked it and when. One day never holds the
-- same story twice. The pick rules (exactly five, no story twice, each one
-- published within the 48 hours before the pick) are checked before writing,
-- by src/lib/todaysFive.js (checkPicks).
-- `on delete restrict`, NOT cascade like the tables above: deleting a picked
-- story FAILS with a foreign-key error instead of silently emptying a slot, so
-- a gap in a day's five can never appear without anyone noticing. Ingestion's
-- 14-day clean-up skips every picked story for the same reason.
create table if not exists todays_five (
  day         date not null,
  slot        int  not null check (slot between 1 and 5),
  story_guid  text not null references stories(guid) on delete restrict,
  picked_by   text not null,
  picked_at   timestamptz not null default now(),
  primary key (day, slot),
  unique (day, story_guid)
);
create index if not exists todays_five_story_idx on todays_five (story_guid);

-- Games are AI-drafted, human-approved. Nothing publishes from status='draft'.
create table if not exists games (
  id            bigint generated always as identity primary key,
  story_id      bigint references stories(id) on delete cascade,
  type          text not null check (type in ('quiz','predict','poll','satire')),
  status        text not null default 'draft' check (status in ('draft','approved','published','retired')),
  payload       jsonb not null,                -- questions/options/answers/explanations
  created_by    text not null default 'ai',
  approved_by   uuid,                          -- editor user id; required before publish
  published_at  timestamptz,
  created_at    timestamptz not null default now()
);

create table if not exists profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  handle       text unique,
  points       int not null default 0,
  streak       int not null default 0,
  last_played  date
);
-- Player accounts (PP-60): the name shown in the header, and when they registered.
alter table profiles add column if not exists display_name text;
alter table profiles add column if not exists created_at timestamptz;
-- Back-fill old rows from when their account was made, so the site-wide sign-up count does not see them as new.
update profiles p set created_at = u.created_at from auth.users u where u.id = p.id and p.created_at is null;
update profiles set created_at = now() where created_at is null;
alter table profiles alter column created_at set default now();
alter table profiles alter column created_at set not null;
alter table profiles drop constraint if exists profiles_display_name_len;
alter table profiles add constraint profiles_display_name_len check (display_name is null or char_length(display_name) <= 40);

-- PP-130: no two players share a display name, in any capitals or with spaces around it. It cannot be added while two
-- players already share one, so that is checked first and said plainly; the file can be run again safely.
do $$
declare dupes int; shared_ids text;
begin
  select count(*), string_agg(d.ids, '; ') into dupes, shared_ids from (
    select string_agg(id::text, ', ') as ids from profiles where display_name is not null
    group by lower(btrim(display_name)) having count(*) > 1
  ) d;
  if dupes > 0 then
    raise exception 'PP-130: % display name(s) are shared by more than one player (account ids: %). Change them first, then run this file again.', dupes, shared_ids;
  end if;
end $$;
create unique index if not exists profiles_display_name_unique on profiles (lower(btrim(display_name)));

create table if not exists plays (
  id          bigint generated always as identity primary key,
  profile_id  uuid references profiles(id) on delete cascade,
  game_id     bigint references games(id) on delete cascade,
  answer      jsonb,
  correct     boolean,
  points      int not null default 0,
  created_at  timestamptz not null default now(),
  unique (profile_id, game_id)                 -- one play per game per person
);

create table if not exists predictions (
  id          bigint generated always as identity primary key,
  story_id    bigint references stories(id) on delete cascade,
  question    text not null,
  options     jsonb not null,                  -- ["Beats projections", ...]
  resolves_at timestamptz not null,
  outcome     int                              -- index into options; null = unresolved
);

create table if not exists prediction_picks (
  id             bigint generated always as identity primary key,
  prediction_id  bigint references predictions(id) on delete cascade,
  profile_id     uuid references profiles(id) on delete cascade,
  pick           int not null,
  points_awarded int,
  created_at     timestamptz not null default now(),
  unique (prediction_id, profile_id)
);

-- Row Level Security: public read for published content, users own their rows.
alter table stories enable row level security;
drop policy if exists "stories are public" on stories;
create policy "stories are public" on stories for select using (true);

-- story_bodies: Row Level Security ON and deliberately NO policy, plus no
-- grants, so the public (anon) and signed-in keys can read nothing. Only the
-- service-role key, which skips these rules, reads or writes it.
alter table story_bodies enable row level security;
revoke all on story_bodies from anon, authenticated;

-- staff (PP-46): who may use /admin and as what. Private the same way: only the
-- server's master key reads or writes it. Until the Users page (PP-47) exists,
-- a row is added by hand in the Supabase dashboard.
create table if not exists staff (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  role       text not null check (role in ('admin','editor')),
  created_at timestamptz not null default now()
);
alter table staff enable row level security;
revoke all on staff from anon, authenticated;

-- pages (PP-49): pages staff build in /admin/pages and publish at /<slug>.
-- The public may read published rows only; only the server's master key writes.
create table if not exists pages (
  id           bigint generated always as identity primary key,
  slug         text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title        text not null,
  status       text not null default 'draft' check (status in ('draft','published')),
  blocks       jsonb not null default '[]',
  published_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
alter table pages enable row level security;
drop policy if exists "published pages are public" on pages;
create policy "published pages are public" on pages for select using (status = 'published');
revoke insert, update, delete on pages from anon, authenticated;

-- failed_links: private the same way (RLS on, no policy, no grants).
alter table failed_links enable row level security;
revoke all on failed_links from anon, authenticated;

-- games: private (PP-105). A game's payload holds its right answers, so the public
-- and signed-in keys read nothing; the site reads it with the server's key and
-- sends a player each answer only after they have given theirs.
alter table games enable row level security;
drop policy if exists "published games are public" on games;
revoke all on games from anon, authenticated;

alter table profiles enable row level security;
drop policy if exists "read own profile" on profiles;
create policy "read own profile"   on profiles for select using (auth.uid() = id);
drop policy if exists "update own profile" on profiles;
create policy "update own profile" on profiles for update using (auth.uid() = id);
-- PP-130: a signed-in player's own key can change nothing on `profiles`, the display name included. Names are saved
-- only by the server (which checks them first), and the unique index above is the last guard.
revoke update on profiles from anon, authenticated;

alter table plays enable row level security;
drop policy if exists "read own plays" on plays;
create policy "read own plays"   on plays for select using (auth.uid() = profile_id);
-- PP-106: a player may no longer add their own `plays` row (it carried `points`).
-- The table stays, read-only to its owner; scores live in `point_events` below.
drop policy if exists "insert own plays" on plays;
revoke insert, update, delete, truncate on plays from anon, authenticated;

alter table predictions enable row level security;
drop policy if exists "predictions are public" on predictions;
create policy "predictions are public" on predictions for select using (true);

alter table prediction_picks enable row level security;
drop policy if exists "read own picks" on prediction_picks;
create policy "read own picks"   on prediction_picks for select using (auth.uid() = profile_id);
drop policy if exists "insert own picks" on prediction_picks;
create policy "insert own picks" on prediction_picks for insert with check (auth.uid() = profile_id);

-- todays_five: the public may read it; there is deliberately NO insert,
-- update or delete policy, so only the service-role key writes a pick.
alter table todays_five enable row level security;
drop policy if exists "todays five is public" on todays_five;
create policy "todays five is public" on todays_five for select using (true);

-- Daily game drafter runs, PRIVATE (PP-69). One row per run from the timer
-- (/api/cron/drafters/<name>); the admin dashboard shows the latest per drafter.
-- Counts and ids only, never story text. Rows older than 30 days are deleted by the same route.
create table if not exists drafter_runs (
  id        bigint generated always as identity primary key,
  drafter   text not null,
  ran_at    timestamptz not null default now(),
  outcome   text not null,                 -- ok | capped | failed
  summary   text,
  error     text
);
create index if not exists drafter_runs_ran_at_idx on drafter_runs (ran_at);
alter table drafter_runs enable row level security;
revoke all on drafter_runs from anon, authenticated;

-- PP-90: anonymous counts of what readers do with a sample game. `visitor` is a
-- random id from the reader's own browser: no name, email, IP address or account.
-- One row per game, visitor, day (Mountain time) and kind. Private: only the
-- server reads and writes it (src/lib/gameEvents.js).
create table if not exists game_events (
  id         bigint generated always as identity primary key,
  game       text not null,
  visitor    uuid not null,
  kind       text not null check (kind in ('view', 'start', 'finish', 'story')),
  day        date not null,
  created_at timestamptz not null default now(),
  unique (game, visitor, day, kind)
);
create index if not exists game_events_game_day_idx on game_events (game, day);
alter table game_events enable row level security;
revoke all on game_events from anon, authenticated;

-- The recorder saves through this one function so the day's limit holds in a
-- burst: it takes a lock per game and day, then counts and saves as one step.
-- Returns 'saved' (new or already there) or 'full' (the day's limit is reached).
-- Only the server's service-role key may call it.
create or replace function save_game_event(p_game text, p_visitor uuid, p_kind text, p_day date, p_max integer)
returns text
language plpgsql
set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('game_events:' || p_game || ':' || p_day::text, 0));
  if exists (select 1 from game_events where game = p_game and visitor = p_visitor and day = p_day and kind = p_kind) then
    return 'saved';
  end if;
  if (select count(*) from game_events where game = p_game and day = p_day) >= p_max then
    return 'full';
  end if;
  insert into game_events (game, visitor, kind, day) values (p_game, p_visitor, p_kind, p_day)
    on conflict (game, visitor, day, kind) do nothing;
  return 'saved';
end;
$$;
revoke all on function save_game_event(text, uuid, text, date, integer) from public, anon, authenticated;
grant execute on function save_game_event(text, uuid, text, date, integer) to service_role;

-- PP-97: which headlines readers followed to the outlet that wrote them. One row
-- per browser, story and day (Mountain time): the day, a random id from the
-- reader's own browser, the story's permanent feed id (`guid`), and its outlet
-- and headline copied at the time of the click, so the count outlives the
-- story's 14-day deletion. No name, email, IP address or account. Deliberately
-- NOT a foreign key to `stories`: the clean-up would delete the clicks or be
-- refused. Private: only the server reads and writes it (src/lib/storyClicks.js).
create table if not exists story_clicks (
  id         bigint generated always as identity primary key,
  day        date not null,
  visitor    uuid not null,
  guid       text not null,
  source     text not null,
  title      text not null,
  created_at timestamptz not null default now(),
  unique (day, visitor, guid)
);
create index if not exists story_clicks_day_idx on story_clicks (day);
alter table story_clicks enable row level security;
revoke all on story_clicks from anon, authenticated;

-- Saves one click as one step: looks the story up by its number (a missing or
-- hidden story saves nothing), takes a lock for the day, then counts and saves,
-- so a burst cannot pass the day's limit. Returns 'saved' (new or already
-- there), 'full' (the day's limit is reached) or 'unknown' (no such shown story).
-- Only the server's service-role key may call it.
create or replace function save_story_click(p_story bigint, p_visitor uuid, p_day date, p_max integer)
returns text
language plpgsql
set search_path = public
as $$
declare
  s record;
begin
  select guid, source, title into s from stories where id = p_story and hidden_at is null;
  if not found then
    return 'unknown';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('story_clicks:' || p_day::text, 0));
  if exists (select 1 from story_clicks where day = p_day and visitor = p_visitor and guid = s.guid) then
    return 'saved';
  end if;
  if (select count(*) from story_clicks where day = p_day) >= p_max then
    return 'full';
  end if;
  insert into story_clicks (day, visitor, guid, source, title) values (p_day, p_visitor, s.guid, s.source, s.title)
    on conflict (day, visitor, guid) do nothing;
  return 'saved';
end;
$$;
revoke all on function save_story_click(bigint, uuid, date, integer) from public, anon, authenticated;
grant execute on function save_story_click(bigint, uuid, date, integer) to service_role;

-- PP-104: what players answered, so a registered player can see how everyone
-- else did. One row per person per question: `player_id` is the account, or
-- `visitor` a random id from a cookie for someone without one. `question` is a
-- short key made from its wording (src/lib/questionKey.js). Private: only the
-- server reads and writes it (src/lib/gameAnswers.js).
create table if not exists game_answers (
  id         bigint generated always as identity primary key,
  game_id    bigint not null references games(id) on delete cascade,
  question   text not null,
  choice     int not null check (choice >= 0),
  player_id  uuid references auth.users(id) on delete cascade,
  visitor    uuid,
  created_at timestamptz not null default now(),
  check ((player_id is null) <> (visitor is null)),
  unique (game_id, question, player_id),
  unique (game_id, question, visitor)
);
create index if not exists game_answers_visitor_idx on game_answers (visitor) where visitor is not null;
create index if not exists game_answers_player_idx on game_answers (player_id) where player_id is not null;
alter table game_answers enable row level security;
revoke all on game_answers from anon, authenticated;

-- Saves an answer and counts everyone's, as one step. A signed-in player who
-- also has a visitor id first takes over that visitor's answers; where both
-- answered a question, the account's own answer stays. The first answer is the
-- one kept. `p_max` limits a day's answers without an account, per game.
-- Returns { full, mine, counts: [{ choice, n }] }. Server only.
create or replace function save_game_answer(p_game bigint, p_question text, p_choice int, p_player uuid, p_visitor uuid, p_save boolean, p_max int)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  is_full boolean := false;
  my_choice int;
begin
  if p_save then
    if p_player is not null then
      if p_visitor is not null then
        perform pg_advisory_xact_lock(hashtextextended('game_answers:' || p_visitor::text, 0));
        delete from game_answers v where v.visitor = p_visitor and exists
          (select 1 from game_answers a where a.player_id = p_player and a.game_id = v.game_id and a.question = v.question);
        update game_answers set player_id = p_player, visitor = null where visitor = p_visitor;
      end if;
      insert into game_answers (game_id, question, choice, player_id) values (p_game, p_question, p_choice, p_player)
        on conflict do nothing;
    elsif not exists (select 1 from game_answers where game_id = p_game and question = p_question and visitor = p_visitor) then
      perform pg_advisory_xact_lock(hashtextextended('game_answers:' || p_game::text, 0));
      is_full := (select count(*) from game_answers where game_id = p_game and visitor is not null and created_at > now() - interval '1 day') >= p_max;
      if not is_full then
        insert into game_answers (game_id, question, choice, visitor) values (p_game, p_question, p_choice, p_visitor)
          on conflict do nothing;
      end if;
    end if;
  end if;
  select choice into my_choice from game_answers
    where game_id = p_game and question = p_question
      and ((p_player is not null and player_id = p_player) or (p_player is null and visitor = p_visitor));
  return jsonb_build_object('full', is_full, 'mine', my_choice, 'counts',
    coalesce((select jsonb_agg(jsonb_build_object('choice', c.choice, 'n', c.n)) from
      (select choice, count(*) as n from game_answers where game_id = p_game and question = p_question group by choice) c), '[]'::jsonb));
end;
$$;
revoke all on function save_game_answer(bigint, text, int, uuid, uuid, boolean, int) from public, anon, authenticated;
grant execute on function save_game_answer(bigint, text, int, uuid, uuid, boolean, int) to service_role;

-- PP-111: staff train the AI. Private: only the server reads and writes these.
-- What staff thought of one question or headline the AI wrote (src/lib/gameFeedback.js):
-- a rating, or an edit (`item_text` is the AI's words, `final_text` theirs).
create table if not exists game_feedback (
  id          bigint generated always as identity primary key,
  game_id     bigint references games(id) on delete set null,
  kind        text not null,                    -- the drafter's name, e.g. 'local-quiz'
  item_key    text not null,
  item_text   text not null,
  user_id     uuid references auth.users(id) on delete set null,
  source      text not null check (source in ('rating', 'edit')),
  rating      text check (rating in ('good', 'bad')),
  reasons     text[] not null default '{}',
  note        text not null default '',
  final_text  text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check ((source = 'rating') = (rating is not null)),
  unique (game_id, item_key, user_id, source)
);
create index if not exists game_feedback_kind_idx on game_feedback (kind, updated_at desc);
alter table game_feedback enable row level security;
revoke all on game_feedback from anon, authenticated;

-- The lessons every drafter follows (src/lib/gameLessons.js). `kind` is a
-- drafter's name, or 'all'. `source` says who wrote it; `edited` that a person
-- changed a suggested one. `evidence` is the feedback behind a suggested one.
create table if not exists game_lessons (
  id          bigint generated always as identity primary key,
  kind        text not null,
  text        text not null check (char_length(text) between 1 and 160),
  enabled     boolean not null default true,
  source      text not null check (source in ('suggested', 'staff')),
  edited      boolean not null default false,
  why         text not null default '',
  evidence    jsonb not null default '[]',
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists game_lessons_kind_idx on game_lessons (kind);
alter table game_lessons enable row level security;
revoke all on game_lessons from anon, authenticated;

-- The lessons a game was written with, kept apart from `games` because the
-- public may read a published game's row.
create table if not exists game_lesson_uses (
  game_id  bigint primary key references games(id) on delete cascade,
  lessons  jsonb not null                       -- [{ id, text }]
);
alter table game_lesson_uses enable row level security;
revoke all on game_lesson_uses from anon, authenticated;

-- PP-113: newsrooms. The groundwork for each newsroom having its own games,
-- feedback and lessons. Nothing reads `newsroom_id` yet, so nothing visible
-- changes. Private: only the server reads or writes it. Run again safely.
-- Newsroom 1 is the first newsroom; everything saved before this belongs to it,
-- and a row added without naming a newsroom falls into it too.
create table if not exists newsrooms (
  id          bigint primary key,
  name        text not null check (char_length(name) between 1 and 120),
  created_at  timestamptz not null default now()
);
alter table newsrooms enable row level security;
revoke all on newsrooms from anon, authenticated;
insert into newsrooms (id, name) values (1, 'First newsroom') on conflict (id) do nothing;

alter table staff add column if not exists newsroom_id bigint references newsrooms(id) on delete restrict;
update staff set newsroom_id = 1 where newsroom_id is null;
alter table staff alter column newsroom_id set default 1;
alter table staff alter column newsroom_id set not null;
create index if not exists staff_newsroom_idx on staff (newsroom_id);

alter table games add column if not exists newsroom_id bigint references newsrooms(id) on delete restrict;
update games set newsroom_id = 1 where newsroom_id is null;
alter table games alter column newsroom_id set default 1;
alter table games alter column newsroom_id set not null;
create index if not exists games_newsroom_idx on games (newsroom_id);

alter table game_feedback add column if not exists newsroom_id bigint references newsrooms(id) on delete restrict;
update game_feedback set newsroom_id = 1 where newsroom_id is null;
alter table game_feedback alter column newsroom_id set default 1;
alter table game_feedback alter column newsroom_id set not null;
create index if not exists game_feedback_newsroom_idx on game_feedback (newsroom_id);

alter table game_lessons add column if not exists newsroom_id bigint references newsrooms(id) on delete restrict;
update game_lessons set newsroom_id = 1 where newsroom_id is null;
alter table game_lessons alter column newsroom_id set default 1;
alter table game_lessons alter column newsroom_id set not null;
create index if not exists game_lessons_newsroom_idx on game_lessons (newsroom_id);

-- Each newsroom has its own $10 a month (PP-135). Everything booked before this
-- belongs to the first newsroom. The default of 1 keeps code that does not name
-- a newsroom yet booking correctly; the code itself always names one.
alter table ai_spend add column if not exists newsroom_id bigint references newsrooms(id) on delete restrict;
update ai_spend set newsroom_id = 1 where newsroom_id is null;
alter table ai_spend alter column newsroom_id set default 1;
alter table ai_spend alter column newsroom_id set not null;
create index if not exists ai_spend_newsroom_month_idx on ai_spend (newsroom_id, month);

-- Each newsroom drafts its own daily games (PP-137), so each run record names
-- the newsroom it was for. Records from before belong to the first newsroom. The
-- default of 1 keeps the live code recording between running this and the
-- merge; the code itself always names one (the points catch-up, which works
-- for the whole site, names the first newsroom on purpose).
alter table drafter_runs add column if not exists newsroom_id bigint references newsrooms(id) on delete restrict;
update drafter_runs set newsroom_id = 1 where newsroom_id is null;
alter table drafter_runs alter column newsroom_id set default 1;
alter table drafter_runs alter column newsroom_id set not null;
create index if not exists drafter_runs_newsroom_ran_at_idx on drafter_runs (newsroom_id, ran_at);

-- PP-106: the points ledger and the rules, levels and badges it runs on. All
-- five tables are private: row security on, no policy, no access for the public
-- or signed-in keys; only the server (service role) reads and writes them
-- (src/lib/points.js). Nothing is awarded by this file.

-- The ledger: one row per award, only ever added to (a correction is a new row,
-- so `points` may be negative). `award_key` is unique, so an award sent twice is
-- kept once. Deleting a game keeps its awards (`game_id` is cleared); deleting a
-- player deletes theirs. `day` is the Mountain-time date.
create table if not exists point_events (
  id          bigint generated always as identity primary key,
  player_id   uuid not null references auth.users(id) on delete cascade,
  rule_key    text not null check (rule_key <> ''),
  points      int not null,
  game_id     bigint references games(id) on delete set null,
  question    text,
  day         date not null,
  reason      text,
  staff_id    uuid references auth.users(id) on delete set null,
  award_key   text not null unique check (award_key <> ''),
  created_at  timestamptz not null default now()
);
create index if not exists point_events_player_idx on point_events (player_id, created_at desc);
create index if not exists point_events_day_idx on point_events (day);
alter table point_events enable row level security;
revoke all on point_events from anon, authenticated;
revoke all on sequence point_events_id_seq from anon, authenticated;

-- What each kind of award is worth. `key` is fixed (code finds a rule by it, never
-- by its label), so renaming a label cannot change a score. A change affects
-- future awards only: each ledger row keeps the points it was given.
create table if not exists game_rules (
  key         text primary key check (key ~ '^[a-z_]+$'),
  label       text not null check (label <> ''),
  points      int not null,
  enabled     boolean not null default true,
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz not null default now()
);
alter table game_rules enable row level security;
revoke all on game_rules from anon, authenticated;

create table if not exists game_levels (
  id          bigint generated always as identity primary key,
  name        text not null unique check (name <> ''),
  min_points  int not null unique check (min_points >= 0)
);
alter table game_levels enable row level security;
revoke all on game_levels from anon, authenticated;
revoke all on sequence game_levels_id_seq from anon, authenticated;

-- A badge is a measure and a target ("correct_answers", 50), for one game
-- (`game` is its page address, e.g. 'know-your-city') or for all when empty.
-- A retired badge stays so earned ones keep their meaning.
create table if not exists game_badges (
  key          text primary key check (key ~ '^[a-z0-9_]+$'),
  name         text not null check (name <> ''),
  description  text not null default '',
  picture      text not null default '',
  measure      text not null check (measure <> ''),
  target       int not null check (target > 0),
  game         text,
  status       text not null default 'active' check (status in ('active', 'retired'))
);
alter table game_badges enable row level security;
revoke all on game_badges from anon, authenticated;

create table if not exists player_badges (
  player_id  uuid not null references auth.users(id) on delete cascade,
  badge_key  text not null references game_badges(key),
  earned_at  timestamptz not null default now(),
  primary key (player_id, badge_key)
);
alter table player_badges enable row level security;
revoke all on player_badges from anon, authenticated;

-- Starting values. A rule or badge is added only where its key is missing, and
-- the levels only while there are none, so running this file again never undoes
-- a change staff made.
insert into game_rules (key, label, points) values
  ('correct_answer',     'Right answer',               10),
  ('finish_round',       'Finished a round',            5),
  ('perfect_round',      'Perfect round',              20),
  ('correct_prediction', 'Correct prediction',         20),
  ('streak_week',        'Seven days in a row',        25)
on conflict (key) do nothing;

insert into game_levels (name, min_points)
select * from (values
  ('Newcomer', 0), ('Headline Reader', 50), ('Page Turner', 200), ('Regular', 500),
  ('Fact Finder', 1000), ('Local Expert', 2000), ('News Hound', 4000), ('Front Page Regular', 7500)
) as v(name, min_points)
where not exists (select 1 from game_levels);

insert into game_badges (key, name, description, picture, measure, target, game) values
  ('first_round',     'First Round',       'Finish your first round.',                  'first-round',     'rounds_finished',     1,  null),
  ('perfect_round',   'Perfect Round',     'Get every answer in a round right.',        'perfect-round',   'perfect_rounds',      1,  null),
  ('streak_7',        'Seven-Day Streak',  'Play seven days in a row.',                 'streak-7',        'streak_days',         7,  null),
  ('streak_30',       'Thirty-Day Streak', 'Play thirty days in a row.',                'streak-30',       'streak_days',         30, null),
  ('called_it',       'Called It',         'Get a What Happens Next? prediction right.', 'called-it',      'correct_predictions', 1,  null),
  ('oracle',          'Oracle',            'Get 10 predictions right.',                 'oracle',          'correct_predictions', 10, null),
  ('local_expert',    'Local Expert',      'Get 50 answers right in Know Your City.',   'local-expert',    'correct_answers',     50, 'know-your-city'),
  ('satire_spotter',  'Satire Spotter',    'Get 50 answers right in Fact, Fiction, or Satire.', 'satire-spotter', 'correct_answers', 50, 'fact-fiction-satire')
on conflict (key) do nothing;

-- On the player's profile: whether they have left the leaderboard, and the
-- highest level they have reached (never lowered by a rule or ladder change: a level somebody holds
-- cannot be deleted until those players are moved, `on delete restrict`).
-- A player's own key cannot write either (nothing on `profiles` is granted to it since PP-130).
alter table profiles add column if not exists leaderboard_hidden boolean not null default false;
alter table profiles add column if not exists top_level bigint;
-- Dropped and added back by name on every run, so a database that already ran the
-- first version of this file (`on delete set null`) ends with the right rule too.
alter table profiles drop constraint if exists profiles_top_level_fkey;
alter table profiles add constraint profiles_top_level_fkey
  foreign key (top_level) references game_levels(id) on delete restrict;
revoke update on profiles from anon, authenticated;

-- Adds a list of awards in one step and returns how many were new. Each item:
-- { player_id, rule_key, points, game_id?, question?, day, reason?, staff_id?, award_key }.
-- An `award_key` already in the ledger is skipped, so sending a list twice, or two
-- at the same moment, adds each award once (the unique key makes the second wait,
-- then skip). Rows go in key order so two overlapping lists cannot deadlock.
-- A malformed item fails the whole list and adds nothing. Server only.
create or replace function add_point_events(p_awards jsonb)
returns int
language plpgsql
set search_path = public
as $$
declare
  added int;
begin
  if p_awards is null or jsonb_typeof(p_awards) <> 'array' then
    raise exception 'add_point_events needs a list of awards';
  end if;
  with new_rows as (
    insert into point_events (player_id, rule_key, points, game_id, question, day, reason, staff_id, award_key)
    select a.player_id, a.rule_key, a.points, a.game_id, a.question, a.day, a.reason, a.staff_id, a.award_key
    from jsonb_to_recordset(p_awards) as a(player_id uuid, rule_key text, points int, game_id bigint, question text, day date, reason text, staff_id uuid, award_key text)
    order by a.award_key
    on conflict (award_key) do nothing
    returning 1
  )
  select count(*) into added from new_rows;
  return added;
end;
$$;
revoke all on function add_point_events(jsonb) from public, anon, authenticated;
grant execute on function add_point_events(jsonb) to service_role;

-- PP-131: the leaderboard. Adds up each player's points for the days p_from to p_to
-- (Mountain-time dates, either may be null for "no limit") and ranks them: most points
-- first, and a tie goes to whoever reached the total first (the day their newest award in the period
-- was earned, then the time it was saved, so a late payment keeps the day it was earned), then to the lower id so the order never wobbles. Counting happens
-- here, in one query, so it is right above 1,000 awards.
--   p_kind    null = every award, or one game: 'daily_news', 'know_your_city', 'satire',
--             'predict'. An award with no game (a deleted game's, a bonus) counts for
--             "all games" only.
--   p_limit   how many places to return from the top.
--   p_player  whose own row to add when they are lower than p_limit, or hidden: a player
--             who left the board still sees their own total (listed = false, place null).
--   p_admin_emails  lower-case addresses the site treats as admins (STAFF_ADMIN_EMAILS):
--             never listed, unless the account is a self-registered player (PP-60).
-- Never listed, and leaving no gap in the places: players who left in settings, staff,
-- blocked accounts, and a profile with no name. Only players with more than 0 points in
-- the period appear. Returns the player's id for the server only; the page never sends it on.
-- Server only: the public and signed-in keys are refused.
create or replace function leaderboard_standings(p_from date, p_to date, p_kind text, p_limit int, p_player uuid, p_admin_emails text[])
returns table (place bigint, player_id uuid, display_name text, points bigint, listed boolean)
language sql
stable
security definer
set search_path = public, auth
as $$
  with sums as (
    select e.player_id, sum(e.points)::bigint as points, max(e.day) as reached_day, (array_agg(e.created_at order by e.day desc, e.created_at desc))[1] as reached
    from point_events e
    left join games g on g.id = e.game_id
    where (p_from is null or e.day >= p_from)
      and (p_to is null or e.day <= p_to)
      and (
        p_kind is null
        or (e.game_id is not null and g.id is not null and case p_kind
              when 'predict' then g.type = 'predict'
              when 'satire' then g.type = 'satire'
              when 'daily_news' then g.type = 'quiz' and g.payload->>'format' is not null
              when 'know_your_city' then g.type = 'quiz' and g.payload->>'format' is null and g.payload->>'local' = 'true'
              else false
            end)
      )
    group by e.player_id
    having sum(e.points) > 0
  ),
  people as (
    select s.player_id, s.points, s.reached_day, s.reached, btrim(coalesce(pr.display_name, '')) as display_name, pr.leaderboard_hidden,
      (
        not pr.leaderboard_hidden
        and btrim(coalesce(pr.display_name, '')) <> ''
        and not exists (select 1 from staff st where st.user_id = s.player_id)
        and not (u.banned_until is not null and u.banned_until > now())
        and not (
          lower(coalesce(u.email, '')) = any (coalesce(p_admin_emails, array[]::text[]))
          and coalesce(u.raw_app_meta_data->>'player', '') <> 'true'
        )
      ) as listed
    from sums s
    join profiles pr on pr.id = s.player_id
    join auth.users u on u.id = s.player_id
  ),
  ranked as (
    select p.*, row_number() over (order by p.points desc, p.reached_day asc, p.reached asc, p.player_id) as place
    from people p
    where p.listed
  ),
  picked as (
    select r.place, r.player_id, r.display_name, r.points, true as listed
    from ranked r
    where r.place <= greatest(coalesce(p_limit, 50), 0)
       or r.player_id = p_player
    union all
    select null::bigint, p.player_id, p.display_name, p.points, false
    from people p
    where p.player_id = p_player and not p.listed and p.leaderboard_hidden
  )
  select picked.place, picked.player_id, picked.display_name, picked.points, picked.listed
  from picked
  order by picked.place nulls last;
$$;
revoke all on function leaderboard_standings(date, date, text, int, uuid, text[]) from public, anon, authenticated;
grant execute on function leaderboard_standings(date, date, text, int, uuid, text[]) to service_role;

-- PP-99: what readers send through the Ask the Newsroom block. Private: only the
-- server reads and writes it (src/lib/readerQuestions.js). It holds the question,
-- the name and email if the reader gave them, the page's address, a status and
-- the day (Mountain time). No IP address, browser id or account is stored.
create table if not exists reader_questions (
  id         bigint generated always as identity primary key,
  question   text not null check (char_length(question) between 1 and 1000),
  name       text check (name is null or char_length(name) <= 80),
  email      text check (email is null or char_length(email) <= 254),
  page       text not null,
  status     text not null default 'new' check (status in ('new', 'following_up', 'closed')),
  day        date not null,
  created_at timestamptz not null default now()
);
create index if not exists reader_questions_day_idx on reader_questions (day);
alter table reader_questions enable row level security;
revoke all on reader_questions from anon, authenticated;

-- The form saves through this one function so the day's limit holds in a burst:
-- it takes a lock per day, then counts and saves as one step.
-- Returns 'saved' or 'full' (the day's limit is reached).
-- Only the server's service-role key may call it.
create or replace function save_reader_question(p_question text, p_name text, p_email text, p_page text, p_day date, p_max integer)
returns text
language plpgsql
set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('reader_questions:' || p_day::text, 0));
  if (select count(*) from reader_questions where day = p_day) >= p_max then
    return 'full';
  end if;
  insert into reader_questions (question, name, email, page, day) values (p_question, p_name, p_email, p_page, p_day);
  return 'saved';
end;
$$;
revoke all on function save_reader_question(text, text, text, text, date, integer) from public, anon, authenticated;
grant execute on function save_reader_question(text, text, text, text, date, integer) to service_role;

-- PP-100: events people send in from /events, shown publicly once staff approve them
-- (src/lib/communityEvents.js). Named community_events because `events` already holds
-- news groupings. The public keys may read APPROVED rows only and change nothing; only
-- the server's master key writes. `day` is the day it was sent (Mountain time), for the
-- daily limit. No name, email or IP address is stored.
create table if not exists community_events (
  id          bigint generated always as identity primary key,
  title       text not null check (char_length(title) between 1 and 120),
  starts_at   timestamptz not null,
  place       text not null check (char_length(place) between 1 and 200),
  description text not null check (char_length(description) between 1 and 500),
  link        text check (link is null or (char_length(link) <= 500 and link ~* '^https?://')),
  status      text not null default 'waiting' check (status in ('waiting', 'approved', 'declined')),
  day         date not null,
  created_at  timestamptz not null default now()
);
create index if not exists community_events_day_idx on community_events (day);
create index if not exists community_events_starts_idx on community_events (starts_at);
alter table community_events enable row level security;
drop policy if exists "approved events are public" on community_events;
create policy "approved events are public" on community_events for select using (status = 'approved');
revoke all on community_events from anon, authenticated;
grant select on community_events to anon, authenticated;

-- The form saves through this one function so the day's limit holds in a burst:
-- it takes a lock per day, then counts and saves as one step.
-- Returns 'saved' or 'full' (the day's limit is reached).
-- Only the server's service-role key may call it.
create or replace function save_community_event(p_title text, p_starts_at timestamptz, p_place text, p_description text, p_link text, p_day date, p_max integer)
returns text
language plpgsql
set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('community_events:' || p_day::text, 0));
  if (select count(*) from community_events where day = p_day) >= p_max then
    return 'full';
  end if;
  insert into community_events (title, starts_at, place, description, link, day) values (p_title, p_starts_at, p_place, p_description, p_link, p_day);
  return 'saved';
end;
$$;
revoke all on function save_community_event(text, timestamptz, text, text, text, date, integer) from public, anon, authenticated;
grant execute on function save_community_event(text, timestamptz, text, text, text, date, integer) to service_role;

-- PP-101: who joined the newsletter list through a Newsletter Signup block.
-- Private: only the server reads and writes it (src/lib/subscribers.js). One row
-- per address (kept in lower case, so capital letters never make a second row),
-- with the page's address, the consent sentence the reader saw and the day
-- (Mountain time). No IP address, browser id or account is stored.
create table if not exists newsletter_subscribers (
  id         bigint generated always as identity primary key,
  email      text not null check (char_length(email) between 3 and 254 and email = lower(email)),
  page       text not null,
  consent    text not null check (char_length(consent) between 1 and 300),
  day        date not null,
  created_at timestamptz not null default now()
);
create unique index if not exists newsletter_subscribers_email_idx on newsletter_subscribers (email);
create index if not exists newsletter_subscribers_day_idx on newsletter_subscribers (day);
alter table newsletter_subscribers enable row level security;
revoke all on newsletter_subscribers from anon, authenticated;

-- The form saves through this one function so the day's limit holds in a burst:
-- it takes a lock per day, then checks, counts and saves as one step.
-- An address already on the list returns 'saved' without changing its row (even
-- when the day is full), so the form never reveals who is on the list.
-- Returns 'saved' or 'full' (the day's limit of new addresses is reached).
-- Only the server's service-role key may call it.
create or replace function save_newsletter_subscriber(p_email text, p_page text, p_consent text, p_day date, p_max integer)
returns text
language plpgsql
set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('newsletter_subscribers:' || p_day::text, 0));
  if exists (select 1 from newsletter_subscribers where email = lower(p_email)) then
    return 'saved';
  end if;
  if (select count(*) from newsletter_subscribers where day = p_day) >= p_max then
    return 'full';
  end if;
  insert into newsletter_subscribers (email, page, consent, day) values (lower(p_email), p_page, p_consent, p_day);
  return 'saved';
end;
$$;
revoke all on function save_newsletter_subscriber(text, text, text, date, integer) from public, anon, authenticated;
grant execute on function save_newsletter_subscriber(text, text, text, date, integer) to service_role;

-- events and story_events: private like story_bodies (RLS on, no policy, no grants).
alter table events enable row level security;
revoke all on events from anon, authenticated;
alter table story_events enable row level security;
revoke all on story_events from anon, authenticated;

-- fact_sheets and ai_spend: private the same way.
alter table fact_sheets enable row level security;
revoke all on fact_sheets from anon, authenticated;
alter table ai_spend enable row level security;
revoke all on ai_spend from anon, authenticated;

-- schema_mark (PP-124): which version of this file was last run to the end. The
-- very last statement of the file saves the code; `npm run db-schema:check`
-- compares it with the file's. Private the same way. Refresh the code after
-- any edit: node scripts/db_schema_mark.mjs
create table if not exists schema_mark (id boolean primary key default true check (id), code text not null, saved_at timestamptz not null default now());
alter table schema_mark enable row level security;
revoke all on schema_mark from anon, authenticated;

-- Service-role key (used by the ingester and editorial tools) bypasses RLS.
insert into schema_mark (id, code, saved_at) values (true, 'c38fc0787c220d33a200d4c956c4c3de', now()) on conflict (id) do update set code = excluded.code, saved_at = now();
