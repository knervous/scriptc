// A TextDecoder whose label is known only at run time.
const bytes = new TextEncoder().encode("grün €");
function labelOf(type: string): string | undefined {
  const found = /charset="?([^;"\s]*)"?/i.exec(type);
  return found && found[1] ? found[1] : undefined;
}
for (const type of ["text/plain", "text/plain; charset=utf-8", 'text/plain; charset="UTF8"', "text/plain; charset=Unicode-1-1-UTF-8"]) {
  const decoder = new TextDecoder(labelOf(type));
  console.log(decoder.encoding, decoder.decode(bytes));
}
for (const label of [" utf-8\n", "\tUtF-8 ", "utf-9", "", " utf-8"]) {
  try {
    console.log(JSON.stringify(label), new TextDecoder(label).decode(bytes));
  } catch (e) {
    console.log(JSON.stringify(label), e instanceof RangeError, (e as Error).message);
  }
}
