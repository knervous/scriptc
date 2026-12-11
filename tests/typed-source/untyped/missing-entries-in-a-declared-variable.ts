// `let kind: Kind; kind = table[ch]; if (typeof kind === "number")`: a variable declared without a value gets a missing entry.
export {};
const table: { [ch: number]: number } = { 36: 0, 58: 1 };
class S { static t: { [ch: number]: string } = { 1: 'one' };
  next(ch: number): string { let type: number; type = table[ch]; if (typeof type === 'number') { return 'type ' + type; } type = 9; return 'other ' + type; }
  text(ch: number): string { let s: string; s = S.t[ch]; if (!s) { s = 'none'; } return s; }
  list(l: string[], i: number): string { let s: string; s = l[i]; if (s === undefined) { return 'past'; } return s; }
  later(l: S[], i: number): string { let s: S, n = 0; for (; n < 2; n++) { s = l[i + n]; if (s) { return 'found' + n; } } return 'no' + n; }
}
const s = new S(); console.log(s.next(36), s.next(58), s.next(7), s.text(1), s.text(2), s.list(['a'], 0), s.list(['a'], 4), s.later([s], 0), s.later([s], 1), s.later([], 0));
