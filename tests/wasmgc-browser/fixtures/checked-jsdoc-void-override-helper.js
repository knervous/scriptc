import { Base, Counter, Early, Later } from "./checked-jsdoc-void-override-nodes.js";

/** @param {(line: string) => void} log */
export function run(log) {
  /** @type {Base[]} */
  const nodes = [new Base(), new Counter(), new Early(), new Later()];
  for (const n of nodes) log(`${n.label} ${String(n.update(2))} ${String(n.update(-1))} ${n.count}`);
  const c = new Counter();
  const r = c.update(3);
  log(`direct ${String(r)} ${typeof r} ${c.count}`);
}
