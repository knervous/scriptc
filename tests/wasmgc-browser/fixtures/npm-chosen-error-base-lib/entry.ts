import { Plain, Failed, fail, describe, text } from "errbase";
const tell = (e: unknown): string => [e instanceof Failed, e instanceof Plain, e instanceof Error, e instanceof Error ? e.name + ": " + e.message : "-"].join(" ");
export function run(): void {
  console.log(describe(new Failed("one")));
  console.log(tell(new Failed("two")), "/", tell(new Plain("three")), "/", tell(new Error("four")), "/", tell(null));
  try { fail("five"); } catch (e) { console.log(tell(e), describe(e)); }
  try { console.log(text("one"), text("two"), text("three")); } catch (e) { console.log(tell(e)); }
}
