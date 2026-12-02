"use client";

import HeaderBar from "@/components/common/HeaderBar";
import TabBar from "@/components/common/TabBar";
import Image, { StaticImageData } from "next/image";
import GoogleIcon from "@/assets/google.svg";
import NaverIcon from "@/assets/naver.svg";
import KakaoIcon from "@/assets/kakao.png";
import Link from "next/link";
import {
  LogOut,
  MessageCircleQuestionMark,
  ScrollText,
  ShieldCheck,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Loading from "@/components/common/Loading";
import { clearLegacyOutsoleResult } from "@/lib/outsoleAnalysis";
import ProfileEditor, { type ProfileDraft } from "./ProfileEditor";

interface UserInfo {
  id: string;
  email: string;
  nickname: string;
  profile_image: string | null;
  provider: string;
}

const PROVIDER_ICONS: Record<string, StaticImageData | string> = {
  google: GoogleIcon,
  naver: NaverIcon,
  kakao: KakaoIcon,
};

export default function ProfilePage() {
  const router = useRouter();
  // Logout
  const [isLogoutOpen, setIsLogoutOpen] = useState(false);
  const [notice, setNotice] = useState<{ message: string } | null>(null);
  const showNotice = (message: string) => setNotice({ message });
  const [isLoading, setIsLoading] = useState(true);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  // user / userInfo
  const [userInfo, setUserInfo] = useState<UserInfo | null>(null);
  const [initialDraft, setInitialDraft] = useState<ProfileDraft>({ nickname: "", motto: "" });

  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(null), 3000);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  //* users DB에서 사용자 로그인 정보 가져오기
  useEffect(() => {
    const fetchUserData = async () => {
      setIsLoading(true);
      try {
        const res = await fetch("/api/me");
        const data = await res.json();

        if (data.user) setUserInfo(data.user);

        // * user_profile
        if (data.profile) {
          setInitialDraft({
            nickname: data.profile.runner_nickname ?? "",
            motto: data.profile.motto ?? "",
          });
        }
      } catch (error) {
        console.error("데이터 로드 실패:", error);
      } finally {
        setIsLoading(false);
      }
    };

    fetchUserData();
  }, []);

  const handleLogout = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      const res = await fetch("/api/logout", { method: "POST" });
      if (res.ok) {
        clearLegacyOutsoleResult();
        setIsLogoutOpen(false);
        window.setTimeout(() => router.replace("/login"), 1000);
        return;
      }
    } catch (error) {
      console.error("Profile logout error:", error);
    }
    showNotice("로그아웃에 실패했습니다.");
    setIsLoggingOut(false);
  };

  if (isLoading) return Loading();

  const defaultNickname = userInfo?.id
    ? `Runner${String(parseInt(userInfo.id.slice(0, 6), 16) % 1000000).padStart(6, "0")}`
    : "Runner...";

  return (
    <>
      {isLoggingOut && <Loading />}
      <div hidden={isLoggingOut}>
        <HeaderBar title="Profile" />

        <section className="space-y-5 pb-28 h-[calc(100vh-11vh)] overflow-y-auto">
          {/* profile 영역 */}
          <div className="flex pt-5">
            {/* 프로필 이미지 (DB에 이미지가 있으면 사용 없으면 기본 초록색 원) */}
            {userInfo?.profile_image ? (
              <div className="relative w-16 h-16 ml-7 rounded-full overflow-hidden shrink-0">
                <Image
                  src={userInfo.profile_image}
                  alt="profile image"
                  fill
                  className="object-cover"
                />
              </div>
            ) : (
              <div className="w-16 h-16 rounded-full ml-7 bg-[#8FA68E] shrink-0" />
            )}

            <div className="min-w-0 flex-1 font-normal space-y-3 ml-7 mt-1">
              <p className="text-white">
                {userInfo?.nickname || defaultNickname}
              </p>
              <p className="text-[#CBD5E1] text-sm break-all">
                {userInfo?.email || "이메일 불러오기 일시적 오류"}
              </p>
            </div>

            {/* provider에 따른 로그인 아이콘 이미지 변경 */}
            {userInfo?.provider && PROVIDER_ICONS[userInfo.provider] && (
              <Image
                src={PROVIDER_ICONS[userInfo.provider]}
                alt={`${userInfo.provider} login`}
                width={30}
                height={30}
                className="mt-7 mr-5 w-7.5 h-7.5"
              />
            )}
          </div>
          {/* 하단 구분선*/}
          <div className="h-px bg-[#242E35]" />

          <ProfileEditor
            initialDraft={initialDraft}
            defaultNickname={defaultNickname}
            onNotice={showNotice}
          />
          {/* 하단 구분선*/}
          <div className="h-px bg-[#242E35]" />

          {/* About */}
          <div className="text-[#CBD5E1]">
            <h3 className="font-semibold pl-6 pb-2">About</h3>
            <div className="bg-[#242E35] flex flex-col h-37.5 p-5 justify-between">
              <Link href="/policy">
                <div className="flex gap-x-2 hover:text-[#cbd5e1cc]">
                  <ShieldCheck />
                  <span>Privacy Policy</span>
                </div>
              </Link>

              <Link href="/service">
                <div className="flex gap-x-2 hover:text-[#cbd5e1cc]">
                  <ScrollText />
                  <span>Terms of Service</span>
                </div>
              </Link>

              <Link href="/contact">
                <div className="flex gap-x-2 hover:text-[#cbd5e1cc]">
                  <MessageCircleQuestionMark />
                  <span>Contact</span>
                </div>
              </Link>
            </div>
          </div>
          {/* Account */}
          <div className="text-[#CBD5E1]">
            <h3 className="font-semibold pl-6 pb-2">Account</h3>
            <div className="bg-[#242E35] flex flex-col h-12.5 justify-center p-5 hover:text-[#cbd5e1cc]">
              <button
                onClick={() => setIsLogoutOpen(true)}
                className="flex gap-x-2"
              >
                <LogOut />
                <span>Log out</span>
              </button>
            </div>
          </div>
        </section>

        {isLogoutOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center">
            <div
              className="absolute inset-0 left-1/2 -translate-x-1/2 max-w-110 bg-black/60"
              onClick={() => !isLoggingOut && setIsLogoutOpen(false)}
            />

            <div className="relative bg-[#1B242C] w-80 rounded-2xl p-6 text-center shadow-xl">
              <p className="text-white text-lg font-medium mb-6">
                로그아웃 하시겠습니까?
              </p>

              <div className="flex gap-4">
                <button
                  onClick={() => setIsLogoutOpen(false)}
                  disabled={isLoggingOut}
                  className="flex-1 h-10 rounded-xl bg-[#242E35] text-[#CBD5E1]"
                >
                  아니오
                </button>

                <button
                  onClick={handleLogout}
                  disabled={isLoggingOut}
                  className="flex-1 h-10 rounded-xl bg-[#1E7F4F] text-white"
                >
                  {isLoggingOut ? "처리 중..." : "예"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 로그아웃 토스트창 */}
        {notice && (
          <div role="status" className="fixed bottom-24 left-1/2 -translate-x-1/2 z-99 animate-toast">
            <div className="flex items-center gap-3 bg-[#1B242C] text-white px-6 py-4 rounded-2xl shadow-2xl border border-[#242E35]">
              {/* 아이콘 */}
              <div className="w-6 h-6 flex items-center justify-center rounded-full bg-[#1E7F4F] text-sm">
                ✓
              </div>

              {/* 메시지 */}
              <p className="text-sm font-medium">{notice.message}</p>
            </div>
          </div>
        )}

        <TabBar />
      </div>
    </>
  );
}
