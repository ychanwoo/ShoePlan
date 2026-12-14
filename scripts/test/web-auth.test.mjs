import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import crypto from "node:crypto";
import { NextResponse } from "next/server.js";
import ts from "typescript";

function load(path, dependencies) {
  const exports = {};
  const source = readFileSync(new URL(`../../src/${path}.ts`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  vm.runInNewContext(outputText, {
    exports, URL, URLSearchParams, process: { env: {
      NODE_ENV: "production",
      NEXT_PUBLIC_GOOGLE_CLIENT_ID: "google-test",
      NEXT_PUBLIC_KAKAO_CLIENT_ID: "kakao-test",
      NEXT_PUBLIC_NAVER_CLIENT_ID: "naver-test",
    } },
    require(name) {
      if (name === "node:crypto") return crypto;
      if (name === "next/server") return { NextResponse };
      if (name in dependencies) return dependencies[name];
      if (["@/constants/selectModalOptions", "@/lib/shoeRegistration", "@/lib/userShoes", "@/lib/legacyShoeLife",
        "@/lib/surveyStorage", "@/utils/calculateShoeLife"].includes(name)) {
        return load(name.slice(2), dependencies);
      }
      throw new Error(`Unexpected dependency: ${name}`);
    },
  });
  return exports;
}

function fixture() {
  const jar = new Map();
  const store = { web_sessions: [], web_oauth_attempts: [] };
  const calls = [];
  const supabase = {
    from(table) {
      calls.push(table);
      const rows = store[table];
      assert.ok(rows, `Unexpected table ${table}`);
      const conditions = [];
      let deleting = false;
      function matching() {
        const matches = rows.filter(row => conditions.every(condition => condition(row)));
        if (deleting) {
          for (const row of matches) rows.splice(rows.indexOf(row), 1);
        }
        return matches;
      }
      return {
        async insert(row) { rows.push(row); return { error: null }; },
        select() { return this; },
        eq(key, value) { conditions.push(row => row[key] === value); return this; },
        gt(key, value) { conditions.push(row => row[key] > value); return this; },
        delete() { deleting = true; return this; },
        async maybeSingle() { return { data: matching()[0] ?? null, error: null }; },
        then(resolve) { matching(); return resolve({ error: null }); },
      };
    },
  };
  const common = {
    "@supabase/supabase-js": { createClient: () => supabase },
    "next/headers": { headers: async () => ({ get: () => jar.get("authorization") ?? null }), cookies: async () => ({
      get: (name) => jar.has(name) ? { value: jar.get(name) } : undefined,
    }) },
  };
  const auth = load("lib/webAuth", common);
  return { auth, store, calls, jar, deps: { ...common, "@/lib/webAuth": auth } };
}

const request = (body) => new Request("https://shoeplan.example/api", {
  method: "POST", body: JSON.stringify(body),
});

test("web session tokens are opaque, expire, and are revoked by logout", async () => {
  const { auth, store, deps, jar, calls } = fixture();
  jar.set("oauthId", "legacy-account");
  assert.equal(await auth.getWebSession(), null);
  assert.equal(calls.length, 0);

  const issued = await auth.createWebSession("runner-1", "google");
  assert.notEqual(store.web_sessions[0].token_hash, issued.token);
  assert.equal(store.web_sessions[0].token_hash.length, 64);
  jar.set(auth.webSessionCookie, issued.token);
  assert.equal((await auth.getWebSession()).oauthId, "runner-1");

  const invalidToken = crypto.randomBytes(32).toString("base64url");
  assert.equal(await auth.readWebSession(invalidToken), null);
  store.web_sessions[0].expires_at = new Date(0).toISOString();
  assert.equal(await auth.getWebSession(), null);

  const current = await auth.createWebSession("runner-1", "google");
  jar.set(auth.webSessionCookie, current.token);
  const response = await load("app/api/logout/route", deps).POST();
  assert.equal(response.status, 200);
  assert.equal(response.cookies.get(auth.webSessionCookie).maxAge, 0);
  assert.equal(await auth.readWebSession(current.token), null);
});

test("OAuth attempt requires the matching state, browser and provider and is consumed once", async () => {
  const { auth, store } = fixture();
  const attempt = await auth.createWebAttempt("google");
  const other = await auth.createWebAttempt("google");
  assert.equal(await auth.consumeWebAttempt("google", undefined, attempt.browserToken), false);
  assert.equal(await auth.consumeWebAttempt("google", other.state, attempt.browserToken), false);
  assert.equal(await auth.consumeWebAttempt("kakao", attempt.state, attempt.browserToken), false);
  const results = await Promise.all([
    auth.consumeWebAttempt("google", attempt.state, attempt.browserToken),
    auth.consumeWebAttempt("google", attempt.state, attempt.browserToken),
  ]);
  assert.equal(results.filter(Boolean).length, 1);
  store.web_oauth_attempts[0].expires_at = new Date(0).toISOString();
  assert.equal(await auth.consumeWebAttempt("google", other.state, other.browserToken), false);
});

for (const provider of ["google", "kakao", "naver"]) {
  test(`${provider}: start and callback establish a session only for a valid OAuth attempt`, async () => {
    const { auth, deps, jar } = fixture();
    const callback = `https://shoeplan.example/auth/${provider}/callback`;
    const start = load("app/api/auth/start/[provider]/route", {
      ...deps, "@/lib/oauthConfig": { getOAuthRedirectUri: () => callback },
    });
    const startResponse = await start.GET(new Request("https://shoeplan.example"), {
      params: Promise.resolve({ provider }),
    });
    const authorization = new URL(startResponse.headers.get("location"));
    assert.equal(authorization.protocol, "https:");
    assert.equal(authorization.searchParams.get("redirect_uri"), callback);
    const state = authorization.searchParams.get("state");
    const attemptCookie = startResponse.cookies.get(auth.webAttemptCookie(provider));
    assert.equal(attemptCookie.httpOnly, true);
    assert.equal(attemptCookie.secure, true);
    assert.equal(attemptCookie.sameSite, "lax");
    assert.notEqual(attemptCookie.value, state);

    let exchanges = 0;
    const login = load(`app/api/${provider}-login/route`, {
      "@/lib/webLogin": load("lib/webLogin", {
        ...deps, "@/lib/mobileOauth": { exchangeProviderCode: async (name, code, receivedState) => {
          exchanges++;
          assert.equal(name, provider);
          assert.equal(code, "test-code");
          assert.equal(receivedState, state);
          return { oauth_id: "runner-1" };
        } },
      }),
    });
    const body = { code: "test-code", state };
    assert.equal((await login.POST(request(body))).status, 400);
    assert.equal(exchanges, 0);

    jar.set(attemptCookie.name, attemptCookie.value);
    const response = await login.POST(request(body));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    const cookie = response.cookies.get(auth.webSessionCookie);
    assert.ok(cookie.name.startsWith("__Host-"));
    assert.equal(cookie.httpOnly, true);
    assert.equal(cookie.secure, true);
    assert.equal(cookie.path, "/");
    assert.equal(response.cookies.get(attemptCookie.name).maxAge, 0);
    assert.equal((await auth.readWebSession(cookie.value)).provider, provider);
    assert.equal((await login.POST(request(body))).status, 400);
    assert.equal(exchanges, 1);
  });
}

test("profile sync derives the row owner from the verified session", async () => {
  let session = null;
  const writes = [];
  const route = load("app/api/syncSession/route", {
    "@/lib/webAuth": { getWebSession: async () => session },
    "@supabase/supabase-js": { createClient: () => ({
      from(table) {
        assert.equal(table, "user_profile");
        let pending;
        return {
          select() { return this; },
          eq() { return this; },
          update() { return this; },
          upsert(row) { pending = row; writes.push(row); return this; },
          async maybeSingle() { return { data: pending ?? null }; },
        };
      },
    }) },
  });
  const draft = request({ oauthId: "different-fixture-owner", sessionData: JSON.stringify({
    completed: true, height: 170, weight: 70, shoeBrand: "Nike", shoeModel: "Pegasus",
    runningDistance: "50~100km", shoeAge: "3개월", runningMix: { easy: 100 },
  }) });
  assert.equal((await route.POST(draft.clone())).status, 401);
  assert.equal(writes.length, 0);
  session = { oauthId: "runner-1", provider: "google" };
  assert.equal((await route.POST(draft)).status, 200);
  assert.equal(writes[0].oauth_id, "runner-1");
  assert.equal(writes[0].shoe_brand, "Nike");
});

test("protected writes require a verified session before reading input or reaching data storage", async () => {
  const dependency = {
    "@/lib/webAuth": { getWebSession: async () => null },
    "node:util": { promisify: () => {} },
    "node:zlib": {},
    "@/lib/outsoleStorage": {},
    "@/lib/outsoleAnalysis": {},
    "@/lib/outsoleDecision": {},
    "@/lib/outsoleInput": {},
    "@supabase/supabase-js": { createClient: () => ({
      from() { assert.fail("Signed-out requests must not access user data"); },
    }) },
  };
  for (const path of ["profileSave", "updateStats", "outsole/analyze"]) {
    const route = load(`app/api/${path}/route`, dependency);
    const response = await route.POST({ json() { assert.fail("read unauthorized body"); }, formData() { assert.fail("read unauthorized upload"); } });
    assert.equal(response.status, 401, path);
    if (route.GET) assert.equal((await route.GET()).status, 401, path);
  }
});

test("native bearer sessions use the same owner and revocation rules without cookie fallback", async () => {
  const { auth, deps, jar } = fixture();
  jar.set(auth.webSessionCookie, (await auth.createWebSession("browser", "google")).token);
  jar.set("authorization", "Bearer invalid");
  assert.equal(await auth.getWebSession(), null);
  jar.set("authorization", "Bearer " + (await auth.createWebSession("app", "naver")).token);
  assert.equal((await auth.getWebSession()).oauthId, "app");
  assert.equal((await load("app/api/logout/route", deps).POST()).status, 200);
  assert.equal(await auth.getWebSession(), null);
  jar.delete("authorization");
  assert.equal((await auth.getWebSession()).oauthId, "browser");
});

test("mobile login requires the initiating verifier and consumes the attempt once", async () => {
  const { deps, auth } = fixture();
  const route = load("app/api/mobile/session/route", { ...deps,
    "@/lib/oauthConfig": load("lib/oauthConfig", {}),
    "@/lib/mobileState": load("lib/mobileState", {}),
    "@/lib/mobileOauth": { exchangeProviderCode: async () => ({ oauth_id: "runner" }) },
  });
  const provider = "google";
  const { state, verifier } = await (await route.POST(request({ provider, action: "start" }))).json();
  const nonce = JSON.parse(state).nonce;
  const finish = (key) => route.POST(request({ provider, state, verifier:key, action:"finish", code:"test" }));
  assert.equal((await finish(nonce)).status, 401);
  const { token } = await (await finish(verifier)).json();
  assert.equal((await auth.readWebSession(token)).oauthId, "runner");
  assert.equal((await finish(verifier)).status, 401);
});
