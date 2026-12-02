import { NextResponse } from "next/server";
import { getOAuthRedirectUri } from "@/lib/oauthConfig";
import { createWebAttempt, isOAuthProvider, privateResponseHeaders, webAttemptCookie, webCookieOptions } from "@/lib/webAuth";

const endpoints = {
  google: ["https://accounts.google.com/o/oauth2/v2/auth", process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID],
  kakao: ["https://kauth.kakao.com/oauth/authorize", process.env.NEXT_PUBLIC_KAKAO_CLIENT_ID],
  naver: ["https://nid.naver.com/oauth2.0/authorize", process.env.NEXT_PUBLIC_NAVER_CLIENT_ID],
} as const;

export async function GET(_request: Request, context: { params: Promise<{ provider: string }> }) {
  const { provider } = await context.params;
  if (!isOAuthProvider(provider)) return new NextResponse(null, { status: 404 });

  const callback = getOAuthRedirectUri(provider);
  try {
    const [endpoint, clientId] = endpoints[provider];
    if (!clientId) throw new Error("Missing OAuth client ID");
    const attempt = await createWebAttempt(provider);
    const authorization = new URL(endpoint);
    authorization.search = new URLSearchParams({
      client_id: clientId,
      redirect_uri: callback,
      response_type: "code",
      state: attempt.state,
      ...(provider === "google" ? { scope: "openid email profile" } : {}),
    }).toString();
    const response = NextResponse.redirect(authorization, { headers: privateResponseHeaders });
    response.cookies.set(webAttemptCookie(provider), attempt.browserToken, {
      ...webCookieOptions, maxAge: attempt.maxAge,
    });
    return response;
  } catch {
    const failure = new URL(callback);
    failure.searchParams.set("error", "temporarily_unavailable");
    return NextResponse.redirect(failure, { headers: privateResponseHeaders });
  }
}
