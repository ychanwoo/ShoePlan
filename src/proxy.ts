import { NextResponse, type NextRequest } from "next/server";
import { privateResponseHeaders, readWebSession, webSessionCookie } from "@/lib/webAuth";

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get(webSessionCookie)?.value;
  let session: Awaited<ReturnType<typeof readWebSession>>;
  try {
    session = await readWebSession(token);
  } catch {
    // A database outage must not grant access or cause a redirect loop.
    if (pathname === "/login") return NextResponse.next({ headers: privateResponseHeaders });
    return new NextResponse("로그인 상태를 확인할 수 없습니다. 잠시 후 다시 시도해주세요.", {
      status: 503, headers: { ...privateResponseHeaders, "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  const destination = pathname === "/login" ? (session ? "/home" : null) : (session ? null : "/login");
  return destination
    ? NextResponse.redirect(new URL(destination, request.url), { headers: privateResponseHeaders })
    : NextResponse.next({ headers: privateResponseHeaders });
}

export const config = {
  matcher: ["/login", "/home/:path*", "/stats/:path*", "/shoe/:path*", "/profile/:path*"],
};
