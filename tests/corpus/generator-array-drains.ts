// A synchronous generator spread into an array literal, or passed to
// Array.from without a mapper, drains its yields into a fresh array of the
// literal's element type: numbers, class instances, strings, an empty
// generator, one already advanced, and one that throws part way.

class Part {
  n: number;
  constructor(n: number) {
    this.n = n;
  }
}
function* nums(k: number): Generator<number> {
  for (let i = 0; i < k; i++) yield i * 1.5;
}
function* parts(): Generator<Part, string, undefined> {
  yield new Part(1);
  yield new Part(2);
  return "end";
}
function* letters() {
  yield "a";
  yield "b";
}
function* none(): Generator<number> {
  return;
}
function* boom(): Generator<number> {
  yield 1;
  throw new Error("boom");
}

const around = [0, ...nums(3), 9];
console.log(around, around.length);
console.log([...parts()].map((p) => p.n).join("+"));
const twice = [...letters(), ...letters()];
console.log(twice.join(""), [...none()].length);
try {
  console.log([...boom()]);
} catch (e) {
  console.log("caught", (e as Error).message);
}
const started = nums(4);
started.next();
console.log([...started], [...started]);
console.log(Array.from(nums(2)), Array.from(parts()).length, Array.from(letters()).join("-"));
let sum = 0;
for (let round = 0; round < 3; round++) for (const v of [...nums(round + 1)]) sum += v;
console.log("sum", sum);
