// A compiled promise inside an array or object literal passed straight to a page callee: Promise.all over
// `[Promise.resolve(v), w]` adopts the promise (its value, not the promise, is the element), in either position and
// nested in an object the page reads back.
export {};
async function first(h: any, o: any): Promise<any> {
  const r = await Promise.all([Promise.resolve(h), o]);
  return r[0];
}
async function second(h: any, o: any): Promise<any> {
  const r = await Promise.all([o, Promise.resolve(h)]);
  return r[1];
}
async function nested(h: any): Promise<any> {
  const page: any = globalThis;
  const box = page.Object.assign({}, { p: Promise.resolve(h) });
  return await box.p;
}
async function main(): Promise<void> {
  console.log(await first(6, 1), await second(7, "x"), await nested(8));
}
main();
