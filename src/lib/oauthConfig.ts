export const SITE_ORIGIN = "https://shoeplan.vercel.app";

export type OAuthProvider = "google" | "kakao" | "naver";

/** Shared by authorization requests and server-side token exchange. */
export function getOAuthRedirectUri(provider: OAuthProvider): string {
  const path = `/auth/${provider}/callback`;

  // Production and preview builds use the registered, stable public callback.
  // Never infer an OAuth destination from an untrusted Host header.
  if (process.env.NODE_ENV === "production") {
    return `${SITE_ORIGIN}${path}`;
  }

  const localRedirects = {
    google: process.env.NEXT_PUBLIC_GOOGLE_REDIRECT_URI,
    kakao: process.env.NEXT_PUBLIC_KAKAO_REDIRECT_URI,
    naver: process.env.NEXT_PUBLIC_NAVER_REDIRECT_URI,
  };
  return localRedirects[provider] || `http://localhost:3000${path}`;
}
