import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import crypto from "node:crypto";
import { promisify } from "node:util";
import { gzip, gunzipSync } from "node:zlib";
import { NextResponse } from "next/server.js";
import ts from "typescript";

const host = "https://fixture.supabase.co";
const prefix = host + "/storage/v1/object/public/outsole-images/";
const modelToken = "local-test-inference-token";

function load(path, dependencies = {}) {
  const exports = {};
  const source = readFileSync(new URL(`../../src/${path}.ts`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  vm.runInNewContext(outputText, {
    exports, URL, Request, Response, File, Blob, FormData, Buffer, AbortSignal, DOMException, Error,
    console: { error() {}, info: dependencies.info ?? (() => {}) },
    process: { env: {
      NEXT_PUBLIC_SUPABASE_URL: host, OUTSOLE_MODEL_API_URL: "https://model.invalid",
      OUTSOLE_INFERENCE_TOKEN: modelToken, ...dependencies.env,
    } },
    fetch: dependencies.fetch ?? (async () => Response.json(Array.from({length: 4}, () => new Array(1800).fill(0)))),
    require(name) {
      if (name === "node:crypto") return crypto;
      if (name === "node:util") return { promisify };
      if (name === "node:zlib") return { gzip };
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
          async upload(path, bytes, options) {
            uploads.push({ path, bytes, options });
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
    "@/lib/outsoleAnalysis": load("lib/outsoleAnalysis"),
    "@/lib/outsoleInput": {
      prepareSmallerOutsoleView: async (view) => ({ ...view, pixels: Buffer.from(view.pixels + "-small") }),
      prepareOutsoleImage: async (buffer) => buffer.toString() === "bad" ? null : {
        pixels: buffer, bounds: { left: 0, top: 0, width: 768, height: 768 },
        contentType: buffer.toString() === "png" ? "image/png" : "image/jpeg",
      },
    },
    "@/lib/outsoleDecision": {
      OUTSOLE_OUTPUT_SIZE: 1800,
      classifyOutsoleViews: (_image, _smaller, full) => full[0] === 1
        ? { className: "unknown", confidence: null }
        : { className: "neutral", confidence: 0.9 },
    },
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
  form.append("rightImage", new File(["png"], "right.png", { type: "image/png" }));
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
  assert.equal(payload.content.title, "ShoePlan 아웃솔 분석 결과 (베타)");
  assert.equal(payload.content.imageUrl, "https://shoeplan.vercel.app/rootImage.png");
  assert.equal(payload.content.link.webUrl, "https://shoeplan.vercel.app/shoe/outsole");
  assert.match(payload.content.description, /과회내/);
  const other = buildOutsoleShare({ className: "neutral", confidence: 0.7 }, { className: "insufficient", confidence: 0.8 });
  assert.match(other.content.description, /판별 불가.*마모 없음/);
  assert.equal(labels.OUTSOLE_CLASS_LABEL.outside, "과회외");
  assert.equal(labels.OUTSOLE_CLASS_LABEL.unknown, "재촬영 필요");
  assert.doesNotMatch(JSON.stringify(payload), /signed-url-secret|\/outsole\/result/);
});

test("a missing photo leaves the associated analysis and the other photo available", async () => {
  const f = fixture({ "runner-1": { ...prior, left_image_url: prefix + "runner-1/left-outsole-999.jpg" } });
  const result = await f.storage.readOutsoleResult("runner-1");
  assert.equal(result.leftImageUrl, null);
  assert.match(result.rightImageUrl, /signed-fixture/);
  assert.equal(result.left.confidence, prior.left_confidence);
});

function pairRequest(left, right) {
  const form = new FormData();
  form.append("leftImage", new File([left], "left.jpg", { type: "image/jpeg" }));
  form.append("rightImage", new File([right], "right.jpg", { type: "image/jpeg" }));
  return new Request("https://example.invalid", { method: "POST", body: form });
}

test("a rejected upload identifies the retake side without sending photos to the model or changing the previous result", async () => {
  const f = fixture({ "runner-1": prior });
  f.signIn("runner-1");
  const { POST } = load("app/api/outsole/analyze/route", {
    ...f.deps, fetch: async () => assert.fail("Invalid photos must be rejected before inference"),
  });
  const response = await POST(pairRequest("bad", "photo"));
  assert.equal(response.status, 422);
  assert.deepEqual(await response.json(), { retakeSides: ["left"] });
  assert.equal(f.uploads.length, 0);
  assert.equal(f.stored.length, 0);
  assert.equal((await f.storage.readOutsoleResult("runner-1")).left.confidence, 0.7);
});

test("weak detections request a retake from the correct side through the new model contract", async () => {
  const f = fixture();
  f.signIn("runner-1");
  let requestCount = 0;
  const { POST } = load("app/api/outsole/analyze/route", {
    ...f.deps,
    fetch: async (url, options) => {
      requestCount++;
      assert.equal(url, "https://model.invalid/predict/rgb-batch-v1");
      assert.equal(options.headers["Content-Type"], "application/gzip");
      assert.equal(options.headers.Authorization, `Bearer ${modelToken}`);
      assert.equal(options.redirect, "error");
      assert.equal(gunzipSync(options.body).toString(), "clearclear-smalluncertainuncertain-small");
      return Response.json([0, 0, 1, 1].map((value) => [value, ...new Array(1799).fill(0)]));
    },
  });
  const response = await POST(pairRequest("clear", "uncertain"));
  assert.equal(response.status, 422);
  assert.deepEqual(await response.json(), { retakeSides: ["right"] });
  assert.equal(requestCount, 1);
  assert.equal(f.uploads.length, 0);
  assert.equal(f.stored.length, 0);
});

test("a clipped sole requests a one-side retake through the batch classifier without overwriting the last result", async () => {
  const f = fixture({ "runner-1": prior });
  f.signIn("runner-1");
  const decision = load("lib/outsoleDecision", { "@/lib/outsoleInput": { OUTSOLE_INPUT_SIZE: 768 } });
  const modelOutput = (box) => [...box, ...new Array(1794).fill(0)];
  const clear = modelOutput([225, 65, 530, 711, 0.8, 3]);
  const clipped = modelOutput([225, -5, 530, 711, 0.8, 3]);
  const smaller = modelOutput([230, 90, 527, 674, 0.7, 3]);
  const { POST } = load("app/api/outsole/analyze/route", {
    ...f.deps,
    "@/lib/outsoleDecision": decision,
    fetch: async (_url, { body }) => {
      const pixels = gunzipSync(body).toString();
      const left = pixels.startsWith("clipped");
      return Response.json(left ? [clipped, smaller, clear, smaller] : [clear, smaller, clipped, smaller]);
    },
  });

  for (const [left, right, side] of [["clipped", "clear", "left"], ["clear", "clipped", "right"]]) {
    const response = await POST(pairRequest(left, right));
    assert.equal(response.status, 422);
    assert.deepEqual(await response.json(), { retakeSides: [side] });
    assert.equal(f.uploads.length, 0);
    assert.equal(f.stored.length, 0);
    assert.equal((await f.storage.readOutsoleResult("runner-1")).left.confidence, 0.7);
  }
});

test("edge pixels can request one-side retakes when both model boxes are inside the frame", async () => {
  const f = fixture({ "runner-1": prior });
  f.signIn("runner-1");
  const edgeWidth = 90;
  const edgeHeight = 144;
  const edgePixels = Buffer.alloc(edgeWidth * edgeHeight * 3, 225);
  for (let row = 0; row < 20; row++) {
    edgePixels.fill(70, (row * edgeWidth + 25) * 3, (row * edgeWidth + 64) * 3);
  }
  const fakeInput = f.deps["@/lib/outsoleInput"];
  const decision = load("lib/outsoleDecision", {
    "@/lib/outsoleInput": { OUTSOLE_INPUT_SIZE: 768, OUTSOLE_EDGE_WIDTH: edgeWidth, OUTSOLE_EDGE_HEIGHT: edgeHeight },
  });
  const output = [221, 8, 547, 715, 0.8, 3, ...new Array(1794).fill(0)];
  const { POST } = load("app/api/outsole/analyze/route", {
    ...f.deps,
    "@/lib/outsoleDecision": decision,
    "@/lib/outsoleInput": {
      ...fakeInput,
      async prepareOutsoleImage(buffer) {
        const prepared = await fakeInput.prepareOutsoleImage(buffer);
        return { ...prepared, edgePixels: buffer.toString() === "clipped" ? edgePixels : undefined };
      },
    },
    fetch: async () => Response.json([output, output, output, output]),
  });
  for (const [left, right, side] of [["clipped", "complete", "left"], ["complete", "clipped", "right"]]) {
    const response = await POST(pairRequest(left, right));
    assert.equal(response.status, 422);
    assert.deepEqual(await response.json(), { retakeSides: [side] });
    assert.equal(f.uploads.length, 0);
    assert.equal(f.stored.length, 0);
    assert.equal((await f.storage.readOutsoleResult("runner-1")).left.confidence, prior.left_confidence);
  }
});

test("swapping the upload slots moves the corresponding result, stored photo, and retake side", async () => {
  const f = fixture();
  f.signIn("runner-1");
  const { POST } = load("app/api/outsole/analyze/route", {
    ...f.deps,
    fetch: async (_url, { body }) => {
      const views = gunzipSync(body).toString().split("|").filter(Boolean);
      return Response.json(views.map((view) => [
        Number(view[0]), ...new Array(1799).fill(0),
      ]));
    },
    "@/lib/outsoleDecision": {
      ...f.deps["@/lib/outsoleDecision"],
      classifyOutsoleViews: (_image, _smaller, full, scaled) => {
        assert.equal(full[0], scaled[0]);
        return [
          { className: "inside", confidence: 0.8 },
          { className: "outside", confidence: 0.9 },
          { className: "unknown", confidence: null },
        ][full[0]];
      },
    },
    "@/lib/outsoleInput": {
      ...f.deps["@/lib/outsoleInput"],
      prepareSmallerOutsoleView: async (view) => view,
    },
  });

  for (const [leftPhoto, rightPhoto, leftLabel, rightLabel, leftScore, rightScore] of [
    ["0|", "1|", "inside", "outside", 0.8, 0.9],
    ["1|", "0|", "outside", "inside", 0.9, 0.8],
  ]) {
    const response = await POST(pairRequest(leftPhoto, rightPhoto));
    assert.equal(response.status, 200);
    const stored = f.stored.at(-1);
    assert.deepEqual([stored.left_class, stored.right_class], [leftLabel, rightLabel]);
    assert.deepEqual([stored.left_confidence, stored.right_confidence], [leftScore, rightScore]);
    const [left, right] = f.uploads.slice(-2);
    assert.equal(left.path, stored.left_image_url);
    assert.equal(right.path, stored.right_image_url);
    assert.deepEqual([left.bytes.toString(), right.bytes.toString()], [leftPhoto, rightPhoto]);
  }

  for (const [left, right, side] of [["2|", "1|", "left"], ["1|", "2|", "right"]]) {
    const response = await POST(pairRequest(left, right));
    assert.equal(response.status, 422);
    assert.deepEqual(await response.json(), { retakeSides: [side] });
  }
  assert.equal(f.uploads.length, 4);
  assert.equal(f.stored.length, 2);
});

test("model outages remain retryable service errors rather than labeling the user's photos", async () => {
  const f = fixture();
  f.signIn("runner-1");
  const { POST } = load("app/api/outsole/analyze/route", {
    ...f.deps, fetch: async () => new Response(null, { status: 503 }),
  });
  const response = await POST(pairRequest("photo", "photo"));
  assert.equal(response.status, 500);
  assert.equal((await response.json()).retakeSides, undefined);
  assert.equal(f.uploads.length, 0);
  assert.equal(f.stored.length, 0);
});

test("model timeout offers a retry without uploading or overwriting the saved result", async () => {
  const f = fixture({ "runner-1": prior });
  f.signIn("runner-1");
  for (const fetch of [
    async () => { throw new DOMException("Model deadline elapsed", "TimeoutError"); },
    async () => new Response(null, { status: 504 }),
  ]) {
    const events = [];
    const { POST } = load("app/api/outsole/analyze/route", { ...f.deps, fetch, info: (line) => events.push(JSON.parse(line)) });
    const response = await POST(pairRequest("photo", "photo"));
    assert.equal(response.status, 504);
    assert.match((await response.json()).error, /같은 사진으로 다시 시도/);
    assert.equal(f.uploads.length, 0);
    assert.equal(f.stored.length, 0);
    assert.equal(events.length, 1);
    assert.equal(events[0].outcome, "timeout");
  }
});

test("model capacity returns a retryable response without changing prior results", async () => {
  const f = fixture({ "runner-1": prior });
  f.signIn("runner-1");
  const events = [];
  const { POST } = load("app/api/outsole/analyze/route", {
    ...f.deps,
    fetch: async () => new Response(null, { status: 503, headers: { "Retry-After": "5" } }),
    info: (line) => events.push(JSON.parse(line)),
  });
  const response = await POST(pairRequest("photo", "photo"));
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("Retry-After"), "5");
  assert.match((await response.json()).error, /같은 사진으로 다시 시도/);
  assert.equal(f.uploads.length, 0);
  assert.equal(f.stored.length, 0);
  assert.equal((await f.storage.readOutsoleResult("runner-1")).left.confidence, 0.7);
  assert.deepEqual(events.map(({ event, outcome, upstream_status }) => [event, outcome, upstream_status]),
    [["outsole_model_request", "busy", 503]]);
  assert.equal(typeof events[0].duration_ms, "number");
  assert.doesNotMatch(JSON.stringify(events), /local-test-inference-token|runner-1|photo/);
});

test("missing remote credentials fail before dispatch, and a rejected credential never saves", async () => {
  const f = fixture();
  f.signIn("runner-1");
  const events = [];
  let calls = 0;
  for (const env of [{ OUTSOLE_INFERENCE_TOKEN: "" }, {}]) {
    const { POST } = load("app/api/outsole/analyze/route", {
      ...f.deps, env, info: (line) => events.push(JSON.parse(line)),
      fetch: async () => { calls++; return new Response(null, { status: 401 }); },
    });
    const response = await POST(pairRequest("photo", "photo"));
    assert.equal(response.status, 500);
    assert.equal((await response.json()).retakeSides, undefined);
  }
  assert.equal(calls, 1);
  assert.equal(f.uploads.length, 0);
  assert.equal(f.stored.length, 0);
  assert.deepEqual(events.map((event) => event.outcome), ["misconfigured", "unauthorized"]);
});

test("a malformed batch response never saves or asks the user to retake photos", async () => {
  const f = fixture();
  f.signIn("runner-1");
  const { POST } = load("app/api/outsole/analyze/route", {
    ...f.deps, fetch: async () => Response.json([new Array(1800).fill(0)]),
  });
  const response = await POST(pairRequest("photo", "photo"));
  assert.equal(response.status, 500);
  assert.equal((await response.json()).retakeSides, undefined);
  assert.equal(f.uploads.length, 0);
  assert.equal(f.stored.length, 0);
});
