// A typed array the host makes and does not keep (DOMMatrix.toFloat64Array and toFloat32Array), from untyped
// JavaScript (host-typed-array-kind.ts), answering as a browser's own Float64Array and Float32Array do where a host
// typed array falls short: its kind (instanceof, the constructor, the toStringTag, ArrayBuffer.isView), its buffer
// (the same bytes, a view over it aliasing the array), the methods that make typed arrays (map, filter, subarray,
// slice), entries, keys and values, the copy constructor, an array bound to a variable, and the statics' argument
// kinds. Each line runs on its own: one that throws prints the error and the rest still run.
const num = (v) => (Object.is(v, -0) ? "-0" : String(v));
const list = (a) => {
  let s = "";
  for (let i = 0; i < a.length; i++) s += (i === 0 ? "" : ",") + num(a[i]);
  return s;
};
const errorName = (f) => {
  try {
    f();
    return "no error";
  } catch (e) {
    return e.name;
  }
};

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
  const deep = new DOMMatrix([0.1, 0.2, 0.3, 0, -0.5, 1 / 3, 0, 0, 0, 0, 1, 0, 1e21, -7, 2.5, 1]);

  // Kind.
  line("f64", () => {
    const a = flat.toFloat64Array();
    return `Float64Array ${a instanceof Float64Array} Float32Array ${a instanceof Float32Array} constructor ${a.constructor === Float64Array}`;
  });
  line("f32", () => {
    const f = flat.toFloat32Array();
    return `Float64Array ${f instanceof Float64Array} Float32Array ${f instanceof Float32Array} constructor ${f.constructor === Float32Array}`;
  });
  line("readonly", () => `${new DOMMatrixReadOnly([1, 0, 0, 1, 3, 4]).toFloat32Array() instanceof Float32Array}`);
  line("tag", () => `${Object.prototype.toString.call(flat.toFloat64Array())} ${Object.prototype.toString.call(flat.toFloat32Array())}`);
  line("isView", () => `${ArrayBuffer.isView(flat.toFloat64Array())} ${ArrayBuffer.isView(flat.toFloat32Array())}`);

  // The buffer: its bytes, and a view over it that aliases the array.
  line("buffer", () => {
    const a = flat.toFloat64Array();
    return `${a.buffer.byteLength} ${flat.toFloat32Array().buffer.byteLength} ArrayBuffer ${a.buffer instanceof ArrayBuffer}`;
  });
  line("buffer bytes", () => {
    const a = flat.toFloat64Array();
    return list(new Uint8Array(a.buffer, 0, 8));
  });
  line("buffer alias", () => {
    const a = flat.toFloat64Array();
    const view = new Float64Array(a.buffer);
    view[0] = 5;
    a[1] = 9;
    return `${a[0]} ${view[1]}`;
  });

  // The methods that make typed arrays.
  line("map", () => {
    const doubled = flat.toFloat64Array().map((v) => v * 2);
    return `${doubled instanceof Float64Array} ${list(doubled)}`;
  });
  line("map f32", () => {
    const plus = flat.toFloat32Array().map((v) => v + 0.1);
    return `${plus instanceof Float32Array} ${num(plus[0])} ${num(plus[2])}`;
  });
  line("filter", () => {
    const kept = flat.toFloat64Array().filter((v) => v !== 0);
    return `${kept instanceof Float64Array} ${kept.length} ${list(kept)}`;
  });
  line("slice", () => `${flat.toFloat64Array().slice(12) instanceof Float64Array}`);
  line("subarray", () => {
    const m = flat.toFloat64Array();
    const sub = m.subarray(12, 14);
    sub[0] = 50;
    return `${sub instanceof Float64Array} ${sub.length} ${list(sub)} byteOffset ${sub.byteOffset} source ${m[12]}`;
  });
  line("json subarray", () => JSON.stringify({ m: deep.toFloat32Array().subarray(0, 3) }));

  // Entries, keys and values.
  line("entries", () => {
    const entries = [];
    for (const [i, v] of flat.toFloat64Array().entries()) if (v !== 0) entries.push(`${i}:${v}`);
    return entries.join(" ");
  });
  line("keys", () => `${[...flat.toFloat64Array().keys()].length} values ${[...flat.toFloat64Array().values()].join(",")}`);

  // The copy constructor.
  line("copy", () => {
    const copied = new Float64Array(flat.toFloat64Array());
    copied[0] = 4;
    return `${copied instanceof Float64Array} ${list(copied)}`;
  });
  line("copy f32", () => `${list(new Float32Array(deep.toFloat64Array()).subarray(0, 3))}`);

  // An array bound to a variable from a matrix a helper returns.
  const odd = () => DOMMatrix.fromFloat64Array(new Float64Array([NaN, -0, 0, 1, Infinity, -Infinity]));
  line("bound", () => {
    const n = odd().toFloat64Array();
    return `${n.length} ${list(n)}`;
  });
  line("bound finite", () => {
    const n = odd().toFloat64Array();
    return `${n.filter(Number.isFinite).length} every ${n.every(Number.isFinite)} some ${n.some(Number.isNaN)}`;
  });
  line("bound search", () => {
    const n = odd().toFloat64Array();
    return `${n.includes(NaN)} ${n.indexOf(NaN)} ${n.indexOf(-0)} ${Object.is(n[1], -0)}`;
  });

  // The statics take their own element kind only.
  line("statics", () => `fromFloat64Array f32 ${errorName(() => DOMMatrix.fromFloat64Array(new Float32Array(6)))} fromFloat32Array f64 ${errorName(() => DOMMatrix.fromFloat32Array(new Float64Array(6)))} host f32 ${errorName(() => DOMMatrix.fromFloat64Array(flat.toFloat32Array()))}`);
  return out;
}
