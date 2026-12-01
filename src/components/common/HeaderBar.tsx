"use client";

import { ArrowLeft, InfoIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { InfoPopover } from "../homeTab/InfoPopover";

export interface HeaderBarProps {
  title: string;
  showInfo?: boolean;
  hideBackBtn?: boolean;
}

export default function HeaderBar({
  title,
  showInfo,
  hideBackBtn,
}: HeaderBarProps) {
  const router = useRouter();
  return (
    <header className="w-full min-h-17 pt-3 shrink-0 bg-[#2F3A43]">
      {/* 상단 바 */}
      <div className="relative flex items-center justify-between px-3 h-14 text-[#CBD5E1]">
        {/* 왼족 */}
        <div className="flex items-center">
          {!hideBackBtn && (
            <button
              type="button"
              onClick={() => router.back()}
              aria-label="이전 화면"
              className="shoeplan-icon-button"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}
          <span className="text-sm font-medium absolute left-1/2 -translate-x-1/2">
            {title}
          </span>
        </div>
        {/* Home 전용 InfoIcon */}
        {showInfo && (
          <InfoPopover>
            <InfoIcon className="w-5 h-5" />
          </InfoPopover>
        )}
      </div>

      {/* header 하단 구분선 */}
      <div className="h-px bg-[#242E35]" />
    </header>
  );
}
