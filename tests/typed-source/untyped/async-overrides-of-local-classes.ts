// An async method of a class inside a method overrides its base class's.
interface Act { id: string; run(...args: unknown[]): unknown }
interface Runner { run(action: Act, context?: unknown): unknown }
class ActionRunner implements Runner {
  readonly log: string[] = [];
  async run(action: Act, context?: unknown): Promise<void> { let error: Error | undefined; try { await this.runAction(action, context); } catch (e) { error = e as Error; } this.log.push(action.id + (error ? " " + error.message : "")); }
  protected async runAction(action: Act, context?: unknown): Promise<void> { await action.run(context); }
}
class Holder { private actionRunner: ActionRunner; n = 0; constructor() { const self = this; this.actionRunner = new class extends ActionRunner { protected override async runAction(action: Act, context?: unknown): Promise<void> { self.n++; await action.run(undefined); } }(); } get runner(): ActionRunner { return this.actionRunner; } }
class Loud extends ActionRunner { protected override async runAction(action: Act, context?: unknown): Promise<void> { this.log.push("loud"); await super.runAction(action, context); } }
async function main(): Promise<void> {
  const h = new Holder(), seen: unknown[] = [];
  const a: Act = { id: "a", run: (x) => { seen.push(x); } }, b: Act = { id: "b", run: async (x) => { seen.push(x); throw new Error("no"); } };
  for (const r of [h.runner, new Loud(), new ActionRunner()]) { await r.run(a, 1); await r.run(b, 2); console.log(r.log.join()); }
  console.log(seen.map(String).join(), h.n);
}
main();
export {};
