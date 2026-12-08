// Reflect.set of run-time keys on an index-signature record, then the record's own keys. Same output as Node.
type Bag = { [key: string]: number };
const bag: Bag = {};
Reflect.set(bag, "a", 1);
Reflect.set(bag, "b", 2);
console.log(`[${Object.keys(bag).join(",")}]`, bag["a"], bag["b"]);
export {};
