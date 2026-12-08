// A value that is a name, an options record, a list or missing, as text: JavaScript's ToString of whichever it holds.
interface Options { id: string; size?: number }
const known: Options[] = [{ id: "a" }, { id: "b", size: 2 }];
function find(request: string | Options): Options {
  const found = typeof request === "string" ? known.find((item) => item.id === request) : request;
  if (!found) throw new Error(`Unknown item ${request}`);
  return found;
}
try {
  find("z");
} catch (error) {
  console.log((error as Error).message);
}
const values: (string | number | boolean | null | undefined | Options | number[])[] = ["s", 1.5, true, null, undefined, { id: "q" }, [1, 2], []];
for (const value of values) console.log(`<${value}>`, String(value), "" + value);
console.log(find({ id: "own" }).id, find("b").size);
