export interface Product { version: string; name: string; tags: string[]; quality?: string; links: { site: string } }
let product: Product;
if (Object.keys(globalThis).includes("no such global")) product = { version: "0", name: "n", tags: [], links: { site: "s" } };
else {
  product = { /* filled in by the build */ } as unknown as Product;
  if (Object.keys(product).length === 0) Object.assign(product, { version: "1-dev", links: { site: "x" } });
}
export default product;
