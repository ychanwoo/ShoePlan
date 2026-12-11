import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";

function load(name, overrides = {}, cache = new Map()) {
  if (name === "node:crypto") return { randomUUID };
  if (name in overrides) return overrides[name];
  if (cache.has(name)) return cache.get(name);
  const id = name.replace(/^@\//, "");
  const source = readFileSync(new URL(`../../src/${id}.ts`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } });
  const exports = {};
  cache.set(name, exports);
  new Function("exports", "require", outputText)(exports, (specifier) => load(specifier, overrides, cache));
  return exports;
}

const rules = load("@/lib/shoeRegistration");
const life = load("@/utils/calculateShoeLife", { "@/lib/surveyStorage": { getSurveyData: () => ({}) } });
test("accepts only catalog brand and model combinations", () => {
  assert.equal(rules.isCatalogShoe("Nike", "Vaporfly"), true);
  assert.equal(rules.isCatalogShoe("New Balance", "FuelCell SC Elite"), true);
  assert.equal(rules.isCatalogShoe("Nike", "FuelCell SC Elite"), false);
  assert.equal(rules.isCatalogShoe("Nike", "지갑"), false);
  assert.equal(rules.isCatalogShoe("constructor", "Vaporfly"), false);
});

test("weights only the selected shoe's mileage share and preserves explicit zero mileage", () => {
  assert.equal(rules.parseRunningMix({ lsd: 90, tempo: 15 }), null);
  assert.equal(rules.parseRunningMix({ lsd: 90, madeUp: 10 }), null);
  const shoe = { shoeModel: "Zoom Fly", weight: 70,
    runningMix: { lsd: 90, tempo: 10 }, runningDistance: "직접입력", runningDistanceCustom: 80, shoeAge: "3개월" };
  assert.deepEqual(life.calculateShoeLife(shoe), {
    recommendedLife: 624, usedDistance: 240, usagePercent: 62, remainingMonths: 5,
  });
  assert.equal(life.calculateShoeLife({ ...shoe, accumulatedDistance: 0 }).usedDistance, 0);
});

function makeRoute(module, { initial, beforeWrite, rpc }) {
  let current = initial ? { ...initial } : null;
  const supabase = { rpc, from() {
    let values, updatedAt, insert;
    return {
      select() { return this; },
      eq(key, value) { if (key === "updated_at") updatedAt = value; return this; },
      is(key, value) { if (key === "updated_at") updatedAt = value; return this; },
      update(body) { values = body; return this; },
      upsert(body) { values = body; insert = true; return this; },
      async single() { return this.maybeSingle(); },
      async maybeSingle() {
        if (values) {
          await beforeWrite?.();
          if (insert && current) return { data: null };
          if (updatedAt !== undefined && current?.updated_at !== updatedAt) return { data: null };
          current = { ...current, ...values };
        }
        return { data: current };
      },
    };
  } };
  const { POST } = load(module, {
    "@/lib/webAuth": { getWebSession: async () => ({ oauthId: "runner" }), privateResponseHeaders: {} },
    "@/lib/surveyStorage": { getSurveyData: () => ({}) },
    "next/server": { NextResponse: Response },
    "@supabase/supabase-js": { createClient: () => supabase },
  });
  return {
    post: (body) => POST(new Request("http://localhost/api", { method: "POST", body: JSON.stringify(body) })),
    row: () => current,
    change: (patch) => { current = { ...current, ...patch }; },
  };
}

const existing = { shoe_brand: "Nike", shoe_model: "Pegasus", accumulated_distance: 200,
  running_distance: "50~100km", updated_at: new Date().toISOString(), is_running: false };
const stats = "@/app/api/updateStats/route";

test("a name correction preserves mileage, but explicit replacement starts at zero", async () => {
  const route = makeRoute(stats, { initial: existing });
  const name = { brand: "Nike", model: "Vaporfly" };
  assert.equal((await route.post(name)).status, 200);
  assert.equal(route.row().accumulated_distance, 200);
  assert.equal((await route.post({ ...name, replaceShoe: true })).status, 200);
  assert.equal(route.row().accumulated_distance, 0);
  assert.equal(route.row().shoe_age, "0개월");
});

test("a concurrent save cannot overwrite a newer profile revision", async () => {
  let release;
  let started;
  const waiting = new Promise((resolve) => { started = resolve; });
  const route = makeRoute(stats, { initial: existing,
    beforeWrite: () => new Promise((resolve) => { release = resolve; started(); }) });
  const request = route.post({ brand: "Nike", model: "Vaporfly", expectedUpdatedAt: existing.updated_at });
  await waiting;
  route.change({ shoe_model: "Vomero", updated_at: new Date(Date.now() + 1000).toISOString() });
  release();
  assert.equal((await request).status, 409);
  assert.equal(route.row().shoe_model, "Vomero");
  assert.equal(route.row().accumulated_distance, 200);
});

