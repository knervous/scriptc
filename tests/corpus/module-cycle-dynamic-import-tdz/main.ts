// @dynamic
// @exit: 1
// The cycle behind this import() reads a cycle-crossing binding at a
// module's top level before its declaration ran: in Node the import's
// promise rejects with the ReferenceError, unhandled.
async function main(): Promise<void> {
  const ns = await import("./a.ts");
  console.log(ns.useB());
}
main();
