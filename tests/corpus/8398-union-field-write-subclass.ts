// A field written through a union of classes that type it as a class and as its base class: the value goes into either
// slot, whichever arm of the declared type it was held as.
class Item { kind: string; constructor(kind: string) { this.kind = kind; } }
class Name extends Item { text: string; constructor(text: string) { super("name"); this.text = text; } }
class LongName extends Name { parts = 2; }
class Strict { name: Name; optional: Name | undefined; nullable: Name | null = null; constructor(name: Name) { this.name = name; } }
class Loose { name: Item; optional: Item | undefined; nullable: Item | null = null; constructor(name: Item) { this.name = name; } }

function setName(to: Strict | Loose, name: Name): void { to.name = name; }
function setLong(to: Strict | Loose, name: LongName): void { to.name = name; to.optional = name; to.nullable = name; }
function setOptional(to: Strict | Loose, name: Name | undefined): void { to.optional = name; }
function setNullable(to: Strict | Loose, name: Name | null): void { to.nullable = name; }

const strict = new Strict(new Name("a")), loose = new Loose(new Item("b")), name = new Name("c"), long = new LongName("d");
setName(strict, name); setName(loose, name);
console.log(strict.name === name, loose.name === name, strict.name.text, loose.name.kind);
setOptional(strict, name); setOptional(loose, name);
console.log(strict.optional === name, loose.optional === name, strict.optional?.text, loose.optional?.kind);
setNullable(strict, name); setNullable(loose, name);
console.log(strict.nullable === name, loose.nullable === name, strict.nullable?.text, loose.nullable?.kind);
setOptional(strict, undefined); setOptional(loose, undefined); setNullable(strict, null); setNullable(loose, null);
console.log(strict.optional === undefined, loose.optional === undefined, strict.nullable === null, loose.nullable === null);
setLong(strict, long); setLong(loose, long);
console.log(strict.name === long, loose.name === long, strict.optional === long, loose.optional === long, strict.nullable === long, loose.nullable === long);
console.log(strict.name instanceof LongName, loose.name instanceof LongName, strict.name.text);
