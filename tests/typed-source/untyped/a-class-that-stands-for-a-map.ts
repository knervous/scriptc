// A class that implements Map passes itself to its forEach callbacks.
class UriMap<T> implements Map<string, T> {
  [Symbol.toStringTag] = "UriMap"; own = new Map<string, { k: string; v: T }>();
  set(k: string, v: T): this { this.own.set(k.toLowerCase(), { k, v }); return this; } get(k: string) { return this.own.get(k.toLowerCase())?.v; } has(k: string) { return this.own.has(k.toLowerCase()); }
  get size() { return this.own.size; } clear() { this.own.clear(); } delete(k: string) { return this.own.delete(k.toLowerCase()); }
  forEach(clb: (value: T, key: string, map: Map<string, T>) => void, thisArg?: any): void { if (typeof thisArg !== "undefined") clb = clb.bind(thisArg); for (const [_, e] of this.own) clb(e.v, e.k, this as any); }
  *values(): MapIterator<T> { for (const e of this.own.values()) yield e.v; } *keys(): MapIterator<string> { for (const e of this.own.values()) yield e.k; }
  *entries(): MapIterator<[string, T]> { for (const e of this.own.values()) yield [e.k, e.v]; } *[Symbol.iterator](): MapIterator<[string, T]> { for (const [, e] of this.own) yield [e.k, e.v]; }
}
const um = new UriMap<number>().set("A", 1).set("b", 2); const ul: string[] = []; um.forEach((v, k) => ul.push(k + v)); for (const [k, v] of um) ul.push(k + v); console.log(ul.join(), [...um.values()].length, um.get("a"));
