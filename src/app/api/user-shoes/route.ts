import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { getWebSession, privateResponseHeaders } from "@/lib/webAuth";
import { isCatalogShoe, parseRunningMix, summarizeRunningMix } from "@/lib/shoeRegistration";
import { isShoeId, readShoeNickname } from "@/lib/userShoes";
import { distanceMap, initializeShoeMileage, monthMap } from "@/utils/calculateShoeLife";

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: privateResponseHeaders });

export async function GET() {
  try {
    const session = await getWebSession();
    if (!session) return reply({ error: "로그인이 필요합니다." }, 401);
    const [profile, shoes] = await Promise.all([
      supabase.from("user_profile").select("active_shoe_id").eq("oauth_id", session.oauthId).maybeSingle(),
      supabase.from("user_shoes").select("id,shoe_brand,shoe_model,nickname,is_running").eq("oauth_id", session.oauthId)
        .order("created_at").order("id"),
    ]);
    if (profile.error || shoes.error) throw profile.error || shoes.error;
    return reply({ shoes: shoes.data, activeShoeId: profile.data?.active_shoe_id ?? null });
  } catch {
    return reply({ error: "등록한 러닝화를 불러오지 못했어요." }, 500);
  }
}

export async function POST(request: Request) {
  try {
    const session = await getWebSession();
    if (!session) return reply({ error: "로그인이 필요합니다." }, 401);
    const body = await request.json().catch(() => null);
    if (!body || !isShoeId(body.shoeId)) return reply({ error: "신발 정보를 다시 확인해 주세요." }, 400);

    if (body.action === "select") {
      const result = await supabase.rpc("select_user_shoe", { p_owner: session.oauthId, p_shoe_id: body.shoeId });
      if (result.error) throw result.error;
      if (!result.data) return reply({ error: "등록한 러닝화를 찾지 못했어요." }, 404);
      const profile = await supabase.from("user_profile").select("*").eq("oauth_id", session.oauthId).single();
      if (profile.error) throw profile.error;
      return reply({ profile: profile.data });
    }

    if (body.action !== "add") return reply({ error: "요청을 다시 확인해 주세요." }, 400);
    const nickname = readShoeNickname(body.nickname ?? "");
    if (!isCatalogShoe(body.brand, body.model) || nickname === undefined ||
        typeof body.shoeAge !== "string" || !Object.hasOwn(monthMap, body.shoeAge)) {
      return reply({ field: "shoe", error: "브랜드, 모델, 사용 기간과 별칭을 확인해 주세요." }, 422);
    }
    const mix = parseRunningMix(body.runningMix);
    const custom = body.distance === "직접입력" ? Number(body.distanceCustom) : null;
    if (!mix) return reply({ field: "mix", error: "이 신발의 러닝 비중 합계를 100%로 맞춰 주세요." }, 422);
    if (typeof body.distance !== "string" || (!Object.hasOwn(distanceMap, body.distance) &&
        (custom === null || !Number.isFinite(custom) || custom <= 0 || custom > 3000))) {
      return reply({ field: "distance", error: "이 신발의 월간 주행거리를 확인해 주세요." }, 422);
    }

    const mileage = initializeShoeMileage({ runningDistance: body.distance, runningDistanceCustom: custom, shoeAge: body.shoeAge }, Date.now());
    const result = await supabase.rpc("add_user_shoe", {
      p_owner: session.oauthId,
      p_shoe_id: body.shoeId,
      p_shoe: { shoe_brand: body.brand, shoe_model: body.model, nickname, shoe_age: body.shoeAge,
        running_distance: body.distance, running_distance_custom: custom, running_mix: mix, running_type: summarizeRunningMix(mix), ...mileage },
    });
    if (result.error) throw result.error;
    if (!result.data) return reply({ error: "신발 정보를 다시 확인해 주세요." }, 409);
    return reply({ shoeId: result.data }, 201);
  } catch {
    return reply({ error: "신발 정보를 저장하지 못했어요. 다시 시도해 주세요." }, 500);
  }
}
