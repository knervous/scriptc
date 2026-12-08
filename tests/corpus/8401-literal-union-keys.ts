// A record read by a key typed as a union of literals, numbers included: the other fields may have other types.
interface Entry { 0: string; 1: string; 2: string; name: string; scale?: number; height?: number }
interface Table { [key: number]: Entry }
const TABLE: Table = { 1: { 0: "ONM", 1: "ONF", 2: "", name: "one", scale: 2 }, 7: { name: "seven", 0: "", 1: "", 2: "SEV" } };
for (const [id, entry] of Object.entries(TABLE)) {
  for (const gender of [0, 1, 2] as const) {
    const code = (entry as Entry)[gender];
    if (typeof code !== "string" || !code) continue;
    console.log(id, gender, code.toLowerCase());
  }
}
function pick(id: number, gender: 0 | 1 | 2 = 0): string {
  const entry = TABLE[id] as Entry | undefined;
  if (!entry) return "none";
  return (entry[gender] || entry[2] || entry[0] || "").toLowerCase();
}
console.log(pick(1), pick(1, 1), pick(1, 2), pick(7), pick(9));
const rgb: [number, number, number] = [1, 2, 3];
let sum = 0;
for (const i of [0, 1, 2] as const) sum = sum * 10 + rgb[i];
interface Panel { left: string; right: string; width: number }
const panel: Panel = { left: "l", right: "r", width: 3 };
for (const side of ["right", "left"] as const) console.log(side, panel[side]);
console.log(sum);
