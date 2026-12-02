import { OUTSOLE_CLASS_LABEL, type FootAnalysisResult } from "@/lib/outsoleAnalysis";
import { SITE_ORIGIN } from "@/lib/oauthConfig";
import type { KakaoShareParams } from "@/types/kakaoShareParams";

export function buildOutsoleShare(left: FootAnalysisResult, right: FootAnalysisResult): KakaoShareParams {
  const analysisUrl = new URL("/shoe/outsole", SITE_ORIGIN).href;
  const link = { mobileWebUrl: analysisUrl, webUrl: analysisUrl };

  return {
    objectType: "feed",
    content: {
      title: "ShoePlan 아웃솔 분석 결과 (베타)",
      description: `왼쪽 신발은 '${OUTSOLE_CLASS_LABEL[left.className]}', 오른쪽 신발은 '${OUTSOLE_CLASS_LABEL[right.className]}' 입니다.`,
      imageUrl: new URL("/rootImage.png", SITE_ORIGIN).href,
      link,
    },
    buttons: [{ title: "나도 분석하기", link }],
  };
}
