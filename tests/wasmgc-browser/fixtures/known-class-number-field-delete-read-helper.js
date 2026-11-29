// A JavaScript class whose constructor stores a number literal in a field (TypeScript infers number for it); untyped
// code deletes the field, and a closure that captured the instance reads it again.
export class Meter { constructor() { this.level = 3; } }
const clear = (o) => { delete o.level; };
export function reread() {
  const m = new Meter();
  const before = m.level;
  const level = () => m.level;
  clear(m);
  return `${before} -> ${String(level())} has:${"level" in m}`;
}
