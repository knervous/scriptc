// Host-side fixtures shared by the JS oracle and the compiled run: each
// fixture talks to "the page" only through these globals.
// A dom-only fixture (the gate's `@world: dom-only`) runs against a browser's timers: setTimeout and setInterval return a
// number handle, as a browser's do, where Node returns a Timeout object. Node's Timeout converts to its numeric id, and
// clearTimeout and clearInterval take that id, so the handle stays usable.
if (process.env.SCRIPTC_GATE_WORLD === "dom-only") {
  const nodeSetTimeout = globalThis.setTimeout, nodeSetInterval = globalThis.setInterval;
  globalThis.setTimeout = function setTimeout(...args) { return +nodeSetTimeout(...args); };
  globalThis.setInterval = function setInterval(...args) { return +nodeSetInterval(...args); };
}
let kept;
let closed = 0;
const listeners = new Set();
Object.assign(globalThis, {
  auditDeleteKey: (o, key) => { delete o[key]; },
  // The page's own Object.defineProperty / Reflect.defineProperty of `key` with a descriptor it builds: "ok" or the
  // error's name, and Reflect's boolean.
  auditDefineKey: (o, key, value, writable) => { try { Object.defineProperty(o, key, writable === undefined ? { value } : { value, writable }); return "ok"; } catch (e) { return e.name; } },
  auditReflectDefineKey: (o, key, value) => Reflect.defineProperty(o, key, { value }),
  // A Uint8Array over a SharedArrayBuffer the page makes (compiled code has no SharedArrayBuffer constructor).
  auditSharedView: (n) => new Uint8Array(new SharedArrayBuffer(n)),
  auditKeep: (v) => { kept = v; },
  auditKept: () => kept,
  auditCompare: (v) => console.log("same", v === kept),
  auditMutate: (v) => { v.n = 9; },
  auditUndefined: (v) => console.log("undefined", v === undefined),
  auditReturn: (f) => console.log("return", f() === undefined),
  auditHostJob: () => queueMicrotask(() => console.log("b")),
  auditReentry: (outer, inner) => console.log("outer", outer.call({ n: 1 }, () => inner.call({ n: 2 }))),
  auditAdd: (f) => { listeners.add(f); },
  auditRemove: (f) => { listeners.delete(f); },
  auditFire: () => { for (const f of listeners) f(); },
  // Fires the listeners from the page's own timer, outside any compiled call (an event the browser dispatches).
  // A page list (fixtures declare it as a lib.dom collection): spreads as its elements.
  auditPageList: (...xs) => xs,
  // A plain object the page itself makes (no compiled value behind it).
  auditAction: (kind, id) => ({ kind, id }),
  auditFireLater: () => { setTimeout(() => { for (const f of listeners) f(); console.log("page fired"); }, 0); },
  auditCount: () => listeners.size,
  auditIdentity: (v) => v,
  auditCallWith: (f, self, ...args) => f.apply(self, args),
  auditKeys: (v) => Object.keys(v).join(","),
  auditMake: () => (globalThis.__made = { n: 1 }),
  auditMadeN: () => globalThis.__made.n,
  auditPush: (a) => { a.push(3); },
  auditWrite: (a) => { a[1] = 9; },
  auditRead: () => kept[2],
  auditFloats: () => new Float32Array([0.5, 1.5]),
  // A WebGPU-like mapped buffer: getMappedRange() hands out the page's ArrayBuffer over its storage, and unmap() reads
  // the storage on the page (as the GPU takes it) and detaches the range, as WebGPU does.
  // A resizable page ArrayBuffer (compiled code has no resizable buffers of its own).
  auditResizable: (n, max) => new ArrayBuffer(n, { maxByteLength: max }),
  auditMappedBuffer: (size) => {
    const store = new ArrayBuffer(size);
    return {
      getMappedRange: () => store,
      unmap: () => { const bytes = Array.from(new Uint8Array(store)).join(","); store.transfer(); return bytes; },
    };
  },
  // A GPU-shaped queue/encoder: submit consumes a WebIDL sequence, so it
  // reports whether it received a real Array and each element's label.
  auditGpu: () => {
    let n = 0;
    const encoder = { finish: () => ({ label: "cb" + n++ }) };
    const queue = { submit: (cbs) => console.log("submit", Array.isArray(cbs), cbs.length, Array.from(cbs, (c) => c.label).join(",")) };
    return { encoder, queue };
  },
  // Second-round audit probes.
  auditBytesInfo: (v) => console.log(v.byteOffset, v.buffer.byteLength),
  auditEnqueue: (cb) => queueMicrotask(cb),
  auditMakeAccessor: () => { let hits = 0; globalThis.__hits = () => hits; return { get n() { hits++; return 1; } }; },
  auditAccessorHits: () => globalThis.__hits(),
  auditMakeArray: () => (globalThis.__arr = [1, 2]),
  auditArrayN: () => globalThis.__arr[0],
  auditArrayIs: (v) => v === globalThis.__arr,
  auditDelete: (v) => { console.log("delete", delete v.n, "n" in v, v.n); },
  auditDeleteArray: (v) => { console.log("delete", delete v[0], 0 in v, v[0]); },
  auditFreeze: (v) => { try { Object.freeze(v); console.log("frozen", Object.isFrozen(v)); } catch (e) { console.log("freeze error"); } },
  auditHoles: (v) => console.log("holes", 2 in v, Object.keys(v).join(","), v[2]),
  // A JS number carrying the compiler's reserved undefined bit pattern.
  auditNaNBits: () => { const b = new DataView(new ArrayBuffer(8)); b.setUint32(0, 1, true); b.setUint32(4, 0x7ff40000, true); return b.getFloat64(0, true); },
  auditIs2: (x, y) => x === y,
  // The Object.prototype members a page reads through an object it was given: each the realm's own function.
  auditProtoMembers: (o) => ["toString", "hasOwnProperty", "valueOf", "isPrototypeOf", "propertyIsEnumerable", "toLocaleString"]
    .map((k) => `${k}:${o[k] === Object.prototype[k]}`).join(" "),
  // A dictionary conversion's reads (WebIDL reads each member, present or not, in name order), and the prototype a
  // page sees: identity, inherited members, and a member added to Object.prototype after the object was made.
  auditDictionary: (o) => {
    const names = ["arrayLayerCount", "aspect", "baseMipLevel", "dimension", "format", "label", "mipLevelCount", "usage"];
    const got = names.map((k) => `${k}=${String(o[k])}`).join(" ");
    const proto = Object.getPrototypeOf(o);
    Object.prototype.__auditExtra = 7;
    const extra = o.__auditExtra;
    delete Object.prototype.__auditExtra;
    return `${got} | proto ${proto === Object.prototype} ${"format" in o} ${"usage" in o} ${extra} ${o.__auditExtra}`;
  },
  auditMake2: () => (globalThis.__made2 = { n: 1, label: "x" }),
  // The page's Object.prototype gains a member, and later loses it (reads of it through objects made before and after).
  auditObjectProtoSet: (key, value) => { Object.prototype[key] = value; },
  auditObjectProtoDelete: (key) => { delete Object.prototype[key]; },
  auditTouch: (o) => { o.n *= 10; },
  auditIs: (o) => o === globalThis.__made2,
  // Third-round audit probes.
  auditSymbol: () => Symbol.for("audit"),
  auditBigInt: () => 1n,
  auditFn: () => function () {},
  // page-geometry-members: page objects with geometry and layout member names (a getter counts its reads), a method
  // taking an argument, and one without the method.
  auditGeometry: () => {
    let reads = 0;
    const m = { a: 2, b: 0, c: 0, d: 3, e: 10, f: -4, is2D: true, multiply(o) { return { a: this.a * o.a, d: this.d * o.d, e: this.e + o.e, is2D: this.is2D && o.is2D }; } };
    const el = { get offsetWidth() { reads++; return 320; }, offsetHeight: 200, clientWidth: 318, clientHeight: undefined, x: "7", width: null };
    const style = { getPropertyValue: (k) => (k === "transform" ? "none" : ""), getPropertyPriority: () => "important" };
    return { m, el, style, plain: {}, reads: () => reads };
  },
  // typeof-page-globals: a non-configurable getter answering a number and a string in turn, and a fixed global.
  auditDefineGlobals: () => {
    let flip = false;
    Object.defineProperty(globalThis, "PG_FLIP", { get: () => ((flip = !flip) ? 1 : "a"), configurable: false });
    Object.defineProperty(globalThis, "PG_FIXED", { value: 5, writable: false, configurable: false });
  },
  auditInspect: (v) => console.log(v.n, Array.isArray(v.a), v.a?.length),
  auditView: () => new Uint8Array([1, 2]),
  // N4 page-facade probe: everything a page does with a plain object/array.
  auditFacade: (o) => {
    const out = [];
    out.push(o.n, o.inner === o.inner, Array.isArray(o.list), o.list.length, o.list.map((x) => x * 2).join("+"));
    o.list.push(4); o.n = 9; o.added = "p"; delete o.gone;
    out.push(Object.keys(o).join(","), JSON.stringify(o.inner), "gone" in o, o.greet(), String(Object.keys(o.sparse)));
    globalThis.__kept = o;
    return out.join(" ");
  },
  auditFacadeKept: () => globalThis.__kept,
  // Accessor probes: React's passive test reads options.passive; descriptors and definitions from the page.
  auditAccessorPage: () => ({
    probe: (o) => { void o.passive; },
    describe: (o, k) => { const d = Object.getOwnPropertyDescriptor(o, k); return typeof d.get + "," + d.set + "," + d.enumerable + "," + d.configurable + "," + d.get.call(o); },
    defineGetter: (o, k, v) => { Object.defineProperty(o, k, { get: () => v, enumerable: false, configurable: true }); },
  }),
  // Fourth-round audit probes (boundary contract).
  auditHidden: o => { const d = Object.getOwnPropertyDescriptor(o, 'h'); return Object.getOwnPropertyNames(o).join(',') + '|' + Object.keys(o).join(',') + '|' + d.enumerable + ',' + d.configurable; },
  auditDefine: o => { const ok = Reflect.defineProperty(o, 'h', { value: 2, writable: false, enumerable: false, configurable: true }); const d = Object.getOwnPropertyDescriptor(o, 'h'); const set = Reflect.set(o, 'h', 3); return [ok, d.value, d.writable, d.enumerable, d.configurable, set, o.h, Object.keys(o).join(',')].join('|'); },
  auditBare: o => (Object.getPrototypeOf(o) === null) + '|' + ('toString' in o) + '|' + typeof o.toString,
  auditProxy: f => new Proxy(f, { apply() { return 99; } }),
  auditCopy: f => Object.assign(function () { return 99; }, f),
  auditFunctionKeys: f => Object.getOwnPropertySymbols(f).length,
  auditExtensible: o => { const ok = Reflect.preventExtensions(o); let keys; try { keys = Object.keys(o).join(','); } catch (e) { keys = 'throw:' + e.name; } return ok + '|' + Object.isExtensible(o) + '|' + keys; },
  auditReceiver: o => { const r = {}; const ok = Reflect.set(o, 'x', 9, r); return ok + '|' + o.x + '|' + r.x; },
  auditIterator: () => ({ [Symbol.iterator]() { return { next() { return { value: 42, done: false }; }, return() { closed++; return { done: true }; } }; } }),
  auditClosed: () => closed,
  // Page-object literals: what a page function sees of a literal argument (prototype, own keys, JSON, nesting).
  auditLiteral: (...xs) => xs.map(o => (Array.isArray(o) ? 'Array' : Object.getPrototypeOf(o) === Object.prototype ? 'Object' : 'other') + ' ' + JSON.stringify(o) + ' keys=' + Object.keys(o).join(',')).join(' | '),
  auditElement: (type, props, children) => { kept = props; return { type, props, children }; },
  auditInvoke: o => o.onClick(o.label) + '/' + typeof o.onClick,
});

