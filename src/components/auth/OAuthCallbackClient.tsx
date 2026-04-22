"use client";

import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Loading from "@/components/common/Loading";
import { decodeMobileOauthState, isMobileOauthState } from "@/lib/mobileState";
import type { MobileOauthProvider } from "@/lib/mobileState";

interface OAuthCallbackClientProps {
  failureMessage: string;
  provider: MobileOauthProvider;
}

const WEB_LOGIN_ENDPOINTS: Record<MobileOauthProvider, string> = {
  google: "/api/google-login",
  kakao: "/api/kakao-login",
  naver: "/api/naver-login",
};

export function OAuthCallbackClient({
  failureMessage,
  provider,
}: OAuthCallbackClientProps) {
  const searchParams = useSearchParams();
  const router = useRouter();

  useEffect(() => {
    const code = searchParams.get("code");
    const state = searchParams.get("state");
    if (!code) return;

    const login = async () => {
      const mobileState = decodeMobileOauthState(state);

      if (isMobileOauthState(mobileState, provider)) {
        const res = await fetch("/api/mobile/oauth-login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ provider, code, state }),
        });
        const data = await res.json();
        const callbackUrl = new URL(mobileState!.appRedirect!);

        if (res.ok && data.mobileToken) {
          callbackUrl.searchParams.set("mobileToken", data.mobileToken);
          callbackUrl.searchParams.set("provider", provider);
        } else {
          callbackUrl.searchParams.set(
            "error_description",
            data.error ?? failureMessage,
          );
        }

        window.location.replace(callbackUrl.toString());
        return;
      }

      const body =
        provider === "naver" ? JSON.stringify({ code, state }) : JSON.stringify({ code });
      const res = await fetch(WEB_LOGIN_ENDPOINTS[provider], {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        credentials: "include",
      });

      if (res.ok) {
        localStorage.setItem("lastLoggedIn", provider);
        router.replace("/home");
      } else {
        alert(failureMessage);
      }
    };

    login();
  }, [failureMessage, provider, router, searchParams]);

  return <Loading />;
}
