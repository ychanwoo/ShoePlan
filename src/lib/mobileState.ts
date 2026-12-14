export type MobileOauthProvider = "google" | "kakao" | "naver";

export interface MobileOauthState {
  appRedirect?: string;
  nonce?: string;
  version?: number;
  provider?: MobileOauthProvider;
  source?: string;
}

export function decodeMobileOauthState(
  rawState: string | null | undefined,
): MobileOauthState | null {
  if (!rawState) return null;

  try {
    const parsed = JSON.parse(decodeURIComponent(rawState));
    if (!parsed || typeof parsed !== "object") return null;
    return parsed as MobileOauthState;
  } catch {
    return null;
  }
}

export function isMobileOauthState(
  state: MobileOauthState | null,
  provider?: MobileOauthProvider,
) {
  if (!state) return false;
  if (state.source !== "shoeplan-app") return false;
  if (typeof state.appRedirect !== "string") return false;
  try {
    const url = new URL(state.appRedirect);
    if (url.protocol !== "shoeplanexpo:" || url.hostname !== "auth-callback" || url.username || url.password || url.port || (url.pathname && url.pathname !== "/")) return false;
  } catch {
    return false;
  }
  if (provider && state.provider !== provider) return false;
  return true;
}
