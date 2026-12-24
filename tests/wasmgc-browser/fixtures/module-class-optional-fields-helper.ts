// Classes of a second module: their optional fields are stored in the object itself, as an entry file's classes' are.
export class Body { x: number | null = null; vx?: number; asleep: boolean | undefined = undefined; mass: number | null | undefined; readonly id: number; constructor(id: number, x?: number) { this.id = id; if (x !== undefined) this.x = x; } step(dt: number): void { if (this.x !== null && this.vx !== undefined) this.x = this.x + this.vx * dt; else this.asleep = true; } }
export class Ball extends Body { spin: number | undefined; radius: number | null = 0.5; hit(other: Body): void { const v = this.vx; this.vx = other.vx; other.vx = v; this.mass = other.mass; other.asleep = this.asleep; } }
export class Pool<T> { item: T | undefined; used: number | null = null; take(): number { this.used = (this.used ?? 0) + 1; return this.used; } }
export interface HasMass { mass: number | null | undefined; asleep: boolean | undefined }
export function heavier(a: HasMass, b: HasMass): boolean { return (a.mass ?? 1) > (b.mass ?? 1); }
export function describe(b: Body): string { return `${b.id}:${b.x}:${b.vx}:${b.asleep}:${b.mass}` + (b instanceof Ball ? `:${b.spin}:${b.radius}` : ""); }
