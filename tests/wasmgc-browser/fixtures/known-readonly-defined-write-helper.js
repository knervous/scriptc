// A class whose constructor defines a read-only own property, written in strict code.
export class Ticket { constructor(n) { Object.defineProperty(this, "number", { value: n }); this.seat = "A"; } }
export function overwrite() {
  const t = new Ticket(4);
  try { t.number = 5; return "wrote"; } catch (e) { return e.name + ": " + e.message + " | " + t.number; }
}
