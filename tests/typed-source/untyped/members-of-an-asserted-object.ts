// `(payload as { source: string }).source = source` over an unknown value: the member of the object itself.
export {};
interface Named { name: string; tags?: string[]; run?(by: number): string }
function trigger(payload: unknown, source: string): unknown {
  payload = payload || {};
  if (typeof payload === "object") (payload as { source: string }).source = source;
  return payload;
}
function read(value: unknown): string {
  const list = (value as Named).tags;
  return `${(value as Named).name} ${list?.length} ${(value as Named).tags?.[0]} ${(value as Named).run?.(2)}`;
}
const sent: any = { text: "x", more: [1] }, back: any = trigger(sent, "keyboard");
console.log(back === sent, JSON.stringify(back), JSON.stringify(trigger(null, "menu")));
(sent as Named).tags = ["a"];
(sent as Named).tags!.push("b");
console.log(JSON.stringify(sent));
console.log(read({ name: "n", other: 1 }), read({ name: "m", tags: ["t", "u"], run: (by: number) => `r${by}` }));
console.log(read({}));
let total = 0;
for (const row of JSON.parse('[{"n":1,"x":"a"},{"n":2}]') as unknown[]) total += (row as { n: number }).n;
console.log(total);
