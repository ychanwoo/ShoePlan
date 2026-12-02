begin;

-- Existing profiles and analysis rows are keyed by oauth_id alone. Refuse to
-- proceed if there are ambiguous provider identities; never merge records.
create unique index if not exists users_web_auth_oauth_id_unique
  on public.users (oauth_id);

create table public.web_sessions (
  token_hash text primary key,
  oauth_id text not null,
  provider text not null check (provider in ('google', 'kakao', 'naver')),
  expires_at timestamptz not null
);

create table public.web_oauth_attempts (
  state_hash text primary key,
  browser_hash text not null,
  provider text not null check (provider in ('google', 'kakao', 'naver')),
  expires_at timestamptz not null
);

create index web_sessions_expires_at_idx on public.web_sessions (expires_at);
create index web_oauth_attempts_expires_at_idx on public.web_oauth_attempts (expires_at);

alter table public.web_sessions enable row level security;
alter table public.web_oauth_attempts enable row level security;
revoke all on public.web_sessions, public.web_oauth_attempts from public, anon, authenticated;
grant select, insert, delete on public.web_sessions, public.web_oauth_attempts to service_role;

-- The application and native API already access these records server-side.
revoke all on public.users, public.user_profile, public.outsole_analysis from public, anon, authenticated;

notify pgrst, 'reload schema';
commit;
