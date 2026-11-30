// A JavaScript class with a getter, constructed by TypeScript and read here (defect-dyn-ts-new-js-class-getter.ts).
export class Gauge {
  _v = 0;
  constructor(v) { this._v = v; }
  get v() { return this._v; }
}
export function describe(list) {
  let sum = 0;
  const parts = [];
  for (let i = 0; i < list.length; i++) { sum += list[i].v; parts.push(`${typeof list[i].v}:${String(list[i].v)}`); }
  return `${sum} ${parts.join(" ")}`;
}
