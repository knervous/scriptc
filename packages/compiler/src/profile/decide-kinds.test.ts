// project-gen's decision per site: the kind it saw at least 99% of the time, else the kinds it saw; null and undefined
// kept however rarely a parameter, local or result saw them.
import { expect, test } from "vitest";
import { decideKinds } from "./project-gen.js";

const counts = (o: Record<string, number>) => new Map(Object.entries(o));

test("one kind decides; several stay open", () => {
  expect(decideKinds("param", counts({ int32: 400 }), 400, 0.99)).toEqual({ type: "int32" });
  expect(decideKinds("param", counts({ int32: 300, string: 100 }), 400, 0.99)).toEqual({ kinds: ["int32", "string"] });
  // An operand's rare other kind is still below the threshold.
  expect(decideKinds("operand", counts({ string: 999, undefined: 1 }), 1000, 0.99)).toEqual({ type: "string" });
});

test("a parameter, local or result that saw null or undefined keeps them, however rarely", () => {
  // A lookup that found nothing once in 368 calls: it answers null, so the local is not just an object.
  expect(decideKinds("local", counts({ object: 367, null: 1 }), 368, 0.99)).toEqual({ kinds: ["null", "object"] });
  // A parameter left out in 7 calls of 3,000.
  expect(decideKinds("param", counts({ int32: 2993, undefined: 7 }), 3000, 0.99)).toEqual({ kinds: ["int32", "undefined"] });
  expect(decideKinds("return", counts({ string: 500, null: 2, undefined: 1 }), 503, 0.99)).toEqual({ kinds: ["null", "string", "undefined"] });
  // Several other kinds stay open, with the nullish ones; a site that only saw undefined is that.
  expect(decideKinds("local", counts({ int32: 60, string: 39, undefined: 1 }), 100, 0.99)).toEqual({ kinds: ["int32", "string", "undefined"] });
  expect(decideKinds("param", counts({ undefined: 5 }), 5, 0.99)).toEqual({ type: "undefined" });
});
