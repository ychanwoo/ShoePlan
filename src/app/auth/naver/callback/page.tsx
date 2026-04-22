import { Suspense } from "react";
import Loading from "@/components/common/Loading";
import { OAuthCallbackClient } from "@/components/auth/OAuthCallbackClient";
import { redirectMobileOauthCallbackIfNeeded } from "@/lib/mobileCallback";

interface CallbackPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function NaverCallbackPage({
  searchParams,
}: CallbackPageProps) {
  await redirectMobileOauthCallbackIfNeeded("naver", await searchParams);

  return (
    <Suspense fallback={<Loading />}>
      <OAuthCallbackClient failureMessage="네이버 로그인 실패" provider="naver" />
    </Suspense>
  );
}
