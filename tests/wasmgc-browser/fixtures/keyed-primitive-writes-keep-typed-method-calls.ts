// Typed method calls stay typed in a program whose untyped JSON nodes take writes under keys it reads at run time,
// when every such write stores a primitive: a slot cleared to undefined, a count, a flag, a label or null. None can
// put a function in a method's place, so a DataView handed to a method arrives as a DataView.
class Gauge {
  total = 0;
  read(view: DataView, at: number): number {
    const value = view.getUint16(at, true);
    this.total += value;
    return value;
  }
}

class Panel {
  readonly gauge = new Gauge();
  sample(view: DataView, at: number): number {
    return this.gauge.read(view, at) * 2;
  }
  scan(view: DataView): number {
    let sum = 0;
    for (let at = 0; at + 2 <= view.byteLength; at += 2) sum += this.sample(view, at);
    return sum;
  }
}

// Takes a texture slot out of a material node: the node keeps the key, cleared.
function take(owner: any, slot: string): unknown {
  const info = owner?.[slot];
  if (info === undefined) return undefined;
  owner[slot] = undefined;
  return info;
}

function tally(counts: any, keys: string[]): void {
  for (const key of keys) counts[key] = Number(counts[key] ?? 0) + 1;
}

function flag(node: any, key: string, on: boolean, label: string | undefined): void {
  node[key] = on;
  node[key + "Label"] = label;
  if (label === undefined) node[key + "Note"] = null;
}

const material = JSON.parse('{"name":"stone","normalTexture":{"index":2},"baseColorTexture":{"index":0}}');
const slots = ["normalTexture", "occlusionTexture", "baseColorTexture"];
const taken = slots.map((slot) => take(material, slot));
const counts: any = JSON.parse("{}");
tally(counts, ["a", "b", "a"]);
const node: any = JSON.parse('{"seen":false}');
flag(node, "seen", true, "first");
flag(node, "fresh", false, undefined);

const bytes = new Uint8Array([1, 0, 2, 0, 3, 1, 9]);
const view = new DataView(bytes.buffer, 0, 6);
const panel = new Panel();
console.log(panel.scan(view), panel.gauge.total);
console.log(panel.sample(new DataView(bytes.buffer, 4), 0));
console.log(JSON.stringify(taken), JSON.stringify(material), Object.keys(material).join(","));
console.log(JSON.stringify(counts), JSON.stringify(node));
