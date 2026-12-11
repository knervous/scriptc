// scripts/node-pin.mjs: the gate and the native suites run on the Node .node-version pins.
import assert from "node:assert/strict";
import test from "node:test";
import { nodePinVerdict, pinnedNode } from "../../scripts/node-pin.mjs";

test("the pinned release runs; another release of its major line warns; another major is refused", () => {
  assert.equal(nodePinVerdict("v24.22.1", "24.22.1").verdict, "ok");
  assert.equal(nodePinVerdict("v24.18.0", "24.22.1").verdict, "warn");
  const refused = nodePinVerdict("v26.7.0", "24.22.1");
  assert.equal(refused.verdict, "refuse");
  assert.match(refused.message, /SCRIPTW_ANY_NODE=1/);
  assert.equal(nodePinVerdict("v26.7.0", null).verdict, "ok");
});

test("the repository pins a Node 24 release, as CI installs it", () => {
  assert.match(pinnedNode() ?? "", /^24\.\d+\.\d+$/);
});
