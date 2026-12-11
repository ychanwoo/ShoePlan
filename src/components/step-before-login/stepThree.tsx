"use client";

import { useState } from "react";
import RunningMixFields from "@/components/common/RunningMixFields";
import { getSurveyData, setSurveyData } from "@/lib/surveyStorage";
import { getLegacyRunningType, parseRunningMix, summarizeRunningMix, type RunningMix } from "@/lib/shoeRegistration";
import type { StepNavigationProps } from "@/types/StepNavigationProps";
import PrevBtn from "../button/PrevBtn";
import NextBtn from "../button/NextBtn";

export default function StepThreePage({ onNext, onPrev }: StepNavigationProps) {
  const [mix, setMix] = useState<RunningMix>(() => {
    const saved = getSurveyData();
    const previous = getLegacyRunningType(saved.runningType);
    return saved.runningMix ?? (previous ? { [previous]: 100 } : {});
  });
  const [error, setError] = useState("");
  return (
    <>
      <div className="mx-7 min-w-0">
        <h3 className="mb-5 text-xl text-[#CBD5E1]">Running Type</h3>
        <RunningMixFields value={mix} error={error} onChange={(next) => {
          setMix(next);
          setError("");
          setSurveyData({ runningMix: next });
        }} />
      </div>
      <div className="shoeplan-step-actions flex justify-between px-8">
        <PrevBtn onClick={onPrev}>← Prev</PrevBtn>
        <NextBtn onClick={() => {
          const valid = parseRunningMix(mix);
          if (!valid) return setError(Object.keys(mix).length ? "비중 합계를 100%로 맞춰 주세요." : "러닝 유형을 하나 이상 선택해 주세요.");
          setSurveyData({ runningMix: valid, runningType: summarizeRunningMix(valid) });
          onNext();
        }}>Next →</NextBtn>
      </div>
    </>
  );
}
