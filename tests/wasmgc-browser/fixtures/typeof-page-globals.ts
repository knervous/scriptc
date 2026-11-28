// `typeof <page global>`: each evaluation sees the global as it is then. A global can appear, change its type and
// vanish between two evaluations; one holding a compiled value answers that value's type; a non-configurable getter
// can answer a different type each time; and a non-configurable, non-writable global keeps its answer.
declare const PG_LATER: unknown, PG_FLIP: unknown, PG_FIXED: unknown, PG_FN: unknown, PG_OBJ: unknown, PG_ABSENT: unknown;
const g = globalThis as Record<string, unknown>;
const seen: string[] = [];
for (let i = 0; i < 6; i++) {
  if (i === 2) g["PG_LATER"] = 1;
  if (i === 3) g["PG_LATER"] = "now a string";
  if (i === 4) delete g["PG_LATER"];
  if (i === 5) g["PG_LATER"] = () => 0;
  seen.push(typeof PG_LATER);
}
console.log(seen.join(" "));
(g["auditDefineGlobals"] as () => void)();
const flips: string[] = [], fixed: string[] = [];
for (let i = 0; i < 4; i++) { flips.push(typeof PG_FLIP); fixed.push(typeof PG_FIXED); }
console.log(flips.join(" "), fixed.join(" "));
g["PG_FN"] = (x: number) => x + 1;
g["PG_OBJ"] = { a: 1 };
console.log(typeof PG_FN, typeof PG_OBJ, typeof PG_ABSENT);
g["PG_OBJ"] = null;
console.log(typeof PG_OBJ, typeof performance, typeof globalThis);
const now = typeof performance !== "undefined" ? performance.now() : Date.now();
console.log(typeof now);
