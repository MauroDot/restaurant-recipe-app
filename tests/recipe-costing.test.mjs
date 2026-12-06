import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { test, after } from "node:test";
import ts from "typescript";
const load = createRequire(import.meta.url);
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const temp = mkdtempSync(join(tmpdir(), "recipe-cost-"));
after(() => rmSync(temp, { recursive: true, force: true }));

function loadImplementation(source, target) {
  for (const file of ["costUnitNormalization", "pricing"]) {
    const input = readFileSync(join(root, source, file + ".ts"), "utf8");
    const { outputText } = ts.transpileModule(input, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    });
    writeFileSync(join(temp, target + file + ".js"), outputText.replace(
      /require\("\.\/costUnitNormalization(?:\.js)?"\)/,
      'require("./' + target + 'costUnitNormalization.js")'
    ));
  }
  return load(join(temp, target + "pricing.js"));
}

const implementations = [
  ["web", loadImplementation("src/lib", "web-")],
  ["recipe revision", loadImplementation("functions/src", "revision-")],
];
const ingredient = (unit, currentCost, trimLoss = 0) => new Map([
  ["potatoes", { name: "Potatoes", unit, currentCost, trimLoss }],
]);
const line = (quantity, unit, ingredientName = "Potatoes") => ({ ingredientName, quantity, unit });
for (const [name, pricing] of implementations) {
  const run = (quantity, from, to, price, trim = 0) =>
    pricing.calculateRecipeCost([line(quantity, from)], ingredient(to, price, trim), 2);
  test(name + ": ounces normalize to pounds before costing and yield", () => {
    const base = run(8, "ounces", "lb", 4);
    assert.equal(base.totalCost, 2);
    assert.equal(base.costPerPortion, 1);
    assert.deepEqual(base.unpricedIngredients, []);
    const trim = run(8, "oz.", "pounds", 4, .2);
    assert.equal(trim.totalCost, 2.5);
    assert.equal(trim.costPerPortion, 1.25);
    assert.equal(pricing.recommendMenuPrice(trim.costPerPortion).price32, 1.25 / .32);
  });
  test(name + ": metric, US volume and counted units stay dimension-safe", () => {
    assert.equal(run(500, "g", "kg", 4).totalCost, 2);
    assert.equal(run(8, "fl oz", "qt", 8).totalCost, 2);
    assert.equal(run(6, "each", "dozen", 4).totalCost, 2);
    assert.equal(run(2, "bottle", "bottle", 4).totalCost, 8);
    assert.deepEqual(run(8, "fl oz", "lb", 4).unpricedIngredients, ["Potatoes"]);
    assert.deepEqual(run(1, "case", "lb", 4).unpricedIngredients, ["Potatoes"]);
  });
  test(name + ": invalid cost inputs and missing catalog names are flagged", () => {
    for (const out of [run(NaN,"lb","lb",4), run(-1,"lb","lb",4), run(1,"lb","lb",-4), run(1,"lb","lb",4,1)]) {
      assert.deepEqual(out.unpricedIngredients, ["Potatoes"]);
    }
    const partial = pricing.calculateRecipeCost([line(1,"lb"), line(1,"each","Unknown")], ingredient("lb",4), 2);
    assert.deepEqual(partial.missingIngredients, ["Unknown"]);
    assert.throws(() => pricing.calculateRecipeCost([], new Map(), 0), /Invalid serving count/);
  });
}
test("web and revision conversion tables stay byte-identical", () => {
  assert.equal(readFileSync(join(root,"src/lib/costUnitNormalization.ts"),"utf8"),
    readFileSync(join(root,"functions/src/costUnitNormalization.ts"),"utf8"));
});
