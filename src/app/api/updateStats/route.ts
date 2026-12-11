import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getWebSession, privateResponseHeaders } from "@/lib/webAuth";

import { isCatalogShoe, parseRunningMix, summarizeRunningMix } from "@/lib/shoeRegistration";
import { readShoeNickname } from "@/lib/userShoes";
import { distanceMap, initializeShoeMileage, parseProfileTimestamp, profileShoeData, updateShoeMileage } from "@/utils/calculateShoeLife";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

export async function GET() {
  try {
    const oauthId = (await getWebSession())?.oauthId;

    if (!oauthId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data, error } = await supabase
      .from("user_profile")
      .select("*")
      .eq("oauth_id", oauthId)
      .maybeSingle();

    if (error) throw error;

    return NextResponse.json({ data }, { headers: privateResponseHeaders });
  } catch (error) {
    console.error("GET error", error);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

const reply = (data: object, status = 200) => NextResponse.json(data, { status, headers: privateResponseHeaders });

export async function POST(req: Request) {
  try {
    const oauthId = (await getWebSession())?.oauthId;
    if (!oauthId) return reply({ error: "로그인이 필요합니다." }, 401);
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return reply({ error: "입력값을 확인해 주세요." }, 400);
    const { data: old, error: lookupError } = await supabase.from("user_profile")
      .select("*").eq("oauth_id", oauthId).maybeSingle();
    if (lookupError) throw lookupError;
    if (!old) return reply({ error: "먼저 러닝화 설문을 완료해 주세요." }, 404);
    if ((body.expectedUpdatedAt !== undefined && body.expectedUpdatedAt !== old.updated_at) ||
        (body.expectedShoeId !== undefined && body.expectedShoeId !== (old.active_shoe_id ?? null))) {
      return reply({ error: "다른 곳에서 신발 정보가 변경됐어요. 새로고침한 뒤 다시 시도해 주세요." }, 409);
    }

    const data: Record<string, unknown> = {};
    if (body.nickname !== undefined) {
      const nickname = readShoeNickname(body.nickname);
      if (nickname === undefined) return reply({ field: "shoe", error: "별칭은 32자 이내로 입력해 주세요." }, 422);
      if (!old.active_shoe_id) return reply({ field: "shoe", error: "별칭을 지정할 러닝화가 없어요." }, 409);
      data.shoe_nickname = nickname;
    }
    const identityProvided = body.brand !== undefined || body.model !== undefined;
    if (identityProvided && !isCatalogShoe(body.brand, body.model)) return reply({ field: "shoe", error: "목록에서 브랜드와 모델을 선택해 주세요." }, 422);
    const replacing = body.replaceShoe === true;
    if (replacing && !identityProvided) return reply({ error: "교체할 러닝화 정보를 입력해 주세요." }, 400);
    if (body.distance !== undefined) {
      const custom = Number(body.distanceCustom);
      if (body.distance === "직접입력" && Number.isFinite(custom) && custom > 0 && custom <= 3000) {
        data.running_distance_custom = custom;
      } else if (typeof body.distance === "string" && Object.hasOwn(distanceMap, body.distance)) {
        data.running_distance_custom = null;
      } else {
        return reply({ field: "distance", error: "이 신발의 월간 주행거리를 확인해 주세요." }, 400);
      }
      data.running_distance = body.distance;
    }
    if (body.runningMix !== undefined) {
      const mix = parseRunningMix(body.runningMix);
      if (!mix) return reply({ field: "mix", error: "러닝 유형 비중의 합계가 100%인지 확인해 주세요." }, 400);
      if (!Object.hasOwn(old, "running_mix")) {
        return reply({ field: "mix", error: "러닝 비중 저장을 준비 중이에요. 잠시 후 다시 시도해 주세요." }, 503);
      }
      data.running_mix = mix;
      data.running_type = summarizeRunningMix(mix);
    }
    if (typeof body.isRunning === "boolean") data.is_running = body.isRunning;
    if (typeof body.runningPlace === "string" && body.runningPlace) data.running_place = body.runningPlace;
    if (Array.isArray(body.shoePros) && body.shoePros.length) data.shoe_pros = body.shoePros;
    if (Array.isArray(body.shoeCons) && body.shoeCons.length) data.shoe_cons = body.shoeCons;

    if (identityProvided) Object.assign(data, { shoe_brand: body.brand, shoe_model: body.model });
    const now = Date.now();
    if (replacing) {
      data.shoe_age = "0개월";
      Object.assign(data, initializeShoeMileage({ accumulatedDistance: 0 }, now));
    } else if (old.shoe_model) {
      Object.assign(data, updateShoeMileage(profileShoeData(old), profileShoeData({ ...old, ...data }), now));
    }
    data.updated_at = new Date(Math.max(now, (parseProfileTimestamp(old.updated_at) || 0) + 1)).toISOString();
    const update = supabase.from("user_profile").update(data).eq("oauth_id", oauthId);
    const query = old.active_shoe_id ? update.eq("active_shoe_id", old.active_shoe_id) : update;
    const result = await (old.updated_at == null ? query.is("updated_at", null) : query.eq("updated_at", old.updated_at))
      .select("*").maybeSingle();
    if (result.error) throw result.error;
    if (!result.data) return reply({ error: "다른 곳에서 신발 정보가 변경됐어요. 새로고침한 뒤 다시 시도해 주세요." }, 409);
    return reply({ success: true, profile: result.data });
  } catch {
    return reply({ error: "러닝 정보를 저장하지 못했어요. 다시 시도해 주세요." }, 500);
  }
}
