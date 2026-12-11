import { NextResponse } from "next/server";
import { mobileSupabase } from "@/lib/mobileOauth";
import { getBearerToken, verifyMobileToken } from "@/lib/mobileToken";
import { parseProfileTimestamp, profileShoeData, updateShoeMileage } from "@/utils/calculateShoeLife";

const ALLOWED_FIELDS = [
  "runner_nickname",
  "motto",
  "height",
  "weight",
  "running_distance",
  "running_distance_custom",
  "running_type",
  "running_place",
  "shoe_pros",
  "shoe_cons",
  "shoe_age",
] as const;

export async function POST(request: Request) {
  try {
    const payload = verifyMobileToken(getBearerToken(request));

    if (!payload) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { data: old, error: lookupError } = await mobileSupabase.from("user_profile")
      .select("*").eq("oauth_id", payload.oauthId).maybeSingle();
    if (lookupError) throw lookupError;
    const now = Date.now();
    const updatePayload: Record<string, unknown> = {
      oauth_id: payload.oauthId,
      updated_at: new Date(Math.max(now, (parseProfileTimestamp(old?.updated_at) || 0) + 1)).toISOString(),
    };

    for (const key of ALLOWED_FIELDS) {
      if (body[key] !== undefined) {
        updatePayload[key] = body[key];
      }
    }

    if (old && typeof body.running_type === "string" && body.running_type !== old.running_type && Object.hasOwn(old, "running_mix")) {
      updatePayload.running_mix = null;
    }
    if (old?.shoe_model) {
      Object.assign(updatePayload, updateShoeMileage(profileShoeData(old), profileShoeData({ ...old, ...updatePayload }), now));
    }

    const table = mobileSupabase.from("user_profile");
    const update = table.update(updatePayload).eq("oauth_id", payload.oauthId);
    const { data, error } = old
      ? await (old.updated_at == null ? update.is("updated_at", null) : update.eq("updated_at", old.updated_at)).select("*").maybeSingle()
      : await table.upsert(updatePayload, { onConflict: "oauth_id", ignoreDuplicates: true }).select("*").maybeSingle();

    if (error) throw error;
    if (!data) return NextResponse.json({ error: "Profile changed. Reload and try again." }, { status: 409 });

    return NextResponse.json({ success: true, profile: data });
  } catch (error) {
    console.error("Mobile profile save error:", error);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
