import { getOAuthRedirectUri } from "@/lib/oauthConfig";
import KakaoIcon from "../common/icons/KakaoIcon";

export function KakaoLoginBtn() {
  const handleLogin = () => {
    window.location.assign(new URL("/api/auth/start/kakao", getOAuthRedirectUri("kakao")));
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
