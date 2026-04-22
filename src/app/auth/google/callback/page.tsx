import { Suspense } from "react";
import Loading from "@/components/common/Loading";
import { OAuthCallbackClient } from "@/components/auth/OAuthCallbackClient";
import { redirectMobileOauthCallbackIfNeeded } from "@/lib/mobileCallback";

interface CallbackPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function GoogleCallbackPage({
  searchParams,
}: CallbackPageProps) {
  await redirectMobileOauthCallbackIfNeeded("google", await searchParams);

  return (
    <Suspense fallback={<Loading />}>
      <OAuthCallbackClient failureMessage="구글 로그인 실패" provider="google" />
    </Suspense>
  );
}
