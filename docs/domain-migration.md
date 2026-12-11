# Production domain: shoeplan.vercel.app

The canonical web URL is https://shoeplan.vercel.app. Production and preview
builds use the stable production OAuth callback; local development uses the
provider-specific values from `.env.local` (localhost by default).

`src/lib/oauthConfig.ts` supplies the same callback URL to the browser login
buttons and the Google/Kakao token exchange handlers, including mobile token
exchange. Do not configure arbitrary preview domains as OAuth callbacks.

## Vercel environment variables

Keep these values aligned for Production and Preview, then redeploy:

```dotenv
NEXT_PUBLIC_GOOGLE_REDIRECT_URI=https://shoeplan.vercel.app/auth/google/callback
NEXT_PUBLIC_KAKAO_REDIRECT_URI=https://shoeplan.vercel.app/auth/kakao/callback
NEXT_PUBLIC_NAVER_REDIRECT_URI=https://shoeplan.vercel.app/auth/naver/callback
```

Development values should remain `http://localhost:3000/auth/{provider}/callback`.
Do not commit client secrets or service-role keys. Environment changes alone do
not update an already deployed bundle.

## Provider consoles

- Google: register the Google callback above under the existing web OAuth client.
  Update applicable website/consent-screen links to the new domain.
- Kakao: register the Kakao callback above for the existing REST API key.
  Register `https://shoeplan.vercel.app` for the JavaScript key used by Kakao Share.
- Naver: set the web service URL to `https://shoeplan.vercel.app` and register
  the Naver callback above.
- Keep localhost callbacks for development.

## Legacy domains and mobile app

Redirect the old root and www domains to the new canonical domain in Vercel.
This only helps networks that can reach the old domains; share the new URL and QR.
Existing cookies cannot move between unrelated domains, so users sign in again.

The native app is maintained outside this repository. Update its API base URL
and the redirect_uri used in its authorization requests to the new domain before
testing mobile OAuth. Keep the `shoeplanexpo://auth-callback` deep link unchanged.
An old app requesting a code for the old callback cannot exchange that code using
the new callback: the authorization and token-exchange redirect_uri must match.

## Verification

- Run `node --test scripts/test/oauth-config.test.mjs`, `npm run lint`, and `npm run build`.
- Confirm all three deployed login buttons request the new callback URLs.
- Complete each provider login, refresh `/home`, log out, and log in again.
- Confirm denied/canceled login behavior and Kakao Share links.
- Scan the new QR and test from campus Wi-Fi and mobile data.
- Test the separately updated native app's OAuth callback.

Real account sign-in and provider-console registration must be verified separately
from a successful build; build success does not prove that OAuth is registered.
