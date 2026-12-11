// @ts-nocheck
// The module both of shared-module-workers.js's workers import: what one thread changes here, that thread alone sees.
export let calls = 0;
export const log = [];
export class Tally {
  static made = 0;
  constructor(name) { Tally.made++; this.name = name; }
  label() { return `plain ${this.name}`; }
}
export function step(name) { calls++; log.push(name); return new Tally(name); }
export function relabel(side) {
  Tally.prototype.label = function () { return `${side} ${this.name}`; };
  Tally.prototype.side = side;
}
