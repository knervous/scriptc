// @native-only: the checked iterator protocol that takes a union source exists under native dyn only
// Array.from over a matrix a method answers (a UI renderer's runtime: `new DOMMatrix(Array.from(this.matrix(layer)))`,
// where `matrix` returns `canonical(...)`: an affine tuple or a projective number[] folded by reduce with no initial
// value, which the compiler holds as a possibly-undefined array). Same output as Node.
type Affine = [number, number, number, number, number, number];
type Projective = number[];
const identity = (): Projective => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const multiply = (a: Projective, b: Projective): Projective => a.map((v, i) => v * b[i]! + (i === 12 ? b[12]! : 0));
function canonical(tilted: boolean, x: number): Affine | Projective {
  if (!tilted) return [1, 0, 0, 1, x, 0];
  const shift = identity(); shift[12] = x;
  return [identity(), shift, identity()].reduce((product, factor) => multiply(product, factor));
}
class Runtime {
  private matrix(tilted: boolean) { return canonical(tilted, 5); }
  flat(tilted: boolean): number[] { return Array.from(this.matrix(tilted)); }
}
const rt = new Runtime();
console.log(rt.flat(false).join(","));
console.log(rt.flat(true).join(","));
