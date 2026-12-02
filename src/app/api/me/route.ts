import { getWebSession, privateResponseHeaders } from "@/lib/webAuth";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

export async function GET(request: Request) {
  const session = await getWebSession();

  if (!session) {
    return NextResponse.json({ oauthId: null, profile: null, user: null }, { status: 401, headers: privateResponseHeaders });
  }

  const { oauthId, provider } = session;
  const profileOnly = new URL(request.url).searchParams.get("view") === "profile";
  const [profileResult, userResult] = await Promise.all([
    supabase.from("user_profile").select("*").eq("oauth_id", oauthId).single(),
    profileOnly
      ? null
      : supabase.from("users").select("*").eq("oauth_id", oauthId).eq("provider", provider).single(),
  ]);

  if (profileResult.error) {
    console.error("Error fetching user_profile:", profileResult.error);
  }
  if (userResult?.error) {
    console.error("Error fetching users DB:", userResult.error);
  }

  return NextResponse.json({
    oauthId,
    profile: profileResult.data || null,
    user: userResult?.data || null,
  }, { headers: privateResponseHeaders });
}
