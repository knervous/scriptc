/* eslint-disable @typescript-eslint/no-explicit-any -- clsx's ClassValue shape, whose any dictionary is the point */
// A rest parameter whose element type makes the array a page value (clsx's ClassValue: a union with a
// `Record<string, any>` arm): the surplus arguments arrive as one page array.
// @native-only: the engine lane cannot iterate a page value yet, so the rest stays refused there.
type ClassDictionary = Record<string, any>;
type ClassArray = ClassValue[];
type ClassValue = ClassArray | ClassDictionary | string | number | bigint | null | boolean | undefined;
function cn(...inputs: ClassValue[]): string {
  const out: string[] = [];
  for (const x of inputs) if (typeof x === "string" && x) out.push(x);
  return `${out.join(" ")} (${inputs.length})`;
}
function classes(on: boolean, n: number): string {
  return cn("a", on && "b", { c: true }, ["d"], n, null, undefined, n > 1 && "e");
}
console.log(classes(false, 0));
console.log(classes(true, 2));
console.log(cn());
