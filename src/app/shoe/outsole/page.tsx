"use client";

import { OUTSOLE_BUSY_MESSAGE, OUTSOLE_TIMEOUT_MESSAGE, type OutsoleSide } from "@/lib/outsoleAnalysis";
import { ArrowLeftRight, Camera, Info, LoaderCircle, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ChangeEvent, useEffect, useRef, useState } from "react";
import {
  outsolePairClass,
  outsolePhotoClass,
  outsolePrimaryClass,
  OutsoleScreen,
  outsoleTextActionClass,
} from "./OutsoleScreen";

interface AnalyzeResponse {
  success?: boolean;
  error?: string;
  retakeSides?: OutsoleSide[];
}

interface UploadState {
  file: File | null;
  name: string;
  preview: string | null;
  processing: boolean;
  error: string;
}

const EMPTY_UPLOAD: UploadState = { file: null, name: "", preview: null, processing: false, error: "" };
const SIDES = ["left", "right"] as const;
const SIDE_LABEL = { left: "왼쪽", right: "오른쪽" };

async function readJsonResponse(response: Response): Promise<AnalyzeResponse> {
  if (response.status === 504) return { error: OUTSOLE_TIMEOUT_MESSAGE };
  if (response.status === 413) return { error: "이미지 용량이 너무 큽니다. 사진을 조금 작게 줄여 다시 시도해주세요." };

  try {
    return (await response.json()) as AnalyzeResponse;
  } catch {
    return {};
  }
}

export default function OutsolePage() {
  const router = useRouter();
  const [uploads, setUploads] = useState({ left: EMPTY_UPLOAD, right: EMPTY_UPLOAD });
  const uploadsRef = useRef(uploads);
  const selection = useRef({ left: 0, right: 0 });
  const [retakeSides, setRetakeSides] = useState<OutsoleSide[]>([]);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const pendingSelections = selection.current;
    return () => {
      for (const side of SIDES) {
        pendingSelections[side]++;
        const preview = uploadsRef.current[side].preview;
        if (preview) URL.revokeObjectURL(preview);
      }
    };
  }, []);

  function updateUpload(side: OutsoleSide, upload: UploadState) {
    const previous = uploadsRef.current[side].preview;
    uploadsRef.current = { ...uploadsRef.current, [side]: upload };
    setUploads(uploadsRef.current);
    if (previous && previous !== upload.preview) URL.revokeObjectURL(previous);
  }

  async function selectFile(side: OutsoleSide, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = "";
    const version = ++selection.current[side];
    setError("");
    updateUpload(side, { ...uploadsRef.current[side], processing: true, error: "" });
    try {
      const { compressImageForAnalyze } = await import("./compressImage");
      const compressed = await compressImageForAnalyze(file);
      if (selection.current[side] !== version) return;
      updateUpload(side, {
        file: compressed,
        name: file.name,
        preview: URL.createObjectURL(compressed),
        processing: false,
        error: "",
      });
      setRetakeSides((current) => current.filter((item) => item !== side));
    } catch {
      if (selection.current[side] !== version) return;
      updateUpload(side, {
        ...uploadsRef.current[side],
        processing: false,
        error: "사진을 읽을 수 없어요. 다른 사진을 선택해주세요.",
      });
    }
  }

  function resetUpload(side: OutsoleSide) {
    selection.current[side]++;
    updateUpload(side, EMPTY_UPLOAD);
    setRetakeSides((current) => current.filter((item) => item !== side));
    setError("");
  }

  const processing = SIDES.some((side) => uploads[side].processing);
  const bothSelected = Boolean(uploads.left.file && uploads.right.file);
  const canSwap = bothSelected && !processing && !submitting;
  const canAnalyze = canSwap && !retakeSides.length && !SIDES.some((side) => uploads[side].error);
  const canRetry = error === OUTSOLE_TIMEOUT_MESSAGE || error === OUTSOLE_BUSY_MESSAGE;

  function swapUploads() {
    if (!canSwap) return;
    const { left, right } = uploadsRef.current;
    uploadsRef.current = { left: right, right: left };
    setUploads(uploadsRef.current);
    setRetakeSides((current) => current.map((side) => side === "left" ? "right" : "left"));
    setError("");
  }

  async function analyze() {
    const { left, right } = uploadsRef.current;
    if (!canAnalyze || left.processing || right.processing || !left.file || !right.file) return;
    setSubmitting(true);
    setError("");

    try {
      const formData = new FormData();
      formData.append("leftImage", left.file);
      formData.append("rightImage", right.file);
      const response = await fetch("/api/outsole/analyze", { method: "POST", body: formData });
      const data = await readJsonResponse(response);

      if (response.status === 422 && data.retakeSides?.length) {
        setRetakeSides(data.retakeSides);
      } else if (response.ok && data.success) {
        router.push("/shoe/outsole/result");
        return;
      } else {
        setError(data.error ?? "분석을 완료하지 못했어요. 잠시 후 다시 시도해주세요.");
      }
    } catch {
      setError("분석을 완료하지 못했어요. 잠시 후 다시 시도해주세요.");
    }

    setSubmitting(false);
  }

  return (
    <OutsoleScreen title="Outsole Analysis">
      <h1 className="sr-only">Outsole Analysis</h1>
      <section className="break-keep" aria-labelledby="outsole-photo-tips">
        <h2 id="outsole-photo-tips" className="text-sm font-semibold text-slate-100">촬영 안내</h2>
        <p className="mt-1.5 text-sm leading-6 text-slate-300">
          밝은 곳에서 밑창 전체가 보이도록 정면에서 찍어주세요.
        </p>
        <p className="text-sm leading-6 text-slate-300">
          왼쪽과 오른쪽을 한 장씩 올려주세요. 좌우가 바뀌면 결과가 달라질 수 있어요.
        </p>
      </section>

      <div className={`mt-3 ${outsolePairClass}`} aria-label="좌우 밑창 사진">
        {SIDES.map((side) => (
          <UploadSlot
            key={side}
            label={SIDE_LABEL[side]}
            upload={uploads[side]}
            needsRetake={retakeSides.includes(side)}
            disabled={submitting}
            onChange={(event) => void selectFile(side, event)}
            onReset={() => resetUpload(side)}
          />
        ))}
      </div>

      <div className="mt-3 flex flex-col items-center gap-2">
        {bothSelected && (
          <button className={outsoleTextActionClass} disabled={!canSwap} onClick={swapUploads} type="button">
            <ArrowLeftRight aria-hidden="true" size={15} />
            좌우 바꾸기
          </button>
        )}
        {error && <p className="text-center text-sm leading-5 text-amber-200" role="alert">{error}</p>}
        <button className={outsolePrimaryClass} disabled={!canAnalyze} onClick={analyze} type="button">
          {submitting && <LoaderCircle aria-hidden="true" className="animate-spin" size={17} />}
          {submitting ? "분석 중…" : canRetry ? "다시 시도하기" : "분석하기"}
        </button>
        {submitting && <p className="text-sm text-slate-300" role="status">밑창 사진 두 장을 분석하고 있어요.</p>}
        <Link className={outsoleTextActionClass} href="/shoe/outsole/result">최근 결과 보기</Link>
      </div>

      <aside className="mt-3 flex gap-2.5 border-t border-white/10 px-1 pt-3.5 break-keep">
        <Info aria-hidden="true" className="mt-0.5 shrink-0 text-[#A6DDBE]" size={16} />
        <div>
          <h2 className="text-sm font-semibold text-slate-100">바깥쪽 마모</h2>
          <p className="mt-1 text-sm leading-6 text-slate-300">
            달릴 때 뒤꿈치 바깥쪽이 먼저 닿는 경우가 있어요. 이 때문에 밑창 바깥쪽에 자연스럽게 마모가 생길 수 있어요.
          </p>
        </div>
      </aside>
    </OutsoleScreen>
  );
}

