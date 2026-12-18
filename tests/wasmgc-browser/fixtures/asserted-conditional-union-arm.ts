// A conditional asserted to one implementation of an interface the program
// stores several implementations of: the assertion picks that arm.
interface Paint { readonly kind: string; version: number; label?: string }
interface Gloss extends Paint { shine: number; coat?: number }
interface Flat extends Paint { grain: string; dust: number }
interface Brush { paint: Paint }
type Override = Paint | { readonly from: Paint; note: string };
const fromOverride = (o: Override): Paint => ("from" in o ? o.from : o);
const gloss = (shine: number): Gloss => ({ kind: "gloss", version: 0, shine });
const flat = (grain: string): Flat => ({ kind: "flat", version: 0, grain, dust: 1 });
const brushes: Brush[] = [{ paint: flat("coarse") }, { paint: gloss(2) }];
function flatOf(brush: Brush, override?: Override): number {
  const p = (override !== undefined ? fromOverride(override) : brush.paint) as Flat;
  p.version++;
  p.dust += 2;
  return p.dust + p.grain.length;
}
console.log(flatOf(brushes[0]!), flatOf(brushes[0]!, { from: flat("ab"), note: "n" }), flatOf(brushes[1]!, brushes[0]!.paint));
console.log((brushes[0]!.paint as Flat).dust, brushes[0]!.paint.version, brushes[1]!.paint.version);
export {};
