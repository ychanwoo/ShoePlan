"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import HeaderBar from "@/components/common/HeaderBar";
import TabBar from "@/components/common/TabBar";
import Loading from "@/components/common/Loading";
import RunningMixFields from "@/components/common/RunningMixFields";
import ShoeIdentityFields from "@/components/common/ShoeIdentityFields";
import { SelectModal } from "@/components/common/SelectModal";
import { DISTANCE_OPTIONS } from "@/constants/selectModalOptions";
import {
  getLegacyRunningType, isCatalogShoe, parseRunningMix, runningTypes, type RunningMix, type ShoeIdentity,
} from "@/lib/shoeRegistration";
import { StatsCard, StatsSelectField } from "./StatsFields";

type StatsProfile = {
  shoe_brand?: string | null; shoe_model?: string | null; running_distance?: string | null;
  running_distance_custom?: number | string | null; running_type?: string | null; running_mix?: unknown;
  updated_at?: string | null; is_running?: boolean | null;
};

const action = "min-h-11 rounded-xl px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8ad3ac]";

function profileRunningMix(profile: StatsProfile): RunningMix {
  const legacy = getLegacyRunningType(profile.running_type);
  return parseRunningMix(profile.running_mix) ?? (legacy ? { [legacy]: 100 } : {});
}

