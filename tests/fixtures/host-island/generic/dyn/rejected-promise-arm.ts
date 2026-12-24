// `bad ? Promise.reject(error) : load()` with no type around it: the rejection is a promise of whatever the other arm loads.
interface Loaded { readonly n: number; dispose(): void }
async function load(n: number): Promise<Loaded> { return { n, dispose() { console.log('gone', n); } }; }
const pick = (bad: boolean) => (bad ? Promise.reject(new Error('disposed')) : load(3));
function chosen(bad: boolean) { const made = bad ? Promise.reject(new TypeError('late')) : load(4); return made; }
void pick(false).then((d) => { d.dispose(); return pick(true); }).catch((reason: unknown) => { console.log(String(reason)); })
  .then(() => chosen(false)).then((d) => { console.log(d.n); return chosen(true); }).then((d) => console.log('never', d.n), (reason: unknown) => console.log(String(reason)));

class Field { private on = false; tick(ms: number): void { this.on = ms > 0; } get lit(): boolean { return this.on; } }
interface Dressing { readonly n: number; readonly field: Field | null; readonly stats: { levels: number[] }; readonly meshes: ReadonlySet<Field>; update(dt: number): void; idle(): Promise<void>; dispose(): void }
async function dress(n: number, opts: { a: number[] }, plugins: readonly Field[] = []): Promise<Dressing> {
  const stats = { levels: opts.a }; let busy: Promise<void> | null = null; const field = plugins[0] ?? null;
  return { n, field, stats, meshes: new Set(plugins), update(dt) { field?.tick(dt); busy = null; }, async idle() { if (busy) await busy; }, dispose() { console.log('gone', n); } };
}
class Env {
  disposed = false; private held: Dressing | null = null;
  async go(): Promise<void> {
    const after = Promise.race([Promise.resolve(), new Promise<void>((r) => { setTimeout(r, 5); })]);
    let dressing: Promise<void> = Promise.resolve();
    dressing = after.then(() => this.disposed ? Promise.reject(new Error("disposed")) : dress(3, { a: [1, 2] }, [new Field()]))
      .then((objects) => { if (this.disposed) { objects.dispose(); return; } this.held = objects; objects.update(2); console.log(objects.n, objects.field?.lit, objects.stats.levels.join('/')); })
      .catch((reason: unknown) => { console.log('caught', String(reason)); });
    await dressing;
  }
  stop(): void { this.disposed = true; this.held?.dispose(); }
}
const e = new Env(); void e.go().then(() => { e.stop(); return e.go(); }).then(() => console.log('done'));
