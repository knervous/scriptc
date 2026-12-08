// A module's own `declare const` of a host global, typed as an object that may be missing.
export {};
declare const missingGlobal: { hash?: string } | undefined;
declare const missingText: string;
console.log(typeof missingGlobal, typeof missingText);
const flagged = typeof missingGlobal !== "undefined" && missingGlobal.hash && missingGlobal.hash.indexOf("x") >= 0;
console.log(flagged);
try { console.log(missingGlobal?.hash); } catch (e) { console.log((e as Error).name, (e as Error).message); }
try { console.log(missingText.length); } catch (e) { console.log((e as Error).name, (e as Error).message); }
declare const performance: { now(): number; missing?: string } | undefined;
const timed = typeof performance !== "undefined" && performance.now() >= 0;
console.log(timed, typeof performance, typeof performance !== "undefined" && performance.missing === undefined);
