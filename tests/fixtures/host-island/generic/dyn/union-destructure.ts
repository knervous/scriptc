// `const { position, target } = camera` where the arms hold a class, another class and a plain record.
interface V3 { x: number; y: number; z: number }
class Vector3 { x: number; y: number; z: number; constructor(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; } set(x: number, y: number, z: number): void { this.x = x; this.y = y; this.z = z; } len(): number { return Math.hypot(this.x, this.y, this.z); } }
class LiteV { x = 1; y = 1; z = 1; dirty = false; }
interface Cam { readonly position: V3; readonly target: V3; fov: number }
class SeamCam implements Cam { readonly position = new Vector3(0, 2, -10); readonly target = new Vector3(0, 0, 0); fov = 1; }
class LiteCam implements Cam { readonly position = new LiteV(); readonly target = new LiteV(); fov = 2; }
function look(camera: Cam): number { const { position, target } = camera; position.x = target.x + 3; position.y += 1; return position.x + position.y + target.z; }
const a = new SeamCam(), b = new LiteCam(), c: Cam = { position: { x: 0, y: 0, z: 0 }, target: { x: 5, y: 0, z: 0 }, fov: 3 };
console.log(look(a), look(b), look(c), a.position.x, a.position.len(), b.position.y, c.position.x);
