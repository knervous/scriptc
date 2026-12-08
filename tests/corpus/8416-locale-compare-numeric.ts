// `localeCompare` with no locale or an English one and constant options: `numeric: true` orders numbers inside text by
// their value (leading zeros apart), and `sensitivity` says which differences count.
const names = ["Wall 10", "wall 9", "Wall 1", "Wall 010", "Wall 2b", "Wall 2a", "10", "9", "Wall", "Wall-3", "wall 10", "a1b20", "a1b3", "a01b3", "", "0", "000", "é2", "e10"];
const numeric = [...names].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
console.log(numeric.join("|"));
console.log([...names].sort((a, b) => a.localeCompare(b, "en", { numeric: true, sensitivity: "base" })).join("|"));
const sign = (n: number): number => (n < 0 ? -1 : n > 0 ? 1 : 0);
for (const [a, b] of [["a", "A"], ["a", "á"], ["a", "b"], ["A", "b"], ["01", "1"], ["2", "10"], ["1.5", "1.10"], ["x²", "x2"], ["99999999999999999999", "100000000000000000000"], ["7a", "7"], ["-2", "-10"], ["2", "a"], ["2", "-"], ["é", "e"]] as const) {
  console.log(a, b,
    sign(a.localeCompare(b, undefined, { numeric: true })),
    sign(a.localeCompare(b, undefined, { numeric: true, sensitivity: "accent" })),
    sign(a.localeCompare(b, "en", { sensitivity: "base" })),
    sign(a.localeCompare(b, "en-US", { sensitivity: "accent" })),
    sign(a.localeCompare(b, "en-GB", { sensitivity: "variant" })),
    sign(a.localeCompare(b, "en")),
    sign(a.localeCompare(b, undefined, { numeric: false })),
    sign(a.localeCompare(b, undefined)));
}
