// A map by number that is an array at run time.
const Key = { Unknown: 0, Enter: 3, Space: 10 }; type Key = number;
const codes: { [code: number]: Key } = new Array(230);
const listed: { [at: number]: string } = ["a", "b"];
for (const [code, key] of [[13, Key.Enter], [32, Key.Space]] as const) codes[code] = key;
function keyOf(code: number): Key { return codes[code] || Key.Unknown; }
console.log(keyOf(13), keyOf(32), keyOf(99), keyOf(1000));
console.log(listed[1], listed[2] ?? "none", Array.isArray(codes), Array.isArray(listed));
const any = codes as any;
console.log(any.length, any[13]);
