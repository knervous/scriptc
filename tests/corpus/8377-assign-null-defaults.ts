// Object.assign(target, { ...literal }) onto a typed record or class instance where a source property is a bare null
// or undefined literal (the defaults idiom: `Object.assign(super.getDefaults(), { buffer: null, count: 3 })`). Source
// values are evaluated in order, once, before any field is written.
interface Defaults {
  name: string;
  buffer: Float32Array | null;
  label: string | undefined;
  count: number;
}

class Base {
  getDefaults(): Defaults {
    return { name: "base", buffer: new Float32Array(2), label: "base", count: 0 };
  }
}

let calls = 0;
function counted(): null {
  calls++;
  console.log("counted at", calls);
  return null;
}

class Child extends Base {
  override getDefaults(): Defaults {
    return Object.assign(super.getDefaults(), { buffer: null, label: undefined, count: 3 });
  }
  withCall(): Defaults {
    return Object.assign(super.getDefaults(), { count: calls, buffer: counted(), name: `after ${calls}` });
  }
}

class Holder {
  value: string | null = "set";
  size = 1;
}

const child = new Child();
const d = child.getDefaults();
console.log(d.name, d.buffer === null, d.label === undefined, d.count);
const e = child.withCall();
console.log(e.name, e.buffer === null, e.count, calls);
const h = Object.assign(new Holder(), { value: null, size: 2 });
console.log(h.value, h.size, h instanceof Holder);
