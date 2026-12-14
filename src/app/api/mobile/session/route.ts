import { getOAuthRedirectUri } from "@/lib/oauthConfig";
import { NextResponse } from "next/server";
import { exchangeProviderCode } from "@/lib/mobileOauth";
import { decodeMobileOauthState, isMobileOauthState } from "@/lib/mobileState";
import {
  consumeWebAttempt,
  createWebAttempt,
  createWebSession,
  isOAuthProvider,
  privateResponseHeaders,
} from "@/lib/webAuth";

const reply = (data: object, status = 200) =>
  NextResponse.json(data, { status, headers: privateResponseHeaders });

// The verifier stays in the initiating app, outside the browser redirect.
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (!isOAuthProvider(body?.provider))
    return reply({ error: "로그인 방식을 확인해 주세요." }, 400);
  const provider: "google" | "naver" | "kakao" = body.provider;
  const { action, state, verifier, code } = body;
  try {
    if (action === "start") {
      const [endpoint, clientId, scope] = {
        google: [
          "https://accounts.google.com/o/oauth2/v2/auth",
          process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID,
          "openid email profile",
        ],
        kakao: [
          "https://kauth.kakao.com/oauth/authorize",
          process.env.NEXT_PUBLIC_KAKAO_CLIENT_ID,
          "profile_nickname,profile_image",
        ],
        naver: [
          "https://nid.naver.com/oauth2.0/authorize",
          process.env.NEXT_PUBLIC_NAVER_CLIENT_ID,
          "",
        ],
      }[provider];
      if (!clientId)
        return reply({ error: "로그인 설정을 확인해 주세요." }, 503);
      const attempt = await createWebAttempt(provider);
      const state = JSON.stringify({
        source: "shoeplan-app",
        version: 2,
        provider,
        nonce: attempt.state,
        appRedirect: "shoeplanexpo://auth-callback",
      });
      const authorization = new URL(endpoint!);
      authorization.search = new URLSearchParams({
        client_id: clientId,
        response_type: "code",
        redirect_uri: getOAuthRedirectUri(provider),
        state,
        ...(scope ? { scope } : {}),
      }).toString();
      return reply({
        state,
        verifier: attempt.browserToken,
        url: authorization.toString(),
      });
    }
    const parsed =
      typeof state === "string" ? decodeMobileOauthState(state) : null;
    if (
      action !== "finish" ||
      typeof code !== "string" ||
      !code ||
      parsed?.version !== 2 ||
      !isMobileOauthState(parsed, provider) ||
      !(await consumeWebAttempt(provider, parsed.nonce, verifier))
    ) {
      return reply(
        { error: "로그인 요청이 만료됐어요. 다시 로그인해 주세요." },
        401,
      );
    }
    const user = await exchangeProviderCode(provider, code, state);
    const { token } = await createWebSession(user.oauth_id, provider);
    return reply({ token });
  } catch {
    return reply(
      { error: "로그인을 완료하지 못했어요. 잠시 후 다시 시도해 주세요." },
      503,
    );
  }
}
