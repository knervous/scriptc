import { makeProxy, table, callEscaped, baseAndSub, maybe, reassigned, twoClasses, reflective, Other } from "paramclass";
export function run(): void {
  const p: any = makeProxy(3);
  for (let i = 0; i < 5; i++) p.x = p.x + i;
  p.set(7, 8);
  console.log(p.x, p.synced, p.sum());
  console.log(callEscaped(1), table.escaped(new Other() as any));
  console.log(baseAndSub(4));
  console.log(maybe(2));
  console.log(reassigned());
  console.log(twoClasses());
  console.log(reflective(6));
}
