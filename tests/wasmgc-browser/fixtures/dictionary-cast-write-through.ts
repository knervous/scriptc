// @options: {"experimentalCastWriteThrough": true}
// A dictionary cast from untyped data (`unknown as Record<string, number>`) is the same object in JavaScript: a write
// through it is seen by every alias, a later typed read sees an alias's write, `in` and delete act on the object, and
// keys and JSON enumerate it.
function doubled(target: unknown, key: string, by: number): void {
  const record = target as Record<string, number>;
  record[key] = record[key]! + by;
}
const counter: unknown = JSON.parse('{"hits":10,"misses":2}');
doubled(counter, "hits", 5);
const view = counter as Record<string, number>;
console.log("write", view.hits, view["misses"]);
(counter as any).misses = 7;
console.log("alias write", view["misses"]);
view["added"] = 1;
console.log("in", view["added"] !== undefined, "added" in (counter as object), Object.keys(counter as object).join(","));
delete view["misses"];
console.log("delete", "misses" in (counter as object), JSON.stringify(counter), JSON.stringify(view));
const second = counter as Record<string, number>;
second["hits"] = 0;
console.log("two views", view.hits, second.hits, Object.keys(view).join(","));
