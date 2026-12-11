"use client";
import StepFivePage from "@/components/step-before-login/stepFive";
import StepFourPage from "@/components/step-before-login/stepFour";
import StepOnePage from "@/components/step-before-login/stepOne";
import StepThreePage from "@/components/step-before-login/stepThree";
import StepTwoPage from "@/components/step-before-login/stepTwo";
import BrandLogo from "@/components/common/BrandLogo";
import SurveyProgress from "@/components/common/SurveyProgress";
import { useState } from "react";

export default function StepsPage() {
  const [step, setStep] = useState(1);

  const next = () => setStep((s) => Math.min(s + 1, 5));
  const prev = () => setStep((s) => Math.max(s - 1, 1));

  return (
    <main className="shoeplan-onboarding">
      <BrandLogo size={100} className="ml-3" />
      <SurveyProgress label="러닝 설문" step={step} total={5} />
      {step === 1 && <StepOnePage onNext={next} onPrev={prev} />}
      {step === 2 && <StepTwoPage onNext={next} onPrev={prev} />}
      {step === 3 && <StepThreePage onNext={next} onPrev={prev} />}
      {step === 4 && <StepFourPage onNext={next} onPrev={prev} />}
      {step === 5 && <StepFivePage onNext={next} onPrev={prev} />}
    </main>
  );
}
