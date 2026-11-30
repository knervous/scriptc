// Untyped: own keys in the specification order (the export names sorted by code unit)
export async function probe() {
  const m = await import("./dyn-namespace-lib/dep.js");
  const forIn = [];
  for (const k in m) forIn.push(k);
  return ["keys " + Object.keys(m).join(","), "for-in " + forIn.join(","), "names " + Object.getOwnPropertyNames(m).join(",")];
}
