import { Keys, makeRow } from "./keys.ts";
export const table = { [Keys.first]: 1, [Keys.second]: 2 };
console.log("table body", Object.keys(table), Object.keys(makeRow()));
