// A class extending a class a function makes (a mixin): a name its base's prototype gains later reaches its instances.
export class Root { constructor() { this.r = 1; } }
const mix = (base) => class extends base {};
export class Blend extends mix(Root) {}
export function run() {
  const b = new Blend();
  const before = String(b.tag);
  Root.prototype.tag = "from root";
  return `${before} ${b.tag} ${new Blend().tag}`;
}
