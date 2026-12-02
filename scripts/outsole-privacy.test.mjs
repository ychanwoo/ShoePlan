import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import crypto from "node:crypto";
import { NextResponse } from "next/server.js";
import ts from "typescript";

const host = "https://fixture.supabase.co";
const prefix = host + "/storage/v1/object/public/outsole-images/";

function load(path, dependencies = {}) {
  const exports = {};
  const source = readFileSync(new URL(`../src/${path}.ts`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  vm.runInNewContext(outputText, {
    exports, URL, Request, Response, File, Blob, FormData, Buffer, AbortSignal,
    console: { error() {} },
    process: { env: { NEXT_PUBLIC_SUPABASE_URL: host, OUTSOLE_MODEL_API_URL: "https://model.invalid" } },
    fetch: async () => Response.json({ className: "neutral", confidence: 0.8 }),
    require(name) {
      if (name === "node:crypto") return crypto;
      if (name === "next/server") return { NextResponse };
      if (name in dependencies) return dependencies[name];
      throw new Error(`Unexpected dependency: ${name}`);
    },
  });
  return exports;
}

const prior = {
  left_image_url: prefix + "runner-1/left-outsole-1760000000000.jpg",
  right_image_url: "runner-1/right-outsole-1760000000000.jpeg",
  left_class: "inside", right_class: "neutral", left_confidence: 0.7,
  right_confidence: null, updated_at: "2026-12-01T12:00:00Z",
};

function fixture(rows = {}) {
  const signed = [];
  const uploads = [];
  const stored = [];
  let reads = 0;
  const supabase = {
    from(table) {
      assert.equal(table, "outsole_analysis");
      let owner;
      return {
        select() { return this; },
        eq(key, value) { assert.equal(key, "oauth_id"); owner = value; return this; },
        async maybeSingle() { reads++; return { data: rows[owner] ?? null, error: null }; },
        async upsert(row) { stored.push(row); return { error: null }; },
      };
    },
    storage: {
      from(bucket) {
        assert.equal(bucket, "outsole-images");
        return {
          async createSignedUrl(path, ttl) {
            signed.push({ path, ttl });
            if (path.endsWith("-999.jpg")) return { data: null, error: new Error("missing") };
            return { data: { signedUrl: host + "/storage/v1/object/sign/" + path + "?token=signed-fixture-" + signed.length } };
          },
          async upload(path, _bytes, options) {
            uploads.push({ path, options });
            return { error: null };
          },
        };
      },
    },
  };
  const storage = load("lib/outsoleStorage", { "@supabase/supabase-js": { createClient: () => supabase } });
  let session = null;
  const deps = {
    "@/lib/outsoleStorage": storage,
    "@/lib/webAuth": { getWebSession: async () => session, privateResponseHeaders: { "Cache-Control": "private, no-store" } },
  };
  return { storage, deps, signed, uploads, stored, reads: () => reads, signIn: owner => { session = { oauthId: owner }; } };
}

test("signed-out and different accounts cannot get another account's result or photo", async () => {
  const f = fixture({ "runner-1": prior });
  const { GET } = load("app/api/outsole/result/route", f.deps);
  assert.equal((await GET()).status, 401);
  assert.equal(f.reads(), 0);
  f.signIn("runner-2");
  assert.deepEqual(await (await GET()).json(), { result: null });
  assert.equal(f.signed.length, 0);
});

test("owner receives fresh five-minute signed URLs for legacy URLs and paths without altering scores", async () => {
  const f = fixture({ "runner-1": prior });
  f.signIn("runner-1");
  const { GET } = load("app/api/outsole/result/route", f.deps);
  const urls = [];
  for (let i = 0; i < 2; i++) {
    const response = await GET();
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    const { result } = await response.json();
    assert.deepEqual(result.left, { className: "inside", confidence: 0.7 });
    assert.deepEqual(result.right, { className: "neutral", confidence: null });
    assert.match(result.leftImageUrl, /\/object\/sign\//);
    assert.match(result.rightImageUrl, /\/object\/sign\//);
    assert.equal(result.updatedAt, prior.updated_at);
    urls.push(result.leftImageUrl);
  }
  assert.notEqual(urls[0], urls[1]);
  assert.deepEqual(f.signed.map(({ttl}) => ttl), [300, 300, 300, 300]);
});

test("ownership and expected bucket are checked before signing stored references", async () => {
  const f = fixture({ "runner-1": {
    ...prior, left_image_url: prefix + "other/left-outsole-1760000000000.jpg",
    right_image_url: "https://elsewhere.invalid/storage/v1/object/public/outsole-images/runner-1/right-outsole-1760000000000.jpg",
  } });
  const result = await f.storage.readOutsoleResult("runner-1");
  assert.equal(result.leftImageUrl, null);
  assert.equal(result.rightImageUrl, null);
  assert.equal(result.left.className, "inside");
  assert.equal(f.signed.length, 0);
  const paths = f.storage.newOutsolePaths("runner-2", "image/jpeg", "image/png");
  assert.equal(f.storage.resolveOutsolePath(paths.left, "runner-1", "left"), null);
  assert.equal(f.storage.resolveOutsolePath(paths.right, "runner-2", "left"), null);
  assert.equal(f.storage.resolveOutsolePath(paths.right, "runner-2", "right"), paths.right);
});

test("analysis stores only new private object paths and returns no photo URLs", async () => {
  const f = fixture();
  f.signIn("runner-1");
  const form = new FormData();
  form.append("leftImage", new File(["photo"], "left.jpg", { type: "image/jpeg" }));
  form.append("rightImage", new File(["photo"], "right.png", { type: "image/png" }));
  const response = await load("app/api/outsole/analyze/route", f.deps).POST(new Request("https://example.invalid", {
    method: "POST", body: form,
  }));
  assert.deepEqual(await response.json(), { success: true });
  assert.equal(f.stored[0].oauth_id, "runner-1");
  assert.equal(f.stored[0].left_image_url, f.uploads[0].path);
  assert.equal(f.stored[0].right_image_url, f.uploads[1].path);
  assert.equal(f.storage.resolveOutsolePath(f.stored[0].left_image_url, "runner-1", "left"), f.uploads[0].path);
  assert.equal(f.signed.length, 0);
});

test("share payload contains only the public illustration and generic analysis link", () => {
  const labels = load("lib/outsoleAnalysis");
  const { buildOutsoleShare } = load("lib/outsoleShare", {
    "@/lib/outsoleAnalysis": labels,
    "@/lib/oauthConfig": { SITE_ORIGIN: "https://shoeplan.vercel.app" },
  });
  const foot = { className: "inside", confidence: 0.7, leftImageUrl: "signed-url-secret" };
  const payload = buildOutsoleShare(foot, foot);
  assert.equal(payload.content.imageUrl, "https://shoeplan.vercel.app/rootImage.png");
  assert.equal(payload.content.link.webUrl, "https://shoeplan.vercel.app/shoe/outsole");
  assert.match(payload.content.description, /과회내 경향/);
  assert.doesNotMatch(JSON.stringify(payload), /signed-url-secret|\/outsole\/result/);
});

test("a missing photo leaves the associated analysis and the other photo available", async () => {
  const f = fixture({ "runner-1": { ...prior, left_image_url: prefix + "runner-1/left-outsole-999.jpg" } });
  const result = await f.storage.readOutsoleResult("runner-1");
  assert.equal(result.leftImageUrl, null);
  assert.match(result.rightImageUrl, /signed-fixture/);
  assert.equal(result.left.confidence, prior.left_confidence);
});
