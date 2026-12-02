import { getWebSession, privateResponseHeaders } from "@/lib/webAuth";
import { NextResponse } from "next/server";

export async function GET() {
  const oauthId = (await getWebSession())?.oauthId;

  if (oauthId) return NextResponse.json({ isLoggedIn: true }, { status: 200, headers: privateResponseHeaders });

  return NextResponse.json({ isLoggedIn: false }, { status: 401, headers: privateResponseHeaders });
}
