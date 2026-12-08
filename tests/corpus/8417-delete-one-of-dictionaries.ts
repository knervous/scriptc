// `delete` on one of several dictionaries, or on one that may be missing: the held dictionary loses the key.
interface Group { name: string }
interface Document { groups: Record<string, Group>; links: Record<string, string>; notes?: Record<string, string> }
const doc: Document = { groups: { a: { name: "A" }, b: { name: "B" } }, links: { a: "x", c: "y" }, notes: { a: "n" } };
let asked = 0;
const keyOf = (key: string): string => { asked++; return key; };
function drop(table: "groups" | "links", key: string): void {
  delete doc[table][keyOf(key)];
}
drop("groups", "a");
drop("links", "a");
drop("links", "absent");
console.log(JSON.stringify(doc), asked);
for (const table of [doc.groups, doc.links]) {
  for (const key of Object.keys(table)) if (key === "c") delete table[key];
}
delete doc.notes!.a;
console.log(JSON.stringify(doc));
const none: Document = { groups: {}, links: {} };
try {
  delete none.notes!.a;
} catch (error) {
  console.log(error instanceof TypeError);
}
