function classify(thrower) {
  try {
    thrower();
    return "none";
  } catch (error) {
    if (error && typeof error === "object" && "name" in error && error.name === "InvalidModificationError") return "modification";
    if (error && typeof error === "object" && "name" in error) return `named ${error.name}`;
    return `other ${String(error)}`;
  }
}
export function run(out) {
  out(classify(() => { const e = new Error("x"); e.name = "InvalidModificationError"; throw e; }));
  out(classify(() => { throw new TypeError("t"); }));
  out(classify(() => { throw "plain"; }));
  out(classify(() => { throw null; }));
  out(classify(() => { throw { code: 1 }; }));
}
