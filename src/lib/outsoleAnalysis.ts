export type OutsoleClass =
  | "inside"
  | "outside"
  | "neutral"
  | "insufficient"
  | "unknown";

export interface FootAnalysisResult {
  className: OutsoleClass;
  confidence: number | null;
}

export interface OutsoleAnalysisResult {
  leftImageUrl: string | null;
  rightImageUrl: string | null;
  left: FootAnalysisResult;
  right: FootAnalysisResult;
  updatedAt: string;
}

export type OutsoleSide = "left" | "right";

export const OUTSOLE_TIMEOUT_MESSAGE =
  "분석 시간이 길어졌어요. 잠시 후 같은 사진으로 다시 시도해주세요.";

export const OUTSOLE_BUSY_MESSAGE =
  "분석 요청이 몰렸어요. 잠시 후 같은 사진으로 다시 시도해주세요.";

export const OUTSOLE_RETAKE_GUIDANCE =
  "밑창 전체가 보이도록 밝은 곳에서, 밑창을 정면으로 다시 찍어주세요.";

export const OUTSOLE_CLASS_LABEL: Record<OutsoleClass, string> = {
  inside: "과회내",
  insufficient: "마모 없음",
  neutral: "판별 불가",
  outside: "과회외",
  unknown: "재촬영 필요",
};

export const OUTSOLE_RESULT_COPY: Record<OutsoleClass, string> = {
  inside: "사진에서 밑창 안쪽의 마모가 더 두드러져요.",
  insufficient: "사진에서 뚜렷한 마모가 보이지 않아요.",
  neutral: "사진에서 마모 방향을 분명하게 구분하기 어려워요.",
  outside: "사진에서 밑창 바깥쪽의 마모가 더 두드러져요.",
  unknown: OUTSOLE_RETAKE_GUIDANCE,
};

export function clearLegacyOutsoleResult() {
  for (const storage of ["sessionStorage", "localStorage"] as const) {
    try {
      window[storage].removeItem("shoeplan:outsole-latest-result");
    } catch {
      // Storage may be disabled. The current app never reads this key.
    }
  }
}