test("repeating onboarding keeps the first saved shoe", async () => {
  const route = makeRoute("@/app/api/syncSession/route", {});
  const survey = { completed: true, height: 170, weight: 70, shoeBrand: "Adidas", shoeModel: "Adizero Adios Pro 4", shoeAge: "3개월",
    runningDistance: "직접입력", runningDistanceCustom: "80", runningMix: { lsd: 90, tempo: 10 } };
  assert.equal((await route.post({ sessionData: JSON.stringify(survey) })).status, 200);
  assert.equal(route.row().accumulated_distance, 240);
  assert.equal((await route.post({ sessionData: JSON.stringify({ ...survey, shoeModel: "other" }) })).status, 200);
  assert.deepEqual(route.row().running_mix, survey.runningMix);
  assert.equal(route.row().shoe_model, survey.shoeModel);
});

test("existing users can apply a completed survey only to the profile revision they confirmed", async () => {
  const shoeId = randomUUID();
  const newShoeId = randomUUID();
  const initial = { ...existing, active_shoe_id: shoeId, shoe_brand: "New Balance", shoe_model: "FuelCell SC Elite" };
  const route = makeRoute("@/app/api/syncSession/route", {
    initial,
    rpc: async (name, args) => {
      assert.equal(name, "add_user_shoe");
      assert.equal(args.p_owner, "runner");
      assert.equal(args.p_shoe_id, newShoeId);
      assert.equal(args.p_expected_active_shoe, shoeId);
      assert.equal(args.p_expected_updated_at, initial.updated_at);
      route.change({ ...args.p_shoe, active_shoe_id: newShoeId });
      return { data: newShoeId };
    },
  });
  const survey = { height: 170, weight: 70, shoeBrand: "Nike", shoeModel: "Vaporfly", shoeAge: "1개월",
    runningDistance: "직접입력", runningDistanceCustom: "80", runningMix: { lsd: 90, tempo: 10 } };
  const applyToExisting = { updatedAt: initial.updated_at, shoeId };
  const sessionData = JSON.stringify({ ...survey, completed: true, surveyId: newShoeId });
  assert.equal((await route.post({ sessionData: JSON.stringify(survey), applyToExisting })).status, 400);
  assert.equal((await route.post({ sessionData })).status, 200);
  assert.equal((await route.post({ sessionData: JSON.stringify({ ...survey, completed: true, shoeModel: "무작위" }), applyToExisting })).status, 422);
  assert.deepEqual(route.row(), initial);
  assert.equal((await route.post({ sessionData, applyToExisting })).status, 200);
  assert.equal(route.row().shoe_model, survey.shoeModel);
  assert.equal(route.row().accumulated_distance, 80);
  assert.notEqual(route.row().updated_at, initial.updated_at);
  assert.equal((await route.post({ sessionData, applyToExisting })).status, 409);
});

test("Stats rejects a stale shoe selection and can add, change or clear a nickname", async () => {
  const active = randomUUID();
  const initial = { ...existing, active_shoe_id: active, shoe_nickname: null };
  const route = makeRoute(stats, { initial });
  assert.equal((await route.post({ nickname: "인터벌용", expectedShoeId: randomUUID() })).status, 409);
  assert.equal((await route.post({ nickname: "x".repeat(33), expectedShoeId: active })).status, 422);
  assert.deepEqual(route.row(), initial);
  for (const [input, saved] of [[" 인터벌용 ", "인터벌용"], ["템포런", "템포런"], ["", null]]) {
    assert.equal((await route.post({ nickname: input, expectedShoeId: active })).status, 200);
    assert.equal(route.row().shoe_nickname, saved);
    assert.equal(route.row().accumulated_distance, initial.accumulated_distance);
  }
});

