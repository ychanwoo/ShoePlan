import { redirect } from "next/navigation";
import { exchangeProviderCode } from "@/lib/mobileOauth";
import {
  decodeMobileOauthState,
  isMobileOauthState,
  type MobileOauthProvider,
} from "@/lib/mobileState";
import { signMobileToken } from "@/lib/mobileToken";

type SearchParamValue = string | string[] | undefined;
type SearchParams = Record<string, SearchParamValue>;

function first(value: SearchParamValue) {
  return Array.isArray(value) ? value[0] : value;
}

export async function redirectMobileOauthCallbackIfNeeded(
  provider: MobileOauthProvider,
  searchParams: SearchParams,
) {
  const code = first(searchParams.code);
  const state = first(searchParams.state) ?? "";
  const mobileState = decodeMobileOauthState(state);

  if (!isMobileOauthState(mobileState, provider)) {
    return;
  }

  if (mobileState?.version === 2) {
    const target = new URL("shoeplanexpo://auth-callback");
    if (code && !first(searchParams.error)) {
      target.searchParams.set("code", code);
      target.searchParams.set("state", state);
    } else {
      target.searchParams.set("error", "cancelled");
    }
    redirect(target.toString());
  }

  const callbackUrl = new URL(mobileState!.appRedirect!);

  try {
    if (first(searchParams.error) || !code) {
      throw new Error("Authorization was not completed.");
    }
    const user = await exchangeProviderCode(provider, code, state);
    const mobileToken = signMobileToken(user.oauth_id, provider);

    callbackUrl.searchParams.set("mobileToken", mobileToken);
    callbackUrl.searchParams.set("provider", provider);
  } catch {
    callbackUrl.searchParams.set(
      "error_description",
      `${provider} 로그인 처리에 실패했습니다.`,
    );
  }

  redirect(callbackUrl.toString());
}