// Custom host iterable for dynamic call-spread differential coverage.
globalThis.auditSpreadIterable = order => ({ [Symbol.iterator]() { let i = 0; return { next() { order.push(`next${i}`); return i++ === 0 ? {value:8,done:false} : {value:undefined,done:true}; } }; } });

globalThis.auditOwnSymbols = object => Object.getOwnPropertySymbols(object);
// An object's own enumerable entries in order, as the page sees them.
globalThis.auditEntries = (o) => Object.entries(o).map(([k, v]) => `${k}=${String(v)}`).join(",");
// A BufferSource read/write as GPUQueue.writeBuffer consumes one: a view's
// elements from `offset`, or an ArrayBuffer's bytes from `offset`.
globalThis.auditReadSource = (source, offset, size) => Array.from(ArrayBuffer.isView(source)
  ? new Uint8Array(source.buffer, source.byteOffset + offset, size) : new Uint8Array(source, offset, size)).join(",");
globalThis.auditWriteSource = (source, offset, value) => {
  (ArrayBuffer.isView(source) ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength) : new Uint8Array(source))[offset] = value;
};

// Facade traps across several live facades at once (one shared handler per
// kind must still address each facade's own compiled value and Proxy).
globalThis.auditFacadeTraps = (a, b, c, d) => {
  const out = [], sym = Symbol.for("facade-traps");
  const keys = o => Object.keys(o).join(",");
  const desc = (o, k) => { const x = Object.getOwnPropertyDescriptor(o, k); return x ? [x.value, x.writable, x.enumerable, x.configurable].join("/") : "none"; };
  out.push(a.x, b.x, "x" in a, "y" in a, "y" in b, keys(a), keys(b));
  a.x = 5;
  out.push(a.x, b.x);
  // Foreign receivers: another facade, an inheriting object, a plain object.
  out.push(Reflect.set(a, "x", 7, b), a.x, b.x, desc(b, "x"));
  out.push(Reflect.set(a, "y", 1, a), a.y, "y" in b);
  const child = Object.create(a); child.z = 3;
  out.push(child.z, "z" in a, Object.hasOwn(child, "z"), child.x, keys(child));
  const plain = {}; out.push(Reflect.set(b, "x", 11, plain), plain.x, b.x);
  // Symbols live on each facade's own target.
  a[sym] = "s"; out.push(a[sym], b[sym], sym in a, sym in b, Object.getOwnPropertySymbols(a).length, Object.getOwnPropertySymbols(b).length);
  // Attributes, mirrored non-configurable slots, accessors and deletes.
  Object.defineProperty(a, "h", { value: 1, writable: false, enumerable: false, configurable: false });
  out.push(desc(a, "h"), desc(b, "h"), keys(a), Reflect.set(a, "h", 2), a.h, Reflect.deleteProperty(a, "h"));
  Object.defineProperty(b, "g", { get() { return this.x * 2; }, enumerable: true, configurable: true });
  out.push(b.g, "g" in a, typeof Object.getOwnPropertyDescriptor(b, "g").get, keys(b));
  out.push(delete b.x, "x" in b, b.x, a.x, keys(b));
  out.push(Object.getPrototypeOf(a) === Object.prototype, Object.getPrototypeOf(c) === Array.prototype, Object.isExtensible(a), Object.isExtensible(c));
  // Arrays: lengths, inherited methods through the receiver, holes, descriptors.
  out.push(Array.isArray(c), Array.isArray(d), c.length, d.length);
  c.push(4); d.push(8, 9); c[6] = 6;
  out.push(c.length, d.length, keys(c), keys(d), 5 in c, desc(c, "length"), desc(d, "1"), c.join("-"), d.map(v => v + 1).join("-"));
  out.push(Reflect.set(c, "0", 10, d), c[0], d[0]);
  out.push(JSON.stringify(a), JSON.stringify(b), JSON.stringify(c), JSON.stringify(d));
  globalThis.__facadeTraps = [a, b, c, d];
  return out.join(" ");
};
globalThis.auditFacadeTrapsKept = () => globalThis.__facadeTraps;

