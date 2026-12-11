// Fields of a compiled class instance deleted through `any`: reads answer undefined, `in` and hasOwnProperty false,
// Object.keys and JSON leave them out, a later write adds the field back last, and an instance nothing deleted from
// keeps every field in declaration order. (Reads go through the `any`: a typed read of a deleted field answers
// undefined on WasmGC, whose number and string slots hold undefined, and the old value here, whose slots cannot.)
class Lamp {
  watts: number; label: string; base: { size: number }; lit: boolean;
  constructor(watts: number) { this.watts = watts; this.label = "lamp " + watts; this.base = { size: 27 }; this.lit = false; }
}
const drop = (o: any, key: string): void => { delete o[key]; };
const a = new Lamp(40), b = new Lamp(60);
const loose: any = a;
delete loose.watts;
drop(a, "base");
console.log(loose.watts, loose.base, "watts" in a, Object.prototype.hasOwnProperty.call(a, "base"), Object.keys(a).join(","), JSON.stringify(a));
console.log(typeof loose.watts, loose.watts === undefined, String(loose.watts * 2));
console.log("watts" in b, b.watts, Object.keys(b).join(","), JSON.stringify(b));
a.watts = 25;
loose.base = { size: 14 };
console.log(Object.keys(a).join(","), JSON.stringify(a), a.watts, "base" in a);
delete loose.label;
console.log(loose.label, Object.keys(a).join(","));
