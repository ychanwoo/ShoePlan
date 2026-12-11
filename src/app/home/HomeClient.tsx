"use client";

import { ChevronDown, InfoIcon, Plus } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { InfoPopover } from "@/components/homeTab/InfoPopover";
import HeaderBar from "@/components/common/HeaderBar";
import Loading from "@/components/common/Loading";
import { SelectModal } from "@/components/common/SelectModal";
import TabBar from "@/components/common/TabBar";
import ShoeLifeProgress from "@/components/homeTab/ShoeLifeProgress";
import { clearSurveyData, getSurveyData } from "@/lib/surveyStorage";
import { isCatalogShoe } from "@/lib/shoeRegistration";
import type { ManagedShoe } from "@/lib/userShoes";
import { calculateShoeLife, profileShoeData, type SessionShoeData, type ShoeProfile } from "@/utils/calculateShoeLife";

export default function HomeClient() {
  const [data, setData] = useState<SessionShoeData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [problem, setProblem] = useState<{ status?: string; message: string } | null>(null);
  const [collection, setCollection] = useState<{ shoes: ManagedShoe[]; activeShoeId: string | null } | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [isSwitching, setIsSwitching] = useState(false);
  const [surveyChange, setSurveyChange] = useState<{ label: string; sameShoe: boolean } | null>(null);
  const draft = useRef<string | null>(null);
  const applyToExisting = useRef<{ updatedAt: string | null; shoeId: string | null } | null>(null);
  const running = useRef(false);

  const loadCollection = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch("/api/user-shoes", { signal });
      if (response.ok) {
        const result = await response.json();
        if (!signal?.aborted) setCollection(result);
      }
    } catch {
      // The selected shoe can still be shown from the existing profile.
    }
  }, []);

  async function selectShoe(shoeId: string) {
    if (isSwitching) return;
    setPickerOpen(false);
    if (shoeId === collection?.activeShoeId) return;
    setProblem(null);
    setIsSwitching(true);
    try {
      const response = await fetch("/api/user-shoes", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "select", shoeId }),
      });
      const result = await response.json();
      if (!response.ok || !result.profile?.shoe_model) throw new Error("Could not select shoe");
      setData(profileShoeData(result.profile));
      setCollection((current) => current ? { ...current, activeShoeId: result.profile.active_shoe_id } : current);
    } catch {
      setProblem({ message: "러닝화를 변경하지 못했어요. 다시 시도해 주세요." });
    } finally {
      setIsSwitching(false);
    }
  }

  const register = useCallback(async () => {
    if (!draft.current || running.current) return;
    running.current = true;
    setIsSaving(true);
    setProblem(null);
    try {
      const response = await fetch("/api/syncSession", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionData: draft.current,
          ...(applyToExisting.current ? { applyToExisting: applyToExisting.current } : {}),
        }),
      });
      const result = await response.json();
      if (response.ok && result.profile?.shoe_model) {
        setData(profileShoeData(result.profile));
        clearSurveyData();
        draft.current = null;
        applyToExisting.current = null;
        setSurveyChange(null);
        void loadCollection();
      } else setProblem({ status: result.status, message: result.error || "등록을 마치지 못했어요. 다시 시도해 주세요." });
    } catch {
      setProblem({ status: "unavailable", message: "연결이 끊겼어요. 다시 시도해 주세요." });
    } finally {
      running.current = false;
      setIsSaving(false);
    }
  }, [loadCollection]);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/me?view=profile", { signal: controller.signal });
        if (!response.ok) throw new Error("Could not load profile");
        const result = await response.json() as { oauthId?: string; profile?: ShoeProfile };
        if (controller.signal.aborted) return;
        const survey = getSurveyData();
        if (result.profile?.shoe_model) {
          const profile = profileShoeData(result.profile);
          setData(profile);
          if (survey.completed === true && survey.shoeBrand && survey.shoeModel && survey.shoeAge) {
            draft.current = JSON.stringify(survey);
            applyToExisting.current = { updatedAt: result.profile.updated_at ?? null, shoeId: result.profile.active_shoe_id ?? null };
            setSurveyChange({
              label: `${survey.shoeBrand} · ${survey.shoeModel}`,
              sameShoe: survey.shoeBrand === profile.shoeBrand && survey.shoeModel === profile.shoeModel,
            });
          }
        } else if (result.oauthId) {
          if (survey.completed === true && survey.shoeBrand && survey.shoeModel && survey.shoeAge) {
            draft.current = JSON.stringify(survey);
            setData(survey);
            void register();
          }
        }
      } catch {
        if (!controller.signal.aborted) setProblem({ message: "신발 정보를 불러오지 못했어요. 새로고침해 주세요." });
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    }
    void load();
    void loadCollection(controller.signal);
    return () => controller.abort();
  }, [loadCollection, register]);

  if (isLoading) return <Loading />;
  const shoeLife = calculateShoeLife(data);
  const pending = Boolean(draft.current);
  const isPreview = pending && !surveyChange;
  const remainingKm = shoeLife ? Math.max(0, shoeLife.recommendedLife - shoeLife.usedDistance) : 0;
  const selectedShoe = collection?.shoes.find((shoe) => shoe.id === collection.activeShoeId);

  return (
    <>
      <HeaderBar title="Home" action={<InfoPopover><InfoIcon className="w-5 h-5" /></InfoPopover>} />
      <main className="mx-auto w-full max-w-95 space-y-5 px-5 pt-8 pb-28 text-[#CBD5E1]">
        {surveyChange && !isSaving && <section aria-label="완료한 러닝화 설문"
          className="space-y-3 rounded-xl border border-white/15 bg-[#242E35] p-4 text-sm">
          <div className="space-y-1">
            <h2 className="font-semibold text-white [overflow-wrap:anywhere]">{surveyChange.label}</h2>
            <p className="leading-relaxed text-[#CBD5E1]">{surveyChange.sameShoe
              ? "누적 거리를 유지하면서 설문의 체중, 월간 거리, 러닝 비중을 반영해요."
              : "기존 신발은 보관하고, 설문 내용으로 다른 신발을 추가해요."}</p>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {!problem && <button type="button" onClick={() => void register()}
              className="min-h-11 rounded-xl bg-[#1E7F4F] px-4 font-medium text-white">
              {surveyChange.sameShoe ? "설문 설정 적용" : "이 신발 추가"}
            </button>}
            <button type="button" className="min-h-11 underline underline-offset-4" onClick={() => {
              clearSurveyData();
              draft.current = null;
              applyToExisting.current = null;
              setProblem(null);
              setSurveyChange(null);
            }}>{surveyChange.sameShoe ? "기존 설정 유지" : "기존 신발 유지"}</button>
          </div>
        </section>}
        {problem && <div className="space-y-3 rounded-xl border border-white/15 bg-[#242E35] p-4">
          <p role="alert" className="text-sm leading-relaxed text-[#CBD5E1]">{problem.message}</p>
          {pending && <div className="flex flex-wrap gap-3 text-sm">
            <Link href="/steps" className="underline underline-offset-4">입력 수정</Link>
            {(!problem.status || problem.status === "unavailable") &&
              <button type="button" className="underline underline-offset-4" onClick={() => void register()}>다시 시도</button>}
          </div>}
        </div>}
        {shoeLife && data ? <>
          <div className="text-center">
            <p className="text-xs text-[#aebbc8]">{data.shoeBrand}{selectedShoe?.nickname ? ` · ${data.shoeModel}` : ""}</p>
            <h1 className="mt-1 text-xl font-semibold text-white">
              {selectedShoe && !pending ? <button type="button" aria-label={`신발 선택 · ${selectedShoe.nickname || data.shoeModel}`}
                aria-haspopup="dialog" disabled={isSwitching} onClick={() => setPickerOpen(true)}
                className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-lg px-2 disabled:opacity-60">
                <span className="[overflow-wrap:anywhere]">{selectedShoe.nickname || data.shoeModel}</span>
                <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-[#9ee0b9]" />
              </button> : <span className="[overflow-wrap:anywhere]">{data.shoeModel}</span>}
            </h1>
            {!pending && <div className="flex flex-wrap items-center justify-center gap-x-4 text-xs">
              <Link href="/stats" className="inline-flex min-h-11 items-center text-[#CBD5E1] underline underline-offset-4">신발 정보 수정</Link>
              {collection && <Link href="/shoe/add" className="inline-flex min-h-11 items-center gap-1.5 text-[#9ee0b9]">
                <Plus aria-hidden="true" className="size-4" /> 신발 추가
              </Link>}
            </div>}
          </div>
          <div className="flex flex-col items-center"><ShoeLifeProgress percentage={shoeLife.usagePercent} /></div>
          <p className="text-center text-sm">
            {remainingKm === 0 ? "예상 사용 거리에 도달했어요"
              : shoeLife.remainingMonths ? `예상 남은 기간 약 ${shoeLife.remainingMonths}개월` : "월간 거리를 입력하면 남은 기간을 볼 수 있어요"}
          </p>
          <dl className="shoeplan-card divide-y divide-white/10 rounded-2xl bg-[#242E39] px-5">
            <div className="flex items-center justify-between gap-3 py-4">
              <dt className="text-sm">남은 주행 거리</dt><dd className="text-right text-2xl font-semibold tabular-nums text-[#9ee0b9]">{remainingKm} <span className="text-sm">km</span></dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-4">
              <dt className="text-sm">개인 예상 수명</dt><dd className="text-right font-semibold tabular-nums text-white">{shoeLife.recommendedLife} km</dd>
            </div>
            <div className="space-y-1 py-3 text-xs leading-relaxed text-[#aebbc8]">
              <dt>{isPreview ? "설문 기반 임시 예상치" : isCatalogShoe(data.shoeBrand, data.shoeModel) ? "모델 기준 · 러닝 습관 반영" : "일반 추정치 · 러닝 습관 반영"}</dt>
              {isSaving && <dd role="status" className="flex items-center gap-2 pt-1">
                <span aria-hidden="true" className="size-3 shrink-0 rounded-full border-2 border-[#78c99e]/35 border-t-[#78c99e] motion-safe:animate-spin" />
                러닝화 정보를 저장하고 있어요…
              </dd>}
            </div>
          </dl>
        </> : <p className="text-sm">등록된 러닝화가 없어요.</p>}
        {!shoeLife && !pending && !problem && <Link href="/steps" className="text-sm text-[#9ee0b9] underline">러닝화 등록하기</Link>}
      </main>
      <TabBar />
      {pickerOpen && collection && <SelectModal openKey="shoe" title="내 러닝화" value={collection.activeShoeId ?? undefined}
        options={collection.shoes.map((shoe, index) => ({
          value: shoe.id, label: shoe.nickname || shoe.shoe_model,
          description: [shoe.nickname ? `${shoe.shoe_brand ?? ""} ${shoe.shoe_model}`.trim() : shoe.shoe_brand,
            collection.shoes.some((other) => other.id !== shoe.id && (other.nickname || other.shoe_model) === (shoe.nickname || shoe.shoe_model)) ? `${index + 1}번째 신발` : null,
            shoe.is_running === false ? "휴식 중" : "러닝 중"].filter(Boolean).join(" · "),
        }))} onClose={() => setPickerOpen(false)} onSelect={(shoeId) => void selectShoe(shoeId)} />}
    </>
  );
}
