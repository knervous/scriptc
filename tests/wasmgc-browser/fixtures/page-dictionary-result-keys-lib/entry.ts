import { letterCounts } from "pagedict";

export function run(): void {
  const c = letterCounts("Hello");
  console.log(Object.keys(c).join(), Object.values(c).join(), Object.entries(c).map(([k, v]) => k + v).join());
  const seen: string[] = [];
  for (const k in c) seen.push(k);
  console.log(seen.join(), c["e"], c.l);
  c["z"] = 7;
  delete c["h"];
  console.log(Object.keys(c).join(), c.z, c["h"]);
  const typed: { [k: string]: number } = letterCounts("Electron");
  console.log(Object.keys(typed).length, new Map(Object.entries(typed)).get("e"));
  const top = Object.entries(letterCounts("Electron fuses Chromium and Node")).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 3);
  console.log(top.map(([k, n]) => k + n).join(" "));
}
