"use client";

import { ArrowLeft } from "lucide-react";
import { useRouter } from "next/navigation";

export default function BackButton() {
  const router = useRouter();

  return (
    <button
      type="button"
      onClick={() => router.back()}
      aria-label="이전 화면"
      className="shoeplan-icon-button"
    >
      <ArrowLeft className="w-5 h-5" />
    </button>
  );
}
