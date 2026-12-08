// An object literal with accessors that typed code made, read by untyped code and handed back to typed code.
interface Point { x: number; y: number }
class Keeper { point: Point = { x: 0, y: 0 }; keep(p: Point): number { this.point = p; return p.x; } }
const keeper: any = new Keeper();
function counter() { let n = 0; return { a: 1, get x() { return ++n; }, set x(v: number) { n = v; }, y: 2 }; }
const show = (o: any): string => `${Object.keys(o).join()} ${"x" in o} ${JSON.stringify(o)}`;
const c = counter(), loose: any = c;
loose.x = 6;
console.log(show(c), c.x, loose.x);
console.log(keeper.keep(c), keeper.keep({ get x() { return 5; }, y: 2 } as any));
