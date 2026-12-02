import { getWebSession } from "@/lib/webAuth";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

export async function POST(req: Request) {
  try {
    const session = await getWebSession();
    if (!session) {
      return NextResponse.json({ error: "로그인이 필요합니다." }, { status: 401 });
    }
    const { oauthId } = session;
    const { sessionData } = (await req.json().catch(() => null)) ?? {};
    if (typeof sessionData !== "string" || !sessionData) {
      return NextResponse.json(
        { error: "Missing parameters" },
        { status: 400 },
      );
    }

    let parsed;
    try {
      parsed = JSON.parse(sessionData);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
    } catch {
      return NextResponse.json({ error: "Invalid session data" }, { status: 400 });
    }

    // insert
    const { error: insertError } = await supabase.from("user_profile").upsert(
      {
        oauth_id: oauthId,
        height: parsed.height,
        weight: parsed.weight,
        running_distance: parsed.runningDistance,
        running_distance_custom: parsed.runningDistanceCustom,
        running_type: parsed.runningType,
        shoe_age: parsed.shoeAge,
        shoe_brand: parsed.shoeBrand,
        shoe_model: parsed.shoeModel,
        is_running: true,
      },
      { onConflict: "oauth_id" }, // 이미 존재하면 update
    );

    if (insertError) {
      console.error(insertError);
      return NextResponse.json({ error: "프로필을 저장하지 못했습니다." }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
