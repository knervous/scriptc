/* eslint-disable @typescript-eslint/no-explicit-any -- the fixture is about values entering any-typed code */
// A void call's value passed to and stored in `any` (`log(track())`, `const r: any = run()`): the call runs for its
// effect, and JavaScript's undefined is what the any-typed code gets.
const seen: any = (x: unknown, more: unknown) => console.log("any got", x === undefined, more);
function track(label: string): void { console.log("ran", label); }
seen(track("argument"), 2);
const held: any = track("slot");
console.log(held === undefined, typeof held);
