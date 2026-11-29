// Untyped member sites (a read, a getter, a method call and a write per receiver) over receivers the caller builds:
// a class, its subclass, an unrelated class with the same members, and plain objects.
export class Ledger {
  constructor(owner, balance) { this.owner = owner; this.balance = balance; }
  fee() { return this.balance / 100; }
  get tag() { return `L:${this.owner}`; }
}
export class Vault extends Ledger {
  constructor(owner, balance, lock) { super(owner, balance); this.lock = lock; }
  fee() { return 0; }
  get tag() { return `V:${this.lock}`; }
}
export class Coupon {
  constructor(code) { this.owner = code; this.balance = -1; }
  fee() { return "none"; }
  get tag() { return "C"; }
}
export function settle(items) {
  const out = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    out.push(`${it.owner}:${it.balance}:${it.fee()}:${it.tag}`);
    it.balance = it.balance + 1;
  }
  return out.join(" ");
}
export const ledgers = (n) => Array.from({ length: n }, (_, i) => new Ledger(`o${i}`, i * 100));
