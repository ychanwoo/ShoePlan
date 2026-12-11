"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import HeaderBar from "@/components/common/HeaderBar";
import SurveyProgress from "@/components/common/SurveyProgress";
import TabBar from "@/components/common/TabBar";
import NextBtn from "@/components/button/NextBtn";
import PrevBtn from "@/components/button/PrevBtn";

const questions = [
  {
    title: "Running Place",
    description: "주로 어디에서 달리나요?",
    required: "러닝 장소를 선택해 주세요.",
    options: ["Road (아스팔트)", "Track (트랙)", "Mixed (혼합)"],
  },
  {
    title: "Current Shoe - Cons",
    description: "지금 신는 러닝화에서 아쉬운 점을 모두 골라 주세요.",
    required: "아쉬운 점을 하나 이상 선택해 주세요.",
    options: ["쿠션이 부족했다", "쿠션이 너무 말랑했다", "발볼이 좁았다", "발볼이 넓었다",
      "발목 안정감이 부족했다", "무게가 무거웠다", "반발력이 아쉬웠다", "착·탈이 불편했다"],
  },
  {
    title: "Current Shoe - Pros",
    description: "지금 신는 러닝화에서 좋았던 점을 모두 골라 주세요.",
    required: "좋았던 점을 하나 이상 선택해 주세요.",
    options: ["쿠션감이 좋았다", "안정감이 있었다", "가볍게 느껴졌다", "반발력이 좋았다",
      "착용감이 편했다", "장거리 러닝에 편했다", "인터벌 러닝에 편했다", "통기성이 좋았다"],
  },
];

export default function RecommendPage() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<string[][]>([[], [], []]);
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const main = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const previousStep = useRef(step);
  const saving = useRef(false);
  const question = questions[step];
  const selected = answers[step];
  const isLast = step === questions.length - 1;

  useEffect(() => {
    if (previousStep.current === step) return;
    previousStep.current = step;
    main.current?.scrollTo({ top: 0 });
    heading.current?.focus({ preventScroll: true });
  }, [step]);

  function select(option: string) {
    setError("");
    setAnswers((current) => current.map((values, index) => {
      if (index !== step) return values;
      if (step === 0) return [option];
      return values.includes(option) ? values.filter((value) => value !== option) : [...values, option];
    }));
  }

  async function next() {
    if (saving.current) return;
    if (!selected.length) {
      setError(question.required);
      return;
    }
    if (!isLast) {
      setError("");
      setStep(step + 1);
      return;
    }
    saving.current = true;
    setIsSaving(true);
    setError("");
    try {
      const response = await fetch("/api/updateStats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          runningPlace: answers[0][0],
          shoeCons: questions[1].options.filter((option) => answers[1].includes(option)),
          shoePros: questions[2].options.filter((option) => answers[2].includes(option)),
        }),
      });
      if (!response.ok) throw new Error("Could not save recommendation survey");
      router.push("/shoe/recommend/result");
    } catch {
      setError("설문을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.");
      saving.current = false;
      setIsSaving(false);
    }
  }

  return (
    <div className="flex h-dvh flex-col">
      <HeaderBar title="Recommend" />
      <main ref={main} aria-label="러닝화 추천 설문"
        className="mb-[calc(5.4375rem+env(safe-area-inset-bottom))] min-h-0 flex-1 overflow-y-auto overscroll-y-contain">
        <div className="flex min-h-full flex-col">
          <SurveyProgress label="러닝화 추천 설문" step={step + 1} total={questions.length} />
          <div className="mx-7 min-w-0">
            <h1 ref={heading} tabIndex={-1} className="mb-2 text-xl text-[#CBD5E1]">{question.title}</h1>
            <p id="recommend-question-description" className="mb-6 text-sm leading-relaxed text-[#aebbc8]">{question.description}</p>
            <fieldset aria-labelledby="recommend-question-title" aria-describedby="recommend-question-description"
              disabled={isSaving} className="grid gap-2">
              <legend id="recommend-question-title" className="sr-only">{question.title}</legend>
              {question.options.map((option) => (
                <label key={option}
                  className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-[#718093] bg-[#1B242C] px-3.5 text-sm text-[#CBD5E1] has-checked:border-[#78c99e] has-checked:bg-[#244535] has-checked:text-[#d4f5e2]">
                  <input type={step === 0 ? "radio" : "checkbox"} name="recommend-answer" checked={selected.includes(option)}
                    onChange={() => select(option)} className="size-4 shrink-0 accent-[#8ad3ac]" />
                  {option}
                </label>
              ))}
            </fieldset>
          </div>
          <div className="shoeplan-step-actions px-8">
            {error && <p role="alert" className="mb-3 text-sm leading-relaxed text-rose-300">{error}</p>}
            <div className={`flex gap-3 ${step ? "justify-between" : "justify-end"}`}>
              {step > 0 && <PrevBtn disabled={isSaving} onClick={() => {
                setError("");
                setStep(step - 1);
              }}>← Prev</PrevBtn>}
              <NextBtn disabled={isSaving} onClick={() => void next()}>
                {isSaving ? "저장 중…" : isLast ? "결과보기" : "Next →"}
              </NextBtn>
            </div>
          </div>
        </div>
      </main>
      <TabBar />
    </div>
  );
}
