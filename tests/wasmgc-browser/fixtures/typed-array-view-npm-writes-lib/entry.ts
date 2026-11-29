import { copyInto, fillInto, indices, writeInto } from "viewfill";
const decode = (b: ArrayBuffer): string => new TextDecoder().decode(b);
const bytes = (b: ArrayBuffer): string => { const u = new Uint8Array(b); let s = ""; for (let i = 0; i < u.length; i++) s += (i ? "," : "") + u[i]; return s; };
export function run(): void {
  const own = new ArrayBuffer(4);
  console.log("write", writeInto(own), bytes(own));
  const page = new TextEncoder().encode("abcd").buffer as ArrayBuffer;
  fillInto(page, [87, 88]);
  console.log("fill", decode(page));
  const index = new ArrayBuffer(12);
  copyInto(index, indices());
  console.log("copy", bytes(index));
}
