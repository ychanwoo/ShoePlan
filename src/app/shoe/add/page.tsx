"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import HeaderBar from "@/components/common/HeaderBar";
import RunningMixFields from "@/components/common/RunningMixFields";
import { SelectModal } from "@/components/common/SelectModal";
import SelectField from "@/components/common/SelectField";
import ShoeIdentityFields from "@/components/common/ShoeIdentityFields";
import ShoeNicknameField from "@/components/common/ShoeNicknameField";
import SurveyProgress from "@/components/common/SurveyProgress";
import TabBar from "@/components/common/TabBar";
import NextBtn from "@/components/button/NextBtn";
import PrevBtn from "@/components/button/PrevBtn";
import { DISTANCE_OPTIONS } from "@/constants/selectModalOptions";
import { isCatalogShoe, parseRunningMix, type RunningMix, type ShoeIdentity } from "@/lib/shoeRegistration";
import { readShoeNickname } from "@/lib/userShoes";
import { monthMap } from "@/utils/calculateShoeLife";

const ageOptions = Object.keys(monthMap);
const distanceOptions = [...DISTANCE_OPTIONS, "직접입력"];

export default function AddShoePage() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [shoe, setShoe] = useState<ShoeIdentity>({ brand: "", model: "" });
  const [nickname, setNickname] = useState("");
  const [age, setAge] = useState("0개월");
  const [distance, setDistance] = useState("");
  const [custom, setCustom] = useState("");
  const [mix, setMix] = useState<RunningMix>({});
  const [open, setOpen] = useState<"age" | "distance" | null>(null);
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const requestId = useRef<string | null>(null);
  const saving = useRef(false);
  const main = useRef<HTMLElement>(null);

  function moveTo(next: number) {
    setError("");
    setStep(next);
    main.current?.scrollTo({ top: 0 });
  }

  async function next() {
    if (saving.current) return;
    if (!isCatalogShoe(shoe.brand, shoe.model) || readShoeNickname(nickname) === undefined) {
      setError("브랜드, 모델과 별칭을 확인해 주세요.");
      return;
    }
    if (step === 1) {
      moveTo(2);
      return;
    }

    const portions = parseRunningMix(mix);
    if (!distance || (distance === "직접입력" && (!Number.isFinite(Number(custom)) || Number(custom) <= 0 || Number(custom) > 3000))) {
      setError("이 신발의 월간 주행거리를 확인해 주세요.");
      return;
    }
    if (!portions) {
      setError("러닝 유형을 선택하고 비중 합계를 100%로 맞춰 주세요.");
      return;
    }

    saving.current = true;
    setIsSaving(true);
    setError("");
    try {
      requestId.current ??= crypto.randomUUID();
      const response = await fetch("/api/user-shoes", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "add", shoeId: requestId.current, ...shoe, nickname,
          shoeAge: age, distance, distanceCustom: custom, runningMix: portions }),
      });
      if (response.ok) {
        router.replace("/home");
        return;
      }
      const result = await response.json();
      setError(result.error || "러닝화를 추가하지 못했어요. 다시 시도해 주세요.");
    } catch {
      setError("러닝화를 추가하지 못했어요. 다시 시도해 주세요.");
    }
    saving.current = false;
    setIsSaving(false);
  }

  return (
    <div className="flex h-dvh flex-col">
      <HeaderBar title="신발 추가" />
      <main ref={main} aria-label="신발 추가" className="mb-[calc(5.4375rem+env(safe-area-inset-bottom))] min-h-0 flex-1 overflow-y-auto overscroll-y-contain">
        <div className="flex min-h-full flex-col">
          <SurveyProgress label="러닝화 등록" step={step} total={2} />
          <div className="mx-7 min-w-0">
            {step === 1 ? <>
              <h1 className="mb-5 text-xl font-medium text-[#CBD5E1]">어떤 신발인가요?</h1>
              <div className="space-y-5">
                <ShoeIdentityFields value={shoe} onChange={(value) => { setShoe(value); setError(""); }} />
                <ShoeNicknameField value={nickname} onChange={setNickname} />
                <SelectField label="사용 기간" value={age} placeholder="기간 선택" onClick={() => setOpen("age")} />
              </div>
            </> : <>
              <h1 className="mb-2 text-xl font-medium text-[#CBD5E1]">이 신발로 어떻게 달리나요?</h1>
              <p className="mb-6 text-sm text-[#aebbc8]">{nickname.trim() ? `${nickname.trim()} · ` : ""}{shoe.brand} {shoe.model}</p>
              <div className="space-y-5">
                <SelectField label="이 신발의 월간 주행거리" value={distance} disabled={isSaving}
                  placeholder="거리 선택" onClick={() => setOpen("distance")} />
                {distance === "직접입력" && <label className="grid gap-2 text-sm text-[#CBD5E1]">
                  월간 주행거리 (km)
                  <input type="number" inputMode="decimal" min={1} max={3000} value={custom} disabled={isSaving} onChange={(event) => setCustom(event.target.value)}
                    className="min-h-11 w-full rounded-xl border border-[#718093] bg-[#1B242C] px-3 text-base text-white" />
                </label>}
                <RunningMixFields value={mix} onChange={(value) => { setMix(value); setError(""); }} disabled={isSaving} />
              </div>
            </>}
          </div>
          <div className="shoeplan-step-actions px-8">
            {error && <p role="alert" className="mb-3 text-sm text-rose-300">{error}</p>}
            <div className={`flex gap-3 ${step === 2 ? "justify-between" : "justify-end"}`}>
              {step === 2 && <PrevBtn disabled={isSaving} onClick={() => moveTo(1)}>← Prev</PrevBtn>}
              <NextBtn disabled={isSaving} onClick={() => void next()}>{isSaving ? "추가 중…" : step === 2 ? "신발 추가" : "Next →"}</NextBtn>
            </div>
          </div>
        </div>
      </main>
      <TabBar />
      {open && <SelectModal openKey={open} title={open === "age" ? "사용 기간" : "이 신발의 월간 주행거리"}
        value={open === "age" ? age : distance} options={open === "age" ? ageOptions : distanceOptions} onClose={() => setOpen(null)}
        onSelect={(value) => {
          if (open === "age") setAge(value);
          else setDistance(value);
          setError("");
          setOpen(null);
        }} />}
    </div>
  );
}
