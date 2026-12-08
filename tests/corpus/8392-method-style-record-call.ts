// A function field of a narrowed record, called as a method at module level.
interface R { readonly event: string }
type Plan = { readonly valid: false; readonly message: string } | { readonly valid: true; readonly apply: () => R };
function plan(ok: boolean): Plan { return ok ? { valid: true, apply: () => ({ event: "e" }) } : { valid: false, message: "no" }; }
const a = plan(true);
if (a.valid) console.log(a.apply().event);
const said = (ok: boolean): string => { const p = plan(ok); return p.valid ? p.apply().event : p.message; };
console.log(said(true), said(false));
