import { createHash, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { cookies, headers } from "next/headers";
import type { OAuthProvider } from "@/lib/oauthConfig";

const sessionTtl = 60 * 60 * 24 * 30;
const attemptTtl = 60 * 10;
const secure = process.env.NODE_ENV === "production";
const prefix = secure ? "__Host-" : "";
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const deadline = AbortSignal.timeout(5000);
        const signal = init?.signal ? AbortSignal.any([init.signal, deadline]) : deadline;
        return fetch(input, { ...init, cache: "no-store", signal });
      },
    },
  },
);

export const webSessionCookie = `${prefix}shoeplan-session`;
export const webCookieOptions = {
  httpOnly: true,
  secure,
  sameSite: "lax",
  path: "/",
} as const;

export function isOAuthProvider(value: unknown): value is OAuthProvider {
  return value === "google" || value === "kakao" || value === "naver";
}

export function webAttemptCookie(provider: OAuthProvider) {
  return `${prefix}shoeplan-oauth-${provider}`;
}

function newToken() {
  return randomBytes(32).toString("base64url");
}

function hash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function isToken(token: unknown): token is string {
  return typeof token === "string" && tokenPattern.test(token);
}

function expiresIn(seconds: number) {
  return new Date(Date.now() + seconds * 1000).toISOString();
}

export async function createWebAttempt(provider: OAuthProvider) {
  const state = newToken();
  const browserToken = newToken();
  const { error } = await supabase.from("web_oauth_attempts").insert({
    state_hash: hash(state),
    browser_hash: hash(browserToken),
    provider,
    expires_at: expiresIn(attemptTtl),
  });
  if (error) throw new Error("Could not create OAuth attempt");
  return { state, browserToken, maxAge: attemptTtl };
}

export async function consumeWebAttempt(provider: OAuthProvider, state: unknown, browserToken: unknown) {
  if (!isToken(state) || !isToken(browserToken)) return false;
  // DELETE ... RETURNING is atomic, including requests handled by different instances.
  const { data, error } = await supabase.from("web_oauth_attempts")
    .delete()
    .eq("state_hash", hash(state))
    .eq("browser_hash", hash(browserToken))
    .eq("provider", provider)
    .gt("expires_at", expiresIn(0))
    .select("state_hash")
    .maybeSingle();
  if (error) throw new Error("Could not validate OAuth attempt");
  return Boolean(data);
}

export async function createWebSession(oauthId: string, provider: OAuthProvider) {
  const token = newToken();
  const { error } = await supabase.from("web_sessions").insert({
    token_hash: hash(token),
    oauth_id: oauthId,
    provider,
    expires_at: expiresIn(sessionTtl),
  });
  if (error) throw new Error("Could not create web session");
  return { token, maxAge: sessionTtl };
}

export async function readWebSession(token: string | undefined) {
  if (!isToken(token)) return null;
  const { data, error } = await supabase.from("web_sessions")
    .select("oauth_id, provider")
    .eq("token_hash", hash(token))
    .gt("expires_at", expiresIn(0))
    .maybeSingle();
  if (error) throw new Error("Could not validate web session");
  if (typeof data?.oauth_id !== "string" || !isOAuthProvider(data.provider)) return null;
  return { oauthId: data.oauth_id, provider: data.provider };
}

export async function requestSessionToken() {
  const auth = (await headers()).get("authorization");
  if (auth !== null) return /^Bearer ([A-Za-z0-9_-]{43})$/.exec(auth)?.[1];
  return (await cookies()).get(webSessionCookie)?.value;
}

export async function getWebSession() {
  return readWebSession(await requestSessionToken());
}

export async function revokeWebSession(token: string | undefined) {
  if (!isToken(token)) return;
  const { error } = await supabase.from("web_sessions").delete().eq("token_hash", hash(token));
  if (error) throw new Error("Could not revoke web session");
}

export const privateResponseHeaders = { "Cache-Control": "private, no-store" };
