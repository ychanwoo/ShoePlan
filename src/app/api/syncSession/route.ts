import { getWebSession, privateResponseHeaders } from "@/lib/webAuth";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { isCatalogShoe, parseRunningMix, summarizeRunningMix } from "@/lib/shoeRegistration";
import { isShoeId } from "@/lib/userShoes";
import { randomUUID } from "node:crypto";
import { distanceMap, initializeShoeMileage, monthMap, parseProfileTimestamp, profileShoeData, updateShoeMileage } from "@/utils/calculateShoeLife";

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
const reply = (data: object, status = 200) => NextResponse.json(data, { status, headers: privateResponseHeaders });

export async function POST(req: Request) {
  try {
    const session = await getWebSession();
    if (!session) return reply({ error: "로그인이 필요합니다." }, 401);
    const { oauthId } = session;
    const { sessionData, applyToExisting } = (await req.json().catch(() => null)) ?? {};
    let draft;
    try {
      draft = typeof sessionData === "string" ? JSON.parse(sessionData) : null;
    } catch {
      return reply({ error: "설문 내용을 다시 확인해 주세요." }, 400);
    }
    if (!draft || typeof draft !== "object" || Array.isArray(draft)) {
      return reply({ error: "설문 내용을 다시 확인해 주세요." }, 400);
    }
    if (draft.completed !== true) return reply({ status: "incomplete", error: "설문을 끝까지 완료해 주세요." }, 400);
    const lookup = await supabase.from("user_profile").select("*").eq("oauth_id", oauthId).maybeSingle();
    if (lookup.error) throw lookup.error;
    const existing = Boolean(lookup.data?.shoe_model);
    const conflict = () => reply({ status: "conflict", error: "저장된 신발 정보가 바뀌었어요. 새로고침한 뒤 다시 확인해 주세요." }, 409);
    if (applyToExisting !== undefined) {
      if (!existing || applyToExisting?.updatedAt !== lookup.data.updated_at ||
          (applyToExisting.shoeId !== undefined && applyToExisting.shoeId !== (lookup.data.active_shoe_id ?? null))) return conflict();
    } else if (existing) {
      return reply({ success: true, profile: lookup.data });
    }
    if (!isCatalogShoe(draft.shoeBrand, draft.shoeModel)) return reply({ status: "invalid", error: "목록에서 브랜드와 모델을 다시 선택해 주세요." }, 422);
    const mix = parseRunningMix(draft.runningMix);
    const custom = draft.runningDistance === "직접입력" ? Number(draft.runningDistanceCustom) : null;
    if (typeof draft.runningDistance !== "string" || typeof draft.shoeAge !== "string" ||
        !mix ||
        (!Object.hasOwn(distanceMap, draft.runningDistance ?? "") && (custom === null || !Number.isFinite(custom) || custom <= 0 || custom > 3000)) ||
        !Object.hasOwn(monthMap, draft.shoeAge ?? "")) {
      return reply({ error: "러닝 거리, 유형 비중과 사용 기간을 다시 확인해 주세요." }, 400);
    }
    const bounded = (value: unknown, min: number, max: number) =>
      typeof value === "number" && Number.isFinite(value) && value >= min && value <= max ? value : null;
    const height = bounded(draft.height, 130, 230);
    const weight = bounded(draft.weight, 40, 140);
    if (height === null || weight === null) return reply({ error: "키와 체중을 다시 확인해 주세요." }, 400);
    const sameShoe = existing && draft.shoeBrand === lookup.data.shoe_brand && draft.shoeModel === lookup.data.shoe_model;
    const now = Date.now();
    const mileageInput = { runningDistance: draft.runningDistance, runningDistanceCustom: custom, shoeAge: draft.shoeAge };
    const data = {
      height,
      weight,
      running_distance: draft.runningDistance,
      running_distance_custom: custom,
      running_type: summarizeRunningMix(mix),
      running_mix: mix,
      shoe_age: draft.shoeAge,
      shoe_brand: draft.shoeBrand,
      shoe_model: draft.shoeModel,
      ...(sameShoe
        ? updateShoeMileage(profileShoeData(lookup.data), { ...mileageInput, isRunning: lookup.data.is_running }, now)
        : initializeShoeMileage(mileageInput, now)),
      is_running: sameShoe ? lookup.data.is_running : true,
      updated_at: new Date(Math.max(now, (parseProfileTimestamp(lookup.data?.updated_at) || 0) + 1)).toISOString(),
    };
    if (applyToExisting !== undefined && !sameShoe) {
      if (!lookup.data.active_shoe_id) {
        return reply({ error: "추가 러닝화 등록을 준비 중이에요. 기존 러닝화는 보관됩니다." }, 503);
      }
      const added = await supabase.rpc("add_user_shoe", {
        p_owner: oauthId,
        p_shoe_id: isShoeId(draft.surveyId) ? draft.surveyId : randomUUID(),
        p_shoe: data,
        p_expected_active_shoe: lookup.data.active_shoe_id,
        p_expected_updated_at: lookup.data.updated_at,
        p_height: height,
        p_weight: weight,
      });
      if (added.error) throw added.error;
      if (!added.data) return conflict();
      const profile = await supabase.from("user_profile").select("*").eq("oauth_id", oauthId).single();
      if (profile.error) throw profile.error;
      return reply({ success: true, profile: profile.data });
    }
    const update = supabase.from("user_profile").update(data).eq("oauth_id", oauthId);
    const saved = applyToExisting !== undefined
      ? await (lookup.data.updated_at === null ? update.is("updated_at", null) : update.eq("updated_at", lookup.data.updated_at))
        .eq("shoe_model", lookup.data.shoe_model).select("*").maybeSingle()
      : lookup.data
      ? await (lookup.data.shoe_model === null ? update.is("shoe_model", null) : update.eq("shoe_model", ""))
        .select("*").maybeSingle()
      : await supabase.from("user_profile").upsert({ oauth_id: oauthId, ...data }, { onConflict: "oauth_id", ignoreDuplicates: true })
        .select("*").maybeSingle();
    if (saved.error) throw saved.error;
    if (saved.data) return reply({ success: true, profile: saved.data });
    if (applyToExisting !== undefined) return conflict();
    const latest = await supabase.from("user_profile").select("*").eq("oauth_id", oauthId).maybeSingle();
    if (latest.error) throw latest.error;
    if (latest.data?.shoe_model) return reply({ success: true, profile: latest.data });
    return conflict();
  } catch {
    return reply({ error: "신발 정보를 저장하지 못했어요. 다시 시도해 주세요." }, 500);
  }
}
