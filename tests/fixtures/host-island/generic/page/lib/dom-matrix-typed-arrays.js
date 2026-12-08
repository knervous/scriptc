// The typed arrays DOMMatrix.toFloat64Array and toFloat32Array hand over, from untyped JavaScript
// (dom-matrix-typed-arrays.ts), answered as a browser's Float64Array and Float32Array answer them: their kind, length
// and values (a Float32Array's rounded), their independence from the matrix and from each other, the methods, the
// iteration forms, JSON, NaN and the infinities, and arrays handed back to the host's statics and constructor,
// including the program's own. Each line runs on its own: one that throws prints the error and the rest still run.
const num = (v) => (Object.is(v, -0) ? "-0" : String(v));
/** An array-like's elements by index alone (length and [i]), so a listing needs no method of the array. */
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

/** Number.isFinite and Number.isNaN over a matrix's array, by index and by callback. */
const checks = (n, f) => {
  let finite = 0;
  let nan = 0;
  for (let i = 0; i < n.length; i++) {
    if (Number.isFinite(n[i])) finite++;
    if (Number.isNaN(n[i])) nan++;
  }
  return `${finite} nan ${nan} every ${n.every((v) => Number.isFinite(v))} some ${n.some((v) => Number.isNaN(v))} isNaN ${isNaN(f[0])}`;
};
const search = (n) =>
  `includes NaN ${n.includes(NaN)} indexOf NaN ${n.indexOf(NaN)} indexOf Infinity ${n.indexOf(Infinity)} findIndex NaN ${n.findIndex((v) => v !== v)}`;
