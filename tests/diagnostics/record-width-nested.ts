// A nested mismatch: the note names the part that does not lift, not the whole field.
interface Step { readonly name: string; readonly seen: ReadonlyMap<string, number | string> }
interface Plan { readonly steps: readonly { readonly step: Step }[] }
const built = { steps: [{ step: { name: "one", seen: new Map<string, number>(), extra: 1 } }], more: true };
const plan: Plan = built;
console.log(String(plan.steps.length));
