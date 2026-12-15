// The ledger piece of a two-piece page program (project-gen's linked mode, profile/linked.ts): it keeps the amounts the
// board piece posts and tells the board how many it holds. Both pieces live on one shared memory and one allocator.
declare function board_seen(count: number): void;
declare function core_ticks(): number;

const amounts: number[] = [];
let lastTick = 0;

export function ledger_add(amount: number): number {
  amounts.push(amount);
  lastTick = core_ticks();
  board_seen(amounts.length);
  return ledger_total();
}

export function ledger_total(): number {
  let sum = 0;
  for (const a of amounts) sum += a;
  return sum;
}

/** A rolling checksum of bytes the caller lends for the call. */
export function ledger_checksum(bytes: Uint8Array): number {
  let h = 7;
  for (let i = 0; i < bytes.length; i++) h = (h * 31 + bytes[i]!) >>> 0;
  return h;
}

// Untyped, as code on its way to typed has some: project-gen records what reaches it.
function label(value: any, unit: any) {
  return value + " " + unit;
}

console.log("ledger", label(ledger_total(), "units"), lastTick);
