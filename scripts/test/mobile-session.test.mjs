import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

const source = readFileSync(
  new URL("../../src/app/api/mobile/session/route.ts", import.meta.url),
  "utf8",
);
const js = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;
for (const provider of ["google", "kakao", "naver"])
  test(provider + " binds session issuance to one initiating app", async () => {
    let consumed = false;
    const mocks = {
      "next/server": { NextResponse: { json: Response.json.bind(Response) } },
      "@/lib/oauthConfig": {
        getOAuthRedirectUri: (p) => "https://example.org/" + p,
      },
      "@/lib/mobileOauth": {
        exchangeProviderCode: async (p, c) => {
          assert.equal(p, provider);
          assert.equal(c, "test");
          return { oauth_id: "runner" };
        },
      },
      "@/lib/mobileState": {
        decodeMobileOauthState: JSON.parse,
        isMobileOauthState: (s, p) => s.provider === p,
      },
      "@/lib/webAuth": {
        isOAuthProvider: (p) => p === provider,
        createWebAttempt: async () => ({
          state: "nonce",
          browserToken: "verifier-secret",
        }),
        consumeWebAttempt: async (p, n, v) =>
          !consumed &&
          n === "nonce" &&
          v === "verifier-secret" &&
          (consumed = true),
        createWebSession: async () => ({ token: "session-secret" }),
      },
    };
    const context = {
      exports: {},
      URL,
      URLSearchParams,
      process: {
        env: {
          ["NEXT_PUBLIC_" + provider.toUpperCase() + "_CLIENT_ID"]: "app",
        },
      },
      require: (key) => mocks[key],
    };
    vm.runInNewContext(js, context);
    const call = (b) =>
      context.exports.POST({ json: async () => ({ provider, ...b }) });
    const { state, url, verifier } = await (
      await call({ action: "start" })
    ).json();
    assert.equal(new URL(url).searchParams.get("state"), state);
    assert.ok(!url.includes(verifier));
    const finish = { action: "finish", code: "test", state, verifier };
    assert.equal((await call({ ...finish, verifier: "wrong" })).status, 401);
    assert.equal((await (await call(finish)).json()).token, "session-secret");
    assert.equal((await call(finish)).status, 401);
  });
