import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const catalogUrl = new URL("../../src/data/shoeDB.ts", import.meta.url);
const publicUrl = new URL("../../public/", import.meta.url);
const { outputText } = ts.transpileModule(readFileSync(catalogUrl, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
});
const catalog = {};
new Function("exports", outputText)(catalog);

test("every recommendation has a local product image", () => {
  assert.ok(catalog.SHOES_DB.length > 0);

  for (const shoe of catalog.SHOES_DB) {
    assert.match(shoe.image, /^\/preview-images\/[a-z0-9-]+\.webp$/);
    assert.ok(existsSync(new URL(shoe.image.slice(1), publicUrl)), `${shoe.name}: ${shoe.image}`);
  }
});