// A constructor-built object seen by the page: reads, `in`, enumeration and
// JSON through its facade, a write of an existing property, then a new key.
globalThis.auditCtorObject = (v) => {
  const out = [Object.keys(v).join(","), JSON.stringify(v), v.tag, v.flags, "child" in v, "nope" in v, typeof v.describe, v.describe()];
  v.flags = 7;
  out.push(v.flags, Object.getOwnPropertyDescriptor(v, "flags").writable);
  v.pageExtra = "p";
  out.push(Object.keys(v).join(","));
  return out.join(" ");
};

// Record facades of one shape, live at once: each addresses its own struct
// and adoption (a delete or freeze reshapes only that record).
globalThis.auditRecordPair = (r1, r2, t1, t2) => {
  const out = [], keys = o => Object.keys(o).join(",");
  const desc = (o, k) => { const x = Object.getOwnPropertyDescriptor(o, k); return x ? [x.value, x.writable, x.enumerable, x.configurable].join("/") : "none"; };
  out.push(r1.n, r2.n, r1.label, r2.label, keys(r1), keys(r2), "n" in r1, "zz" in r2);
  r1.n = 10; r1[Symbol.for("rp")] = 1;
  out.push(r1.n, r2.n, keys(r1), keys(r2), Object.getOwnPropertySymbols(r1).length, Object.getOwnPropertySymbols(r2).length);
  out.push(delete r2.label, "label" in r2, r2.label, "label" in r1, r1.label, keys(r2), desc(r2, "n"), desc(r1, "n"));
  r2.n = 20; r2.extra = "e";
  out.push(keys(r2), "extra" in r1);
  out.push(r2.n, r1.n);
  Object.freeze(r1);
  out.push(Object.isFrozen(r1), Object.isFrozen(r2), Reflect.set(r1, "n", 99), r1.n, desc(r1, "n"));
  out.push(Array.isArray(t1), t1.length, t2.length, t1[0], t2[1], keys(t1), JSON.stringify(t1), JSON.stringify(t2));
  t1[0] = 5;
  out.push(t1[0], t2[0], JSON.stringify(r1), JSON.stringify(r2));
  globalThis.__recordPair = [r1, r2, t1, t2];
  return out.join(" ");
};
globalThis.auditRecordPairKept = () => globalThis.__recordPair;

