"use client";

import { useState } from "react";

export interface ProfileDraft {
  nickname: string;
  motto: string;
}

interface ProfileEditorProps {
  initialDraft: ProfileDraft;
  defaultNickname: string;
  onNotice: (notice: string) => void;
}

export default function ProfileEditor({ initialDraft, defaultNickname, onNotice }: ProfileEditorProps) {
  const [inputNickname, setInputNickname] = useState(initialDraft.nickname);
  const [inputMotto, setInputMotto] = useState(initialDraft.motto);
  const [isSaving, setIsSaving] = useState(false);

  const handleSaveProfile = async () => {
    if (isSaving) return;
    setIsSaving(true);

    try {
      // 보낼 데이터 준비 (빈 문자열이면 null로 처리)
      const payload = {
        runner_nickname: inputNickname.trim() === "" ? null : inputNickname,
        motto: inputMotto.trim() === "" ? null : inputMotto,
      };

      // API로 데이터 전송
      const res = await fetch("/api/profileSave", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        onNotice("프로필이 저장되었습니다.");
      } else {
        const errorData = await res.json();
        onNotice(errorData.message || "저장에 실패했습니다.");
      }
    } catch (error) {
      console.error("Profile save error:", error);
      onNotice("서버 오류가 발생했습니다.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="mx-8 sm:mx-10 space-y-5">
      <div className="text-[#CBD5E1] flex flex-col gap-y-2">
        <label htmlFor="nickname" className="text-sm font-light">
          Your Runner Nickname
        </label>
        <input
          type="text"
          id="nickname"
          value={inputNickname}
          onChange={(e) => setInputNickname(e.target.value)}
          placeholder={defaultNickname}
          className="shoeplan-field w-52.5 max-w-full min-h-11 px-2 text-[#CBD5E1] text-center"
        />
      </div>
      {/* Motto */}
      <div className="text-[#CBD5E1] flex flex-col gap-y-2">
        <label htmlFor="motto" className="text-sm font-light">
          Your Motto
        </label>
        <div className="flex items-end justify-between gap-3">
          <div className="shoeplan-field flex min-h-17.5 w-52.5 min-w-0 items-center p-2 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#8ad3ac]">
            <textarea
              id="motto"
              rows={1}
              value={inputMotto}
              onChange={(event) => setInputMotto(event.target.value)}
              className="w-full resize-none bg-transparent text-center leading-6 text-[#CBD5E1] [field-sizing:content]"
            />
          </div>

          {/* 버튼 */}
          <button
            onClick={handleSaveProfile}
            disabled={isSaving}
            className={`text-white min-h-11 min-w-14 rounded-xl text-sm flex items-center justify-center shrink-0 ${
              isSaving
                ? "bg-gray-500 cursor-not-allowed"
                : "bg-[#1E7F4F] hover:bg-[#196e43]"
            }`}
          >
            {isSaving ? "..." : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}
