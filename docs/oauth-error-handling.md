# OAuth callback recovery

Google, Kakao, and Naver web callbacks display a Korean error state for cancellation, missing credentials, failed responses, network failures, and a 15-second deadline. Existing provider buttons start a new authorization; the login link allows switching providers. Successful exchanges still navigate to `/home`.

The exchange promise is shared across effect replays/remounts. Session storage records only a SHA-256 fingerprint of each attempted callback, preventing a reload from resending a consumed code. If storage is blocked, the in-memory guard remains available, but protection across reloads is unavailable. Display preferences in local storage never block successful navigation.

Mobile callbacks retain the server-side app redirect. Missing codes and provider errors now return a safe error to the app. Provider and database requests share a 15-second abort signal. App return URLs must match the expected scheme and host exactly. The mobile app owns the final error display after receiving the deep link.

## Validation

- `node --test scripts/test/oauth*.test.mjs scripts/test/mobile-callback.test.mjs`
- `npm run lint`
- `npm run build`
- Browser: cancellation screen, missing-code screen, login return link, existing desktop layout.

The tests mock provider success, service errors, invalid JSON, network rejection, timeout/late completion, repeated mounts, reloads, fresh-code retries, and mobile token/error redirects. They do not authenticate real provider accounts or simulate a paused production database. Production sign-in and native app handoff should be smoke-tested after deployment.

No new environment variables or provider/Vercel configuration changes are required.