// Keys the page adds to a compiled record before reshaping it (a delete or
// freeze) keep JS order: the record's fields first, then the additions.
globalThis.auditRecordAdoptOrder = (r, s) => {
  const out = [];
  r.extra = "e"; r[Symbol.for("ao")] = 1; r[7] = "i";
  out.push(Object.keys(r).join(","), delete r.label, Object.keys(r).join(","), Object.getOwnPropertySymbols(r).length, JSON.stringify(r));
  s.extra = "f";
  Object.freeze(s);
  out.push(Object.keys(s).join(","), JSON.stringify(s), Object.isFrozen(s));
  return out.join(" ");
};

// Expando probes: compiled values stored on page objects (React-DOM's fiber
// and props keys on DOM nodes), read and checked by the page itself.
// A page object with typed arrays of its own (as an AudioBuffer or an ImageData has) and what the page sees in them.
// `each` calls back with its arrays, as an audio worklet does with its outputs.
globalThis.auditArraySource = () => {
  const floats = new Float32Array([40, 10, 30, 20]), bytes = new Uint8Array(6), clamped = new Uint8ClampedArray(6), ints = new Int32Array(4), doubles = new Float64Array(3);
  const all = [floats, bytes, clamped, ints, doubles];
  return {
    length: floats.length, ints, doubles,
    data: () => floats,
    get bytes() { return bytes; }, get pixels() { return clamped; },
    each: (f) => { f([[floats, doubles]], bytes); },
    change: (which, at, v) => { all[which][at] = v; },
    paint: (d, v) => { d[1] = v; d.fill(v + 1, 2, 4); return d.length; },
    mix: (d) => { bytes[5] = 50 + d[5]; d[0] = 11; },
    seen: () => all.map((a) => Array.from(a).join(",")).join(" | "),
    reset: () => { floats.set([40, 10, 30, 20]); for (const a of all.slice(1)) a.fill(0); },
  };
};
// A page array over shared memory and one whose buffer is transferred away.
globalThis.auditStoredArrays = () => {
  const shared = new Float32Array(new SharedArrayBuffer(24)), plain = new Float32Array(6), offset = new Float32Array(new ArrayBuffer(32), 8, 4);
  return { shared, plain, offset, transfer: () => { structuredClone(plain.buffer, { transfer: [plain.buffer] }); }, seen: () => [shared, plain, offset].map((a) => (a.length ? Array.from(a).join(",") : "gone")).join(" | ") };
};
// Page arrays that go to and fro: functions that write what they are given, throw, call back, keep it and answer later.
globalThis.auditLentArrays = () => {
  const made = [], floats = new Float32Array(2);
  let kept;
  const poke = (d, at, v) => { d[at] = v; return d.length; };
  return {
    bytes: () => { const d = new Uint8Array(6); made.push(d); return d; }, floats: () => floats, poke,
    fail: (d, v) => { d[0] = v; d[1] = v + 1; throw new Error("failed"); },
    each: (d, f) => { for (let i = 0; i < 3; i++) { d[i] = d[i] + 1; f(i); } },
    both: (a, n, b) => { a[0] = n; b[0] = b[2]; return a.length + b.length; },
    draw: ({ data, width }) => { data.fill(width, 3, 5); },
    same: (d) => { d[0]++; return d; },
    keep: (d) => { kept = d; }, kept: () => `${kept === made[0]} ${kept[4]}`,
    load: async (d, v) => { await null; d[0] = v; return v + 1; },
    words: (b) => { new Float32Array(b)[1] = 8; },
    seen: () => [...made, floats].map((a) => a.join(",")).join(" | "),
  };
};
// A page object whose typed arrays are getters that count how often they are read.
globalThis.auditFieldArrays = () => {
  const pixels = new Uint8ClampedArray(8), depth = new Float32Array(4);
  let reads = 0;
  return { frame: { get pixels() { reads++; return pixels; }, get depth() { reads++; return depth; }, label: "page" }, reads: () => reads, seen: () => `${pixels.join()} ${depth.join()}` };
};
// The same behind the shapes of the DOM's AudioBuffer and ImageData.
globalThis.auditDomArrays = () => {
  const s = globalThis.auditArraySource();
  return { audio: { length: s.length, numberOfChannels: 1, getChannelData: s.data }, image: { width: 3, height: 1, data: s.pixels }, seen: s.seen, reset: s.reset,
    // An audio context's createBuffer, and a buffer's samples as the page plays them.
    createBuffer: (channels, length, sampleRate) => { const data = Array.from({ length: channels }, () => new Float32Array(length)); return { length, sampleRate, numberOfChannels: channels, getChannelData: (c) => data[c] }; },
    played: (b) => Array.from({ length: b.numberOfChannels }, (_, c) => Array.from(b.getChannelData(c)).join(",")).join(" | ") };
};
globalThis.auditExpandoNode = () => ({ id: "node" });
globalThis.auditExpandoRead = (node, key) => {
  const v = node[key];
  return [typeof v, v === node[key], v?.tag, v === null || typeof v !== "object" ? "-" : Object.keys(v).join("+"), Array.isArray(v), key in node, Object.keys(node).includes(key)].join(",");
};
globalThis.auditExpandoKept = (node, key) => node[key] === kept;
globalThis.auditExpandoPin = (node, key) => { Object.defineProperty(node, key, { value: 1, configurable: false, enumerable: true }); };
// A page object whose setters see the value before the store returns: one
// calls back into compiled code, the other keeps the value and throws.
globalThis.auditExpandoHooks = (cb) => ({ set hook(v) { this.seen = v; cb(v); }, set boom(v) { this.thrown = v; throw new TypeError("boom"); } });
globalThis.auditExpandoHookKept = (node) => [node.seen === kept, node.thrown === undefined || node.thrown === kept].join(",");
globalThis.auditExpandoPass = (node, key, cb) => cb(node[key]);
// Every kind of page value entering compiled code (pre-classified host
// results, review §33): property reads, method results, callback this and
// arguments. The NaN carries the compiler's reserved undefined bit pattern.
{
  const nanBits = (() => { const b = new DataView(new ArrayBuffer(8)); b.setUint32(0, 1, true); b.setUint32(4, 0x7ff40000, true); return b.getFloat64(0, true); })();
  const kinds = [undefined, null, true, false, 0, -0, 1, -1, 2 ** 30 - 1, 2 ** 30, -(2 ** 30), -(2 ** 30) - 1, 2 ** 31, -(2 ** 31), 2 ** 53 + 2,
    1.5, -1.5, 0.1 + 0.2, NaN, nanBits, Infinity, -Infinity, "", "x", "12", "-0", "1e3", " 7 ", Symbol.for("classify"), Symbol("local"), 10n,
    { page: 1 }, function pageFn() { return "pf"; }, [1, 2]];
  const props = Object.fromEntries(kinds.map((v, i) => ["k" + i, v]));
  globalThis.classifyKinds = () => kinds;
  globalThis.classifyProps = () => props;
  globalThis.classifyAt = (i) => kinds[i];
  // Calls f once per kind: as this, then as each of up to five arguments.
  globalThis.classifyEach = (f) => kinds.map((v, i) => f.call(v, v, i, v, kinds[(i + 1) % kinds.length], v));
  globalThis.classifyEcho = (v) => v;
  globalThis.classifyArity = (f) => [f.call(1), f.call(2, "a"), f.call(3, "a", undefined), f.call(4, 1, 2, 3, 4), f.call(5, 1, 2, 3, 4, 5, 6)].join(" ");
}
// Page-made bigints (opaque to compiled code): equal by value, made separately, in the order a page bridge would hand them out (a physics body id).
globalThis.auditBig = () => ({ ids: [12345678901234567890n, 1n << 70n, -5n, 0n], again: [BigInt("12345678901234567890"), 2n ** 70n, -5n, -0n], text: "12345678901234567890" });
// Page-side receivers of cloneNode() and cloneNode(deep) (DOM_DIRECT, js.dom.cloneNode.<argc>): a node-like class whose
// clones copy their children when deep, an own-property method, and an object without the method.
globalThis.auditClone = () => {
  class FakeNode {
    constructor(name, kids = []) { this.name = name; this.kids = kids; this.deep = undefined; }
    cloneNode(deep) {
      const copy = new FakeNode(this.name + "'", deep ? this.kids.map((k) => k.cloneNode(true)) : []);
      copy.deep = arguments.length === 0 ? "none" : String(deep);
      return copy;
    }
  }
  const describe = (n) => n.name + "(" + n.kids.map(describe).join(",") + ")" + (n.deep === undefined ? "" : ":" + n.deep);
  return {
    tree: new FakeNode("row", [new FakeNode("td"), new FakeNode("td", [new FakeNode("a")])]),
    own: { cloneNode: (d) => ({ own: true, deep: String(d) }) },
    missing: { name: "missing" },
    describe,
  };
};
// A page-side DOM stand-in (DOM_DIRECT, js.dom.*): prototype methods and
// accessors as the DOM has them, plus the receivers a by-name call must
// still treat exactly: own and subclass overrides, a prototype patched
// later, plain objects, a Proxy, a frozen node and a throwing setter.
globalThis.auditDom = () => {
  const log = [];
  let reads = 0;
  class FakeNode {
    constructor(name) { this.name = name; this.kids = []; this.attrs = {}; this.text = ""; this.click = null; }
    appendChild(c) { this.kids.push(c); log.push("append:" + c.name); return c; }
    insertBefore(c, ref) { const i = ref === null ? this.kids.length : this.kids.indexOf(ref); this.kids.splice(i, 0, c); log.push("insert:" + c.name); return c; }
    removeChild(c) { this.kids.splice(this.kids.indexOf(c), 1); log.push("remove:" + c.name); return c; }
    setAttribute(k, v) { this.attrs[k] = String(v); log.push("attr:" + k + "=" + v); }
    removeAttribute(k) { delete this.attrs[k]; log.push("unattr:" + k); }
    addEventListener(type, f, opts) { log.push("listen:" + type + ":" + typeof f + ":" + JSON.stringify(opts)); }
    contains(o) { log.push("contains"); return o === this || this.kids.includes(o); }
    focus(o) { log.push("focus:" + typeof o); }
    getBoundingClientRect() { log.push("rect"); return { width: 3, height: 4 }; }
    get nodeType() { reads++; return 1; }
    get ownerDocument() { return doc; }
    get firstChild() { return this.kids[0] ?? null; }
    get textContent() { return this.text; }
    set textContent(v) { this.text = String(v); log.push("text:" + this.text); }
    get onclick() { return this.click; }
    set onclick(f) { this.click = f; log.push("onclick:" + typeof f); }
  }
  class FakeText extends FakeNode { get nodeType() { reads++; return 3; } get nodeValue() { return this.text; } set nodeValue(v) { this.text = String(v); log.push("value:" + v); } }
  class Special extends FakeNode { appendChild(c) { log.push("special:" + c.name); return "special"; } }
  const doc = {
    createElement(tag, opts) { log.push("create:" + tag + (opts ? ":" + JSON.stringify(opts) : "")); return tag === "special" ? new Special(tag) : new FakeNode(tag); },
    createTextNode(t) { const n = new FakeText("#text"); n.text = String(t); return n; },
  };
  const own = new FakeNode("own");
  own.appendChild = function (c) { log.push("own:" + c.name + ":" + (this === own)); return 7; };
  const frozen = Object.freeze(new FakeNode("frozen"));
  const plain = { appendChild(x) { return "plain:" + x; }, setAttribute(a, b) { return [this === plain, a, b].join(","); }, nodeType: "plain", ownerDocument: null };
  const traps = [];
  const proxied = new Proxy(new FakeNode("proxied"), { get(t, k, r) { if (typeof k === "string") traps.push(k); return Reflect.get(t, k, r); }, set(t, k, v, r) { traps.push("set:" + String(k)); return Reflect.set(t, k, v, r); } });
  const throwing = { set textContent(v) { throw new RangeError("no text: " + v); }, get nodeType() { throw new RangeError("no type"); } };
  const fn = Object.assign(function pageFn() {}, { appendChild: (x) => "fn:" + x, nodeType: 9 });
  return {
    doc, own, frozen, plain, proxied, throwing, fn, Special, frozenPlain: Object.freeze({ textContent: 1 }), sym: Symbol("s"),
    log: () => { const s = log.join(" "); log.length = 0; return s; },
    reads: () => reads, traps: () => { const s = traps.join(","); traps.length = 0; return s; },
    patch: () => { const old = FakeNode.prototype.setAttribute; FakeNode.prototype.setAttribute = function (k, v) { log.push("patched:" + k); return old.call(this, k, v); }; },
    click: (node) => node.click(),
    attrs: (node) => JSON.stringify(node.attrs),
    names: (node) => node.kids.map((k) => k.name).join("+"),
  };
};
// A real DOM (jsdom, from react-probe/profile-deps beside the fork) for the
// experimentalDomMirror fixtures: one document per process, created on first
// use, with `window` global as a page's (the host finds the realm's Document
// there). Page-side probes act on nodes as page scripts would.
globalThis.auditRealDom = () => {
  if (!globalThis.__realDom) {
    const fork = new URL("../../", import.meta.url).pathname;
    const req = globalThis.process.getBuiltinModule("node:module").createRequire(fork + "../react-probe/profile-deps/package.json");
    const { JSDOM } = req("jsdom");
    const dom = new JSDOM("<!doctype html><html><body></body></html>");
    globalThis.window = dom.window;
    const doc = dom.window.document, log = [], Node = dom.window.Node;
    globalThis.__realDom = {
      doc, win: dom.window, log: () => { const s = log.join(" "); log.length = 0; return s; },
      // Page code that changes mirrored nodes behind compiled code's back.
      prepend: (parent, tag) => { const n = doc.createElement(tag); parent.insertBefore(n, parent.firstChild); return n; },
      detach: (node) => { node.remove(); },
      adopt: (node) => { const other = doc.implementation.createHTMLDocument("other"); other.body.appendChild(node); return other; },
      wrap: (node) => { const w = doc.createElement("section"); node.parentNode.replaceChild(w, node); w.appendChild(node); return w; },
      names: (node) => [...node.childNodes].map((c) => c.nodeType === 1 ? c.localName : c.nodeType === 3 ? "#" + c.data : "?").join("+"),
      html: (node) => node.outerHTML,
      // A caught DOMException's name as page code reads it.
      errName: (e) => e.name,
      own: (node) => Object.keys(node).join(",") || "-",
      setOwn: (node, k, v) => { node[k] = v; },
      getOwn: (node, k) => node[k],
      click: (node) => node.click(),
      // Page code between two entries into compiled code (a return, or a
      // throw, out of the first), changing what the first one built.
      between: (build, read) => { const n = build(); n.insertBefore(doc.createElement("pre"), n.firstChild); n.lastChild.remove(); return read(n); },
      afterThrow: (build, read) => { let n; try { build((x) => { n = x; }); } catch (e) { n.appendChild(doc.createElement("late")); return read(n); } return "no throw"; },
      // Compiled code calling page code that calls compiled code back, then
      // changes what the inner call built before returning to the outer one.
      returnThenMutate: (build) => { const n = build(); n.appendChild(doc.createElement("tail")); },
      throwThenMutate: (build) => { let n; try { build((x) => { n = x; }); } catch (e) { n.appendChild(doc.createElement("tail")); } },
      // A callback compiled code runs in the middle of its work.
      mutateLater: (parent) => () => { parent.textContent = ""; parent.appendChild(doc.createTextNode("page")); },
      overrideAppend: (node) => { node.appendChild = function (c) { log.push("own-append:" + c.nodeName); return Node.prototype.appendChild.call(this, c); }; },
      overrideCreate: () => { const orig = doc.createElement; doc.createElement = function (t) { log.push("own-create:" + t); return orig.call(this, t); }; return () => { delete doc.createElement; }; },
      defineCustom: () => { dom.window.customElements.define("x-probe", class extends dom.window.HTMLElement { connectedCallback() { log.push("connected:" + this.localName); } }); },
    };
  }
  return globalThis.__realDom;
};
// A dyn facade's target as the page can reach it: only symbol keys go
// there, through the target's prototype chain (Object.prototype additions,
// well-known symbols), and nothing else of the target shows.
globalThis.auditFacadeTarget = (o, arr) => {
  const s = Symbol.for("facade-target"), out = [];
  out.push(Object.prototype.toString.call(o), Object.prototype.toString.call(arr), Symbol.iterator in o, Symbol.iterator in arr, typeof o[Symbol.iterator], typeof arr[Symbol.iterator]);
  out.push(o.constructor === Object, arr.constructor === Array, Object.getPrototypeOf(o) === Object.prototype, Array.isArray(arr), "constructor" in o, Object.keys(o).join("+"));
  Object.prototype[s] = "inherited";
  try { out.push(o[s], s in o, arr[s], Object.getOwnPropertySymbols(o).length, Reflect.ownKeys(o).length, JSON.stringify(o)); }
  finally { delete Object.prototype[s]; }
  out.push(o[s], s in o, Object.isExtensible(o), String(Object.getOwnPropertyDescriptor(o, s)));
  o[Symbol.toStringTag] = "Tagged";
  out.push(Object.prototype.toString.call(o), Object.getOwnPropertySymbols(o).length, Reflect.ownKeys(o).length, delete o[Symbol.toStringTag], Object.prototype.toString.call(o));
  return out.join(" ");
};
// A compiled array with named own properties as the page sees it (its facade's traps): keys and their order,
// descriptors, set, delete and define.
globalThis.auditArrayFacade = (a) => {
  const out = [];
  out.push(Object.keys(a).join(","), Reflect.ownKeys(a).join(","), "index" in a, Object.prototype.hasOwnProperty.call(a, "input"), Array.isArray(a));
  out.push(JSON.stringify(Object.getOwnPropertyDescriptor(a, "index")), JSON.stringify(Object.getOwnPropertyDescriptor(a, "length")), String(Object.getOwnPropertyDescriptor(a, "nope")));
  a.extra = "e"; a.index = 42;
  out.push(a.extra, a.index, Object.keys(a).join(","), JSON.stringify(a));
  out.push(delete a.extra, "extra" in a, Object.keys(a).join(","));
  Object.defineProperty(a, "vis", { value: 2, writable: true, enumerable: true, configurable: true });
  out.push(a.vis, Object.keys(a).join(","), JSON.stringify(Object.entries(a).slice(-2)));
  const copy = { ...a };
  out.push(Object.keys(copy).join(","));
  return out.join(" ; ");
};
// The array iteration protocol as the page may change it (ts-any-array-pattern):
// each w5Patch mode replaces one piece until "restore"; w5Hits reports and
// resets how often the replacement ran.
{
  const AP = Array.prototype, AIP = Object.getPrototypeOf([][Symbol.iterator]());
  const values = AP[Symbol.iterator], next = AIP.next;
  let hits = 0;
  globalThis.w5Patch = (mode) => {
    if (mode === "values") AP[Symbol.iterator] = function* () { hits++; for (let i = 0; i < this.length; i++) yield "p" + this[i]; };
    else if (mode === "getter") Object.defineProperty(AP, Symbol.iterator, { configurable: true, get() { hits++; return values; } });
    else if (mode === "next") AIP.next = function () { hits++; return next.call(this); };
    else if (mode === "return") AIP.return = function () { hits++; return { done: true }; };
    else if (mode === "inherited") Object.prototype.return = function () { hits++; return { done: true }; };
    else {
      Object.defineProperty(AP, Symbol.iterator, { value: values, writable: true, enumerable: false, configurable: true });
      AIP.next = next;
      delete AIP.return;
      delete Object.prototype.return;
    }
  };
  globalThis.w5Hits = () => { const h = hits; hits = 0; return h; };
  globalThis.w5OwnIterator = (a) => { a[Symbol.iterator] = function* () { yield "own"; yield "iter"; }; };
}
// A canvas stand-in (Node has no OffscreenCanvas): a plain page object with
// a canvas's size fields.
globalThis.auditCanvas = (width, height) => ({ width, height, getContext: () => null });
// Calls a compiled callback from the page with a typed array and a promise.
globalThis.auditCallWithBytes = (cb) => cb(new Uint8Array([3, 5, 7]), Promise.resolve(11), { width: 2, height: 3 });

