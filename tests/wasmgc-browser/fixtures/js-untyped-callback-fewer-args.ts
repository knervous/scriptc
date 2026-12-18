// A TypeScript caller leaves out arguments of an untyped JavaScript function that reached it through a typed generic.
// tsc 5.9 allows it (TypeScript 7 asks for every argument, TS2554); the missing arguments are undefined, as in JavaScript.
import { makeRefresh } from "./js-untyped-callback-fewer-args-lib/refresh.js";

const refresh = makeRefresh((line: string) => console.log(line));
refresh().then((r: unknown) => console.log(`result ${String(r)}`));
refresh("t1").then((r: unknown) => console.log(`result ${String(r)}`));
refresh("t2", "v2", 5).then((r: unknown) => console.log(`result ${String(r)}`));
