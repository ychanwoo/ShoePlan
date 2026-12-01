import { NextResponse } from "next/server";
import { mobileSupabase } from "@/lib/mobileOauth";
import { getBearerToken, verifyMobileToken } from "@/lib/mobileToken";

interface UserProfileTrendRow {
  oauth_id: string;
  running_distance: string | null;
  shoe_age: string | null;
}

const DISTANCE_ORDER = [
  "50km 미만",
  "50~100km",
  "100~200km",
  "200~300km",
  "300km 이상",
];

function shoeAgeToMonths(value: string | null) {
  if (!value) return null;
  if (value.includes("24")) return 24;

  const matched = value.match(/\d+/);
  if (!matched) return null;

  return Number(matched[0]);
}

function buildInsight(
  currentDistance: string | null,
  currentAverage: number | null,
  overallAverage: number | null,
) {
  if (!currentDistance || currentAverage === null || overallAverage === null) {
    return "러닝 거리와 신발 사용기간이 쌓이면 비슷한 러너 그룹과 내 러닝화 사용 패턴을 비교할 수 있어요.";
  }

  if (currentAverage > overallAverage + 2) {
    return `${currentDistance} 그룹은 전체 평균보다 러닝화를 더 오래 쓰는 편이에요. 쿠션 저하를 주기적으로 체크해보세요.`;
  }

  if (currentAverage < overallAverage - 2) {
    return `${currentDistance} 그룹은 전체 평균보다 교체 주기가 빠른 편이에요. 주행 강도나 착화감을 함께 확인해보면 좋아요.`;
  }

  return `${currentDistance} 그룹은 전체 평균과 비슷한 교체 흐름을 보이고 있어요.`;
}

export async function GET(request: Request) {
  try {
    const payload = verifyMobileToken(getBearerToken(request));

    if (!payload) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data, error } = await mobileSupabase
      .from("user_profile")
      .select("oauth_id,running_distance,shoe_age")
      .not("running_distance", "is", null)
      .not("shoe_age", "is", null);

    if (error) throw error;

    const rows = (data ?? []) as UserProfileTrendRow[];
    const currentDistance =
      rows.find((row) => row.oauth_id === payload.oauthId)?.running_distance ?? null;
    const grouped = new Map<string, { count: number; totalMonths: number }>();

    for (const row of rows) {
      const months = shoeAgeToMonths(row.shoe_age);
      if (!row.running_distance || months === null) continue;

      const previous = grouped.get(row.running_distance) ?? {
        count: 0,
        totalMonths: 0,
      };

      previous.count += 1;
      previous.totalMonths += months;
      grouped.set(row.running_distance, previous);
    }

    const trend = Array.from(grouped.entries())
      .map(([label, value]) => ({
        averageShoeAgeMonths:
          Math.round((value.totalMonths / Math.max(1, value.count)) * 10) / 10,
        count: value.count,
        isCurrent: label === currentDistance,
        label,
      }))
      .sort((a, b) => {
        const aIndex = DISTANCE_ORDER.indexOf(a.label);
        const bIndex = DISTANCE_ORDER.indexOf(b.label);
        return (aIndex === -1 ? 999 : aIndex) - (bIndex === -1 ? 999 : bIndex);
      });

    const overallAverage =
      trend.length > 0
        ? trend.reduce((sum, item) => sum + item.averageShoeAgeMonths, 0) /
          trend.length
        : null;
    const currentAverage =
      trend.find((item) => item.label === currentDistance)?.averageShoeAgeMonths ??
      null;

    return NextResponse.json({
      currentDistance,
      insight: buildInsight(currentDistance, currentAverage, overallAverage),
      sampleSize: rows.length,
      trend,
    });
  } catch (error) {
    console.error("Mobile trends error:", error);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
