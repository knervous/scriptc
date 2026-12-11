// The own properties a program adds to a promise (VS Code's Event.toPromise sets `cancel`) are its keys: Object.keys, for-in,
// JSON.stringify and a spread see them, as V8's do, and a promise without any has none.
export {};
interface Labeled<T> extends Promise<T> { label?: string; count?: number; cancel?(): void }
const plain = new Promise<number>((resolve) => resolve(1)) as Labeled<number>;
const labeled = new Promise<number>((resolve) => resolve(2)) as Labeled<number>;
labeled.label = "first";
labeled.count = 3;
labeled.cancel = () => { };
const forIn = (value: object): string[] => { const keys: string[] = []; for (const key in value) keys.push(key); return keys; };
console.log(Object.keys(plain).length, forIn(plain).length, JSON.stringify(plain), Object.keys({ ...plain }).length);
console.log(Object.keys(labeled).join(), forIn(labeled).join(), JSON.stringify(labeled));
const spread = { ...labeled, more: true };
console.log(Object.keys(spread).join(), spread.label, spread.count, typeof spread.cancel, JSON.stringify(Object.entries(labeled).filter(([, v]) => typeof v !== "function")));
labeled.then((value) => console.log("settled", value, Object.values(labeled).length));
