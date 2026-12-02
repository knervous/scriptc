// A generic arrow bound by a const inside a function (a UI renderer's instrument pass: `const mandatory = <T>(what: string,
// make: () => T): T => { try { ... return make(); } catch (error) { ... throw } }`, then `mandatory("target", () =>
// target("mesh"))`): each instantiation a closure over the enclosing frame, called directly and from closures.
// Same output as Node.
interface RenderTarget { name: string; size: number }
function createPass(id: string, failing: string) {
  const failures: string[] = [];
  const mandatory = <T>(what: string, make: () => T): T => {
    try {
      if (what === failing) throw new Error(`${what} failed`);
      return make();
    } catch (error) {
      failures.push(`${id}/${what}: ${(error as Error).message}`);
      throw error;
    }
  };
  const target = (name: string): RenderTarget => ({ name: `${id}-${name}`, size: name.length });
  const meshTarget = mandatory("target", () => target("mesh"));
  const count = mandatory("count", () => 3);
  const later = () => mandatory("label", () => `${meshTarget.name}x${count}`);
  let mask: RenderTarget | undefined;
  try { mask = mandatory("mask", () => target("mask")); } catch { mask = undefined; }
  return { summary: `${meshTarget.name}:${meshTarget.size} ${count} ${later()} ${mask?.name ?? "no mask"}`, failures };
}
const ok = createPass("p1", "none"), bad = createPass("p2", "mask");
console.log(ok.summary, ok.failures.length);
console.log(bad.summary, bad.failures.join("; "));
