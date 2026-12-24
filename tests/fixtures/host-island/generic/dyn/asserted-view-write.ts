// A write through `const v = x as View`, where the program's layouts keep `x`'s own object: it reaches `x`.
interface S { readonly position: { x: number }; readonly range: number }
const pos = { x: 1 };
const sample: S = { position: pos, range: 1 };
function readSample(l: number): S { const mutable = sample as { range: number }; if (l < 0) { mutable.range = 1; return sample; } mutable.range = l; return sample; }
console.log(readSample(5).range, readSample(-1).range, sample.range);
interface Mat { name: string; _v: number }
interface Feat { features: number; features2?: number }
interface Pbr extends Mat { _renderFeatures?: Feat; _lin?: boolean; alpha: number }
interface Std extends Mat { _renderFeatures?: Feat; alphaCutOff: number; _alphaCutOff?: number }
interface Mesh { material: Mat | null; visible: boolean }
const pbr: Pbr = { name: 'p', _v: 1, alpha: 1 };
const std: Std = { name: 's', _v: 1, alphaCutOff: 4 };
const meshes: Mesh[] = [{ material: pbr, visible: true }, { material: std, visible: false }, { material: null, visible: true }];
const compute = (m: Pbr): Feat => ({ features: m._v + 1 });
function build(mesh: Mesh): number {
  if (!mesh.material) return 0;
  const mat = mesh.material as Pbr;
  const rf = (mat._renderFeatures ??= compute(mat)) as Feat;
  return rf.features + (rf.features2 ?? 0);
}
// (Only the materials the assertion holds for: one it does not hold for is a catchable TypeError, on WasmGC too.)
console.log(meshes.filter((mesh) => mesh.material !== std).map(build).join());
console.log(pbr._renderFeatures?.features, std._renderFeatures?.features);
