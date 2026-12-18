// Imported only as a type: never runs. Its generic methods read a function of a module that never runs either.
import { mirrorCells } from "./cells.ts";
console.log("grid ran");
export class Grid {
  cells: number[] = [1, 2, 3];
  mirrorInto<T extends Grid>(target: T): T {
    if (mirrorCells(this.cells, target.cells)) target.cells.push(0);
    return target;
  }
  sum(): number { return this.cells.reduce((a, b) => a + b, 0); }
}
