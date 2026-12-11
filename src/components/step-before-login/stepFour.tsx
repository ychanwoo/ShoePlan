"use client";

import { useState } from "react";
import ShoeIdentityFields from "@/components/common/ShoeIdentityFields";
import { getSurveyData, setSurveyData } from "@/lib/surveyStorage";
import { isCatalogShoe } from "@/lib/shoeRegistration";
import type { StepNavigationProps } from "@/types/StepNavigationProps";
import PrevBtn from "../button/PrevBtn";
import NextBtn from "../button/NextBtn";

export default function StepFourPage({ onNext, onPrev }: StepNavigationProps) {
  const [value, setValue] = useState(() => {
    const saved = getSurveyData();
    return { brand: saved.shoeBrand ?? "", model: saved.shoeModel ?? "" };
  });
  const [error, setError] = useState("");
  return (
    <>
      <div className="mx-7 min-w-0">
        <h3 className="mb-2 text-xl text-[#CBD5E1]">Running Shoe</h3>
        <p className="mb-6 text-sm leading-relaxed text-[#aebbc8]">지금 신고 있는 러닝화의 브랜드와 모델을 선택해 주세요.</p>
        <ShoeIdentityFields value={value} error={error} onChange={(next) => {
          setValue(next);
          setError("");
          setSurveyData({ shoeBrand: next.brand, shoeModel: next.model });
        }} />
      </div>
      <div className="shoeplan-step-actions flex justify-between px-8">
        <PrevBtn onClick={onPrev}>← Prev</PrevBtn>
        <NextBtn onClick={() => {
          if (!isCatalogShoe(value.brand, value.model)) return setError("러닝화 브랜드와 모델을 선택해 주세요.");
          onNext();
        }}>Next →</NextBtn>
      </div>
    </>
  );
}
