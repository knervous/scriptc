// Training run for fixtures/js-pgo-ctor-cache-conversions.ts: the same scenarios, so each loop's accesses saw only its
// own constructor's objects and the constructors' int fields saw ints.
import { SYNC, ASYNC } from "../fixtures/js-ctor-cache-conversions-helper.js";
for (const [, f] of SYNC) f();
for (const [, f] of ASYNC) await f();
