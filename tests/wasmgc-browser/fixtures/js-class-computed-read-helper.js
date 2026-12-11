export class A {
  constructor() {
    this.x = 1;
  }
}

export class B extends A {
  constructor() {
    super();
    this.y = 2;
  }
}

function read(o, k) {
  return o[k];
}

function ctor(o) {
  return o.constructor;
}

/** @param {unknown} o */
export function ctorOf(o) {
  return read(o, "constructor");
}

/** @param {(line: string) => void} log */
export function run(log) {
  const a = new A(), b = new B();
  log(`fields ${read(a, "x")} ${read(b, "y")} ${read(b, "x")} ${String(read(a, "missing"))}`);
  const ca = read(a, "constructor"), cb = read(b, "constructor");
  log(`constructor ${ca === A} ${cb === B} ${cb === A} ${ca === read(new A(), "constructor")}`);
  log(`not a key ${ctor(a) === A} ${ctor(b) === cb} ${ctor(b) === ca}`);
  log(`class value ${typeof ca} ${ca.name} ${cb.name}`);
  log(`instanceof ${a instanceof ca} ${b instanceof ca} ${a instanceof cb}`);
  log(`plain ${read({ k: 3 }, "k")} ${read({}, "constructor") === Object}`);
}
