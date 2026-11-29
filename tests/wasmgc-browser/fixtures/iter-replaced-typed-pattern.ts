// @known-defect(engine, native, native-any): a typed array or tuple pattern binds by index after the page replaces Array.prototype[Symbol.iterator] (lowerBindingPattern reads the elements and never consults the iteration protocol)
// @known-defect-expect: stdout: list 10,20 opened 0
// Array destructuring runs the array iteration protocol, so once the page replaces Array.prototype[Symbol.iterator],
// a pattern over a typed array or a tuple binds what the replacement yields; each pattern opens it once.
import { replaceWithBackwards, restore, takeOpens } from "./iter-replaced-typed-pattern-helper.js";
const scores: number[] = [10, 20, 30];
const span: [number, number] = [4, 9];
function bind(): string {
  const [first, second] = scores;
  const list = `list ${first},${second} opened ${takeOpens()}`;
  const [low, high] = span;
  return `${list}; tuple ${low},${high} opened ${takeOpens()}`;
}
console.log(`before: ${bind()}`);
replaceWithBackwards();
const replaced = bind();
restore();
console.log(`replaced: ${replaced}`);
console.log(`restored: ${bind()}`);