test("managed shoe requests use the authenticated owner and validate inputs before writing", async () => {
  let session = null;
  const calls = [];
  const { POST } = load("@/app/api/user-shoes/route", {
    "next/server": { NextResponse: Response },
    "@/lib/surveyStorage": { getSurveyData: () => ({}) },
    "@/lib/webAuth": { getWebSession: async () => session },
    "@supabase/supabase-js": { createClient: () => ({
      async rpc(name, data) {
        calls.push({ name, data });
        return { data: name === "add_user_shoe" ? data.p_shoe_id : false };
      },
    }) },
  });
  const send = (body) => POST(new Request("http://localhost/api/user-shoes", { method: "POST", body: JSON.stringify(body) }));
  const shoeId = randomUUID();
  assert.equal((await send({ action: "select", shoeId })).status, 401);
  session = { oauthId: "real-owner" };
  assert.equal((await send({ action: "select", shoeId, oauthId: "other-owner" })).status, 404);
  assert.equal(calls[0].data.p_owner, "real-owner");
  const shoe = { action: "add", shoeId, brand: "Nike", model: "Vaporfly", nickname: "대회용",
    shoeAge: "3개월", distance: "직접입력", distanceCustom: "30", runningMix: { tempo: 100 } };
  assert.equal((await send({ ...shoe, runningMix: { tempo: 99 } })).status, 422);
  assert.equal(calls.length, 1);
  assert.equal((await send(shoe)).status, 201);
  assert.equal(calls[1].data.p_owner, "real-owner");
  assert.equal(calls[1].data.p_shoe.accumulated_distance, 90);
  assert.deepEqual(calls[1].data.p_shoe.running_mix, { tempo: 100 });
});

test("the first registration requires a complete survey even if a draft already includes a shoe and age", async () => {
  const route = makeRoute("@/app/api/syncSession/route", {});
  const draft = { height: 170, weight: 70, shoeBrand: "Nike", shoeModel: "Vaporfly",
    shoeAge: "3개월", runningDistance: "50~100km", runningMix: { easy: 100 } };
  assert.equal((await route.post({ sessionData: JSON.stringify(draft) })).status, 400);
  assert.equal((await route.post({ sessionData: JSON.stringify({ ...draft, completed: true, runningMix: {} }) })).status, 400);
  assert.equal(route.row(), null);
  assert.equal((await route.post({ sessionData: JSON.stringify({ ...draft, completed: true }) })).status, 200);
  assert.equal(route.row().accumulated_distance, 225);
  assert.equal(route.row().mileage_checkpoint.km, 225);
});

test("a repeat survey for the same shoe applies updated settings without resetting mileage or rest", async () => {
  const initial = { ...existing, weight: 70, height: 170, shoe_age: "3개월",
    mileage_checkpoint: { at: existing.updated_at, km: 200.25 }, running_mix: { easy: 100 } };
  const route = makeRoute("@/app/api/syncSession/route", { initial });
  const applyToExisting = { updatedAt: initial.updated_at };
  const survey = { completed: true, height: 180, weight: 80, shoeBrand: initial.shoe_brand, shoeModel: initial.shoe_model,
    shoeAge: "6개월", runningDistance: "직접입력", runningDistanceCustom: "120", runningMix: { interval: 100 } };
  assert.equal((await route.post({ sessionData: JSON.stringify(survey), applyToExisting })).status, 200);
  const saved = route.row();
  assert.deepEqual(saved.running_mix, survey.runningMix);
  assert.equal(saved.running_distance_custom, 120);
  assert.equal(saved.accumulated_distance, 200);
  assert.equal(saved.mileage_checkpoint.km, 200.25);
  assert.equal(saved.is_running, false);
  assert.equal(life.calculateShoeLife(life.profileShoeData(saved)).recommendedLife, 567);
});

test("ordinary settings and recommendation saves keep the original mileage day boundary", async (t) => {
  const start = Date.UTC(2026, 11, 10);
  const hour = 3_600_000;
  let now = start + 23 * hour;
  t.mock.method(Date, "now", () => now);
  const initial = { ...existing, updated_at: "2026-12-10T00:00:00", is_running: true,
    running_distance: "직접입력", running_distance_custom: "90" };
  const route = makeRoute(stats, { initial });
  assert.equal((await route.post({ brand: "Nike", model: "Vaporfly" })).status, 200);
  now += hour / 2;
  assert.equal((await route.post({ runningPlace: "Road (아스팔트)" })).status, 200);
  assert.equal(route.row().mileage_checkpoint.at, new Date(start).toISOString());
  assert.equal(life.accumulatedShoeDistance(life.profileShoeData(route.row()), start + 24 * hour), 203);
});

test("a distance change, rest and resume settle fractional distance at the old rate", async (t) => {
  const start = Date.UTC(2026, 11, 10);
  const hour = 3_600_000;
  let now = start + 12 * hour;
  t.mock.method(Date, "now", () => now);
  const route = makeRoute(stats, { initial: { ...existing, updated_at: new Date(start).toISOString(),
    is_running: true, running_distance: "직접입력", running_distance_custom: "90" } });
  assert.equal((await route.post({ distance: "직접입력", distanceCustom: 180 })).status, 200);
  assert.equal(route.row().mileage_checkpoint.km, 201.5);
  now += 6 * hour;
  assert.equal((await route.post({ isRunning: false })).status, 200);
  assert.equal(route.row().mileage_checkpoint.km, 203);
  now += 72 * hour;
  assert.equal((await route.post({ isRunning: true })).status, 200);
  assert.equal(route.row().mileage_checkpoint.km, 203);
  assert.equal(life.accumulatedShoeDistance(life.profileShoeData(route.row()), now + 24 * hour), 209);
});

