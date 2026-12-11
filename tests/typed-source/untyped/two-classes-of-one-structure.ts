// A class written twice, in two modules: one is made, the other is the type its instances are given for.
import { Decoration } from "./twins-helper/decoration.ts";
import type { Decoration as Shown, Model } from "./twins-helper/model.ts";
class Lines implements Model {
  private readonly made: Decoration[] = [new Decoration(1, { color: "red" }), new Decoration(2, { color: "blue" })];
  decorations(): Shown[] { return this.made; }
  add(line: number): void { this.made.push(new Decoration(line, { color: "green" })); }
}
function show(list: Shown[], first: Shown): string { return list.map((d) => d.line + d.options.color).join() + " " + first.options.color; }
const lines = new Lines(), model: Model = lines, held = model.decorations();
lines.add(3);
console.log(show(held, held[0]!), held.length, held[2] instanceof Decoration);
