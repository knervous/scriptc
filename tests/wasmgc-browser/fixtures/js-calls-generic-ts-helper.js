import { defineEffect, isDefined } from "./js-calls-generic-ts-lib/react.ts";
var aurora = defineEffect({
  name: "aurora",
  capabilities: ["webgpu"],
  parameters: { strength: { min: 0, max: 1 }, speed: { min: 0, max: 4 } },
});
export function run(log) {
  log(aurora.name + " " + Object.keys(aurora.parameters).join(",") + " " + aurora.parameters.speed.max);
  log(String(isDefined(aurora)) + " " + Object.isFrozen(aurora));
  var p = { scanlines: { min: 0, max: 1 }, amount: { min: 0, max: 2 } };
  var b = defineEffect({ name: "b", capabilities: ["webgpu"], parameters: p });
  log(b.name + " " + Object.keys(b.parameters).join(","));
}
