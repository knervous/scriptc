// @native-only: the engine lane refuses JSON.stringify of a value that may be undefined
// JSON.stringify of a value that may be undefined: the text, or undefined.
interface Deck { id: string; size?: number }
interface Plan { deck?: Deck; level?: number; names?: string[] }
const pick = (text: string): Plan | undefined => JSON.parse(text) ?? undefined;
const a = pick('{"deck":{"id":"a"},"level":2,"names":["x"]}'), b = pick("{}"), none = pick("null");
console.log(JSON.stringify(a?.deck), JSON.stringify(a?.level), JSON.stringify(a?.names));
console.log(JSON.stringify(b?.deck) === undefined, JSON.stringify(none?.level) === undefined, JSON.stringify(none) === undefined);
console.log(JSON.stringify(a?.deck) === JSON.stringify({ id: "a" }), JSON.stringify(b?.deck) === JSON.stringify(none?.deck), JSON.stringify(a?.deck) !== JSON.stringify(b?.deck));
export {};
