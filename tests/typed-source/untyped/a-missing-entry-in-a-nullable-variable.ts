// `let node: Node | null = null; node = this.nodes[id]; if (node) ...`: undefined in a variable declared with null.
export {};
class Node1 { ownerId = 0; readonly id: string; constructor(id: string) { this.id = id; } reset(v: number): void { this.ownerId = v; } }
class Model {
  private _decorations: { [id: string]: Node1 } = Object.create(null); private _last = 0;
  delta(old: string[], count: number): string[] {
    let oldIndex = 0, newIndex = 0; const result = new Array<string>(count), oldLen = old.length; let removed = 0;
    while (oldIndex < oldLen || newIndex < count) {
      let node: Node1 | null = null;
      if (oldIndex < oldLen) {
        let decorationId: string;
        do { decorationId = old[oldIndex++]; node = this._decorations[decorationId]; } while (!node && oldIndex < oldLen);
        if (node) { removed++; node.reset(0); }
      }
      if (newIndex < count) {
        if (!node) { const id = 'd' + (++this._last); node = new Node1(id); this._decorations[id] = node; }
        node.ownerId = 5; node.reset(7); result[newIndex] = node.id; newIndex++;
      } else if (node) { delete this._decorations[node.id]; }
    }
    return [...result, 'removed ' + removed];
  }
}
const m = new Model();
console.log(m.delta([], 2).join(), m.delta(['d1', 'x', 'd2'], 3).join(), m.delta(['x', 'y'], 1).join(), m.delta(['x', 'd1'], 0).join(), m.delta(['d1'], 1).join());
