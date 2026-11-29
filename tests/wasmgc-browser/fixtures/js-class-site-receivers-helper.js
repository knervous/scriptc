// Untyped member reads, writes and method calls whose receivers are mostly one class, then a subclass, an unrelated
// class with the same members, a plain object, primitives and null (and, from `extra`, more instances of the usual
// class): a build that tests a site's usual class first must answer each like the full lookup.
export class Cell {
  constructor(row, col) { this.row = row; this.col = col; this.mark = row % 3; }
  span() { return this.row * 10 + this.col; }
  get label() { return `r${this.row}c${this.col}`; }
}
export class WideCell extends Cell {
  constructor(row, col, width) { super(row, col); this.width = width; }
  span() { return super.span() * this.width; }
  get label() { return `w${this.width}`; }
}
export class Note {
  constructor() { this.row = "top"; this.col = undefined; this.mark = "m"; }
  span() { return "note"; }
  get label() { return "N"; }
}
const visit = (c, i, out) => {
  out.push(`${c.row}/${c.col}/${c.span()}/${c.label}/${c.mark}`);
  c.col = i;
  if (c.row !== undefined) c.row = c.row + 1;
};
const drop = (o, k) => { delete o[k]; };
/** Instances of the usual class changed by untyped code: one with an own property over a method, one whose field
 * (read only by the sites) was deleted. */
export function changed() {
  const shadow = new Cell(7, 7);
  shadow.span = () => "own";
  const gap = new Cell(8, 8);
  drop(gap, "mark");
  return [shadow, gap];
}
export function sweep(extra) {
  const out = [];
  const cells = [];
  for (let i = 0; i < 6; i++) cells.push(new Cell(i, i + 1));
  cells.push(new WideCell(2, 3, 4), new Note(), { row: 1, col: 2, span: () => "plain", label: "P" });
  if (extra) for (const c of extra()) cells.push(c);
  for (let round = 0; round < 2; round++) for (let i = 0; i < cells.length; i++) visit(cells[i], i, out);
  for (const v of [1, "s", true]) {
    try { out.push(`${v.row}/${v.col}/${typeof v.span}`); } catch (e) { out.push(e instanceof TypeError ? "TypeError" : "other"); }
  }
  try { visit(null, 0, out); } catch (e) { out.push(e instanceof TypeError ? "TypeError" : "other"); }
  return out.join(" ");
}
