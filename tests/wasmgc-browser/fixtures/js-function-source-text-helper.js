// A cache key built from a hook's source text: the default method, and a function an instance assigns over it.
export class Program {
  onBuild( /* shader, renderer */ ) {}
  cacheKey() { return `${this.constructor.name}:${this.onBuild.toString()}`; }
}
export class Tinted extends Program {
  constructor(tint) {
    super();
    this.tint = tint;
    this.onBuild = function (shader) { shader.tint = tint; };
  }
}
export const hooks = {
  onBuild: (shader) => { shader.flat = true; },
};
export function keys() {
  const plain = new Program(), again = new Program(), tinted = new Tinted(2);
  return [plain.cacheKey(), tinted.cacheKey(), hooks.onBuild.toString(), String(plain.cacheKey() === again.cacheKey())].join("\n");
}
