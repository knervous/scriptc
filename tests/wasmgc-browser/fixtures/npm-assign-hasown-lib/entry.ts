import { events, own } from "assignhasown";
export function run(): void {
  console.log(JSON.stringify(own()));
  for (const e of events({ phase: 1, stamp: 5, bubbles: true, view: "v", detail: 3, x: 4, y: 6 })) console.log(JSON.stringify(e));
}
