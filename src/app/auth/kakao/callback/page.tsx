import { Suspense } from "react";
import Loading from "@/components/common/Loading";
import { OAuthCallbackClient } from "@/components/auth/OAuthCallbackClient";
import { redirectMobileOauthCallbackIfNeeded } from "@/lib/mobileCallback";

interface CallbackPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function KakaoCallbackPage({
  searchParams,
}: CallbackPageProps) {
  await redirectMobileOauthCallbackIfNeeded("kakao", await searchParams);

  return (
    <Suspense fallback={<Loading />}>
      <OAuthCallbackClient failureMessage="카카오 로그인 실패" provider="kakao" />
    </Suspense>
  );
}
