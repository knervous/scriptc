// @ts-nocheck
// `for (let i = 0, l = <untyped>; i < l; i++)` over element accesses, with limits of every kind.
const copy = (a, b, n) => { for (let i = 0, l = n; i < l; i++) a[i] = b[i]; return a; };
const until = (a, n) => { let seen = 0; for (let i = 0, l = n; i !== l; ++i) { if (i > 5) break; seen = seen * 10 + a[i]; } return seen; };
const from = (a, n) => { let s = ""; for (let i = 2, l = n; i < l; i++) { if (a[i] === 7) continue; s = s + a[i] + ","; } return s; };
const uses = (a, n) => { let s = 0; for (let i = 0, l = n; i < l; i++) s = s + a[l - 1 - i] * l; return s; };
const same = (a, b) => { if (a.length !== b.length) return false; for (let i = 0, l = a.length; i < l; i++) if (a[i] !== b[i]) return false; return true; };
const shrinks = (a, n) => { let c = 0; for (let i = 0, l = n; i < l; i++) { a[i] = i; if (i > 2) l = 4; c = c + 1; } return c; };
const after = (a, n) => { let i, l = n; for (i = 0; i < l; i++) a[i] = l; return [i, l, typeof l]; };
const show = (v) => (Array.isArray(v) ? `${v.length}[${Array.from(v, show).join(" ")}]` : typeof v === "bigint" ? `${v}n` : typeof v === "string" ? JSON.stringify(v) : Object.is(v, -0) ? "-0" : String(v));
export function run(log) {
  const t = (name, f) => { let r; try { r = show(f()); } catch (e) { r = e.constructor.name; } log(`${name}: ${r}`); };
  const b = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const calls = [];
  const limit = { valueOf() { calls.push("v"); return 3; } };
  const limits = [["3", 3], ["8", 8], ["9", 9], ["12", 12], ["14", 14], ["12.5", 12.5], ["string 12", "12"], ["0", 0], ["-0", -0], ["1", 1], ["2.5", 2.5], ["-2", -2], ["NaN", NaN], ["string", "3"], ["word", "x"], ["undefined", undefined], ["null", null], ["true", true], ["bigint", 3n], ["object", limit], ["ten", 10]];
  for (const pair of limits) {
    const name = pair[0], n = pair[1];
    t(`copy ${name}`, () => copy([], b, n));
    t(`from ${name}`, () => from(b, n));
    t(`uses ${name}`, () => uses(b, n));
    t(`until ${name}`, () => until(b, n));
    t(`shrinks ${name}`, () => shrinks([], n));
    t(`after ${name}`, () => after([], n));
  }
  log(`calls ${calls.length}`);
  t("infinity", () => until(b, Infinity));
  t("large", () => until(b, 2 ** 31 + 2));
  t("larger", () => until(b, 2 ** 40));
  t("past 2^30", () => until(b, 2 ** 30));
  t("overlapping", () => { const o = [1, 2, 3, 4]; return copy(o, o, 4); });
  t("typed arrays", () => Array.from(copy(new Float32Array(3), [1.5, 2.5, 3.5, 4.5], 4)));
  t("from a typed array", () => copy([], new Uint8Array([1, 2, 300]), 3));
  t("into an object", () => JSON.stringify(copy({}, b, 3)));
  t("from a string", () => copy([], "héy", 3));
  t("same", () => [same(b, b.slice()), same(b, [1, 2, 3]), same([NaN], [NaN]), same([0], [-0]), same(["a", null], ["a", null]), same(["a"], ["b"])]);
  t("into nothing", () => copy(null, b, 1));
  t("into nothing, no iteration", () => copy(undefined, b, 0));
}
