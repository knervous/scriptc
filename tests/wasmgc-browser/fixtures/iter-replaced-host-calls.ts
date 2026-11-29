// While the page's Array.prototype[Symbol.iterator] runs backwards, calls between the program and the page keep their
// arguments in order: a callback's parameters, a Date setter's fields, Object.assign's sources, a page function's and
// a page method's arguments (more than the host's fixed-arity calls take), and console.log's values.
import { backwards, engineOrder, opened, callBack, merged, joinMany, joiner } from "./iter-replaced-host-calls-helper.js";
function run(): string[] {
  const out: string[] = [];
  out.push(`callback ${callBack((x: string, y: string, z: string) => x + y + z)} opened ${opened()}`);
  const when = new Date(0);
  when.setUTCHours(1, 2, 3);
  out.push(`date ${when.toISOString()} opened ${opened()}`);
  out.push(`assign ${merged()} opened ${opened()}`);
  out.push(`call ${joinMany("a", "b", "c", "d", "e", "f", "g", "h", "i")} opened ${opened()}`);
  out.push(`method ${joiner.join("1", "2", "3", "4", "5", "6", "7", "8")} opened ${opened()}`);
  return out;
}
const before = run();
backwards();
const during = run();
console.log("one", 2, true);
engineOrder();
const counted = opened();
for (let i = 0; i < before.length; i++) console.log(`before ${before[i]}`);
for (let i = 0; i < during.length; i++) console.log(`during ${during[i]}`);
console.log(`console opened ${counted}`);
