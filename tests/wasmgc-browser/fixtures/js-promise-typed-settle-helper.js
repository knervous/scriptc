// An awaited `new Promise` the checker types by its executor's calls (Promise<boolean>), parked in a set until an
// event resolves it (a UI renderer's runtime waits for visibility this way).
export class Environment {
  constructor() { this.visible = false; this.waiters = new Set(); }
  show() { this.visible = true; for (const w of this.waiters) w.resolve(true); this.waiters.clear(); }
  async whenVisible(timeout) {
    if (this.visible || await new Promise((e, t) => {
      this.waiters.add({ resolve: e });
      setTimeout(() => e(false), timeout);
    })) return "visible";
    return "timed out";
  }
}
