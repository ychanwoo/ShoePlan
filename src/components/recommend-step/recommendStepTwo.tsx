"use client";

import { useState } from "react";
import PrevBtn from "../button/PrevBtn";
import NextBtn from "../button/NextBtn";
import { StepNavigationProps } from "@/types/StepNavigationProps";
import RecommendStepModal from "../common/RecommendStepModal";

interface Props extends StepNavigationProps {
  onSelect: (values: string[]) => void;
}

const options = [
  { id: 1, label: "쿠션이 부족했다" },
  { id: 2, label: "쿠션이 너무 말랑했다" },
  { id: 3, label: "발볼이 좁았다" },
  { id: 4, label: "발볼이 넓었다" },
  { id: 5, label: "발목 안정감이 부족했다" },
  { id: 6, label: "무게가 무거웠다" },
  { id: 7, label: "반발력이 아쉬웠다" },
  { id: 8, label: "착·탈이 불편했다" },
];

export default function RecommendStepTwoPage({
  onPrev,
  onNext,
  onSelect,
}: Props) {
  const [selected, setSelected] = useState<number[]>([]);
  const [modalConfig, setModalConfig] = useState({
    isOpen: false,
    message: "",
  });

  const handleNext = () => {
    if (selected.length === 0) {
      setModalConfig({
        isOpen: true,
        message: "아쉬운 점을 1개 이상 선택해 주세요 ⚠️",
      });
      return;
    }
    const selectedLabels = options
      .filter((opt) => selected.includes(opt.id))
      .map((opt) => opt.label);
    onSelect(selectedLabels);
    onNext();
  };

  const closeModal = () => {
    setModalConfig({ isOpen: false, message: "" });
  };

  return (
    <>
      <div className="pt-5 pb-25 h-[calc(100dvh-11vh)] overflow-y-auto">
        <p className="text-center text-[#CBD5E1] text-sm pt-10">
          러닝 스타일에 맞는 추천을 위해 몇 가지만 선택해 주세요
        </p>
        {/* Process */}
        <div className="text-[#CBD5E1] flex gap-x-5 text-xl ml-10 mt-15 mb-8">
          <h2>Process</h2>
          <div>●●○</div>
        </div>

        {/* Current Shoe - Cons */}
        <div className="text-[#CBD5E1] ml-10">
          <h3 className="text-xl mb-3">Current Shoe - Cons</h3>
          <p>현재 신고있는 러닝화에서</p>
          <p>아쉬운 점을 골라주세요 (복수 선택 가능)</p>
        </div>

        {/* data input */}
        <div className="pl-10 pt-15 space-y-5">
          {options.map((option) => (
            <label
              key={option.id}
              className="flex items-center gap-3 text-[#CBD5E1] cursor-pointer"
            >
              <input
                type="checkbox"
                checked={selected.includes(option.id)}
                onChange={() =>
                  setSelected((prev) =>
                    prev.includes(option.id)
                      ? prev.filter((id) => id !== option.id)
                      : [...prev, option.id],
                  )
                }
                className="w-5 h-5 accent-[#8ad3ac]"
              />

              <span>{option.label}</span>
            </label>
          ))}
        </div>

        {/* 버튼 영역 - 화면 하단에 좌우 배치 */}
        <div className="flex justify-between px-8 mt-45">
          <PrevBtn onClick={onPrev}>← Prev</PrevBtn>
          <NextBtn onClick={handleNext}>Next →</NextBtn>
        </div>
      </div>

      <RecommendStepModal
        isOpen={modalConfig.isOpen}
        message={modalConfig.message}
        onClose={closeModal}
      />
    </>
  );
}
