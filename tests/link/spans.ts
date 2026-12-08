// Spans that outlive a call: an array the library keeps after the program has dropped it, and a table of the library's
// that the program reads and writes in place.
declare function spansKeep(bytes: Uint8Array): void;
declare function spansKeptSum(): number;
declare function spansTable(): Uint8Array;
declare function spansTableSum(): number;
declare function spansTableSet(at: number, value: number): void;

function keep(): void {
  const bytes = new Uint8Array(1000);
  let sum = 0;
  for (let i = 0; i < bytes.length; i++) sum += bytes[i] = i % 7;
  console.log(sum);
  spansKeep(bytes);
}
keep();
// Arrays of the same size, which would take the kept one's storage had it been freed.
let seen = 0;
for (let i = 0; i < 2000; i++) seen += new Uint8Array(1000).fill(255)[i % 1000]!;
console.log(seen, spansKeptSum());

const table = spansTable();
table[3] = 7;
new Uint16Array(table.buffer, table.byteOffset + 8, 2)[1] = 0x0203;
console.log(table.length, spansTableSum());
spansTableSet(5, 40);
console.log(table[5], spansTable()[5], spansTableSum());
