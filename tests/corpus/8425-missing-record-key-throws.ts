// A key a record does not have, read where the value type has no undefined: a number reads as undefined, everything
// else throws a TypeError the program can catch. Node goes on with undefined, so each catch answers what Node prints.
const params: Record<string, string> = JSON.parse('{"a":"1"}');
const counts: Record<string, number> = JSON.parse('{"a":1}');
const objects: Record<string, { x: number }> = JSON.parse('{"a":{"x":1}}');
const lists: Record<string, string[]> = JSON.parse('{"a":["x","y"]}');
const flags: Record<string, boolean> = JSON.parse('{"a":true}');
const mixed: Record<string, string | boolean> = JSON.parse('{"a":"m","b":false}');
const calls: Record<string, () => string> = { a: () => "called" };
const keys = ["a", "zz"];

const attempt = (read: () => string): string => {
  try {
    return read();
  } catch (e) {
    return e instanceof TypeError ? "no value" : "another error";
  }
};
const missing = (present: boolean, text: string): string => (present ? text : "no value");

for (const key of keys) {
  const here = key === "a";
  console.log(key, attempt(() => missing(here, params[key] + "!")));
  console.log(key, attempt(() => String(params[key].length)));
  console.log(key, attempt(() => String(objects[key].x)));
  console.log(key, attempt(() => lists[key].join("-")));
  console.log(key, attempt(() => calls[key]()));
  console.log(key, attempt(() => missing(here, `${mixed[key]}`)));
  console.log(key, attempt(() => { const on = flags[key]; return missing(here, on === true ? "on" : "off"); }));
  console.log(key, counts[key] + 1, String(counts[key]), counts[key] === undefined);
}

// The same reads inside a loop, after a throw: nothing is left half done.
let total = 0;
for (let i = 0; i < 1000; i++) {
  try {
    total += objects[keys[i % 2]!]!.x;
  } catch {
    total += 10;
  }
}
console.log(total);

// A read that counts up from nothing.
const seen: Record<string, number> = {};
for (const word of ["b", "c", "b"]) seen[word] = (seen[word] || 0) + 1;
console.log(JSON.stringify(seen));
