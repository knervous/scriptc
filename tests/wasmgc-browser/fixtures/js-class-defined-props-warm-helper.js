// Reads and writes of properties a class's constructor defines at sites that run many times (an untyped receiver and
// `this` in a method), then one instance's property is deleted and defined again, another's takes a new value and is
// made non-writable, while the sites keep running over them and over other instances.
export class Cell {
  constructor(v) {
    Object.defineProperties(this, {
      v: { writable: true, enumerable: true, configurable: true, value: v },
      k: { value: `k${v}` },
    });
  }
  twice() { return this.v * 2; }
}
function sum(list, rounds) { let s = 0; for (let r = 0; r < rounds; r++) for (let i = 0; i < list.length; i++) s += list[i].v; return s; }
function twice(list, rounds) { let s = 0; for (let r = 0; r < rounds; r++) for (let i = 0; i < list.length; i++) s += list[i].twice(); return s; }
function keys(list) { return list.map((c) => `${c.k}:${String(c.v)}`).join(" "); }
function bump(list, rounds) { for (let r = 0; r < rounds; r++) for (let i = 0; i < list.length; i++) { try { list[i].v = list[i].v + 1; } catch (e) { return `stopped at ${i}: ${e instanceof TypeError ? "TypeError" : "other"}`; } } return "bumped"; }
export function run() {
  const cells = [new Cell(1), new Cell(2), new Cell(3)], out = [];
  const step = (label) => out.push(`${label}: ${sum(cells, 50)} ${twice(cells, 50)} ${keys(cells)}`);
  step("warm");
  out.push(bump(cells, 10));
  step("bumped");
  Reflect.deleteProperty(cells[1], "v");
  step("deleted");
  Object.defineProperty(cells[1], "v", { configurable: true, enumerable: true, writable: true, value: 100 });
  step("defined again");
  Object.defineProperty(cells[0], "v", { value: 50, writable: false });
  out.push(bump(cells, 1));
  step("read-only");
  return out.join("\n");
}
