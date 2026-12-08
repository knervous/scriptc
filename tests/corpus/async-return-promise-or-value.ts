// An async function returning `c ? promise : value`: JavaScript adopts whichever side it returns. Declared and
// inferred return types, a contextually typed arrow, and a nested conditional.
async function inflate(bytes: Uint8Array): Promise<Uint8Array> {
  const out = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) out[i] = bytes[i]! * 2;
  return out;
}

async function load(path: string, bytes: Uint8Array): Promise<Uint8Array> {
  return path.endsWith(".gz") ? inflate(bytes) : bytes;
}

async function inferred(path: string, bytes: Uint8Array) {
  return path.endsWith(".gz") ? inflate(bytes) : path.endsWith(".raw") ? bytes : inflate(bytes.subarray(1));
}

type Loader = (path: string) => Promise<Uint8Array>;
const loader: Loader = async (path) => {
  const bytes = new Uint8Array([3, 4]);
  return path.endsWith(".gz") ? inflate(bytes) : bytes;
};

async function main(): Promise<void> {
  const data = new Uint8Array([1, 2]);
  console.log((await load("a.gz", data)).join(","), (await load("a.bin", data)).join(","));
  console.log((await inferred("b.raw", data)).join(","), (await inferred("b.gz", data)).join(","), (await inferred("b", data)).join(","));
  console.log((await loader("c.gz")).join(","), (await loader("c")).join(","));
}
main();
