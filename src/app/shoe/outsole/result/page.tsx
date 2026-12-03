"use client";

import {
  clearLegacyOutsoleResult,
  type FootAnalysisResult,
  OUTSOLE_CLASS_LABEL,
  OUTSOLE_RESULT_COPY,
  type OutsoleAnalysisResult,
} from "@/lib/outsoleAnalysis";
import { buildOutsoleShare } from "@/lib/outsoleShare";
import type { KakaoShareParams } from "@/types/kakaoShareParams";
import { LoaderCircle, Share } from "lucide-react";
import Link from "next/link";
import Script from "next/script";
import { useEffect, useRef, useState } from "react";
import {
  outsolePairClass,
  outsolePhotoClass,
  outsolePrimaryClass,
  OutsoleScreen,
  outsoleTextActionClass,
} from "../OutsoleScreen";

declare global {
  interface Window {
    Kakao: {
      init: (key: string) => void;
      isInitialized: () => boolean;
      Share: {
        sendDefault: (params: KakaoShareParams) => void;
      };
    };
  }
}

function confidenceAsPercent({ className, confidence }: FootAnalysisResult) {
  return className !== "unknown" && confidence !== null &&
    Number.isFinite(confidence) && confidence >= 0 && confidence <= 1
    ? Math.round(confidence * 100)
    : null;
}

function FootResultCard({
  imageUrl,
  onPhotoError,
  onPhotoRetry,
  result,
  title,
}: {
  imageUrl: string | null;
  onPhotoError: () => void;
  onPhotoRetry: () => void;
  result: FootAnalysisResult;
  title: string;
}) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const copy = OUTSOLE_RESULT_COPY[result.className];
  const confidencePercent = confidenceAsPercent(result);

  return (
    <section className="min-w-0 text-center" aria-label={`${title} 신발`}>
      <h2 className="mb-2 text-sm font-semibold text-slate-100">{title}</h2>
      <div className={`${outsolePhotoClass} aspect-[2/3]`}>
        {imageUrl && !photoFailed ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            alt={`${title} 신발 아웃솔 이미지`}
            className="h-full w-full object-contain"
            src={imageUrl}
            referrerPolicy="no-referrer"
            onError={() => {
              setPhotoFailed(true);
              onPhotoError();
            }}
          />
        ) : (
          <button type="button" onClick={onPhotoRetry} className={outsoleTextActionClass}>
            사진 다시 불러오기<span className="sr-only"> ({title})</span>
          </button>
        )}
      </div>
      <div className="mt-2.5 flex flex-wrap items-baseline justify-center gap-x-2 gap-y-0.5">
        <h3 className="break-keep text-base font-semibold text-white">{OUTSOLE_CLASS_LABEL[result.className]}</h3>
        {confidencePercent !== null && (
          <span className="whitespace-nowrap text-xs tabular-nums text-[#A6DDBE]">신뢰도 {confidencePercent}%</span>
        )}
      </div>
      <p className="mt-1 px-1 text-xs leading-5 break-keep text-slate-300">{copy}</p>
      {result.className === "unknown" && (
        <Link className={outsoleTextActionClass} href="/shoe/outsole">사진 다시 찍기</Link>
      )}
    </section>
  );
}

