// One class has an abstract property as a field, another as a getter alone: a write through the base throws there.
abstract class Area { abstract node: { tag: string }; tag(): string { return this.node.tag; } }
class TextArea extends Area { inner = { tag: "textarea" }; get node(): { tag: string } { return this.inner; } }
class NativeArea extends Area { node: { tag: string }; constructor() { super(); this.node = { tag: "div" }; } }
const areas: Area[] = [new TextArea(), new NativeArea()];
for (const area of areas) console.log(area.tag(), area.node.tag);
function retag(area: Area): string { try { area.node = { tag: "p" }; return area.tag(); } catch (e) { return (e as Error).message; } }
console.log(areas.map(retag).join("; "));
export {};
