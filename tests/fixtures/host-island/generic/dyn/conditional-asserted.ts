// `(c ? a : b) as View`: the assertion is the program's claim about either arm.
interface Mat { name: string; _v: number; _src?: Mat }
class Tex { constructor(readonly id: number) {} }
interface Pbr extends Mat { alpha: number; tex: Tex }
interface Std extends Mat { alphaCutOff: number; stencil?: string; tex: Tex | null }
interface Mesh { material: Mat | null | undefined }
const std: Std = { name: 's', _v: 1, alphaCutOff: 4, tex: null }; const pbr: Pbr = { name: 'p', _v: 2, alpha: 1, tex: new Tex(1) };
function src(m: Mat): Mat { return m._src ?? m; }
const meshes: Mesh[] = [{ material: std }, { material: null }, { material: pbr }];
function f(mesh: Mesh, over?: Mat | null): number { const mat = (over !== undefined ? src(over as Mat) : mesh.material) as Std; mat._v += 10; return mat.alphaCutOff + (mat.tex ? 1 : 0); }
console.log(f(meshes[0]!), f(meshes[1]!, std), std._v, pbr._v);
