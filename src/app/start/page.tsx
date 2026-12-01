"use client";
import Image from "next/image";
import LogoImg from "@/assets/logo.svg";
import MainBtn from "@/components/button/MainBtn";

export default function StartPage() {
  const handleStart = () => {
    sessionStorage.removeItem("previewImage");
  };
  return (
    <>
      <div className="pt-30 flex justify-center">
        <Image src={LogoImg} alt="ShoePlan" width={300} height={300} />
      </div>

      <div className="text-center">
        <p className="text-[#8ad3ac] font-bold text-[22px]">
          러닝화, 아직 신어도 될까요?
        </p>
        <p className="text-white pt-5 text-sm">
          지금 교체 시기를 확인해 보세요
        </p>
      </div>

      <div className="flex justify-center px-4 pb-8 pt-[25vh]">
        <MainBtn href="/steps" onClick={handleStart}>
          교체 타이밍 확인하기 →
        </MainBtn>
      </div>
    </>
  );
}
