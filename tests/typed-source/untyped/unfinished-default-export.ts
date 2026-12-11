// A module's default export is an object whose type requires more than it has.
import product from "./product-helper/product.ts";
console.log(product.version, product.quality === "stable", product.name === undefined, product.links.site.length, product.tags?.length ?? "none", `${product.name}`);
function text(value: string | undefined): string { return value ?? "none"; }
console.log(text(product.name), text(product.version), Object.keys(product).join());
