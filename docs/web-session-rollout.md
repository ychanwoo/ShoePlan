# Web session rollout

Apply `supabase/migrations/20261202000100_web_auth.sql` to the target Supabase
project before deploying the application. The migration creates the web session
and OAuth attempt tables and restricts account tables to server-side access.
The app uses its existing Supabase server credentials. No new environment
variables or provider callback URLs are required.

Before applying it, verify that there are no other clients reading the three
account tables directly with Supabase's public API roles. The ShoePlan web and
native clients use the server API for these records. The unique index requires
one owner per legacy `oauth_id`, because profiles and outsole analysis already
use that ID as their key. If there is a duplicate, the migration rolls back.
Review ownership before migrating; do not merge or delete existing data based
on the ID alone.

Existing web users sign in again after deployment. The previous web identity
cookies no longer authorize requests. Native bearer tokens and app callback
URLs keep their existing format. New web sessions expire after 30 days and are
revoked on logout. Apply a periodic operational cleanup for expired rows in
`web_sessions` and `web_oauth_attempts`; expiry is enforced even if cleanup is
delayed.

Smoke test Google, Kakao, and Naver sign-in on the registered web origin, then
verify onboarding profile sync, profile and stats edits, and logout. Check a
native sign-in or existing native session against the same database.
