// Typed method calls stay typed in a program that also writes string-keyed
// dictionaries under keys it reads at run time, and a record field named
// `prototype`: a DataView handed to a method arrives as a DataView.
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

function parsed(text: string): Record<string, unknown> {
  const value: unknown = JSON.parse(text);
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
}

function merged(base: string, patch: string): Record<string, unknown> {
  const out = parsed(base);
  const changes = parsed(patch);
  for (const key of Object.keys(changes)) out[key] = changes[key];
  return out;
}

interface Template {
  id: string;
  size: number;
}
interface Placed {
  id: string;
  prototype: Template;
}

function renamed(placed: Placed, id: string): Placed {
  const copy: Placed = { id: placed.id, prototype: placed.prototype };
  const prototype: Template = { id: `${id}-t`, size: placed.prototype.size };
  copy.id = id;
  copy.prototype = prototype;
  return copy;
}

const bytes = new Uint8Array([1, 0, 2, 0, 3, 1, 9]);
const view = new DataView(bytes.buffer, 0, 6);
const panel = new Panel();
console.log(panel.scan(view), panel.gauge.total);
console.log(panel.sample(new DataView(bytes.buffer, 4), 0));
console.log(JSON.stringify(merged('{"volume":3,"muted":false}', '{"muted":true,"theme":"dusk"}')));
const moved = renamed({ id: "a", prototype: { id: "a-t", size: 4 } }, "b");
console.log(moved.id, moved.prototype.id, moved.prototype.size);
