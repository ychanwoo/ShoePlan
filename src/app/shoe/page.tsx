import HeaderBar from "@/components/common/HeaderBar";
import TabBar from "@/components/common/TabBar";
import { Activity, ArrowRight, Footprints, ListChecks, ScanLine } from "lucide-react";
import Link from "next/link";
import ShoeInsights from "./ShoeInsights";

const shoeTools = [
  { href: "/shoe/outsole", title: "아웃솔 분석", description: "밑창 마모 패턴 확인", icon: ScanLine },
  { href: "/shoe/recommend", title: "러닝화 추천", description: "러닝 습관과 선호도", icon: Footprints },
];

export default function ShoePage() {
  return (
    <>
      <HeaderBar title="Shoe" />

      <div className="h-[calc(100vh-11vh)] overflow-y-auto pt-3 pb-28">
        <div className="mx-5 mt-5 flex items-center gap-2 text-xl text-[#CBD5E1]">
          <Activity className="size-5 shrink-0 text-[#78c99e]" aria-hidden="true" />
          <h2 className="font-semibold text-white">러너들의 신발 사용 리포트</h2>
        </div>

        <ShoeInsights />

        <section aria-labelledby="shoe-selection-guide" className="shoeplan-card mx-auto mt-5 w-[calc(100%_-_2rem)] max-w-92.5 rounded-2xl bg-[#242E35] p-4 text-[#CBD5E1]">
          <div className="flex items-center gap-2">
            <ListChecks className="size-5 shrink-0" aria-hidden="true" />
            <h2 id="shoe-selection-guide" className="text-lg font-semibold text-white">러닝화 선택 가이드</h2>
          </div>
          <dl className="mt-2 divide-y divide-white/10 text-sm">
            <div className="space-y-1 py-2.5">
              <dt className="font-medium text-white">이지런 · 장거리</dt>
              <dd className="leading-relaxed text-[#aebbc8]">편안한 쿠션의 데일리화</dd>
            </div>
            <div className="space-y-1 py-2.5">
              <dt className="font-medium text-white">템포런 · 인터벌</dt>
              <dd className="leading-relaxed text-[#aebbc8]">가볍고 반응이 빠른 훈련화</dd>
            </div>
            <div className="space-y-1 py-2.5">
              <dt className="font-medium text-white">신어 볼 때</dt>
              <dd className="leading-relaxed text-[#aebbc8]">발가락은 여유 있게, 뒤꿈치는 잘 잡히게</dd>
            </div>
          </dl>
          <div className="flex flex-wrap gap-x-4 border-t border-white/10 text-xs">
            <a href="https://www.orthoinfo.org/bodypart/foot-ankle/athletic-shoes/"
              className="inline-flex min-h-11 items-center text-[#9ee0b9] underline underline-offset-4">착화 기준 (AAOS)</a>
            <a href="https://www.asics.com/nz/en-nz/media/wysiwyg/pdf/AS-0539_Medical_TechBrochure_AW25_NZ_1.pdf#page=4"
              className="inline-flex min-h-11 items-center text-[#9ee0b9] underline underline-offset-4">훈련 유형 가이드 (ASICS)</a>
          </div>
        </section>

        <section aria-labelledby="shoe-tools-heading" className="mx-auto mt-8 w-[calc(100%_-_2rem)] max-w-92.5">
          <h2 id="shoe-tools-heading" className="mb-3 text-lg font-semibold tracking-tight text-white">러닝화 점검과 추천</h2>
          <div className="grid grid-cols-2 gap-2.5">
            {shoeTools.map(({ href, title, description, icon: Icon }) => (
              <Link key={href} href={href} prefetch={false}
                className="group flex min-w-0 flex-col rounded-2xl border border-white/10 bg-[#242E35] px-3.5 py-3.5 transition-colors hover:border-[#78c99e]/40 hover:bg-[#28353C]">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <Icon className="size-5 shrink-0 text-[#8ad3ac]" aria-hidden="true" />
                  <ArrowRight className="size-4 shrink-0 text-[#aebbc8] group-hover:text-white" aria-hidden="true" />
                </div>
                <h3 className="break-keep text-sm font-semibold text-white">{title}</h3>
                <p className="mt-1 break-keep text-xs leading-relaxed text-[#aebbc8]">{description}</p>
              </Link>
            ))}
          </div>
        </section>
      </div>

      <TabBar />
    </>
  );
}
