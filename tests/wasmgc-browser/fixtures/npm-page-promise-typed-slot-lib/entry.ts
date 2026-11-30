import { closing, pending } from "ppslot";
async function sizeOf(p: Promise<Blob>): Promise<number> {
  const b = await p;
  return b.size;
}
export async function run(): Promise<void> {
  const p: Promise<Blob> = pending("abcd");
  const sizes = await Promise.all([sizeOf(p), sizeOf(pending("xy"))]);
  const done: Promise<void> = closing();
  await done.then(() => undefined);
  console.log(sizes.join(","), "closed");
}
