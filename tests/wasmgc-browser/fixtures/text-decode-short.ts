// TextDecoder over short and long, plain and other text: up to 24 ASCII bytes (256 where the memory is shared) become a string
// in the module, anything else takes the decoder it always did. Lengths around both limits, a byte past ASCII at each end and in the middle, a byte order
// mark, invalid bytes with and without `fatal`, and views into a larger buffer.
const plain = new TextDecoder(), fatal = new TextDecoder("utf-8", { fatal: true }), marked = new TextDecoder("utf-8", { ignoreBOM: true });
const sum = (s: string): string => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return `${s.length}:${h}`; };
const bytes = new Uint8Array(400);
for (let i = 0; i < bytes.length; i++) bytes[i] = 32 + (i * 7) % 95;
for (const n of [0, 1, 2, 3, 15, 16, 17, 23, 24, 25, 127, 128, 255, 256, 257, 300]) {
  const part = bytes.subarray(3, 3 + n), out = [sum(plain.decode(part)), sum(fatal.decode(part)), sum(marked.decode(part))];
  console.log(n, out.join(" "), n < 20 ? JSON.stringify(plain.decode(part)) : "");
}
const tries: [string, number[]][] = [["nul and del", [0, 65, 127]], ["first", [0xc3, 0xa9, 65, 66]], ["middle", [65, 0xe2, 0x82, 0xac, 66]], ["last", [65, 66, 0xf0, 0x9f, 0x98, 0x80]],
  ["mark", [0xef, 0xbb, 0xbf, 65]], ["cut", [65, 66, 0xe2, 0x82]], ["invalid", [65, 0xff, 66]]];
for (const [name, list] of tries) {
  const b = new Uint8Array(list);
  let strict = ""; try { strict = JSON.stringify(fatal.decode(b)); } catch (e) { strict = (e as Error).name; }
  console.log(name, JSON.stringify(plain.decode(b)), JSON.stringify(marked.decode(b)), strict);
}
const names = new Map<string, number>(); for (let i = 0; i < 50; i++) { const key = plain.decode(new TextEncoder().encode(`name ${i % 7}`)); names.set(key, (names.get(key) ?? 0) + 1); }
console.log([...names].join(" "));
