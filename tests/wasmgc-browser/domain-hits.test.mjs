// The pin rule of domain-hits.mjs: which differences between a case merged and alone keep it alone.
import { test } from "node:test";
import assert from "node:assert/strict";
import { dropRenumbered, firstUse, lostPaths, normalizeName } from "./domain-hits.mjs";

test("names compare across programs: module tags, numbering and hashes go; the harness's functions are dropped", () => {
  assert.equal(normalizeName("%m3.%fn.0123abcd4567.run"), normalizeName("%fn.89abcdef0123.run"));
  assert.equal(normalizeName("$arr12.push"), normalizeName("$arr3.push"));
  assert.equal(normalizeName("%main"), null);
});

test("renumbered helpers count only when their number differs", () => {
  assert.deepEqual(dropRenumbered(["$dynInvoke3", "a"], ["$dynInvoke7"]), [["a"], []]);
  assert.deepEqual(dropRenumbered(["$dynInvoke3", "$dynInvoke4"], ["$dynInvoke7"]), [["$dynInvoke3", "$dynInvoke4"], ["$dynInvoke7"]]);
});

test("a case is pinned only for compiled functions it enters alone that are not first-use set-up", () => {
  assert.ok(firstUse("$atoms.seed") && firstUse("$sym.atom.iterator") && firstUse("$iter.proto.base.get"));
  assert.ok(firstUse(normalizeName("host.js.symbolKey.cold")) && firstUse(normalizeName("host.js.iteratorHelper_40d2.cold")) && firstUse("host.js.symbolKey"));
  assert.ok(firstUse("$rec.find.cold") && !firstUse("$rec.find") && !firstUse("host.js.get_#.cold"));
  assert.ok(!firstUse("$obj.grow") && !firstUse("$dyn.construct.fixed"));
  assert.deepEqual(lostPaths({ onlyAlone: ["$atoms.seed", "$arr.map.fn.%fn.#"], onlyMerged: ["$dyn.rawTyped.is"] }), ["$arr.map.fn.%fn.#"]);
  assert.deepEqual(lostPaths({ onlyAlone: ["$atoms.seed"], onlyMerged: ["$page.ext"] }), []);
  assert.deepEqual(lostPaths({ onlyAlone: [], onlyMerged: ["$dyn.class.meta"] }), []);
});
