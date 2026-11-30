// @world: dom-only
// structuredClone with options that do nothing in a browser project: `transfer: []` and `{}` clone as without them, a
// deep copy a later write does not reach.
interface Item { id: number; tags: string[] }
const item: Item = { id: 1, tags: ["a"] };
const c = structuredClone(item, { transfer: [] });
c.tags.push("b");
const d = structuredClone(item, {});
d.tags.push("c");
console.log(item.tags.join(), c.tags.join(), d.tags.join(), c.id, c === item, c.tags === item.tags);
