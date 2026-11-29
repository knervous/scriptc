// A JavaScript class with methods assigned to its prototype after the class body: data and functions.
export class Dial {
  constructor(step) { this.step = step; this.at = 0; }
  turn() { this.at += this.step; return this.at; }
}
Dial.prototype.reset = function () { this.at = 0; return this; };
Dial.prototype.twice = function (n) { return n * 2 * this.step; };
Dial.prototype.unit = "deg";
export function make(step) { return new Dial(step); }
