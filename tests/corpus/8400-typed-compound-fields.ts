// Compound assignment to an optional or nullable field the checker narrowed. Undefined counts as NaN, as in JavaScript.
interface St { off?: number; n: number; s?: string }
function step(st: St, d: number): number { st.off = st.off ?? -105; st.s = st.s ?? "a"; if (st.n > 0) { st.n = 1; } else { st.n = 2; } st.off += d * 2; st.off -= 1; st.off *= 2; st.s += "b"; return st.off; }
const st: St = { n: 1 }; console.log(step(st, 3), step(st, 1), st.off, st.s);
function inc(st: St): void { if (st.off === undefined) return; st.off++; --st.off; st.off++; } inc(st); console.log(st.off);
interface Nl { v: number | null } function nl(o: Nl): void { if (o.v === null) return; o.v += 2; o.v--; console.log(o.v); } nl({ v: 4 });
const late: St = { n: 1, off: 2 }; const clear = (): number => { late.off = undefined; return 1; }; function lt(): void { if (late.off === undefined) return; clear(); late.off += 1; console.log(late.off); } lt();
class C { off?: number; f(): void { this.off = this.off ?? 1; this.off += 2; this.off *= 3; this.off++; console.log(this.off, this.off -= 1); } } new C().f();
