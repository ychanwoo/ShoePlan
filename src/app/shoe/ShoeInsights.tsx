"use client";

import { BarChart3, ShieldCheck, TrendingUpDown } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { A11y, Keyboard, Pagination } from "swiper/modules";
import { Swiper, SwiperSlide } from "swiper/react";
import "swiper/css";
import "swiper/css/pagination";

interface ShoeInsightsResponse {
  averageAccumulatedDistance: number;
  averageUsagePercent: number;
  distanceMode: string;
  riskCounts: {
    caution: number;
    replace: number;
    safe: number;
  };
  runningTypeCounts: Record<string, number>;
  totalUsers: number;
  warningUsers: number;
}

const emptyInsights: ShoeInsightsResponse = {
  averageAccumulatedDistance: 0,
  averageUsagePercent: 0,
  distanceMode: "데이터 없음",
  riskCounts: {
    caution: 0,
    replace: 0,
    safe: 0,
  },
  runningTypeCounts: {},
  totalUsers: 0,
  warningUsers: 0,
};

const riskRows = [
  { color: "bg-[#34D399]", key: "safe", label: "안전" },
  { color: "bg-[#FBBF24]", key: "caution", label: "주의" },
  { color: "bg-[#F87171]", key: "replace", label: "교체 권장" },
] as const;

export default function ShoeInsights() {
  const [insights, setInsights] = useState<ShoeInsightsResponse>(emptyInsights);
  const [isInsightLoading, setIsInsightLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    let pending = false;

    async function loadInsights() {
      if (pending || controller.signal.aborted) return;
      pending = true;
      try {
        const response = await fetch("/api/shoe-insights", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Failed to load shoe insights");
        const data = (await response.json()) as ShoeInsightsResponse;
        if (!controller.signal.aborted) setInsights(data);
      } catch (error) {
        if (!controller.signal.aborted) console.error("Shoe insights load error:", error);
      } finally {
        pending = false;
        if (!controller.signal.aborted) setIsInsightLoading(false);
      }
    }

    function refreshWhileVisible() {
      if (document.visibilityState === "visible") void loadInsights();
    }

    void loadInsights();
    const intervalId = window.setInterval(refreshWhileVisible, 30000);
    document.addEventListener("visibilitychange", refreshWhileVisible);
    return () => {
      controller.abort();
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", refreshWhileVisible);
    };
  }, []);

  const runningTypeRows = useMemo(() => {
    const entries = Object.entries(insights.runningTypeCounts).sort(
      (a, b) => b[1] - a[1],
    );
    const max = Math.max(...entries.map(([, count]) => count), 1);

    return entries.map(([label, count]) => ({
      count,
      label,
      width: `${Math.max(12, (count / max) * 100)}%`,
    }));
  }, [insights.runningTypeCounts]);

  const warningPercent = insights.totalUsers
    ? Math.round((insights.warningUsers / insights.totalUsers) * 100)
    : 0;

  return (
    <div className="mt-4">
      <Swiper
        className="shoe-insight-swiper"
        loop
        modules={[Pagination, A11y, Keyboard]}
        keyboard={{ enabled: true }}
        pagination={{ clickable: true }}
        slidesPerView={1}
        spaceBetween={16}
      >
        <SwiperSlide>
          <InsightSlide>
            <div className="flex items-center gap-2">
              <ShieldCheck className="text-[#CBD5E1]" size={20} />
              <h3 className="text-base font-medium text-[#CBD5E1]">
                러닝화 사용 요약
              </h3>
            </div>

            {isInsightLoading ? (
              <p className="mt-5 text-sm text-[#94A3B8]">
                인사이트를 불러오는 중입니다...
              </p>
            ) : (
              <div className="mt-5 grid grid-cols-3 gap-3">
                <MetricBox label="주의·교체 비율" value={`${warningPercent}%`} />
                <MetricBox
                  label="최다 구간"
                  fullLabel="가장 많이 선택한 월간 거리 구간"
                  value={insights.distanceMode}
                />
                <MetricBox
                  label="평균 사용률"
                  value={`${insights.averageUsagePercent}%`}
                />
              </div>
            )}
          </InsightSlide>
        </SwiperSlide>

        <SwiperSlide>
          <InsightSlide>
            <div className="flex items-center gap-2">
              <TrendingUpDown className="text-[#CBD5E1]" size={20} />
              <h3 className="text-base font-medium text-[#CBD5E1]">
                신발 수명 구간별 비율
              </h3>
            </div>
            <div className="mt-4 flex flex-col gap-2.5">
              {riskRows.map((row) => (
                <InsightBar
                  key={row.key}
                  color={row.color}
                  count={insights.riskCounts[row.key]}
                  label={row.label}
                  max={Math.max(
                    insights.riskCounts.safe,
                    insights.riskCounts.caution,
                    insights.riskCounts.replace,
                    1,
                  )}
                  total={insights.totalUsers}
                />
              ))}
            </div>
          </InsightSlide>
        </SwiperSlide>

        <SwiperSlide>
          <InsightSlide>
            <div className="flex items-center gap-2">
              <BarChart3 className="text-[#CBD5E1]" size={20} />
              <h3 className="text-base font-medium text-[#CBD5E1]">
                러닝 유형별 러너 비율
              </h3>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              {runningTypeRows.length ? (
                runningTypeRows.map((row) => (
                  <div
                    className="rounded-xl bg-[#1B242C] px-2.5 py-2"
                    key={row.label}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[11px] text-[#CBD5E1]">
                        {row.label}
                      </span>
                      <span className="shrink-0 text-[11px] text-[#94A3B8]">
                        {insights.totalUsers
                          ? Math.round(
                              (row.count / insights.totalUsers) * 100,
                            )
                          : 0}
                        %
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#2B3740]">
                      <div
                        className="h-full rounded-full bg-[#60A5FA]"
                        style={{ width: row.width }}
                      />
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-sm text-[#94A3B8]">
                  아직 러닝 타입 데이터가 없습니다.
                </p>
              )}
            </div>
          </InsightSlide>
        </SwiperSlide>
      </Swiper>
    </div>
  );
}

function MetricBox({ label, value, fullLabel }: { label: string; value: string; fullLabel?: string }) {
  return (
    <div className="rounded-2xl bg-[#1B242C] p-3">
      <p title={fullLabel} className="text-[11px] text-[#94A3B8]">
        {fullLabel ? <><span aria-hidden="true" className="whitespace-nowrap">{label}</span><span className="sr-only">{fullLabel}</span></> : label}
      </p>
      <p className="mt-2 text-sm font-semibold text-[#CBD5E1]">{value}</p>
    </div>
  );
}

function InsightSlide({ children }: { children: ReactNode }) {
  return (
    <section className="shoeplan-card mx-auto h-43 w-[calc(100%_-_2rem)] max-w-92.5 overflow-hidden rounded-2xl bg-[#242E35] p-4 text-[#CBD5E1]">
      {children}
    </section>
  );
}

function InsightBar({
  color,
  count,
  label,
  max,
  total,
}: {
  color: string;
  count: number;
  label: string;
  max: number;
  total: number;
}) {
  const width = `${Math.max(8, (count / max) * 100)}%`;
  const percent = total ? Math.round((count / total) * 100) : 0;

  return (
    <div>
      <div className="mb-0.5 flex justify-between text-[11px]">
        <span className="text-[#CBD5E1]">{label}</span>
        <span className="text-[#94A3B8]">{percent}%</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-[#1B242C]">
        <div className={`h-full rounded-full ${color}`} style={{ width }} />
      </div>
    </div>
  );
}
