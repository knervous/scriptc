// A generic function that calls itself on the parts of its argument, after `typeof value === "object"`.
const t = (n: string, f: () => unknown) => { try { console.log(n, f()); } catch (e) { console.log(n, "threw", String(e)); } };
class Result<T> { newValue: T; didChange: boolean; constructor(newValue: T, didChange: boolean) { this.newValue = newValue; this.didChange = didChange; } }
function applyUpdate<T>(value: T | undefined, update: T): Result<T> {
  if (typeof value !== "object" || typeof update !== "object" || !value || !update) return new Result(update, value !== update);
  let didChange = false;
  for (const key in update) if ((update as object).hasOwnProperty(key)) { const r = applyUpdate(value[key], update[key]); if (r.didChange) { value[key] = r.newValue; didChange = true; } }
  return new Result(value, didChange);
}
t("apply", () => { const o = { a: 1, b: "x" }; const r = applyUpdate(o, { a: 1, b: "y" }); return r.didChange + JSON.stringify(r.newValue) + applyUpdate("a", "a").didChange + applyUpdate(undefined, 4).newValue; });
