import { getOAuthRedirectUri } from "@/lib/oauthConfig";
import NaverIcon from "../common/icons/NaverIcon";

export function NaverLoginBtn() {
  const handleLogin = () => {
    window.location.assign(new URL("/api/auth/start/naver", getOAuthRedirectUri("naver")));
  };

  return (
    <button
      type="button"
      onClick={handleLogin}
      className="relative flex items-center w-75 max-w-full h-11.25 rounded-xl mx-auto bg-[#05AC4F] text-white"
    >
      <span className="absolute left-8 flex items-center justify-center">
        <NaverIcon />
      </span>
      <span className="font-normal relative left-24">Login with Naver</span>
    </button>
  );
}
