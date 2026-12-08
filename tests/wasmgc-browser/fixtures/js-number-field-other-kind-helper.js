// A class field that starts as a number and later takes whatever its caller has (js-number-field-other-kind.ts).
export class Dial {
  constructor() { this.at = 0; }
  turn(to) { this.at = to; return this.at; }
  add(more) { this.at += more; return this.at; }
}
