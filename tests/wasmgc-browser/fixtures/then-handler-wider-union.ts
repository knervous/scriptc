// A handler that takes more than the promise settles with: one kind of message, or a narrower union.
type Msg = { kind: "start" } | { kind: "worked"; patch: { title?: string }; refresh: boolean } | { kind: "failed"; message: string } | { kind: "moved"; x: number; patch: { title?: string } };
const log: string[] = [];
const send = (msg: Msg): void => {
  switch (msg.kind) {
    case "start": log.push("start"); break;
    case "worked": log.push(`worked ${msg.patch.title ?? "-"} ${msg.refresh}`); break;
    case "failed": log.push(`failed ${msg.message}`); break;
    case "moved": log.push(`moved ${msg.x}`); break;
  }
};
async function work(title: string): Promise<Extract<Msg, { kind: "worked" }>> {
  if (title === "") throw new Error("no title");
  return { kind: "worked", patch: { title }, refresh: title.length > 1 };
}
async function either(n: number): Promise<Extract<Msg, { kind: "worked" | "failed" }>> {
  return n > 0 ? { kind: "worked", patch: {}, refresh: false } : { kind: "failed", message: `n ${n}` };
}
const take = (value: string | number | null): string => `took ${value}`;
await work("ab").then(send).catch((reason: unknown) => send({ kind: "failed", message: (reason as Error).message }));
await work("").then(send).catch((reason: unknown) => send({ kind: "failed", message: (reason as Error).message }));
await either(1).then(send);
await either(0).then(send);
log.push(await Promise.resolve(4).then(take), await Promise.resolve("x").then(take));
console.log(log.join("\n"));
