// Reached only through model.ts: never runs. Extending a library class by a computed name has no lowering, and would refuse
// the build if it did.
console.log("registry ran");
export class Registry { titles: string[] = []; }
export class Rules extends Intl.PluralRules { one = 1; }
export const rules = new Rules();