export default function OutsoleResultPage() {
  const [result, setResult] = useState<OutsoleAnalysisResult | null>(null);
  const [isKakaoLoaded, setIsKakaoLoaded] = useState(false);

  const [requestNumber, setRequestNumber] = useState(0);
  const [completedRequest, setCompletedRequest] = useState(-1);
  const [error, setError] = useState("");
  const autoRefreshUsed = useRef(false);

  useEffect(() => {
    clearLegacyOutsoleResult();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    async function loadResult() {
      try {
        const response = await fetch("/api/outsole/result", {
          cache: "no-store",
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        });
        if (response.status === 401) {
          if (!controller.signal.aborted) window.location.replace("/login");
          return;
        }
        if (!response.ok) throw new Error("Result unavailable");
        const data = (await response.json()) as { result: OutsoleAnalysisResult | null };
        if (!controller.signal.aborted) {
          setResult(data.result);
          setError("");
          setCompletedRequest(requestNumber);
        }
      } catch {
        if (!controller.signal.aborted) {
          setResult(null);
          setError("결과를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.");
          setCompletedRequest(requestNumber);
        }
      }
    }
    void loadResult();
    return () => controller.abort();
  }, [requestNumber]);

  const retryPhotos = () => setRequestNumber((request) => request + 1);

  const refreshExpiredPhotos = () => {
    if (autoRefreshUsed.current) return;
    autoRefreshUsed.current = true;
    retryPhotos();
  };

  const shareToKakao = () => {
    if (!isKakaoLoaded || !window.Kakao) {
      alert("공유 기능을 준비 중입니다. 잠시 후 다시 시도해주세요.");
      return;
    }
    if (result) window.Kakao.Share.sendDefault(buildOutsoleShare(result.left, result.right));
  };

  if (!result) {
    return (
      <OutsoleScreen title="Analysis Results">
        <h1 className="sr-only">아웃솔 분석 결과</h1>
        {completedRequest < 0 ? (
          <p className="mt-12 flex items-center justify-center gap-2 text-sm text-slate-300" role="status">
            <LoaderCircle aria-hidden="true" className="animate-spin" size={17} />
            분석 결과를 불러오는 중…
          </p>
        ) : (
          <div className="mt-12 flex flex-col items-center gap-3 text-center">
            <p className="text-slate-100" role={error ? "alert" : undefined}>
              {error || "저장된 분석 결과가 없어요."}
            </p>
            {error && (
              <button type="button" onClick={retryPhotos} className={outsoleTextActionClass}>
                결과 다시 불러오기
              </button>
            )}
            <Link className={outsolePrimaryClass} href="/shoe/outsole">분석하러 가기</Link>
          </div>
        )}
      </OutsoleScreen>
    );
  }

  return (
    <OutsoleScreen title="Analysis Results">
      <Script
        src="https://t1.kakaocdn.net/kakao_js_sdk/2.7.2/kakao.min.js"
        integrity="sha384-TiCUE00h649CAMonG018J2ujOgDKW/kVWlChEuu4jK2vxfAAD0eZxzCKakxg55G4"
        crossOrigin="anonymous"
        onReady={() => {
          if (!window.Kakao) return;

          if (window.Kakao.isInitialized()) {
            setIsKakaoLoaded(true);
            return;
          }

          const kakaoKey = process.env.NEXT_PUBLIC_KAKAO_JAVASCRIPT_KEY;
          if (kakaoKey) {
            window.Kakao.init(kakaoKey);
            setIsKakaoLoaded(true);
          } else {
            console.error("환경변수에 카카오 JS 키가 없습니다.");
          }
        }}
      />
      <h1 className="sr-only">아웃솔 분석 결과</h1>
      <div className={outsolePairClass} aria-label="좌우 아웃솔 비교">
        <FootResultCard
          key={`left-${completedRequest}`}
          imageUrl={result.leftImageUrl}
          onPhotoError={refreshExpiredPhotos}
          onPhotoRetry={retryPhotos}
          result={result.left}
          title="왼쪽"
        />
        <FootResultCard
          key={`right-${completedRequest}`}
          imageUrl={result.rightImageUrl}
          onPhotoError={refreshExpiredPhotos}
          onPhotoRetry={retryPhotos}
          result={result.right}
          title="오른쪽"
        />
      </div>

      <section className="mt-4 border-b border-white/10 px-1 pb-4 break-keep" aria-labelledby="outsole-result-guide">
        <h2 id="outsole-result-guide" className="text-sm font-semibold text-slate-100">결과 읽는 법</h2>
        <p className="mt-1.5 text-sm leading-6 text-slate-300">
          {[result.left, result.right].some((foot) => confidenceAsPercent(foot) !== null)
            ? "신뢰도는 밑창 사진이 해당 판정에 얼마나 부합하는지 모델이 매긴 점수예요. 사진 각도나 조명에 따라 달라질 수 있어요."
            : "밑창 사진을 바탕으로 한 참고 결과예요."}
        </p>
      </section>
      <div className="mt-4 flex flex-col items-center gap-1">
        <Link className={outsolePrimaryClass} href="/shoe/outsole">다시 분석하기</Link>
        <button className={outsoleTextActionClass} onClick={shareToKakao} type="button">
          <Share aria-hidden="true" size={15} />
          공유하기
        </button>
      </div>
    </OutsoleScreen>
  );
}
