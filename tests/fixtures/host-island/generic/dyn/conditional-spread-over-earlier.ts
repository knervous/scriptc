// Two conditional spreads of one name: the arm that lacks the name leaves the earlier value.
interface P { alpha?: number; blend?: boolean; n: number }
function mk(m: string, a: number): P { return { n: 1, ...(m === 'B' ? { blend: true, alpha: a } : undefined), ...(m === 'M' ? { alpha: a * 2 } : undefined) }; }
for (const m of ['B', 'M', 'O']) console.log(JSON.stringify(mk(m, 3)));
interface Props { factor: [number, number]; alpha?: number; blend?: boolean; cutoff?: number; name: string }
interface Mat { mode: string; base: [number, number, number, number]; cut: number }
function props(mat: Mat, extra?: Partial<Props>): Props {
  return {
    factor: [mat.base[0], mat.base[1]],
    name: mat.mode,
    ...(mat.mode === 'BLEND' ? { blend: true, alpha: mat.base[3] } : undefined),
    ...(mat.mode === 'MASK' ? { alpha: mat.base[3] * 10, cutoff: mat.cut } : undefined),
    ...extra,
  };
}
for (const mode of ['BLEND', 'MASK', 'OPAQUE']) {
  const p = props({ mode, base: [1, 2, 3, 0.5], cut: 0.25 });
  console.log(p.name, p.alpha, p.blend, p.cutoff, p.factor.join());
  console.log(props({ mode, base: [1, 2, 3, 0.5], cut: 0.25 }, { alpha: 7 }).alpha);
}
const over = { a: 1, b: 'x' };
const pick = (c: boolean): { a: number; b: string } => ({ ...over, ...(c ? { a: 2 } : {}), b: c ? 'y' : over.b });
console.log(JSON.stringify(pick(true)), JSON.stringify(pick(false)));
