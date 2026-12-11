import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

const source = readFileSync(new URL("../../src/lib/oauthConfig.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;

function loadConfig(env) {
  const context = { exports: {}, process: { env } };
  vm.runInNewContext(compiled, context);
  return context.exports;
}

for (const provider of ["google", "kakao", "naver"]) {
  const key = `NEXT_PUBLIC_${provider.toUpperCase()}_REDIRECT_URI`;
  test(`${provider}: production ignores stale environment callbacks`, () => {
    for (const oldValue of ["https://shoeplan.run", "http://localhost:3000", "https://untrusted.example"]) {
      const config = loadConfig({ NODE_ENV: "production", [key]: `${oldValue}/auth/${provider}/callback` });
      assert.equal(config.getOAuthRedirectUri(provider), `https://shoeplan.vercel.app/auth/${provider}/callback`);
    }
  });
  test(`${provider}: local development preserves its registered callback`, () => {
    const local = `http://localhost:3001/auth/${provider}/callback`;
    assert.equal(loadConfig({ NODE_ENV: "development", [key]: local }).getOAuthRedirectUri(provider), local);
    assert.equal(loadConfig({ NODE_ENV: "development" }).getOAuthRedirectUri(provider), `http://localhost:3000/auth/${provider}/callback`);
  });
}
