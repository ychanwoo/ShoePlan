import { NextResponse } from "next/server";
import { getWebSession, privateResponseHeaders } from "@/lib/webAuth";
import { readOutsoleResult } from "@/lib/outsoleStorage";

export async function GET() {
  try {
    const session = await getWebSession();
    if (!session) {
      return NextResponse.json({ error: "로그인이 필요합니다." }, { status: 401, headers: privateResponseHeaders });
    }
    const result = await readOutsoleResult(session.oauthId);
    return NextResponse.json({ result }, { headers: privateResponseHeaders });
  } catch {
    return NextResponse.json({ error: "분석 결과를 불러오지 못했습니다." }, {
      status: 500, headers: privateResponseHeaders,
    });
  }
}
