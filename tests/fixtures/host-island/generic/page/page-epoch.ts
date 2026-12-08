// @native-any
// @window 400x300
/// <reference path="./decl/page-epoch.d.ts" />
// The page's epoch (scriptc:page-epoch): equal numbers promise equal DOM, CSSOM and layout reads. Each kind of change
// moves it, the quiet steps keep it, and checkpoints at the same epoch read the same (lib/page-epoch.js).
import { epoch } from "scriptc:page-epoch";
import { run } from "./lib/page-epoch.js";

run(() => epoch(), (line: string) => console.log(line), () => window.close()).then(undefined, (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
