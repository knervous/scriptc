// JavaScript Error subclasses, two levels deep, whose constructors pass an untyped message to super and then add own
// fields; built here and read back through untyped parameters.
export class LedgerError extends Error {
  constructor(message, account) { super(message); this.account = account; this.retries = 0; }
  label() { return this.name + "[" + this.account + "]"; }
}
export class OverdraftError extends LedgerError {
  constructor(message, account, shortBy) { super(message, account); this.shortBy = shortBy; this.name = "OverdraftError"; }
}
export class QuietError extends Error { constructor(tag) { super(); this.tag = tag; } }
const keysIn = (o) => { const keys = []; for (const k in o) keys.push(k); return keys.join(","); };
const describe = (e) => [e instanceof LedgerError, e instanceof OverdraftError, e instanceof Error, e.name, JSON.stringify(e.message),
  Object.prototype.hasOwnProperty.call(e, "message"), "keys:" + Object.keys(e).join(","), "in:" + keysIn(e), "account" in e, "shortBy" in e].join(" ");
export function report() {
  const out = [];
  for (const message of ["insufficient funds", 42, undefined, null, true]) out.push(describe(new LedgerError(message, "acct-" + typeof message)));
  const over = new OverdraftError("short", "acct-9", 12.5);
  over.retries++;
  out.push(describe(over), over.label(), String(over), over.shortBy + over.retries);
  const quiet = new QuietError("q1");
  out.push(describe(quiet), String(quiet), quiet.tag);
  return out.join("\n");
}
export function make(kind, message) { return kind === "over" ? new OverdraftError(message, "acct-x", 1) : new LedgerError(message, "acct-y"); }
export const keysOf = (o) => "in:" + keysIn(o) + " keys:" + Object.keys(o).join(",");
