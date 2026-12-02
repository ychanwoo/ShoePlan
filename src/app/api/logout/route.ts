import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { privateResponseHeaders, revokeWebSession, webAttemptCookie, webCookieOptions, webSessionCookie } from "@/lib/webAuth";

export async function POST() {
  try {
    const cookieStore = await cookies();
    await revokeWebSession(cookieStore.get(webSessionCookie)?.value);
    const response = NextResponse.json({ success: true }, { headers: privateResponseHeaders });

    for (const name of [
      webSessionCookie,
      webAttemptCookie("google"), webAttemptCookie("kakao"), webAttemptCookie("naver"),
      "oauthId", "userId", "provider", "nickname", "email", "profile_image",
    ]) {
      response.cookies.set(name, "", { ...webCookieOptions, maxAge: 0 });
    }

    return response;
  } catch {
    return NextResponse.json({ error: "로그아웃에 실패했습니다." }, {
      status: 503, headers: privateResponseHeaders,
    });
  }
}
