// Variables whose declaration has no typed form hold the value itself: accessors under a type with plain properties, a
// class the checker's subtype reduction dropped, and a logical operator over unrelated classes.
interface Env { platform: string; cwd(): string; arch?: string }
let count = 0, env: Env;
if (count === 0) env = { get platform() { count++; return "p" + count; }, get arch() { return undefined; }, cwd() { return "/"; } };
else env = { platform: "other", cwd: () => "x" };
const first: string = env.platform;
console.log(first, env.platform, env.platform, env.cwd(), env.arch, count);

class SubError extends Error {}
function check(message: string | Error): void {
  const error = typeof message === "string" ? new SubError("sub " + message) : message;
  console.log(error instanceof SubError, error instanceof Error, error.message, error === message);
  throw error;
}
for (const m of ["text", new Error("given"), new SubError("given sub")]) { try { check(m); } catch (e) { console.log(e === m, (e as Error).message); } }

class Range { readonly start: number; constructor(start: number) { this.start = start; } }
class Detailed extends Range { readonly inner: number[]; constructor(start: number, inner: number[]) { super(start); this.inner = inner; } }
const list = [new Detailed(1, [1]), new Detailed(5, [2, 3])];
function both(n: number): void {
  const a = list.find((x) => x.start > n) || new Range(-1);
  const b = list.find((x) => x.start >= n);
  console.log(a !== b, a === b, a.start, b?.start, b?.inner.length);
}
both(0); both(1); both(5); both(9);
