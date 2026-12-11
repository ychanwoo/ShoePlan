"use client";

import { WheelEvent, useEffect, useRef, useState } from "react";
import Picker from "react-mobile-picker";
import { StepNavigationProps } from "@/types/StepNavigationProps";
import NextBtn from "../button/NextBtn";
import { getSurveyData, setSurveyData } from "@/lib/surveyStorage";
import RecommendStepModal from "../common/RecommendStepModal";

const heights = Array.from({ length: 101 }, (_, i) => i + 130); // 130~230
const weights = Array.from({ length: 101 }, (_, i) => i + 40); // 40~140

export default function StepOnePage({ onNext }: StepNavigationProps) {
  const saved = getSurveyData();
  const lastWheelAt = useRef(0);

  const [value, setValue] = useState({
    height: saved.height || 160,
    weight: saved.weight || 50,
  });

  const [open, setOpen] = useState<"height" | "weight" | null>(null);
  const [modalConfig, setModalConfig] = useState({
    isOpen: false,
    message: "",
  });

  const handleNext = () => {
    if (!value.height || !value.weight) {
      setModalConfig({
        isOpen: true,
        message: "신체정보를 입력해 주세요 ⚠️",
      });
      return;
    }
    setSurveyData(value);
    onNext();
  };

  const closeModal = () => {
    setModalConfig({ isOpen: false, message: "" });
  };

  //* 값 바뀔때마다 sessionStorage에 저장
  const handleChange = (key: "height" | "weight", val: number) => {
    setValue((prev) => ({ ...prev, [key]: val }));
    setSurveyData({ [key]: val });
  };

  const handlePickerWheel = (
    event: WheelEvent<HTMLDivElement>,
    key: "height" | "weight",
  ) => {
    const now = Date.now();
    if (now - lastWheelAt.current < 80) return;
    lastWheelAt.current = now;

    const options = key === "height" ? heights : weights;
    const currentIndex = options.indexOf(value[key]);
    if (currentIndex === -1) return;

    const direction = event.deltaY > 0 ? 1 : -1;
    const nextIndex = Math.min(
      Math.max(currentIndex + direction, 0),
      options.length - 1,
    );

    if (nextIndex !== currentIndex) {
      handleChange(key, options[nextIndex]);
    }
  };

  // * Bottom sheet 열릴 떄 body 스크롤 방지
  useEffect(() => {
    if (open) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "unset";
    }
    return () => {
      document.body.style.overflow = "unset";
    };
  }, [open]);

  return (
    <>


      {/* Height / Weight 설명 */}
      <div className="text-[#CBD5E1] ml-7">
        <h3 className="text-xl mb-3">Height / weight</h3>
        <p>체중과 체형은 러닝화 마모에 영향을 줘요</p>
        <p>정확하지 않아도 괜찮아요</p>
      </div>

      {/* data input */}
      <div className="text-[#CBD5E1] mt-20 space-y-20">
        {/* Height */}
        <div className="ml-7 flex items-center justify-between gap-3 w-[calc(100%_-_3.5rem)] max-w-75">
          <span className="text-xl">Height</span>

          <button
            onClick={() => setOpen("height")}
            className="flex items-center gap-2 border-b border-[#CBD5E1] w-24 justify-center"
          >
            <span>{value.height}</span>
            <span>cm</span>
          </button>
        </div>

        {/* Weight */}
        <div className="ml-7 flex items-center justify-between gap-3 w-[calc(100%_-_3.5rem)] max-w-75">
          <span className="text-xl">Weight</span>

          <button
            onClick={() => setOpen("weight")}
            className="flex items-center gap-2 border-b border-[#CBD5E1] w-24 justify-center"
          >
            <span>{value.weight}</span>
            <span>kg</span>
          </button>
        </div>
      </div>

      {/* Next 버튼 */}
      <div className="shoeplan-step-actions flex justify-end px-8">
        <NextBtn onClick={handleNext}>Next →</NextBtn>
      </div>

      <RecommendStepModal
        isOpen={modalConfig.isOpen}
        message={modalConfig.message}
        onClose={closeModal}
      />

      {/* Bottom Sheet + Picker */}
      {open && (
        <div className="shoeplan-sheet-overlay fixed inset-0 z-50 mx-auto flex items-end overscroll-none text-[#CBD5E1]">
          <button type="button" aria-label="선택창 닫기" tabIndex={-1} className="absolute inset-0"
            onClick={() => setOpen(null)} />
          <div className="relative w-full bg-[#27323A] rounded-t-2xl p-6">
            <div onWheel={(event) => handlePickerWheel(event, open)}>
              <Picker
                value={{ [open]: value[open] }}
                onChange={(v) => handleChange(open, Number(v[open]))}
              >
                <Picker.Column name={open}>
                  {(open === "height" ? heights : weights).map((n) => (
                    <Picker.Item key={n} value={n}>
                      {n}
                    </Picker.Item>
                  ))}
                </Picker.Column>
              </Picker>
            </div>

            <button
              className="mt-6 w-full bg-white text-black py-3 rounded-xl hover:bg-[#ffffffcd]"
              onClick={() => setOpen(null)}
            >
              확인
            </button>
          </div>
        </div>
      )}
    </>
  );
}
