import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

import { calculateShoeLife, distanceMap, profileShoeData, type ShoeProfile } from "@/utils/calculateShoeLife";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

const profileColumns = "weight,running_distance,running_distance_custom,running_type,shoe_age,shoe_model,accumulated_distance,updated_at,created_at,is_running";

const runningTypeLabels = [
  "LSD",
  "Tempo Run",
  "Interval",
  "Mixed running",
] as const;

function normalizeRunningType(type: string | null) {
  if (!type) return "미입력";
  const normalized = type.trim().toLowerCase();

  if (normalized.includes("lsd")) return "LSD";
  if (normalized.includes("tempo")) return "Tempo Run";
  if (normalized.includes("interval") || normalized.includes("race")) {
    return "Interval";
  }
  if (normalized.includes("mixed")) return "Mixed running";

  return type.trim();
}

function getRiskLevel(ratio: number) {
  if (ratio >= 0.8) return "replace";
  if (ratio >= 0.5) return "caution";
  return "safe";
}

function getMode(values: string[]) {
  const counts = values.reduce<Record<string, number>>((acc, value) => {
    acc[value] = (acc[value] ?? 0) + 1;
    return acc;
  }, {});

  return (
    Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "데이터 없음"
  );
}

function getDistanceMidpoint(distanceRange: string) {
  return distanceMap[distanceRange] ?? 0;
}

export async function GET() {
  try {
    const optionalColumns = ["running_mix", "mileage_checkpoint", "shoe_mileage_reference_at"];
    let result = await supabase.from("user_profile").select([profileColumns, ...optionalColumns].join(","));
    while (result.error?.code === "42703") {
      const message = result.error.message;
      const missing = optionalColumns.findIndex((column) => message.includes(column));
      if (missing < 0) break;
      optionalColumns.splice(missing, 1);
      result = await supabase.from("user_profile").select([profileColumns, ...optionalColumns].join(","));
    }
    const { data, error } = result;

    if (error) throw error;

    const profiles = (data ?? []) as ShoeProfile[];
    const totalUsers = profiles.length;
    const estimates = profiles.map((profile) => calculateShoeLife(profileShoeData(profile)));
    const usedDistances = estimates.map((estimate) => estimate?.usedDistance ?? 0);
    const usagePercents = estimates.map((estimate) => estimate ? estimate.usedDistance / estimate.recommendedLife * 100 : 0);
    const averageAccumulatedDistance = totalUsers
      ? Math.round(
          usedDistances.reduce((sum, distance) => sum + distance, 0) /
            totalUsers,
        )
      : 0;
    const averageUsagePercent = totalUsers
      ? Math.round(
          usagePercents.reduce((sum, percent) => sum + percent, 0) /
            totalUsers,
        )
      : 0;
    const riskCounts = usagePercents.reduce(
      (acc, percent) => {
        acc[getRiskLevel(percent / 100)] += 1;
        return acc;
      },
      { caution: 0, replace: 0, safe: 0 },
    );
    const runningTypeCounts = profiles.reduce<Record<string, number>>(
      (acc, profile) => {
        const type = normalizeRunningType(profile.running_type ?? null);
        acc[type] = (acc[type] ?? 0) + 1;
        return acc;
      },
      Object.fromEntries(runningTypeLabels.map((label) => [label, 0])),
    );
    const distanceMode = getMode(
      profiles
        .map((profile) => profile.running_distance)
        .filter((distance): distance is string => Boolean(distance)),
    );

    return NextResponse.json({
      averageAccumulatedDistance,
      averageUsagePercent,
      distanceMode,
      monthlyMileageMode: getDistanceMidpoint(distanceMode),
      riskCounts,
      runningTypeCounts,
      totalUsers,
      warningUsers: riskCounts.caution + riskCounts.replace,
    });
  } catch (error) {
    console.error("Shoe insights error:", error);
    return NextResponse.json(
      { error: "Failed to load shoe insights" },
      { status: 500 },
    );
  }
}
