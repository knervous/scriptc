import { format, decorate } from "./format.ts";
export const report = format(7);
console.log("report body", report, typeof decorate);
try {
  console.log(decorate(1));
} catch (e) {
  console.log("decorate", (e as Error).name, (e as Error).message);
}
