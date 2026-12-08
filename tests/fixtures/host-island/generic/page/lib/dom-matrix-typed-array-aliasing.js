// The typed array DOMMatrix.toFloat64Array hands over keeps one identity, from untyped JavaScript
// (dom-matrix-typed-array-aliasing.ts), as a browser's Float64Array does: a write through a function's parameter, a
// rest parameter or a closure reaches the caller's array, the array passed through a function is the same array, and a
// Map, a WeakMap and === know it as one key. Each line runs on its own.
export function lines() {
  const out = [];
  const line = (label, f) => {
    try {
      out.push(`${label} ${f()}`);
    } catch (e) {
      out.push(`${label} threw ${e && e.name}: ${e && e.message}`);
    }
  };
  const flat = new DOMMatrix([1, 2, 3, 4, 5, 6]);
  const write0 = (arr) => {
    arr[0] = 5;
  };
  const read0 = (arr) => arr[0];
  const same = (x, y) => x === y;
  const id = (x) => x;
  line("callee write", () => {
    const a = flat.toFloat64Array();
    write0(a);
    return `${a[0]}`;
  });
  line("caller write", () => {
    const a = flat.toFloat64Array();
    a[0] = 7;
    return `${read0(a)}`;
  });
  line("rest parameter write", () => {
    const a = flat.toFloat64Array();
    const g = (...xs) => {
      xs[0][4] = 12;
    };
    g(a);
    return `${a[4]}`;
  });
  line("closure write", () => {
    const a = flat.toFloat64Array();
    const bump = () => {
      a[3] = 11;
    };
    bump();
    return `${a[3]}`;
  });
  line("identity", () => {
    const a = flat.toFloat64Array();
    return `${same(a, a)} ${a === a} ${same(a, flat.toFloat64Array())}`;
  });
  line("returned", () => {
    const a = flat.toFloat64Array();
    const b = id(a);
    b[0] = 13;
    return `${a[0]} ${a === b}`;
  });
  line("map key", () => {
    const a = flat.toFloat64Array();
    const m = new Map();
    m.set(a, "hit");
    return `${m.get(a)} ${m.has(a)} ${m.size}`;
  });
  line("weakmap key", () => {
    const a = flat.toFloat64Array();
    const w = new WeakMap();
    w.set(a, 1);
    return `${w.get(a)} ${w.has(a)}`;
  });
  line("fill then iterate", () => {
    const a = flat.toFloat64Array();
    a.fill(3);
    let sum = 0;
    for (const v of a) sum += v;
    return `${sum}`;
  });
  line("instanceof then write", () => {
    const a = flat.toFloat64Array();
    // The check runs (a write after it must still land); its answer is host-typed-array-kind's (pinned there).
    void (a instanceof Float64Array);
    a[0] = 42;
    return `${a[0]} ${Array.from(a)[0]}`;
  });
  return out;
}
