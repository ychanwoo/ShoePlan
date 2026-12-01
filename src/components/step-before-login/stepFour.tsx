"use client";
import Image from "next/image";
import LogoImg from "@/assets/logo.svg";
import { StepNavigationProps } from "@/types/StepNavigationProps";
import PrevBtn from "../button/PrevBtn";
import NextBtn from "../button/NextBtn";
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { shoeType } from "@/types/shoeType";
import { getSurveyData, setSurveyData, SurveyData } from "@/lib/surveyStorage";
import RecommendStepModal from "../common/RecommendStepModal";

const brands = [
  "Nike",
  "Adidas",
  "Puma",
  "New Balance",
  "Asics",
  "Mizuno",
  "Hoka",
  "Saucony",
  "On",
];

//* 브랜드에 따른 모델 리스트
const models: Record<string, string[]> = {
  Nike: ["Pegasus", "Vomero", "Zoom Fly", "Vaporfly", "Alphafly"],
  Adidas: [
    "Supernova Rise",
    "Adizero Boston",
    "Adizero Adios Pro 3",
    "Adizero EVO SL",
    "Adizero Adios Pro 4",
  ],
  Puma: [
    "Velocity Nitro",
    "Deviate Nitro",
    "Deviate Nitro Elite",
    "Fast-R Nitro Elite",
  ],
  "New Balance": [
    "Fresh Foam X 1080",
    "FuelCell SC Trainer",
    "FuelCell Rebel",
    "FuelCell SC Elite",
    "FuelCell SC Pacer",
  ],
  Asics: ["Gel-Kayano", "Novablast", "Superblast", "Magic Speed", "Metaspeed"],
  Mizuno: [
    "Wave Inspire",
    "Neo Vista",
    "Wave Rebellion Flash 2",
    "Wave Rebellion Pro 2",
  ],
  Hoka: ["Bondi", "Clifton", "Mach X2", "Skyward X", "Mach 6", "Rocket X2"],
  Saucony: ["Endorphin Speed 4", "Endorphin Pro 4", "Endorphin Elite"],
  On: [
    "Cloudmonster",
    "Cloudmonster Hyper",
    "Cloudsurfer Next",
    "Cloudboom Max",
    "Cloudboom Strike",
  ],
};

export default function StepFourPage({ onNext, onPrev }: StepNavigationProps) {
  const [open, setOpen] = useState<shoeType>(null);

  const saved: SurveyData = getSurveyData();
  const [value, setValue] = useState({
    brand: saved.shoeBrand || "",
    model: saved.shoeModel || "",
  });
  const [modalConfig, setModalConfig] = useState({
    isOpen: false,
    message: "",
  });

  const handleNext = () => {
    if (!value.brand || !value.model) {
      setModalConfig({
        isOpen: true,
        message: "러닝화를 선택해 주세요 ⚠️",
      });
      return;
    }
    onNext();
  };

  const closeModal = () => {
    setModalConfig({ isOpen: false, message: "" });
  };

  const handleSelect = (key: "brand" | "model", item: string) => {
    setValue((prev) => ({
      ...prev,
      [key]: item,
      ...(key === "brand" ? { model: "" } : {}), // 브랜드 바꾸면 모델 초기화
    }));

    // sessionStorage 업데이트
    if (key === "brand") {
      setSurveyData({ shoeBrand: item, shoeModel: "" });
    } else {
      setSurveyData({ shoeModel: item });
    }
    setOpen(null);
  };

  return (
    <>
      {/* 상단 로고 이미지 */}
      <div>
        <Image
          src={LogoImg}
          alt="ShoePlan"
          width={100}
          height={100}
          className="ml-3"
        />
      </div>

      {/* Process */}
      <div className="text-[#CBD5E1] flex gap-x-5 text-xl ml-7 mt-5 mb-10">
        <h2>Process</h2>
        <div aria-hidden="true">●●●●○</div>
        <span className="sr-only">4단계 / 총 5단계</span>
      </div>

      {/* Running Shoe Selection 설명 */}
      <div className="text-[#CBD5E1] ml-7">
        <h3 className="text-xl mb-3">Running Shoe Selection</h3>
        <p>현재 신고 있는 러닝화는요?</p>
        <p>모델을 알면 더 정확하게 계산할 수 있어요</p>
      </div>

      <div className="text-[#CBD5E1] mt-20 space-y-20">
        {/* Brand 선택 */}
        <div className="ml-7 flex items-center justify-between gap-3 w-[calc(100%_-_3.5rem)] max-w-75 text-[#CBD5E1]">
          <span className="text-xl">Brand</span>
          <button
            className="flex items-center gap-2 border-b border-[#CBD5E1] w-40 justify-center"
            onClick={() => setOpen("brand")}
          >
            <span>{value.brand || "Select"}</span>
            <ChevronDown className="text-[#CBD5E1] shrink-0" />
          </button>
        </div>

        {/* Model 선택 */}
        <div className="ml-7 flex items-center justify-between gap-3 w-[calc(100%_-_3.5rem)] max-w-75 text-[#CBD5E1]">
          <span className="text-xl">Model</span>
          <button
            disabled={!value.brand}
            className="flex items-center gap-2 border-b border-[#CBD5E1] w-40 justify-center disabled:text-[#cbd5e149]"
            onClick={() => setOpen("model")}
          >
            <span>{value.model || "Select"}</span>
            <ChevronDown className="text-[#CBD5E1] shrink-0" />
          </button>
        </div>
      </div>

      {/* 버튼 영역 - 화면 하단에 좌우 배치 */}
      <div className="shoeplan-step-actions flex justify-between px-8">
        <PrevBtn onClick={onPrev}>← Prev</PrevBtn>
        <NextBtn onClick={handleNext}>Next →</NextBtn>
      </div>

      <RecommendStepModal
        isOpen={modalConfig.isOpen}
        message={modalConfig.message}
        onClose={closeModal}
      />

      {/* Brand Modal */}
      {open && (
        <div className="fixed inset-0 bg-black/50 text-[#CBD5E1] flex items-end z-50 max-w-110 mx-auto">
          <div className="w-full bg-[#27323A] rounded-t-2xl p-6">
            {/* Title */}
            <h2 className="text-lg font-semibold mb-4 capitalize">
              Select {open}
            </h2>

            {/* List */}
            <div className="max-h-80 overflow-y-auto space-y-3">
              {(open === "brand" ? brands : models[value.brand] || []).map(
                (item) => (
                  <button
                    key={item}
                    onClick={() => handleSelect(open, item)}
                    className={`w-full text-left px-4 py-3 rounded-xl transition
                ${
                  value[open] === item
                    ? "bg-white text-black"
                    : "bg-[#1E293B] hover:bg-[#334155]"
                }`}
                  >
                    {item}
                  </button>
                ),
              )}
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
