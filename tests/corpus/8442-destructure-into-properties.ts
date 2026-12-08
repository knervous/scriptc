// Destructuring assignment from an untyped value into properties and elements: the receiver first, then the read.
class Target {
  lods: number[] = [];
  size = 0;
  fill(text: string): number {
    ({ lods: this.lods, size: this.size } = JSON.parse(text));
    return this.lods.length + this.size;
  }
}
const target = new Target(), steps: string[] = [];
console.log(target.fill('{"lods":[4,5,6],"size":10}'), target.lods.join(), target.size);

const pair: number[] = [1, 2], held = { name: "", deep: { n: 0 } };
function at(step: string): number[] {
  steps.push(step);
  return pair;
}
let rest = 0;
({ a: at("first")[1], "b": held.name, c: held.deep.n, d: rest } = JSON.parse('{"a":7,"b":"text","c":8,"d":9}'));
console.log(pair.join(), held.name, held.deep.n, rest, steps.join());
try {
  target.fill("null");
} catch (e) {
  console.log(e instanceof TypeError, target.size);
}
