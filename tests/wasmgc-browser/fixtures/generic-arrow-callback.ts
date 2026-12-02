// A generic arrow passed as a callback (a UI renderer's instrument pass: `.map(...).filter(<T,>(entry: T | undefined):
// entry is T => entry !== undefined)`): its type parameters bound by the callback's context. Same output as Node.
interface Kind { name: string; count: number }
const kinds: Kind[] = [{ name: "a", count: 1 }, { name: "b", count: 0 }, { name: "c", count: 2 }];
const present = kinds.map((kind) => (kind.count ? { kind, label: kind.name.toUpperCase() } : undefined))
  .filter(<T,>(entry: T | undefined): entry is T => entry !== undefined);
console.log(present.map((entry) => `${entry.label}${entry.kind.count}`).join(" "));
const labels = ["x", undefined, "z"].filter(<T,>(entry: T | undefined): entry is T => entry !== undefined);
console.log(labels.join("|"), labels.length);
