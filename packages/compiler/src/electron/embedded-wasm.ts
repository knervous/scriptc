/** WebAssembly modules a program carries as base64 text (`const KERNEL = "AGFzbQEAAAAB…"`, decoded and compiled when it
 * runs). The runtime-only host runs precompiled modules alone, so the packaging step has to find them. It reads the
 * linked executable: that holds the text of every module the program can reach, however the source spells the constant,
 * and none of those it cannot. */

/** base64 of `\0asm`, version 1. */
const MAGIC = Buffer.from("AGFzbQEAAAA");

const isBase64 = (c: number): boolean =>
  c >= 0x41 && c <= 0x5a || c >= 0x61 && c <= 0x7a || c >= 0x30 && c <= 0x39 || c === 0x2b || c === 0x2f;

/** Whether `bytes` is a whole module: the header, then sections that end where the bytes do. */
function isModule(bytes: Buffer): boolean {
  let at = 8;
  while (at < bytes.length) {
    if (bytes[at++]! > 13) return false;
    let size = 0, shift = 0;
    for (;;) {
      const b = bytes[at++];
      if (b === undefined || shift > 28) return false;
      size += (b & 0x7f) * 2 ** shift;
      shift += 7;
      if (b < 0x80) break;
    }
    at += size;
  }
  return bytes.length > 8 && at === bytes.length;
}

/** The distinct modules in `program`, in order. */
export function embeddedWasmModules(program: Buffer): Buffer[] {
  const modules = new Map<string, Buffer>();
  for (let at = program.indexOf(MAGIC); at >= 0; at = program.indexOf(MAGIC, at + MAGIC.length)) {
    let end = at;
    while (end < program.length && isBase64(program[end]!)) end++;
    const text = program.toString("latin1", at, end);
    if (modules.has(text)) continue;
    const bytes = Buffer.from(text, "base64");
    if (isModule(bytes)) modules.set(text, bytes);
  }
  return [...modules.values()];
}
