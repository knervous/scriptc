// The Boolean, Number and String constructors as callbacks in typed code (a UI renderer:
// `customs.some(Boolean)` over `readonly (PassShaders | undefined)[]`, `.every(Boolean)`), each the coercion.
// Same output as Node.
interface PassShaders { vertex: string; fragment: string }
const customs: readonly (PassShaders | undefined)[] = [undefined, { vertex: "v", fragment: "f" }];
const none: readonly (PassShaders | undefined)[] = [undefined, undefined];
console.log(customs.some(Boolean), none.some(Boolean), customs.every(Boolean));
const flags = [0, 1, 2, NaN].map(Boolean);
console.log(flags.join(","), customs.filter(Boolean).length);
console.log(["1", "2.5", "x"].map(Number).join(","), [1, 2].map(String).join("|"));