// What page code sees of an error handed to it: its classes, name, message, stack presence and tag.
globalThis.auditErrorShape = (e) => [e instanceof Error, e instanceof TypeError, e.name, e.message, typeof e.stack, Object.prototype.toString.call(e)].join(" ");

// Typed host modules (HOST_IMPORT_ABI section 7) a fixture may import: `host:test-host`, a plain-JS implementation the harness
// supplies to instantiateWasmGc({ modules }) (run-wasm.mjs answers it under any `<scheme>:test-host` a fixture declares). Sync and Promise-returning functions of every ABI result kind, and a rejection.
// npm-page-ref-*.ts: a page package (left as JavaScript, as an application leaves React) whose generic declarations the
// checker instantiates from an untyped call site. Each fixture's lib holds an identical copy for its Node oracle.
import * as pageRefModule from "./fixtures/npm-page-ref-inferred-null-lib/node_modules/pageref/index.js";
// js-page-ref-writes.ts: React's hooks as page JavaScript (the lib holds the copy its Node oracle runs).
import * as pageHooksModule from "./fixtures/js-page-ref-writes-lib/node_modules/pagehooks/index.js";
// npm-context-never-return.ts: React's context hooks as page JavaScript (typed by the package's own declarations).
import * as ctxCoreModule from "./fixtures/npm-context-never-return-lib/node_modules/ctxcore/index.js";
// page-dictionary-result-keys.ts: a page package whose functions return dictionaries (page objects typed Record<string, number>).
import * as pageDictModule from "./fixtures/page-dictionary-result-keys-lib/node_modules/pagedict/index.js";
// jsx-page-lowered.ts: an automatic JSX runtime kept as page JavaScript, as React is (experimentalJsxLowering).
import * as pageJsxModule from "./fixtures/jsx-page-lowered-lib/node_modules/pagejsx/jsx-runtime.js";
globalThis.__fixtureHostModules = {
  pageref: pageRefModule,
  "pagejsx/jsx-runtime": pageJsxModule,
  ctxcore: ctxCoreModule,
  pagehooks: pageHooksModule,
  pagedict: pageDictModule,
  // wildcard-module-imports.ts: two page modules behind one `*?pagemod` declaration.
  "./alpha.txt?pagemod": { default: "alpha" },
  "./beta.txt?pagemod": { default: "beta" },
  "host:test-host": {
    syncNumber: (a, b) => a * b,
    syncBool: (x) => !x,
    syncString: (s) => s.toUpperCase(),
    syncObject: (o) => o,
    syncBytes: (n) => Uint8Array.from({ length: n }, (_, i) => i + 1),
    syncBytesIn: (bytes) => bytes.reduce((a, b) => a + b, 0),
    asyncBytes: (n) => new Promise((resolve) => setTimeout(() => resolve(Uint8Array.from({ length: n }, (_, i) => 10 + i)), 1)),
    asyncBytesIn: (bytes) => { const copy = bytes.slice().reverse(); return Promise.resolve(copy); },
    syncVoid: (n) => { globalThis.__hostVoidCalls = (globalThis.__hostVoidCalls ?? 0) + n; },
    asyncNumber: (a) => new Promise((resolve) => setTimeout(() => resolve(a + 0.5), 1)),
    asyncBool: (x) => Promise.resolve(!x),
    asyncString: (s) => new Promise((resolve) => setTimeout(() => resolve(s + "!"), 1)),
    asyncObject: (o) => Promise.resolve(o),
    asyncVoid: () => new Promise((resolve) => setTimeout(resolve, 1)),
    asyncReject: (message) => Promise.reject(new Error(message)),
    asyncThrow: (message) => { throw new TypeError(message); },
  },
};
