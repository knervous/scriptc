// `keys(): IterableIterator<K> { return this.map.keys(); }`, and a generator declared the same way.
export {};
class Both<K, V> {
  private readonly to = new Map<K, V>();
  private readonly back = new Map<V, K>();
  set(key: K, value: V): this { this.to.set(key, value); this.back.set(value, key); return this; }
  keys(): IterableIterator<K> { return this.to.keys(); }
  values(): IterableIterator<V> { return this.to.values(); }
  *pairs(): IterableIterator<[K, V]> { for (const key of this.keys()) yield [key, this.to.get(key)!]; }
  [Symbol.iterator](): IterableIterator<K> { return this.back.values(); }
}
const names = new Both<string, number>().set("a", 1).set("b", 2), items = new Both<{ id: number }, string>().set({ id: 7 }, "x");
console.log(new Set(names.keys()).size, [...names.values()].join(), [...names].join(), [...names.pairs()].map(([key, value]) => key + value).join());
for (const item of items.keys()) console.log(item.id);
for (const [item, name] of items.pairs()) console.log(item.id, name);
const iterator = names.keys();
console.log(iterator.next().value, iterator.next().value, iterator.next().done, Array.from(items.values()).length);
