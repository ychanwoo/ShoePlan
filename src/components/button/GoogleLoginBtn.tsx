import { getOAuthRedirectUri } from "@/lib/oauthConfig";
import GoogleIcon from "../common/icons/GoogleIcon";

export function GoogleLoginBtn() {
  const handleLogin = () => {
    window.location.assign(new URL("/api/auth/start/google", getOAuthRedirectUri("google")));
  };

  return (
    <button
      type="button"
      onClick={handleLogin}
      className="relative flex items-center w-75 max-w-full h-11.25 rounded-xl mx-auto bg-white border"
    >
      <span className="absolute left-8 flex items-center justify-center">
        <GoogleIcon />
      </span>
      <span className="font-normal relative left-24">Sign in with Google</span>
    </button>
  );
}
