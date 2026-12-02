import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { exchangeProviderCode } from "@/lib/mobileOauth";
import type { OAuthProvider } from "@/lib/oauthConfig";
import {
  consumeWebAttempt, createWebSession, privateResponseHeaders, revokeWebSession,
  webAttemptCookie, webCookieOptions, webSessionCookie,
} from "@/lib/webAuth";

export async function completeWebLogin(request: Request, provider: OAuthProvider) {
  const body = await request.json().catch(() => null);
  const { code, state } = body ?? {};
  const invalid = () => NextResponse.json({ error: "invalid_oauth_state" }, {
    status: 400, headers: privateResponseHeaders,
  });
  if (typeof code !== "string" || !code.trim() || code.length > 4096 || typeof state !== "string") {
    return invalid();
  }

  const cookieName = webAttemptCookie(provider);
  let consumed = false;
  let response: NextResponse;
  try {
    const cookieStore = await cookies();
    consumed = await consumeWebAttempt(provider, state, cookieStore.get(cookieName)?.value);
    if (!consumed) return invalid();

    const user = await exchangeProviderCode(provider, code, state);
    const session = await createWebSession(String(user.oauth_id), provider);
    await revokeWebSession(cookieStore.get(webSessionCookie)?.value);
    response = NextResponse.json({ success: true }, { headers: privateResponseHeaders });
    response.cookies.set(webSessionCookie, session.token, {
      ...webCookieOptions, maxAge: session.maxAge,
    });
    for (const legacy of ["oauthId", "provider"]) {
      response.cookies.set(legacy, "", { ...webCookieOptions, maxAge: 0 });
    }
  } catch {
    response = NextResponse.json({ error: "로그인을 완료하지 못했습니다." }, {
      status: 500, headers: privateResponseHeaders,
    });
  }
  if (consumed) response.cookies.set(cookieName, "", { ...webCookieOptions, maxAge: 0 });
  return response;
}
