"use client";

import HeaderBar from "@/components/common/HeaderBar";
import Loading from "@/components/common/Loading";
import TabBar from "@/components/common/TabBar";
import {
  clearLegacyOutsoleResult,
  type FootAnalysisResult,
  OUTSOLE_CLASS_LABEL,
  OUTSOLE_RESULT_COPY,
  type OutsoleAnalysisResult,
} from "@/lib/outsoleAnalysis";
import { buildOutsoleShare } from "@/lib/outsoleShare";
import type { KakaoShareParams } from "@/types/kakaoShareParams";
import { AlertTriangle, House, Share, Sparkles } from "lucide-react";
import Link from "next/link";
import Script from "next/script";
import { useEffect, useRef, useState } from "react";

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

function formatConfidence(confidence: number | null) {
  if (confidence === null) return "확인 필요";

  return `${Math.round(confidence * 100)}%`;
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

  return (
    <section className="shoeplan-card rounded-2xl bg-[#242E35] p-4">
      {imageUrl && !photoFailed ? (
        <div className="mb-4 overflow-hidden rounded-2xl bg-[#1B242C]">
          {/* Uploaded outsole image from Supabase Storage. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            alt={`${title} 아웃솔 이미지`}
            className="h-52 w-full object-cover"
            src={imageUrl}
            referrerPolicy="no-referrer"
            onError={() => {
              setPhotoFailed(true);
              onPhotoError();
            }}
          />
        </div>
      ) : (
        <button type="button" onClick={onPhotoRetry} className="mb-4 block min-h-10 text-sm text-[#CBD5E1] underline underline-offset-4">
          {title} 사진 다시 불러오기
        </button>
      )}
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs text-[#94A3B8]">{title}</p>
          <h2 className="mt-2 text-lg font-bold text-white">
            {OUTSOLE_CLASS_LABEL[result.className]}
          </h2>
        </div>
        <div className="rounded-2xl bg-[#1B242C] px-3 py-2 text-right">
          <p className="text-[11px] text-[#94A3B8]">신뢰도</p>
          <p className="mt-1 text-sm font-semibold text-[#1E7F4F]">
            {formatConfidence(result.confidence)}
          </p>
        </div>
      </div>
      <p className="mt-5 text-sm leading-6 text-white">{copy.summary}</p>
      <p className="mt-3 text-sm leading-6 text-[#2BE7A7]">
        추천 유형: {copy.shoeType}
      </p>
      <p className="mt-3 text-sm leading-6 text-[#CBD5E1]">
        {copy.recommendation}
      </p>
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

  if (completedRequest < 0) return <Loading />;

  if (!result) {
    return (
      <>
        <HeaderBar title="Result" hideBackBtn />
        <div className="flex h-[calc(100vh-11vh)] flex-col items-center justify-center gap-4 px-6 text-center text-[#CBD5E1]">
          <AlertTriangle className="text-[#94A3B8]" size={34} />
          <p className="text-white">{error || "저장된 분석 결과가 없어요."}</p>
          {error && <button type="button" onClick={retryPhotos} className="min-h-11 underline">결과 다시 불러오기</button>}
          <Link
            className="flex min-h-11 min-w-29 items-center justify-center rounded-2xl bg-[#1E7F4F] px-5 text-sm text-white"
            href="/shoe/outsole"
          >
            다시 분석하기
          </Link>
        </div>
        <TabBar />
      </>
    );
  }

  return (
    <>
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
      <HeaderBar title="Result" hideBackBtn />

      <div className="h-[calc(100vh-11vh)] overflow-y-auto px-5 pt-7 pb-32 text-[#CBD5E1]">
        <div className="mx-auto flex w-full max-w-92.5 flex-col gap-5">
          <section className="text-center">
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[#1E7F4F]/20 text-[#1E7F4F]">
              <Sparkles size={22} />
            </div>
            <p className="text-sm text-[#94A3B8]">Outsole Analysis</p>
            <h1 className="mt-2 text-xl font-bold text-white">
              아웃솔 분석 결과
            </h1>
          </section>

          <FootResultCard
            key={`left-${completedRequest}`}
            imageUrl={result.leftImageUrl}
            onPhotoError={refreshExpiredPhotos}
            onPhotoRetry={retryPhotos}
            result={result.left}
            title="왼쪽 신발"
          />
          <FootResultCard
            key={`right-${completedRequest}`}
            imageUrl={result.rightImageUrl}
            onPhotoError={refreshExpiredPhotos}
            onPhotoRetry={retryPhotos}
            result={result.right}
            title="오른쪽 신발"
          />

          <div className="mx-auto flex w-full max-w-74 flex-wrap justify-center gap-3 pt-2">
            <button
              className="flex min-h-11 min-w-29 items-center justify-center rounded-2xl bg-[#6B7280] px-4 text-sm text-white hover:bg-[#6b7280cc]"
              onClick={shareToKakao}
              type="button"
            >
              <Share className="mr-1" size={15} />
              Share
            </button>
            <Link
              className="flex min-h-11 min-w-29 items-center justify-center rounded-2xl bg-[#1E7F4F] px-4 text-sm font-light text-white hover:bg-[#196e43]"
              href="/home"
            >
              <House className="mr-1" size={15} />
              Home
            </Link>
          </div>
        </div>
      </div>

      <TabBar />
    </>
  );
}
