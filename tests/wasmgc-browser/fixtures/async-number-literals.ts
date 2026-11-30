// An async function that awaits keeps its number literals: NaN, the infinities and -0 (also the implicit end of a
// one-argument slice), whether it awaits a plain value or an untyped one.
async function plain(k: number): Promise<string> {
  await 0;
  const a = [1, 2, 3].slice(k);
  const s = "abcd".slice(k);
  const lim = Infinity, low = -Infinity, nan = NaN, negZero = -0;
  return [a.join("|"), s, lim, low, Number.isNaN(nan), Object.is(negZero, -0), 1 / negZero, Math.min(lim, 5)].join(",");
}
async function viaUntyped(v: unknown): Promise<string> {
  const got = await v;
  const n = typeof got === "number" ? got : 0;
  const xs = [`${n}`, `${-0 === 0}`, `${Object.is(-0, 0)}`];
  return xs.concat([5, 6, 7].slice(1).map((x) => `${x}`), [`${1 / -0}`]).join(",");
}
async function loop(): Promise<number> {
  const list = [Promise.resolve(1), Promise.resolve(20), Promise.resolve(30)];
  let sum = 0;
  for (const v of await Promise.all(list.slice(1))) sum += v;
  for (const v of await [7, 8]) sum += v;
  return sum;
}
plain(1).then((s) => console.log(s));
viaUntyped(Promise.resolve(Infinity)).then((s) => console.log(s));
loop().then((s) => console.log(s));
