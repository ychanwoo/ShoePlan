/** One exchange per callback, including React StrictMode effect replays. */
const attempts = new Map<string, Promise<OAuthResult>>();
export type OAuthFailure = "cancelled" | "invalid" | "network" | "timeout" | "server";
export type OAuthResult = { ok: true } | { ok: false; reason: OAuthFailure };

export function exchangeWebCallback(provider: string, code: string, state: string, timeoutMs = 15000): Promise<OAuthResult> {
  const key = JSON.stringify([provider, code, state]);
  const existing = attempts.get(key);
  if (existing) return existing;
  const attempt = (async (): Promise<OAuthResult> => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      // Store only a digest, never the authorization code. A reload must start
      // a fresh authorization rather than exchange a single-use code again.
      try {
        const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
        const fingerprint = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
        const storageKey = `oauth-attempt:${fingerprint}`;
        if (sessionStorage.getItem(storageKey)) return { ok: false, reason: "invalid" };
        sessionStorage.setItem(storageKey, "1");
      } catch { /* The in-memory guard still works when storage is unavailable. */ }
      const request = (async (): Promise<OAuthResult> => {
        const response = await fetch(`/api/${provider}-login`, {
          method: "POST", credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code, state }),
          signal: controller.signal,
        });
        const data = await response.json().catch(() => null);
        if (!response.ok) return { ok: false, reason: data?.error === "invalid_oauth_state" ? "invalid" : "server" };
        return data?.success === true ? { ok: true } : { ok: false, reason: "server" };
      })();
      const deadline = new Promise<OAuthResult>((resolve) => {
        timer = setTimeout(() => {
          resolve({ ok: false, reason: "timeout" });
          controller.abort();
        }, timeoutMs);
      });
      return await Promise.race([request, deadline]);
    } catch {
      return { ok: false, reason: "network" };
    } finally {
      clearTimeout(timer);
    }
  })();
  attempts.set(key, attempt);
  return attempt;
}

export function callbackFailure(params: URLSearchParams, provider?: string): OAuthFailure | null {
  if (params.has("error")) return params.get("error") === "access_denied" ? "cancelled" : "server";
  if (provider && !params.get("state")?.trim()) return "invalid";
  if (!params.get("code")?.trim()) return "invalid";
  return null;
}