const negativeZero = (n, f) => `${Object.is(n[1], -0)} ${Object.is(f[1], -0)} indexOf -0 ${n.indexOf(-0)} 1/x ${1 / n[1]}`;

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

  // Kind, length and element size.
  line("f64", () => {
    const a = flat.toFloat64Array();
    return `length ${a.length} BYTES_PER_ELEMENT ${a.BYTES_PER_ELEMENT}`;
  });
  line("f32", () => {
    const f = flat.toFloat32Array();
    return `length ${f.length} BYTES_PER_ELEMENT ${f.BYTES_PER_ELEMENT}`;
  });
  line("byteLength", () => `${flat.toFloat64Array().byteLength} ${flat.toFloat32Array().byteLength} byteOffset ${flat.toFloat64Array().byteOffset}`);
  line("typeof", () => `${typeof flat.toFloat64Array()} isArray ${Array.isArray(flat.toFloat64Array())}`);
  line("keys", () => `${Object.keys(flat.toFloat64Array()).length}`);

  // Values: a 2D matrix's and a 3D matrix's, the Float32Array's rounded to single precision.
  line("2d f64", () => list(flat.toFloat64Array()));
  line("2d f32", () => list(flat.toFloat32Array()));
  line("3d", () => `is2D ${deep.is2D} f64 ${list(deep.toFloat64Array())}`);
  line("3d f32", () => list(deep.toFloat32Array()));
  line("fround", () => {
    const g = deep.toFloat32Array();
    return `${g[0] === Math.fround(0.1)} ${g[0] === 0.1} ${deep.toFloat64Array()[0] === 0.1} ${g[5] === Math.fround(1 / 3)}`;
  });
  line("readonly", () => {
    const ro = new DOMMatrixReadOnly([1, 0, 0, 1, 3, 4]);
    return `${list(ro.toFloat64Array())} ${list(ro.toFloat32Array())}`;
  });

  // Writes: the array's own, not the matrix's nor another call's.
  line("write", () => {
    const w = flat.toFloat64Array();
    const w2 = flat.toFloat64Array();
    w[0] = 99;
    w[12] = -1.5;
    return `${w[0]} ${w[12]} matrix a ${flat.a} e ${flat.e} other ${w2[0]} ${w2[12]} again ${flat.toFloat64Array()[0]} distinct ${w !== w2}`;
  });
  line("write f32", () => {
    const wf = flat.toFloat32Array();
    wf[1] = 0.1;
    wf[2] = 1e40;
    return `${wf[1]} ${wf[2]} matrix b ${flat.b}`;
  });

  // The methods, as a page library calls them.
  line("some", () => {
    const m = flat.toFloat64Array();
    return `${m.some((v) => v > 5)} ${m.some((v) => v > 6)} every ${m.every((v) => v >= 0)} ${m.every((v) => v > 0)}`;
  });
  line("find", () => {
    const m = flat.toFloat64Array();
    return `${m.find((v) => v > 4)} ${m.find((v) => v > 6)} findIndex ${m.findIndex((v) => v > 4)} ${m.findIndex((v) => v > 6)}`;
  });
  line("reduce", () => {
    const m = flat.toFloat64Array();
    let visits = 0;
    let indexSum = 0;
    m.forEach((_v, i) => {
      visits++;
      indexSum += i;
    });
    return `${m.reduce((s, v) => s + v, 0)} forEach ${visits} ${indexSum}`;
  });
  line("indexOf", () => {
    const m = flat.toFloat64Array();
    return `${m.indexOf(0)} ${m.indexOf(6)} ${m.indexOf(7)} includes ${m.includes(6)} ${m.includes(7)}`;
  });
  line("join", () => {
    const m = flat.toFloat64Array();
    return `${m.join()} | ${m.join("|")}`;
  });
  line("toString", () => String(flat.toFloat64Array()));
  line("at", () => {
    const m = flat.toFloat64Array();
    return `${m.at(0)} ${m.at(-1)} ${m.at(-4)} ${m.at(16)}`;
  });
  line("slice", () => {
    const m = flat.toFloat64Array();
    const tail = m.slice(12);
    tail[0] = 50;
    return `${list(tail)} source ${m[12]} mid ${list(m.slice(1, 3))}`;
  });
  line("fill", () => {
    const filled = flat.toFloat64Array();
    const same = filled.fill(7, 1, 3);
    return `${same === filled} ${list(filled)}`;
  });

  // Iteration and the array forms.
  line("Array.from", () => {
    const from = Array.from(flat.toFloat64Array());
    return `${Array.isArray(from)} ${from.length} ${from.join(",")}`;
  });
  line("spread", () => {
    const spread = [...flat.toFloat64Array()];
    return `${Array.isArray(spread)} ${spread.length} ${spread[13]}`;
  });
  line("for of", () => {
    let sum = 0;
    let count = 0;
    for (const v of flat.toFloat64Array()) {
      sum += v;
      count++;
    }
    return `${count} ${sum}`;
  });
  line("json", () => JSON.stringify(flat.toFloat64Array()));

  // Back to the host: the statics, the constructor's sequence, and an edited array.
  line("fromFloat64Array", () => {
    const back = DOMMatrix.fromFloat64Array(flat.toFloat64Array());
    return `${back} 2d ${back.is2D}`;
  });
  line("fromFloat32Array", () => {
    const back = DOMMatrix.fromFloat32Array(deep.toFloat32Array());
    return `${back.m11 === Math.fround(0.1)} m41 ${back.m41}`;
  });
  line("new from Array.from", () => `${new DOMMatrix(Array.from(flat.toFloat64Array()))}`);
  line("new from array", () => `${new DOMMatrix(flat.toFloat64Array())}`);
  line("edited", () => {
    const edited = flat.toFloat64Array();
    edited[12] = 40;
    edited[13] = -8;
    return `${DOMMatrix.fromFloat64Array(edited)} source ${flat}`;
  });
  line("roundtrip", () => {
    const round = DOMMatrix.fromFloat64Array(deep.toFloat64Array());
    return `${list(round.toFloat64Array()) === list(deep.toFloat64Array())} is2D ${round.is2D}`;
  });

  // NaN, the infinities and negative zero, as the host lets a matrix hold them.
  const odd = () => DOMMatrix.fromFloat64Array(new Float64Array([NaN, -0, 0, 1, Infinity, -Infinity]));
  line("odd f64", () => list(odd().toFloat64Array()));
  line("odd f32", () => list(odd().toFloat32Array()));
  line("odd isFinite", () => checks(odd().toFloat64Array(), odd().toFloat32Array()));
  line("odd search", () => search(odd().toFloat64Array()));
  line("odd negative zero", () => negativeZero(odd().toFloat64Array(), odd().toFloat32Array()));
  line("odd json", () => JSON.stringify(Array.from(odd().toFloat64Array())));
  line("odd matrix", () => {
    const o = odd();
    return `a ${o.a} e ${o.e} f ${o.f} 2d ${o.is2D}`;
  });

  // The program's own typed arrays into the host and back.
  line("mine", () => {
    const mine = new Float64Array([2, 0, 0, 2, 10, 20]);
    const fm = DOMMatrix.fromFloat64Array(mine);
    mine[4] = 99;
    return `${fm} 2d ${fm.is2D} after write e ${fm.e} back ${list(fm.toFloat64Array())}`;
  });
  line("mine f32", () => {
    const fm32 = DOMMatrix.fromFloat32Array(new Float32Array([0.5, 0, 0, 0.25, 0.1, 3]));
    return `a ${fm32.a} e ${fm32.e} ${fm32.e === Math.fround(0.1)}`;
  });
  line("view", () => {
    const big = new Float64Array(22);
    big.set([3, 0, 0, 0, 0, 3, 0, 0, 0, 0, 1, 0, 4, 5, 0, 1], 6);
    const view = big.subarray(6);
    return `${view.length} ${view.byteOffset} ${DOMMatrix.fromFloat64Array(view)} new ${new DOMMatrix(big.subarray(6, 12))}`;
  });
  line("set", () => {
    const into = new Float64Array(18);
    into.set(flat.toFloat64Array(), 2);
    return list(into);
  });
  line("Float64Array.from", () => {
    const fromHost = Float64Array.from(flat.toFloat64Array(), (v) => v + 1);
    return `${fromHost instanceof Float64Array} ${list(fromHost)}`;
  });
  line("errors", () => `short ${errorName(() => DOMMatrix.fromFloat64Array(new Float64Array(5)))} array ${errorName(() => DOMMatrix.fromFloat64Array([1, 0, 0, 1, 0, 0]))}`);
  return out;
}
