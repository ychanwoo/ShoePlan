import HeaderBar from "@/components/common/HeaderBar";
import TabBar from "@/components/common/TabBar";
import { Activity, TrendingUpDown } from "lucide-react";
import Link from "next/link";
import ShoeInsights from "./ShoeInsights";

export default function ShoePage() {
  return (
    <>
      <HeaderBar title="Shoe" />

      <div className="h-[calc(100vh-11vh)] overflow-y-auto pt-3 pb-28">
        <div className="mt-5 ml-5 flex gap-x-1 text-xl text-[#CBD5E1]">
          <Activity className="text-[#CBD5E1]" />
          <h2>ShoePlan Insight</h2>
        </div>

        <ShoeInsights />

        <div className="shoeplan-card mx-auto mt-5 h-40 w-[calc(100%_-_2rem)] max-w-92.5 rounded-2xl bg-[#242E35] text-[#CBD5E1]">
          <div className="ml-4 flex gap-x-2 pt-5">
            <TrendingUpDown />
            <h2 className="text-xl">Trend Insight</h2>
          </div>
          <div className="mt-3 flex flex-col gap-2 px-4 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-white/70">20대 러너</span>
              <span className="font-semibold text-green-400">
                데일리화 · 레이싱화
              </span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-white/70">30대 러너</span>
              <span className="font-semibold text-yellow-300">
                쿠셔닝 · 데일리화
              </span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-white/70">40대 이상</span>
              <span className="font-semibold text-blue-300">
                균형형 · 안정성
              </span>
            </div>
          </div>
        </div>

        <div className="mt-8 px-4">
          <p className="mb-4 text-center text-[15px] font-semibold tracking-tight text-white/90">
            내 러닝화 상태를 확인해보세요
          </p>

          <div className="grid grid-cols-2 gap-3">
            <Link
              className="group block relative overflow-hidden rounded-2xl bg-linear-to-br from-[#1E7F4F] to-[#16643D] p-4 text-left text-white shadow-[0_10px_30px_rgba(0,0,0,0.18)] transition active:scale-[0.98] hover:from-[#1a7247] hover:to-[#135836]"
              href="/shoe/outsole" prefetch={false}
            >

              <div className="relative flex h-32 flex-col justify-between">
                <div>
                  <span className="inline-flex rounded-full bg-white/12 px-2.5 py-1 text-[10px] font-semibold tracking-[0.14em] text-white/80 uppercase">
                    Analysis
                  </span>
                  <p className="mt-3 text-[16px] leading-tight font-bold tracking-[-0.02em]">
                    아웃솔 분석
                  </p>
                  <p className="mt-1 text-[12px] leading-relaxed text-white/75">
                    마모 패턴 확인
                  </p>
                </div>

                <div className="flex items-end justify-between">
                  <span className="text-[11px] text-white/85">
                    Outsole Check
                  </span>
                  <span className="text-sm font-medium text-white/90 transition group-hover:translate-x-1">
                    →
                  </span>
                </div>
              </div>
            </Link>

            <Link
              className="group block relative overflow-hidden rounded-2xl border border-white/8 bg-[#27323A] p-4 text-left text-white shadow-[0_10px_30px_rgba(0,0,0,0.14)] transition active:scale-[0.98] hover:border-white/15 hover:bg-[#2d3942]"
              href="/shoe/recommend" prefetch={false}
            >

              <div className="relative flex h-32 flex-col justify-between">
                <div>
                  <span className="inline-flex rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-semibold tracking-[0.14em] text-white/70 uppercase">
                    Recommend
                  </span>
                  <p className="mt-3 text-[16px] leading-tight font-bold tracking-[-0.02em]">
                    러닝화 추천
                  </p>
                  <p className="mt-1 text-[12px] leading-relaxed text-white/75">
                    트렌드 기반 추천
                  </p>
                </div>

                <div className="flex items-end justify-between">
                  <span className="text-[11px] text-white/85">Trend Pick</span>
                  <span className="text-sm font-medium text-white/90 transition group-hover:translate-x-1">
                    →
                  </span>
                </div>
              </div>
            </Link>
          </div>
        </div>
      </div>

      <TabBar />
    </>
  );
}
