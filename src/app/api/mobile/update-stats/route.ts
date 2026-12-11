import { NextResponse } from "next/server";
import { mobileSupabase } from "@/lib/mobileOauth";
import { getBearerToken, verifyMobileToken } from "@/lib/mobileToken";

import { initializeShoeMileage, parseProfileTimestamp, profileShoeData, updateShoeMileage, type ShoeProfile } from "@/utils/calculateShoeLife";

function setIfPresent(
  updatePayload: Record<string, unknown>,
  key: string,
  value: unknown,
) {
  if (value !== undefined && value !== "") {
    updatePayload[key] = value;
  }
}

async function getProfile(oauthId: string) {
  const { data, error } = await mobileSupabase
    .from("user_profile")
    .select("*")
    .eq("oauth_id", oauthId)
    .maybeSingle();

  if (error) throw error;
  return data as ShoeProfile | null;
}

export async function GET(request: Request) {
  try {
    const payload = verifyMobileToken(getBearerToken(request));

    if (!payload) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    return NextResponse.json({ data: await getProfile(payload.oauthId) });
  } catch (error) {
    console.error("Mobile stats get error:", error);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const payload = verifyMobileToken(getBearerToken(request));

    if (!payload) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const oldData = await getProfile(payload.oauthId);
    const identityChanged = (typeof body.brand === "string" && body.brand !== "" && body.brand !== oldData?.shoe_brand)
      || (typeof body.model === "string" && body.model !== "" && body.model !== oldData?.shoe_model);
    const now = Date.now();
    const updatePayload: Record<string, unknown> = {
      oauth_id: payload.oauthId,
      updated_at: new Date(Math.max(now, (parseProfileTimestamp(oldData?.updated_at) || 0) + 1)).toISOString(),
    };

    if (typeof body.type === "string" && body.type !== "" && body.type !== oldData?.running_type &&
        oldData && Object.hasOwn(oldData, "running_mix")) updatePayload.running_mix = null;

    setIfPresent(updatePayload, "running_distance", body.distance);
    setIfPresent(updatePayload, "running_type", body.type);
    setIfPresent(updatePayload, "shoe_brand", body.brand);
    setIfPresent(updatePayload, "shoe_model", body.model);
    setIfPresent(updatePayload, "shoe_age", body.shoeAge);
    setIfPresent(updatePayload, "running_place", body.runningPlace);

    if (body.isRunning !== undefined) {
      updatePayload.is_running = body.isRunning;
    }
    if (Array.isArray(body.shoePros) && body.shoePros.length > 0) {
      updatePayload.shoe_pros = body.shoePros;
    }
    if (Array.isArray(body.shoeCons) && body.shoeCons.length > 0) {
      updatePayload.shoe_cons = body.shoeCons;
    }

    if (identityChanged || !oldData) {
      Object.assign(updatePayload, initializeShoeMileage({ accumulatedDistance: 0 }, now));
    } else if (oldData.shoe_model) {
      Object.assign(updatePayload, updateShoeMileage(profileShoeData(oldData), profileShoeData({ ...oldData, ...updatePayload }), now));
    }

    const table = mobileSupabase.from("user_profile");
    const update = table.update(updatePayload).eq("oauth_id", payload.oauthId);
    const { data, error } = oldData
      ? await (oldData.updated_at == null ? update.is("updated_at", null) : update.eq("updated_at", oldData.updated_at)).select("*").maybeSingle()
      : await table.upsert(updatePayload, { onConflict: "oauth_id", ignoreDuplicates: true }).select("*").maybeSingle();

    if (error) throw error;
    if (!data) return NextResponse.json({ error: "Profile changed. Reload and try again." }, { status: 409 });

    return NextResponse.json({ success: true, profile: data });
  } catch (error) {
    console.error("Mobile stats update error:", error);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
