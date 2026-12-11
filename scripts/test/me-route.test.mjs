import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setImmediate } from "node:timers/promises";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

const route = ts.transpileModule(
  readFileSync(new URL("../../src/app/api/me/route.ts", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS } },
).outputText;

function createRoute({ oauthId = "runner-1", query }) {
  const exports = {};
  const supabase = {
    from(table) {
      return {
        select() { return this; },
        eq(column, value) {
          if (column === "provider") {
            assert.equal(table, "users");
            assert.equal(value, "google");
          } else {
            assert.equal(column, "oauth_id");
            assert.equal(value, oauthId);
          }
          return this;
        },
        single() { return query(table); },
      };
    },
  };
  vm.runInNewContext(route, {
    exports,
    URL,
    console: { error() {} },
    process: { env: {} },
    require(name) {
      if (name === "@/lib/webAuth") {
        return { getWebSession: async () => oauthId ? { oauthId, provider: "google" } : null };
      }
      if (name === "next/server") return { NextResponse: Response };
      if (name === "@supabase/supabase-js") return { createClient: () => supabase };
      throw new Error(name);
    },
  });
  return (search = "") => exports.GET(new Request(`https://shoeplan.example/api/me${search}`));
}

test("signed-out requests return the existing empty shape without querying Supabase", async () => {
  const get = createRoute({ oauthId: null, query: () => assert.fail("unexpected database read") });
  const response = await get();
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { oauthId: null, profile: null, user: null });
});

test("profile-only reads retain the session ID and skip the users query", async () => {
  const profile = { shoe_model: "Pegasus 41" };
  const get = createRoute({ query(table) {
    assert.equal(table, "user_profile");
    return { data: profile };
  } });
  assert.deepEqual(await (await get("?view=profile")).json(), { oauthId: "runner-1", profile, user: null });
});

test("full reads start both queries before either resolves and return partial data on error", async () => {
  const started = [];
  const release = {};
  const get = createRoute({ query(table) {
    started.push(table);
    return new Promise((resolve) => { release[table] = resolve; });
  } });
  const request = get();
  await setImmediate();
  assert.deepEqual(started, ["user_profile", "users"]);
  const user = { nickname: "Runner" };
  release.user_profile({ data: null, error: { message: "profile missing" } });
  release.users({ data: user });
  assert.deepEqual(await (await request).json(), { oauthId: "runner-1", profile: null, user });
});
