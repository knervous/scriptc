// @known-defect(engine,native,native-any): on WasmGC a later import goes on with the half-evaluated module (the native lane keeps the error)
// @known-defect-expect: stdout: second second
// A module whose evaluation threw throws the same error to every later import, and a module that loaded stays loaded.
import { count } from "./failed-module-imports-lib/count.ts";
const attempt = async (name: string, load: () => Promise<{ title: string }>): Promise<unknown> => {
  try {
    console.log(name, (await load()).title);
    return null;
  } catch (error) {
    console.log(name, error instanceof Error ? error.message : String(error));
    return error;
  }
};
const first = await attempt("first", () => import("./failed-module-imports-lib/first.ts"));
const second = await attempt("second", () => import("./failed-module-imports-lib/second.ts"));
const again = await attempt("first again", () => import("./failed-module-imports-lib/first.ts"));
const shared = await attempt("shared", () => import("./failed-module-imports-lib/shared.ts"));
await attempt("late", () => import("./failed-module-imports-lib/late.ts"));
await attempt("late again", () => import("./failed-module-imports-lib/late.ts"));
console.log(first !== null, first === second, first === again, first === shared, count.shared, count.late);
