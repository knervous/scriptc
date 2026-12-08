// @dynamic
// A typed wrapper over an engine-held async call, instantiated with a value type and with void: `as T` validates a
// number or a string, and with T = void it checks nothing (the value is discarded, as a void function's is).
import { rpc } from "asyncrpc";

async function call<T>(name: string, ...args: any[]): Promise<T> {
  return await rpc.call(name, ...args) as T;
}

async function main(): Promise<void> {
  const sum = await call<number>("sum", 1, 2, 3);
  console.log(sum + 1);
  const greeting = await call<string>("greet", "world");
  console.log(greeting.toUpperCase());
  await call<void>("reset");
  const nothing: Promise<void> = call("flush");
  await nothing;
  console.log(await call<string>("log"));
}
void main();
