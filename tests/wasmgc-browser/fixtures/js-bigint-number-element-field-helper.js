// A class whose field is an array of numbers, written element by element from untyped arithmetic.
export class Grid {
  constructor() { this.cells = [0, 0, 0]; }
  fill(a, b) { const c = this.cells; c[0] = a * b; this.cells[1] = a - b; return this.cells; }
}
export class Doc {
  constructor() { /** @type {number[]} */ this.cells = [0, 0]; }
  fill(a, b) { this.cells[0] = a * b; return this.cells; }
}