test("saving a nickname through the mobile profile API does not move the mileage boundary", async (t) => {
  const start = Date.UTC(2026, 11, 10);
  const hour = 3_600_000;
  t.mock.method(Date, "now", () => start + 23 * hour);
  let current = { ...existing, updated_at: new Date(start).toISOString(), is_running: true,
    running_distance: "직접입력", running_distance_custom: "90" };
  const { POST } = load("@/app/api/mobile/profile-save/route", {
    "next/server": { NextResponse: Response },
    "@/lib/surveyStorage": { getSurveyData: () => ({}) },
    "@/lib/mobileToken": { getBearerToken: () => "session", verifyMobileToken: () => ({ oauthId: "runner" }) },
    "@/lib/mobileOauth": { mobileSupabase: { from() {
      let update;
      return {
        select() { return this; },
        eq() { return this; },
        update(values) { update = values; return this; },
        async maybeSingle() {
          if (update) current = { ...current, ...update };
          return { data: current };
        },
      };
    } } },
  });
  const response = await POST(new Request("http://localhost/api/mobile/profile-save", {
    method: "POST", body: JSON.stringify({ runner_nickname: "Runner" }),
  }));
  assert.equal(response.status, 200);
  assert.equal(current.mileage_checkpoint.at, new Date(start).toISOString());
  assert.equal(life.accumulatedShoeDistance(life.profileShoeData(current), start + 24 * hour), 203);
});


test("existing profiles can update running percentages without changing their stored shoe", async () => {
  const initial = { ...existing, shoe_brand: "Unlisted", shoe_model: "An older model", running_mix: null };
  const route = makeRoute(stats, { initial });
  assert.equal((await route.post({ brand: "Nike", model: "FuelCell SC Elite" })).status, 422);
  assert.deepEqual(route.row(), initial);
  assert.equal((await route.post({ runningMix: { lsd: 90, tempo: 10 } })).status, 200);
  assert.deepEqual(route.row().running_mix, { lsd: 90, tempo: 10 });
  assert.equal(route.row().shoe_model, initial.shoe_model);
  assert.equal(route.row().accumulated_distance, initial.accumulated_distance);
});

test("saved percentages determine the Home estimate after the profile is reloaded", async () => {
  const initial = { ...existing, weight: 70, shoe_brand: "New Balance", shoe_model: "FuelCell SC Elite", running_mix: null };
  const route = makeRoute(stats, { initial });
  assert.equal(life.calculateShoeLife(life.profileShoeData(initial)).recommendedLife, 400);
  const runningMix = { easy: 25, interval: 25, tempo: 25, lsd: 25 };
  assert.equal((await route.post({ runningMix })).status, 200);
  const saved = JSON.parse(JSON.stringify(route.row()));
  assert.deepEqual(saved.running_mix, runningMix);
  assert.equal(saved.accumulated_distance, initial.accumulated_distance);
  assert.equal(life.calculateShoeLife(life.profileShoeData(saved)).recommendedLife, 390);
});

test("pre-migration profiles can save other settings and receive a targeted running-mix error", async () => {
  const route = makeRoute(stats, { initial: existing });
  const response = await route.post({ runningMix: { lsd: 90, tempo: 10 }, isRunning: true });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).field, "mix");
  assert.deepEqual(route.row(), existing);
  assert.equal((await route.post({ isRunning: true })).status, 200);
  assert.equal(route.row().is_running, true);
});

test("Shoe Insights uses the legacy profile fields when running_mix has not been migrated", async () => {
  const selections = [];
  const { GET } = load("@/app/api/shoe-insights/route", {
    "next/server": { NextResponse: Response },
    "@/lib/surveyStorage": { getSurveyData: () => ({}) },
    "@supabase/supabase-js": { createClient: () => ({ from() {
      return { async select(columns) {
        selections.push(columns);
        return columns.includes("running_mix")
          ? { error: { code: "42703", message: "column user_profile.running_mix does not exist" } }
          : { data: [existing] };
      } };
    } }) },
  });
  const response = await GET();
  assert.equal(response.status, 200);
  assert.equal((await response.json()).averageAccumulatedDistance, existing.accumulated_distance);
  assert.equal(selections.length, 2);
  assert.equal(selections[1].includes("running_mix"), false);
});
