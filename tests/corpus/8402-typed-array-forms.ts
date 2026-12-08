// Array forms typed games use: empty slots, functions as elements, filtering to a subclass, a readonly tuple's entries,
// a search or spread over `number[] | Float32Array`, and keys read from optional fields.
{
  interface S { n: number }
  class I { readonly slots: (S | undefined)[] = Array.from({ length: 4 }, () => undefined); }
  const i = new I(); i.slots[1] = { n: 2 }; console.log(i.slots.length, i.slots[0] === undefined, i.slots[1]?.n, i.slots.findIndex((x) => x === undefined));
  const nulls: (string | null)[] = Array.from({ length: 2 }, () => null); nulls[0] = "a"; console.log(nulls.join("-"), nulls[1] === null);
}

{
  class N { x = 1; }
  const wheels = [{ node: new N() }, { node: new N() }], ride = 3;
  const travel = wheels.map(({ node }) => { const o = node.x; return (length: number): void => { node.x = o + ride - length; }; });
  travel[1]?.(1); travel.forEach((t, i) => { t(i); }); console.log(wheels.map((w) => w.node.x).join());
}

{
  class A { k = 1; } class Crate extends A { hp = 3; }
  const all: A[] = [new A(), new Crate(), new Crate()]; const crates = all.filter((t) => t instanceof Crate); console.log(crates.length, crates[0]?.hp);
  const some: (A | undefined)[] = [undefined, new A()]; console.log(some.filter((t) => t !== undefined)[0]?.k);
}

{
  const R = { rungs: [1, 0.85, 0.72] } as const;
  for (const [i, r] of R.rungs.entries()) console.log(i, r);
  const T = ["a", "b"] as const; for (const [i, r] of T.entries()) console.log(i, r);
  for (const k of T.keys()) console.log(k);
  type V = readonly [string, string]; const v: V = ["q", "r"], m: [number, number] = [1, 2]; for (const [i, x] of v.entries()) console.log(i, x);
}

{
  class C { toArray(b: boolean): number[] | Float32Array { return b ? [0, 0, 0] : new Float32Array([1, 0, 2]); } }
  const c = new C(); console.log(c.toArray(true).every((v) => v === 0), c.toArray(false).every((v) => v === 0)); console.log([9, ...c.toArray(false), ...c.toArray(true)].join());
  console.log(c.toArray(false).find((v) => v > 1), c.toArray(true).some((v, i) => i > 2), [...c.toArray(false)].length);
}

{
  const m = /^(\d+) x (\S+)$/.exec("12 x 3.5z"); if (m) console.log(Number.parseInt(m[1] ?? "0", 10), Number.parseFloat(m[2] ?? "1"));
  console.log(Number.parseInt("ff", 16), Number.parseFloat("abc"), Number.parseInt("12px"), parseFloat("2.5e1x"));
}

{
  type G = "a" | "b"; interface C { readonly times: Readonly<Record<number, number>>; readonly maxLevel: number; readonly uses: number } interface D { readonly caps: Readonly<Partial<Record<G, C>>> }
  const tool: D = { caps: { a: { times: { 3: 9 }, maxLevel: 3, uses: 1 } } }, groups: Readonly<Partial<Record<G, number>>> = { a: 3, b: 1 };
  for (const [group, rating] of Object.entries(groups)) {
    const cap = tool.caps[group as keyof typeof tool.caps];
    if (cap === undefined) continue;
    let time = cap.times[rating];
    if (time === undefined) continue;
    const difference = cap.maxLevel - 0;
    if (difference > 1) time /= difference;
    console.log(group, time);
  }
}

{
  const times: Record<number, number> = { 3: 9 }, opt: { a?: number; b?: number } = { a: 3, b: 4 };
  for (const r of Object.values(opt)) { const time = times[r]; if (time === undefined) continue; const w = time * 2; console.log(w, time < 5, Math.max(time, 1)); }
  for (const r of Object.values(opt)) { let time = times[r]; if (time === undefined) continue; if (time < 4) time = 2; time -= 1; time++; const f = (n: number): number => n + 1; console.log(f(time), `${time}`, { time }.time); }
}

{
  interface W { readonly flow: ArrayLike<number> }
  function total(f: W, order: number[], min: number): number { let n = 0; for (const i of order) { if ((f.flow[i] as number) < min) continue; n += i; } return n; }
  console.log(total({ flow: [1, 2, 3] }, [2, 1], 2), total({ flow: new Float32Array([1, 4]) }, [1, 0, 5], 2));
}
