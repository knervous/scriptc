// A literal asserted to a type whose required fields it lacks is an untyped object, filled in later: a missing field reads
// as undefined until then, and the finished object is the typed one.
interface Full { id: number; path: string; scheme: string; note?: string }
class Place {
  path = "p";
  scheme = "s";
  toJSON(): Full {
    const made = { id: 1 } as Full;
    if (this.path) made.path = this.path;
    if (this.scheme) made.scheme = this.scheme;
    return made;
  }
}
console.log(JSON.stringify(new Place()), new Place().toJSON().scheme.length);
const part = { path: "only" } as Full;
console.log(part.path, part.scheme === undefined, part.scheme == null, part.scheme ?? "none", "scheme" in part, Object.keys(part).join());
if (!part.scheme) part.scheme = "file";
part.scheme += "s";
console.log(part.scheme.length, part.scheme !== undefined, Object.keys(part).join());
function finish(full: Full): Full { full.note = "done"; return full; }
part.id = 4;
console.log(finish(part) === part, part.note, part.id);
// One assigned later, through `unknown`.
interface Product { version: string; name: string; links: { site: string }; quality?: string }
let product: Product;
if (Object.keys(globalThis).includes("no such global")) product = { version: "0", name: "n", links: { site: "s" } };
else {
  product = { } as unknown as Product;
  if (Object.keys(product).length === 0) Object.assign(product, { version: "1-dev", links: { site: "x" } });
}
const show = (value: unknown): string => String(value);
console.log(product.version, show(product.name), `${product.name}`, product.links.site, product.quality, Object.keys(product).join());
