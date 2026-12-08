// @native-only: the engine lane loses class prototype data (dyn-class-prototype-data-engine)
// Typed members called by name from untyped code on instances whose classes become untyped values one and two passes
// after those calls were lowered (each through the promise another typed method returns), while a class has prototype
// data: methods, and a field holding a function. The calls run the typed members.
import { run } from "./dyn-class-later-boxed-method-call-helper.js";

class Queue {
  readonly id: number;
  constructor(id: number) { this.id = id; }
  submit(n: number): string { return `submitted ${n} on ${this.id}`; }
}
class Device {
  readonly id: number;
  constructor(id: number) { this.id = id; }
  label(): string { return `device ${this.id}`; }
  queue(): Queue { return new Queue(this.id * 10); }
}
class Adapter {
  readonly n: number;
  readonly describe: (suffix: string) => string;
  constructor(n: number) {
    this.n = n;
    this.describe = (suffix) => `adapter ${this.n}${suffix}`;
  }
  async requestDevice(extra: number): Promise<Device> { return new Device(this.n + extra); }
  limit(name: string): string { return `${name}=${this.n}`; }
}
class Gpu {
  async requestAdapter(): Promise<Adapter | null> { return new Adapter(2); }
}
const gpu = new Gpu();
run(() => gpu).then((s) => console.log(s), (e: Error) => console.log("rejected", e.name, e.message));
