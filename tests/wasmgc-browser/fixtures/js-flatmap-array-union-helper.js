// flatMap over array literals whose callbacks answer an array on every path, of different shapes: a one-pair array
// or none (a UI renderer's instrument scene reads its studio lights this way), and a pair of numbers or none.
export function run(out, spec) {
  const a = { raw: (k) => k in spec, number: (k) => spec[k] };
  const pairs = ["key", "keyRadius", "fill", "floor"].flatMap((e) => a.raw(`studio.${e}`) ? [[e, a.number(`studio.${e}`)]] : []);
  out(JSON.stringify(pairs));
  out(JSON.stringify(Object.fromEntries(["key", "fill"].flatMap((e) => a.raw(`studio.${e}`) ? [[e, a.number(`studio.${e}`)]] : []))));
  const nums = [1, 2, 3, 4, 5].flatMap((n) => n % 2 ? [n, n * 10] : []);
  out(`${nums.join(",")} ${nums.length}`);
}
