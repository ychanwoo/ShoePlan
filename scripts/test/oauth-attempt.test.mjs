import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { webcrypto } from "node:crypto";
const compiled = ts.transpileModule(readFileSync(new URL("../../src/lib/oauthAttempt.ts", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
function load(fetch, storage = new Map()) {
  const context = { exports: {}, fetch, AbortController, setTimeout, clearTimeout, URLSearchParams, TextEncoder, Uint8Array, crypto: webcrypto, sessionStorage: { getItem: k => storage.get(k), setItem: (k,v) => storage.set(k,v) } };
  vm.runInNewContext(compiled, context);
  return context.exports;
}
for (const provider of ["google", "kakao", "naver"]) {
  test(`${provider}: successful exchange is shared across remounts`, async () => {
    let calls = 0;
    const lib = load(async (url, options) => {
      calls++;
      assert.equal(url, `/api/${provider}-login`);
      assert.equal(options.credentials, "include");
      assert.deepEqual(JSON.parse(options.body), {code:"code", state:"state"});
      return Response.json({success:true});
    });
    const a = lib.exchangeWebCallback(provider,"code","state");
    assert.equal(a, lib.exchangeWebCallback(provider,"code","state"));
    assert.equal((await a).ok, true);
    assert.equal(calls, 1);
  });
}
test("provider cancellation, errors, and absent codes never exchange", () => {
  const lib = load(() => { throw Error("must not fetch"); });
  for (const [query, expected] of [["error=access_denied", "cancelled"], ["error=server_error&code=x", "server"], ["", "invalid"], ["code=%20", "invalid"], ["code=x", null]]) {
    assert.equal(lib.callbackFailure(new URLSearchParams(query)), expected);
  }
});
for (const [name, fetch, reason] of [
  ["unavailable service", async () => new Response("private error", {status:503}), "server"],
  ["HTML response", async () => new Response("<html>error</html>"), "server"],
  ["false success", async () => Response.json({success:false}), "server"],
  ["network rejection", async () => {throw Error("secret");}, "network"],
]) test(name, async () => assert.equal((await load(fetch).exchangeWebCallback("google","x", "")).reason, reason));
test("deadline aborts request and ignores a late success", async () => {
  let signal, resolve;
  const lib = load((_url, options) => {signal=options.signal; return new Promise(r => {resolve=r;});});
  const attempt = lib.exchangeWebCallback("google", "slow", "", 20);
  assert.equal((await attempt).reason, "timeout");
  assert.equal(signal.aborted, true);
  resolve(Response.json({success:true}));
  assert.equal((await attempt).reason, "timeout");
});
test("reload does not exchange a consumed code; a fresh code still works", async () => {
  const storage = new Map(); let calls=0;
  const fetch = async () => {calls++; return Response.json({success:true});};
  await load(fetch,storage).exchangeWebCallback("google","old", "");
  const reloaded=load(fetch,storage);
  assert.equal((await reloaded.exchangeWebCallback("google","old", "")).reason,"invalid");
  assert.equal((await reloaded.exchangeWebCallback("google","new", "")).ok,true);
  assert.equal(calls,2);
  assert.equal([...storage.keys()].some(k => k.includes("old")),false);
});
test("every web provider requires its callback state", () => {
  for (const provider of ["google", "kakao", "naver"]) {
    assert.equal(load().callbackFailure(new URLSearchParams("code=x"), provider), "invalid");
  }
});
test("rejected OAuth state directs the user to restart sign-in", async () => {
  const lib = load(async () => Response.json({ error: "invalid_oauth_state" }, { status: 400 }));
  assert.equal((await lib.exchangeWebCallback("google", "code", "state")).reason, "invalid");
});
