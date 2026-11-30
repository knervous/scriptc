// Chained scope environments across suspension (scope-env.ts; off with SCRIPTC_NO_WASMGC_SHARED_ENVS=1): variables an async
// function or a generator shares with closures stay in its frame's cells, and synchronous closures created inside
// closures it makes chain only up to those closures. Writes before and after await/yield are seen both ways.
async function tick(): Promise<void> { await null; }

async function asyncShared(start: number) {
  let n = start;
  const fns: (() => string)[] = [];
  const make = (tag: string) => {
    let local = tag + n;
    const read = () => `${tag}:${local}:${n}`;
    const write = (v: number) => { n = v; local += "*"; };
    fns.push(read);
    return write;
  };
  const w1 = make("a");
  await tick();
  n += 1;
  const w2 = make("b");
  w1(100);
  await tick();
  w2(200);
  return fns.map(f => f()).join(" ") + " n=" + n;
}

function* gen(seed: number): Generator<string, string, number> {
  let acc = seed;
  const peek = () => acc;
  const mk = (k: number) => { let own = k; return () => { own += acc; return own; }; };
  const f = mk(1);
  const got: number = yield "first " + f() + " " + peek();
  acc += got;
  const g = mk(2);
  yield "second " + f() + " " + g() + " " + peek();
  return "done " + acc;
}

async function main() {
  console.log(await asyncShared(1));
  const it = gen(10);
  console.log(it.next(0).value);
  console.log(it.next(5).value);
  console.log(it.next(0).value);
  // A closure created before an await and called after it, over a sync helper's scope and the async frame.
  let shared = "s";
  const later = ((x: string) => { let y = x + "y"; return () => x + y + shared; })("x");
  await tick();
  shared = "S";
  console.log(later());
}
main();
