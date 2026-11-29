// A JavaScript class whose constructor stores an untyped value in a field that untyped code later deletes; the
// class's own method and getter then read the field through `this`.
export class Slot {
  constructor(v) { this.value = v; }
  read() { return this.value; }
  get current() { return this.value; }
}
const clear = (o) => { delete o.value; };
export function after() {
  const s = new Slot("kept");
  const before = [s.read(), s.current].join("/");
  clear(s);
  return `${before} -> ${String(s.value)}/${String(s.read())}/${String(s.current)} has:${"value" in s}`;
}
