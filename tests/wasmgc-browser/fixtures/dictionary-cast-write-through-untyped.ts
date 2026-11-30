// @options: {"experimentalCastWriteThrough": true}
// A dictionary cast over an object that untyped code built (not JSON): the view is the same object. Writes, reads,
// delete, `in`, enumeration (keys, values, entries, for-in, spread, JSON) and identity all act on that object.
"use strict";
function build(): unknown { const o: any = {}; o.hits = 10; o.misses = 2; return o; }
const src: any = build();
const view = src as Record<string, number>;
view["hits"] = view["hits"]! + 5;
console.log("write", src.hits, view["misses"]);
src.misses = 7;
console.log("alias write", view["misses"]);
view["added"] = 1;
console.log("in", view["added"] !== undefined, "added" in src, Object.keys(src).join(","));
delete view["misses"];
console.log("delete", "misses" in src, Object.keys(view).join(","), Object.values(view).join(","));
console.log("entries", JSON.stringify(Object.entries(view)), JSON.stringify(view), JSON.stringify(src));
const seen: string[] = [];
for (const k in view) seen.push(`${k}=${view[k]}`);
console.log("for-in", seen.join(" "), JSON.stringify({ ...view }));
console.log("identity", (view as unknown) === src, (src as Record<string, number>) === view);
const second = src as Record<string, number>;
second["hits"] = 0;
console.log("two views", view["hits"], second["hits"]);
const frozen: any = build();
Object.freeze(frozen);
const fview = frozen as Record<string, number>;
try { fview["hits"] = 1; console.log("no throw"); } catch (e) { console.log("frozen write", (e as Error).name, fview["hits"]); }
try { delete fview["misses"]; console.log("no throw"); } catch (e) { console.log("frozen delete", (e as Error).name, "misses" in frozen); }
// The same through an `unknown` parameter (the object itself, not a page value, on the native lanes).
function viewOf(o: unknown): Record<string, number> { return o as Record<string, number>; }
function bump(o: unknown, key: string): void { const v = o as Record<string, number>; v[key] = (v[key] ?? 0) + 1; }
const raw: unknown = build();
bump(raw, "hits"); bump(raw, "fresh");
delete viewOf(raw)["misses"];
console.log("param", JSON.stringify(raw), Object.keys(viewOf(raw)).join(","), viewOf(raw) === viewOf(raw), (viewOf(raw) as unknown) === raw, viewOf(raw) === viewOf(build()));
