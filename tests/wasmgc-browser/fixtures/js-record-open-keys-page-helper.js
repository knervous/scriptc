export function probe(o) {
  return [Object.prototype.hasOwnProperty.call(o, "k3"), o.hasOwnProperty("zz"), "k3" in o, Object.keys(o).join(","), Object.getOwnPropertyNames(o).join(","),
    JSON.stringify(Object.getOwnPropertyDescriptor(o, "k3")), o.k3, o["7"], JSON.stringify(o)].join(" | ");
}
