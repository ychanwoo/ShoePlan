"use client";

import LogoImg from "@/assets/logo.svg";
import Image from "next/image";
import { StepNavigationProps } from "@/types/StepNavigationProps";
import NextBtn from "../button/NextBtn";
import PrevBtn from "../button/PrevBtn";
import { useState } from "react";
import { getSurveyData, setSurveyData } from "@/lib/surveyStorage";
import RecommendStepModal from "../common/RecommendStepModal";

const options = [
  "50km 미만",
  "50~100km",
  "100~200km",
  "200~300km",
  "300km 이상",
  "직접입력",
];

export default function StepTwoPage({ onNext, onPrev }: StepNavigationProps) {
  // sessionStorage 초기값 불러오기
  const saved = getSurveyData();
  const initialSelected = options.includes(saved.runningDistance || "")
    ? saved.runningDistance!
    : null;

  const [selected, setSelected] = useState<string | null>(initialSelected);
  const [customKm, setCustomKm] = useState(
    initialSelected === "직접입력" && saved.runningDistanceCustom
      ? saved.runningDistanceCustom
      : "",
  );

  const [modalConfig, setModalConfig] = useState({
    isOpen: false,
    message: "",
  });

  const handleNext = () => {
    if (!selected || (selected === "직접입력" && !customKm)) {
      setModalConfig({
        isOpen: true,
        message: "거리를 선택해 주세요 ⚠️",
      });
      return;
    }
    onNext();
  };

  const closeModal = () => {
    setModalConfig({ isOpen: false, message: "" });
  };

  // 선택 시 sessionStorage에 저장
  const handleSelect = (option: string) => {
    setSelected(option);

    if (option === "직접입력") {
      // 직접입력 선택 시 custom값도 저장
      setSurveyData({
        runningDistance: option,
        runningDistanceCustom: customKm,
      });
    } else {
      setCustomKm("");
      setSurveyData({ runningDistance: option, runningDistanceCustom: "" });
    }
  };

  // 직접입력 값 변경 시 sessionStorage 업데이트
  const handleCustomChange = (value: string) => {
    setCustomKm(value);
    if (selected === "직접입력") {
      setSurveyData({ runningDistanceCustom: value });
    }
  };

  return (
    <>
      <div>
        <Image
          src={LogoImg}
          alt="ShoePlan"
          width={100}
          height={100}
          className="ml-3"
        />
      </div>

      <div className="text-[#CBD5E1] flex gap-x-5 text-xl ml-7 mt-5 mb-10">
        <h2>Process</h2>
        <div aria-hidden="true">●●○○○</div>
        <span className="sr-only">2단계 / 총 5단계</span>
      </div>

      <div className="text-[#CBD5E1] ml-7">
        <h3 className="text-xl mb-3">Running Distance</h3>
        <p>한 달에 얼마나 달리시나요?</p>
        <p>대략적인 거리만 알아도 충분해요</p>
      </div>

      <div className="pl-7 pt-15 space-y-5">
        {options.map((option) => (
          <label
            key={option}
            className="flex items-center gap-3 text-[#CBD5E1] cursor-pointer"
          >
            <input
              type="checkbox"
              name="distance"
              checked={selected === option}
              onChange={() => handleSelect(option)}
              className="w-5 h-5 accent-[#8ad3ac]"
            />

            <span className="flex items-center gap-2">
              {option === "직접입력" ? (
                <>
                  직접입력
                  <input
                    type="number"
                    placeholder="____"
                    disabled={selected !== "직접입력"}
                    value={customKm}
                    onChange={(e) => {
                      let value = e.target.value;
                      value = value.replace(/[^0-9]/g, "");
                      if (value.startsWith("0")) {
                        value = value.replace(/^0+/, "");
                      }
                      handleCustomChange(value);
                    }}
                    className="w-20 bg-transparent border-b border-gray-400 text-white text-center outline-none disabled:opacity-40"
                  />
                  km
                </>
              ) : (
                option
              )}
            </span>
          </label>
        ))}
      </div>

      <div className="shoeplan-step-actions flex justify-between px-8">
        <PrevBtn onClick={onPrev}>← Prev</PrevBtn>
        <NextBtn onClick={handleNext}>Next →</NextBtn>
      </div>

      <RecommendStepModal
        isOpen={modalConfig.isOpen}
        message={modalConfig.message}
        onClose={closeModal}
      />
    </>
  );
}
