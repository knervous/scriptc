// A class behind an interface whose method takes a list of a wider record and writes to its records (a label layer that keeps
// its slot on each label): the caller's own records, not copies. Each label is looked up once, not once per frame.
class Slot { readonly id: string; constructor(id: string) { this.id = id; } }
type LayerInput = { id: string; text: string; color?: string; background?: string; slot?: Slot };
interface GameInput { id: string; text: string; color?: string; slot?: Slot }
interface GameLayer { sync(inputs: readonly GameInput[]): void; made(): number }
class Layer {
  private records = new Map<string, Slot>();
  private count = 0;
  made(): number { return this.count; }
  sync(inputs: readonly LayerInput[]): void { for (const input of inputs) this.slotFor(input); }
  private slotFor(input: LayerInput): void {
    if (input.slot !== undefined) return;
    this.count++;
    let slot = this.records.get(input.id);
    if (!slot) this.records.set(input.id, (slot = new Slot(input.id)));
    input.slot = slot;
  }
}
const create = (): GameLayer => new Layer();
const all: GameInput[] = [{ id: "a", text: "A" }, { id: "b", text: "B", color: "red" }];
const layer: GameLayer | null = create();
for (let frame = 0; frame < 5; frame++) layer?.sync(all);
const own = new Layer();
own.sync([{ id: "c", text: "C", background: "blue" }]);
console.log(layer?.made(), own.made(), all[0]!.slot?.id, all[1]!.slot?.id);
export {};
