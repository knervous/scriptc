// A dictionary parsed from JSON and cast to Record<string, Entry>, read by key: the read is `Entry | undefined` (a
// missing key reads undefined), and a present entry is the parsed object itself, its untyped field and key order as Node
// has them, also once stored into another dictionary.
interface Entry { name: string; meta?: Record<string, unknown>; tags?: string[] }
const book = JSON.parse('{"a":{"meta":{"x":1,"y":[2,3]},"name":"first"},"b":{"name":"second","tags":["t"]}}') as Record<string, Entry>;
const a = book["a"], b = book.b, c = book["c"];
console.log(JSON.stringify(book["a"]), JSON.stringify(book.b), JSON.stringify(book["c"]));
console.log(a !== undefined ? Object.keys(a).join(",") : "none", typeof c, c === undefined, b?.tags?.length);
const copy: Record<string, Entry> = {};
copy.a = book.a!;
console.log(JSON.stringify(copy.a), JSON.stringify(copy.a?.meta?.["y"]), JSON.stringify(copy["z"]), "z" in copy);
