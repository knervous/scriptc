// The length of an optional tuple through `?.`, and of a tuple a call returns.
type Drive = { readonly at?: readonly [number, number, number]; to: [string, number] | null };
const drives: Drive[] = [{ at: [1, 2, 3], to: ["a", 1] }, { to: null }];
for (const drive of drives) {
  if (drive.at?.length !== 3 || !drive.at.every(Number.isFinite)) console.log("no place");
  else console.log("place", drive.at.length);
  console.log(drive.to?.length, drive.to?.[0]);
}
let calls = 0;
function pair(): [string, number] { calls++; return ["p", calls]; }
console.log(pair().length, calls);
const rows: [number, string][] = [[1, "x"]];
console.log(rows.map((row) => row.length).join());
