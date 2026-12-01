"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { CircleAlert } from "lucide-react";
import { callbackFailure, exchangeWebCallback, type OAuthFailure } from "@/lib/oauthAttempt";
import { GoogleLoginBtn } from "@/components/button/GoogleLoginBtn";
import { KakaoLoginBtn } from "@/components/button/KakaoLoginBtn";
import { NaverLoginBtn } from "@/components/button/NaverLoginBtn";
import { decodeMobileOauthState, isMobileOauthState, type MobileOauthProvider } from "@/lib/mobileState";

const messages: Record<OAuthFailure, [string, string]> = {
  cancelled: ["로그인을 취소했어요", "준비되면 다시 로그인해 주세요."],
  invalid: ["로그인을 다시 시작해 주세요", "로그인 정보가 없거나 만료되었어요."],
  network: ["연결을 확인해 주세요", "인터넷 연결이 불안정해 로그인을 완료하지 못했어요."],
  timeout: ["로그인이 지연되고 있어요", "잠시 후 다시 시도해 주세요. 계속된다면 다른 로그인 방법을 이용해 주세요."],
  server: ["로그인을 완료하지 못했어요", "일시적인 문제가 발생했어요.\n잠시 후 다시 시도해 주세요."],
};

export function OAuthCallbackClient({ provider }: { provider: MobileOauthProvider }) {
  const params = useSearchParams();
  const query = params.toString();
  const router = useRouter();
  const [failure, setFailure] = useState<OAuthFailure | null>(null);
  const mobile = isMobileOauthState(decodeMobileOauthState(params.get("state")), provider);

  useEffect(() => {
    let active = true;
    const search = new URLSearchParams(query);
    const initialFailure = callbackFailure(search, provider);
    const run = async () => {
      if (initialFailure || mobile) {
        if (active) setFailure(initialFailure ?? "server");
        return;
      }
      const result = await exchangeWebCallback(provider, search.get("code")!, search.get("state") ?? "");
      if (!active) return;
      if (!result.ok) { setFailure(result.reason); return; }
      try { localStorage.setItem("lastLoggedIn", provider); } catch { /* Storage is optional. */ }
      router.replace("/home");
    };
    void run();
    return () => { active = false; };
  }, [provider, query, router, mobile]);

  const RetryButton = provider === "google" ? GoogleLoginBtn : provider === "kakao" ? KakaoLoginBtn : NaverLoginBtn;
  return (
    <main className="min-h-[100dvh] bg-[#2F3941] flex items-center justify-center px-6 text-[#CBD5E1]">
      {failure ? (
        <section className="w-full max-w-[300px] text-center break-keep" aria-labelledby="login-error-title">
          <CircleAlert aria-hidden="true" className="mx-auto mb-6 h-9 w-9 text-[#94A3B8]" strokeWidth={1.5} />
          <div role="alert">
            <h1 id="login-error-title" className="text-xl font-semibold text-white">{messages[failure][0]}</h1>
            <p className="mt-3 whitespace-pre-line break-keep text-sm leading-6">{messages[failure][1]}</p>
          </div>
          <div className="mt-7">
            {mobile ? <p className="text-sm leading-6">앱으로 돌아가 로그인을 다시 시작해 주세요.</p> : <div className="text-black [&>button]:w-full"><RetryButton /></div>}
            <Link href="/login" replace className="mt-5 inline-flex min-h-11 items-center text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4">로그인 화면으로 돌아가기</Link>
          </div>
        </section>
      ) : (
        <div role="status" className="text-center">
          <div aria-hidden="true" className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-[#1E7F4F] border-t-transparent motion-reduce:animate-none" />
          <p className="mt-5 text-sm">로그인하고 있어요</p>
        </div>
      )}
    </main>
  );
}
