// @native-only: the engine model reads a page object's missing string as an error
// A page object that lacks a field declared as one of a few string literals: the field reads undefined, as any string field does there.
// The compiled code holds such a field as an atom, and undefined has an atom of its own (SCRIPTC_WASMGC_NO_ABSENT_ATOM=1: the read traps).
const page: any = globalThis, js = (text: string): any => page.eval(text);
interface Lamp { name: string; mode: "on" | "off"; level: number }
const lamp: Lamp = js("({ name: 'l', level: 1 })"), untyped: any = lamp;
const describe = (l: Lamp): string => { switch (l.mode) { case "on": return "is on"; case "off": return "is off"; default: return "says nothing"; } };
console.log(lamp.mode === "on" ? "on" : "not on", lamp.mode !== "off", describe(lamp));
console.log(String(lamp.mode), `${lamp.mode}`, typeof lamp.mode, lamp.mode ?? "none", lamp.mode ? "set" : "empty");
console.log(untyped.mode, typeof untyped.mode, untyped.mode === undefined, "mode" in untyped, JSON.stringify(lamp));
const text: string = lamp.mode;
console.log(text === undefined, [lamp, lamp].map((l) => l.mode).join("|"), [lamp].filter((l) => l.mode === "on").length);
const set = (l: Lamp, mode: "on" | "off"): void => { l.mode = mode; };
set(lamp, "off");
console.log(lamp.mode, untyped.mode, describe(lamp), js("(l) => l.mode + Object.keys(l).join()")(lamp));
js("(l) => { delete l.mode; }")(lamp);
console.log(describe(lamp), String(lamp.mode), untyped.mode);
js("(l) => { l.mode = 'on'; }")(lamp);
console.log(describe(lamp), lamp.mode, lamp.mode === "on", untyped.mode === "on");
export {};
