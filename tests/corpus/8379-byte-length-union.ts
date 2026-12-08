// Buffer.byteLength over a `string | Uint8Array` value (a writer sizing text or raw bytes alike): a string counts its
// bytes in the encoding, a byte view its byte length.
function sizeOf(x: string | Uint8Array, encoding?: "utf8"): number {
  return encoding === undefined ? Buffer.byteLength(x) : Buffer.byteLength(x, encoding);
}

const parts: (string | Uint8Array)[] = ["plain", "héllo ☃", "", Buffer.from("abc"), new Uint8Array(7)];
console.log(parts.map((part) => sizeOf(part)).join(" "));
console.log(parts.map((part) => sizeOf(part, "utf8")).join(" "));