function UploadSlot({
  label, upload, needsRetake, disabled, onChange, onReset,
}: {
  label: string;
  upload: UploadState;
  needsRetake: boolean;
  disabled: boolean;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onReset: () => void;
}) {
  const action = needsRetake || upload.error ? "사진 다시 올리기" : upload.preview ? "사진 변경" : "사진 추가";
  return (
    <section className="min-w-0 text-center" aria-label={`${label} 신발`}>
      <h2 className="mb-2 text-sm font-semibold text-slate-100">{label}</h2>
      <div className="relative">
        <label className={`group relative block rounded-xl focus-within:ring-2 focus-within:ring-emerald-300 focus-within:ring-offset-2 focus-within:ring-offset-[#242E35] ${disabled ? "" : "cursor-pointer"}`}>
          <input
            accept="image/*"
            aria-label={`${label} ${action}`}
            className="sr-only"
            disabled={disabled}
            onChange={onChange}
            type="file"
          />
          <span className={`${outsolePhotoClass} relative aspect-[3/4] border ${needsRetake ? "border-amber-300/45" : "border-white/10"}`}>
            {upload.preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img alt={`${label} 신발 아웃솔 이미지`} className="h-full w-full object-contain" src={upload.preview} />
            ) : (
              <Camera aria-hidden="true" className="text-slate-400" size={25} strokeWidth={1.5} />
            )}
          </span>
          <span className="flex min-h-11 items-center justify-center px-1 text-sm font-medium text-slate-200 group-hover:underline">
            {action}
          </span>
        </label>
        {upload.preview && (
          <button
            aria-label={`${label} 사진 제거`}
            className="absolute top-0 right-0 grid size-11 place-items-center rounded-xl text-white hover:bg-black/25 disabled:opacity-50"
            disabled={disabled}
            onClick={onReset}
            type="button"
          >
            <span className="grid size-6 place-items-center rounded-full bg-black/60"><X aria-hidden="true" size={14} /></span>
          </button>
        )}
      </div>
      {upload.processing && <p className="text-xs text-slate-300" role="status">{label} 사진 처리 중…</p>}
      {upload.error ? (
        <p className="text-xs leading-5 text-amber-200" role="alert">{upload.error}</p>
      ) : needsRetake && (
        <p className="text-xs leading-5 text-amber-200" role="alert">{label} 밑창 전체가 보이게 다시 찍어주세요.</p>
      )}
      {upload.name && <span className="sr-only">{upload.name}</span>}
    </section>
  );
}