export default function StatsPage() {
  const [profile, setProfile] = useState<StatsProfile | null>(null);
  const [shoe, setShoe] = useState<ShoeIdentity>({ brand: "", model: "" });
  const [mix, setMix] = useState<RunningMix>({});
  const [distance, setDistance] = useState("");
  const [customDistance, setCustomDistance] = useState("");
  const [isRunning, setIsRunning] = useState(true);
  const [distanceOpen, setDistanceOpen] = useState(false);
  const [replaceShoe, setReplaceShoe] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<{ field?: "shoe" | "mix" | "distance"; message: string } | null>(null);
  const saving = useRef(false);
  const replaceDialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/updateStats", { signal: controller.signal });
        if (!response.ok) throw new Error("Could not load stats");
        const { data } = await response.json() as { data: StatsProfile | null };
        if (controller.signal.aborted) return;
        if (!data) return;
        setProfile(data);
        setShoe({ brand: data.shoe_brand ?? "", model: data.shoe_model ?? "" });
        setMix(profileRunningMix(data));
        setDistance(data.running_distance ?? "");
        setCustomDistance(String(data.running_distance_custom ?? ""));
        setIsRunning(data.is_running ?? true);
      } catch {
        if (!controller.signal.aborted) setError({ message: "러닝 정보를 불러오지 못했어요. 다시 시도해 주세요." });
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!error?.field) return;
    const target = error.field === "shoe" ? "stats-shoe" : "stats-running-profile";
    document.getElementById(target)?.querySelector('[role="alert"]')?.scrollIntoView({ block: "center" });
  }, [error]);

  async function save() {
    if (saving.current || !profile) return;
    setMessage("");
    setError(null);
    const shoeChanged = shoe.brand !== (profile.shoe_brand ?? "") || shoe.model !== (profile.shoe_model ?? "");
    if ((shoeChanged || replaceShoe) && !isCatalogShoe(shoe.brand, shoe.model)) {
      return setError({ field: "shoe", message: "러닝화 브랜드와 모델을 선택해 주세요." });
    }
    const previousMix = profileRunningMix(profile);
    const mixChanged = runningTypes.some(({ id }) => mix[id] !== previousMix[id]);
    const portions = mixChanged ? parseRunningMix(mix) : null;
    if (mixChanged && !portions) return setError({ field: "mix", message: Object.keys(mix).length
      ? "비중 합계를 100%로 맞춰 주세요."
      : "러닝 유형을 하나 이상 선택해 주세요." });
    if (distance === "직접입력" && (!Number.isFinite(Number(customDistance)) || Number(customDistance) <= 0 || Number(customDistance) > 3000)) {
      return setError({ field: "distance", message: "이 신발로 달리는 월간 거리를 입력해 주세요." });
    }
    saving.current = true;
    setIsSaving(true);
    try {
      const response = await fetch("/api/updateStats", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...((shoeChanged || replaceShoe) ? shoe : {}), ...(distance ? { distance, distanceCustom: customDistance } : {}),
          ...(portions ? { runningMix: portions } : {}), isRunning, replaceShoe,
          expectedUpdatedAt: profile.updated_at ?? null,
        }),
      });
      const result = await response.json();
      if (response.ok && result.profile) {
        setProfile(result.profile);
        setReplaceShoe(false);
        setMessage("러닝 정보를 저장했어요.");
      } else {
        setError({ field: ["shoe", "mix", "distance"].includes(result.field) ? result.field : undefined,
          message: result.error || "저장하지 못했어요. 다시 시도해 주세요." });
      }
    } catch {
      setError({ message: "연결이 끊겼어요. 다시 시도해 주세요." });
    } finally {
      saving.current = false;
      setIsSaving(false);
    }
  }

  if (isLoading) return <Loading />;
  return (
    <div className="flex h-dvh flex-col">
      <HeaderBar title="Stats" />
      <main aria-label="신발 설정" tabIndex={0}
        className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain scroll-pt-4 scroll-pb-[calc(7rem+env(safe-area-inset-bottom))]">
        <div className="mx-auto max-w-95 space-y-4 px-5 pt-6 pb-[calc(7rem+env(safe-area-inset-bottom))]">
          {!profile && error && <p role="alert" className="text-sm text-rose-300">{error.message}</p>}
          {!profile && !error && <Link href="/steps" className="text-sm text-[#9ee0b9] underline underline-offset-4">러닝화 먼저 등록하기</Link>}
          {profile && <>
            <StatsCard id="stats-shoe" title="Running Shoe">
              <ShoeIdentityFields value={shoe} disabled={isSaving} error={error?.field === "shoe" ? error.message : undefined}
                onChange={(next) => { setShoe(next); setError(null); setMessage(""); }} />
              <label className="flex min-h-11 items-center gap-2 border-t border-white/10 pt-3 text-sm text-[#CBD5E1]">
                <input type="checkbox" checked={replaceShoe} disabled={isSaving}
                  className="size-4 shrink-0 accent-[#78c99e]" onChange={(event) => {
                    if (!event.target.checked) {
                      setReplaceShoe(false);
                      return;
                    }
                    const dialog = replaceDialog.current;
                    if (!dialog) return;
                    dialog.returnValue = "";
                    dialog.showModal();
                  }} />
                새 러닝화로 교체하고 0km부터 시작
              </label>
            </StatsCard>

            <StatsCard id="stats-running-profile" title="Running Profile">
              <StatsSelectField label="이 신발의 월간 주행거리" value={distance} disabled={isSaving}
                placeholder="거리를 선택해 주세요" onClick={() => setDistanceOpen(true)} />
              {distance === "직접입력" && <label className="grid gap-2 text-sm text-[#CBD5E1]">
                월간 주행거리 (km)
                <input type="number" inputMode="decimal" min={1} max={3000} disabled={isSaving} value={customDistance}
                  onChange={(event) => setCustomDistance(event.target.value)}
                  className="min-h-11 w-full rounded-xl border border-[#718093] bg-[#1B242C] px-3 text-base text-white focus-visible:outline-2 focus-visible:outline-[#8ad3ac]" />
              </label>}
              {error?.field === "distance" && <p role="alert" className="text-sm text-rose-300">{error.message}</p>}
              <RunningMixFields value={mix} disabled={isSaving} error={error?.field === "mix" ? error.message : undefined}
                onChange={(next) => { setMix(next); setError(null); }} />
            </StatsCard>

            <StatsCard title="Running Status" accent={isRunning ? "green" : "gray"}>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" disabled={isSaving} aria-pressed={isRunning} onClick={() => setIsRunning(true)}
                  className={`${action} ${isRunning ? "bg-[#1E7F4F] text-white" : "border border-[#718093] text-[#CBD5E1]"}`}>러닝 중</button>
                <button type="button" disabled={isSaving} aria-pressed={!isRunning} onClick={() => setIsRunning(false)}
                  className={`${action} ${!isRunning ? "bg-[#596574] text-white" : "border border-[#718093] text-[#CBD5E1]"}`}>휴식 중</button>
              </div>
              {!isRunning && <p className="text-xs text-[#aebbc8]">휴식 중에는 예상 주행거리가 늘어나지 않아요.</p>}
            </StatsCard>

            <div className="flex items-center justify-between gap-3">
              {error && !error.field
                ? <p role="alert" className="text-sm text-rose-300">{error.message}</p>
                : <p role="status" className="text-sm text-[#9ee0b9]">{message || (isSaving ? "러닝 정보를 저장하고 있어요…" : "")}</p>}
              <button type="button" disabled={isSaving} onClick={() => void save()} className={`${action} shrink-0 bg-[#1E7F4F] text-white disabled:opacity-60`}>
                {isSaving ? "저장 중…" : "Save"}
              </button>
            </div>
          </>}
        </div>
      </main>
      <TabBar />
      <dialog ref={replaceDialog} aria-labelledby="replace-shoe-title" aria-describedby="replace-shoe-description"
        className="shoeplan-confirm-dialog fixed inset-0 m-auto w-[calc(100%_-_2rem)] max-w-80 rounded-2xl border border-white/15 bg-[#242E35] p-6 text-[#CBD5E1] shadow-xl"
        onClose={(event) => setReplaceShoe(event.currentTarget.returnValue === "yes")}>
        <h2 id="replace-shoe-title" className="text-lg font-semibold text-white">새 러닝화로 교체할까요?</h2>
        <p id="replace-shoe-description" className="mt-2 text-sm leading-relaxed">
          저장하면 누적 주행거리가 0km로 초기화되고, 새 신발 기준으로 남은 수명을 다시 계산해요.
        </p>
        <form method="dialog" className="mt-5 grid grid-cols-2 gap-2">
          <button type="submit" value="no" className={`${action} border border-[#718093] text-[#CBD5E1]`}>아니오</button>
          <button type="submit" value="yes" className={`${action} bg-[#1E7F4F] text-white`}>예</button>
        </form>
      </dialog>
      {distanceOpen && <SelectModal openKey="distance" title="이 신발의 월간 주행거리" options={[...DISTANCE_OPTIONS, "직접입력"]}
        value={distance} onClose={() => setDistanceOpen(false)}
        onSelect={(next) => { setDistance(next); setDistanceOpen(false); }} />}
    </div>
  );
}
