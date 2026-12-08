// @native-only: the engine lane cannot check an untyped value as a function type
// @options: {"interfaceClassArms": true}
// A value the checker proves present, in a literal's field whose slot takes one of several object kinds.
interface Buf { readonly size: number; destroy(): void }
interface Tex { readonly format: string; view(): string }
interface BufBinding { buffer: Buf; offset?: number; size?: number }
type Resource = Buf | Tex | BufBinding;
interface Entry { binding: number; resource: Resource }

class CoreBuf implements Buf { size = 1; destroy(): void { this.size = 0; } }
class CoreTex implements Tex { format = "core"; view(): string { return this.format; } }
const made = (n: number): Buf => ({ size: n, destroy() {} });
const tex = (): Tex => ({ format: "rgba", view: () => "v" });

const entries: Entry[] = [];
interface Mesh { weights?: Buf; shadow: Buf | null }
const bind = (mesh: Mesh, list: Buf[]): void => {
  if (mesh.weights) entries.push({ binding: 1, resource: { buffer: mesh.weights } });
  entries.push({ binding: 2, resource: { buffer: mesh.shadow! } });
  for (const buffer of list) entries.push({ binding: 3, resource: { buffer } });
  entries.push({ binding: 4, resource: tex() }, { binding: 5, resource: new CoreTex() }, { binding: 6, resource: list[0]! });
};
bind({ weights: made(4), shadow: new CoreBuf() }, [made(8), new CoreBuf()]);
bind({ shadow: made(5) }, [new CoreBuf()]);
interface Whole { buffer: Buf; offset?: number; size: number }
const whole = (w: Whole): BufBinding => w;
entries.push({ binding: 7, resource: whole({ buffer: made(9), size: 2 }) });
const describe = (r: Resource): string => ("buffer" in r ? `buffer ${r.buffer.size} ${r.offset ?? "-"}` : "format" in r ? `texture ${r.view()}` : `bare ${r.size}`);
console.log(entries.map((e) => `${e.binding} ${describe(e.resource)}`).join("\n"));
