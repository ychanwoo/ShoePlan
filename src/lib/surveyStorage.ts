import type { RunningMix } from "./shoeRegistration";

export type SurveyData = {
  height?: number; // Step1
  weight?: number; // Step1
  runningDistance?: string; // Step2
  runningDistanceCustom?: string; // Step2 직접입력
  runningType?: string; // Step3
  runningMix?: RunningMix;
  shoeBrand?: string; // Step4
  shoeModel?: string; // Step4
  shoeAge?: string; // Step5
  completed?: boolean;
  surveyId?: string;
};

export const getSurveyData = (): SurveyData => {
  if (typeof window === "undefined") return {};
  try {
    const value = JSON.parse(sessionStorage.getItem("inputDataBeforeLogin") || "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value as SurveyData : {};
  } catch {
    return {};
  }
};

export const setSurveyData = (newData: Partial<SurveyData>) => {
  if (typeof window === "undefined") return;
  const current = getSurveyData();
  sessionStorage.setItem(
    "inputDataBeforeLogin",
    JSON.stringify({ ...current, completed: false, ...newData }),
  );
};

export const clearSurveyData = () => {
  if (typeof window === "undefined") return;
  sessionStorage.removeItem("inputDataBeforeLogin");
};
