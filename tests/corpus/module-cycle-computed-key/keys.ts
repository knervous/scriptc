import { table } from "./table.ts";
export function makeRow(): object {
  return { [Keys.first]: "row" };
}
try {
  console.log("row", Object.keys(makeRow()));
} catch (e) {
  console.log("row", (e as Error).name, (e as Error).message);
}
try {
  console.log("table", Object.keys(table));
} catch (e) {
  console.log("table", (e as Error).name, (e as Error).message);
}
export class Lookup {
  [Keys.first](): string {
    return "lookup";
  }
}
export const Keys = { first: "opening", second: "closing" } as const;
