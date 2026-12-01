import { getOAuthRedirectUri } from "@/lib/oauthConfig";
import KakaoIcon from "../common/icons/KakaoIcon";

export function KakaoLoginBtn() {
  const handleLogin = () => {
    const state = crypto.randomUUID(); // CSRF 방지
    const clientId = process.env.NEXT_PUBLIC_KAKAO_CLIENT_ID;
    const redirectUri = getOAuthRedirectUri("kakao");

    if (!clientId || !redirectUri) {
      console.error("Missing Kakao OAuth env", {
        clientId: Boolean(clientId),
        redirectUri: Boolean(redirectUri),
      });
      alert("Kakao login config is missing. Check env vars.");
      return;
    }

    const KAKAO_LOGIN_URL = `
    https://kauth.kakao.com/oauth/authorize
    ?response_type=code
    &client_id=${process.env.NEXT_PUBLIC_KAKAO_CLIENT_ID}
    &redirect_uri=${getOAuthRedirectUri("kakao")}
    &state=${state}
  `.replace(/\s+/g, "");

    window.location.href = KAKAO_LOGIN_URL;
  };

  return (
    <button
      type="button"
      onClick={handleLogin}
      className="relative flex items-center w-75 max-w-full h-11.25 rounded-xl mx-auto bg-[#FEE500]"
    >
      <span className="absolute left-8 flex items-center justify-center">
        <KakaoIcon />
      </span>
      <span className="font-normal relative left-24">Login with Kakao</span>
    </button>
  );
}
