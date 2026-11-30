// A JavaScript class instance given a property its class does not declare, read back, listed and deleted.
export class Crate {
  constructor(n) { this.n = n; }
}
export function label(c, text) { c.label = text; return `${c.label} ${Object.keys(c).join(",")}`; }
export function unlabel(c) { const had = delete c.label; return `${had} ${c.label} ${Object.keys(c).join(",")}`; }
