// What every generated class stands on: the engine's objects by number, the calls into the shim (shim.c), and the one
// function the engine calls back. The generator copies this file beside the module it writes.
//
// Every strong edge is in these objects: a parent holds its children, a mesh its geometry and material, an object its
// callbacks. The engine holds numbers only. `wrappers` finds an object by its number without keeping it alive, so a
// closure that captures the object it is set on is ordinary garbage once nothing else reaches the two.
import { WeakIds } from "scriptw/weak";

declare function bindNames(text: Uint8Array): void;
declare function bindRelease(id: number): number;
declare function bindIndex(id: number): number;
declare function bindPushNumber(value: number): void;
declare function bindPushBool(value: boolean): void;
declare function bindPushNull(): void;
declare function bindPushUndefined(): void;
declare function bindPushText(text: Uint8Array): void;
declare function bindPushNumbers(data: Uint8Array): void;
declare function bindPushBytes(data: Uint8Array, type: number, size: number): void;
declare function bindPushHandle(id: number): void;
declare function bindPushHandles(ids: Uint8Array): void;
declare function bindConstruct(name: number, count: number): number;
declare function bindInvoke(id: number, name: number, count: number): number;
declare function bindGet(id: number, name: number): number;
declare function bindSet(id: number, name: number): number;
declare function bindSetNumber(id: number, name: number, value: number): number;
declare function bindResultKind(): number;
declare function bindResultNumber(): number;
declare function bindResultHandle(): number;
declare function bindResultCount(): number;
declare function bindResultItem(at: number): number;
declare function bindResultText(): Uint8Array;
declare function bindResultNumbers(): Uint8Array;
declare function bindStatus(): number;
declare function bindError(): Uint8Array;
declare function bindColumn(column: number): Uint8Array;
declare function bindMemory(id: number, memory: number): Uint8Array;
declare function bindMemoryChanged(id: number, memory: number): void;
declare function bindSetCallback(id: number, name: number, callback: number): number;
declare function bindArgumentHandle(at: number): number;
declare function bindArgumentNumber(at: number): number;
declare function bindCallbackError(message: Uint8Array): void;

const encoder = new TextEncoder(), decoder = new TextDecoder();
// The engine's memory may be shared, which a decoder does not read.
const textOf = (bytes: Uint8Array): string => decoder.decode(bytes.slice());

/** What the last engine call failed with. Read before the next call, which may clear it. */
export function failure(): Error {
  const message = textOf(bindError());
  return new Error(message === "" ? "engine status " + bindStatus() : message);
}
function fail(): never { throw failure(); }
function check(status: number): void { if (status !== 0) fail(); }

/** The generated module's names, separated by "\0": every call names a member by its place here. */
export function names(text: string): void { bindNames(encoder.encode(text)); }

/** An engine object's number. Its wrapper holds it, and so does every value that reads the object's numbers in place
 * (`mesh.position`), so the engine's object goes when the last of them does. */
export class Handle {
  readonly id: number;
  constructor(id: number) {
    this.id = id;
    handles.set(id, this);
  }
}
const handles = new WeakIds<Handle>((id) => { bindRelease(id); });
const wrappers = new WeakIds<EngineObject>(() => {});

/** Releases the engine objects whose wrappers are gone. A generated method marked `flush` calls it first; so does every
 * new object. */
export function flush(): void { wrappers.flush(); handles.flush(); }
export function trackedWrappers(): number { return wrappers.size; }

/** The base of every generated class. */
export class EngineObject {
  readonly handle: Handle;
  constructor(handle: Handle) {
    this.handle = handle;
    wrappers.set(handle.id, this);
  }
  /** Types only: `object instanceof Mesh` gives Mesh with its bounds, where TypeScript's own rule gives `Mesh<any, any>`. */
  declare static readonly [Symbol.hasInstance]: <T>(this: abstract new (...args: never[]) => T, value: unknown) => value is T;
  /** A wrapper of this object's class around an engine object that has none: a copy's. */
  around(made: Handle): EngineObject { throw new Error("no class for the copy " + made.id); }
  /** Number `at` (x, y, z, w) of an item, for a value that reads an attribute; the bindings' `parts` say which class has them. */
  itemNumber(item: number, at: number): number { throw new Error("the object has no items (" + item + ", " + at + ")"); }
  /** A camera's matrix: 0 its inverse world, 1 its projection, 2 the inverse of that, 3 its world. */
  viewMatrix(which: number): Numbers { throw new Error("the object is no camera (matrix " + which + ")"); }
  runCallback(callback: number): void { throw new Error("no callback " + callback); }
}

// ---- calls: the arguments are pushed, then the call takes `count` of them ----

export function pushNumber(value: number | undefined): void { if (value === undefined) bindPushUndefined(); else bindPushNumber(value); }
export function pushBool(value: boolean | undefined): void { if (value === undefined) bindPushUndefined(); else bindPushBool(value); }
export function pushText(value: string | undefined): void { if (value === undefined) bindPushUndefined(); else bindPushText(encoder.encode(value)); }
export function pushObject(value: EngineObject | undefined): void { if (value === undefined) bindPushUndefined(); else bindPushHandle(value.handle.id); }
export function pushNumbers(value: readonly number[] | undefined): void {
  if (value === undefined) { bindPushUndefined(); return; }
  bindPushNumbers(new Uint8Array(Float64Array.from(value).buffer));
}
export function pushNull(): void { bindPushNull(); }
export function pushUndefined(): void { bindPushUndefined(); }
/** A typed array as its own bytes; `type` is the number of its constructor's name. */
export function pushBytes(value: Uint8Array, type: number, size: number): void { bindPushBytes(value, type, size); }

/** The new object's number, or 0. */
export function constructed(name: number, count: number): number { return bindConstruct(name, count); }
export function construct(name: number, count: number): Handle {
  const id = bindConstruct(name, count);
  if (id === 0) fail();
  return new Handle(id);
}
export function invoked(self: Handle, name: number, count: number): boolean { return bindInvoke(self.id, name, count) === 0; }
export function invoke(self: Handle, name: number, count: number): void { check(bindInvoke(self.id, name, count)); }
export function get(self: Handle, name: number): void { check(bindGet(self.id, name)); }
export function set(self: Handle, name: number): void { check(bindSet(self.id, name)); }
export function setNumber(self: Handle, name: number, value: number): void { check(bindSetNumber(self.id, name, value)); }
export function getNumber(self: Handle, name: number): number { check(bindGet(self.id, name)); return bindResultNumber(); }

/** The last call's result. NULL is kind 0 and UNDEFINED kind 8. */
export function resultIsNone(): boolean { const kind = bindResultKind(); return kind === 0 || kind === 8; }
export function resultNumber(): number { return bindResultNumber(); }
export function resultBool(): boolean { return bindResultNumber() !== 0; }
export function resultText(): string { return textOf(bindResultText()); }
export function resultObject(): number { return bindResultHandle(); }
function resultView(): Float64Array {
  const bytes = bindResultNumbers();
  return new Float64Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 8);
}
export function resultNumbers(): number[] {
  const view = resultView(), out: number[] = [];
  for (let i = 0; i < view.length; i++) out.push(view[i]!);
  return out;
}
export function resultObjects(): number[] {
  const out: number[] = [];
  for (let i = 0; i < bindResultCount(); i++) out.push(bindResultItem(i));
  return out;
}

/** The live wrapper of an engine object. */
export function wrapperOf(id: number): EngineObject | undefined { return wrappers.get(id); }
/** The handle of an object the engine answered. */
export function handleOf(id: number): Handle { return handles.get(id) ?? new Handle(id); }

// ---- callbacks ----

export function setCallback(self: Handle, name: number, callback: number): void { check(bindSetCallback(self.id, name, callback)); }
export function argumentObject(at: number): number { return bindArgumentHandle(at); }
export function argumentNumber(at: number): number { return bindArgumentNumber(at); }
export function argumentBool(at: number): boolean { return bindArgumentNumber(at) !== 0; }

/** The one function the engine calls. A throw does not cross the engine: it goes back as a status and a message. */
export function dispatchCallback(id: number, callback: number): number {
  const target = wrappers.get(id);
  if (target === undefined) return 3;
  try {
    target.runCallback(callback);
    return 0;
  } catch (error) {
    bindCallbackError(encoder.encode(error instanceof Error ? error.message : "a thrown value"));
    return 8;
  }
}

// ---- values: classes of a few numbers (a vector, a colour), written by hand in the support module ----

const noColumn = new Float64Array(0);
/** In place of a name: numbers in memory, and those whose engine is told of a change. */
const PLAIN = -1, TOLD = -2;
/** A column of doubles the engine owns, which never moves. */
export function column(number: number): Float64Array {
  const bytes = bindColumn(number);
  return new Float64Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 8);
}

/** Where a value keeps its numbers: an array of its own, the engine's memory, or members of an engine object. */
export class Numbers {
  readonly count: number;
  /** With `direct`, the array that begins with the numbers, the value's own or the engine's. A kernel computes in it, and
   * calls `changed` if it wrote. (Reading a field that only the constructor writes costs no reference counting.) */
  readonly values: Float64Array;
  readonly direct: boolean;
  private readonly at: number;
  private readonly owner: Handle | null;
  private readonly name: number;
  private readonly whole: boolean;
  private view: Uint8Array | null = null;
  constructor(count: number, values: Float64Array, at: number, owner: Handle | null, name: number, whole: boolean) {
    this.count = count;
    this.values = values;
    this.at = at;
    this.owner = owner;
    this.name = name;
    this.whole = whole;
    this.direct = name < 0 && at === 0;
  }
  // get and set are every `vector.x` of a program: small enough to inline, with the engine's members in functions of
  // their own. Those need a second caller (load and store): LLVM folds a function with one caller back into it. Natively
  // `i` is an integer while every caller passes a constant, so a loop goes through load, store or merge.
  get(i: number): number { return this.name < 0 ? this.values[this.at + i]! : this.member(i); }
  set(i: number, value: number): void { if (this.name < 0) this.values[this.at + i] = value; else this.setMember(i, value); }
  private member(i: number): number {
    if (!this.whole) return getNumber(this.owner!, this.name + i);
    get(this.owner!, this.name);
    return resultView()[i]!;
  }
  /** Comes after the last `set` of a change. An engine that keeps something else in step (a rotation and its quaternion)
   * is told here; members set by name need no telling. */
  changed(): void { if (this.name === TOLD) this.tell(); }
  protected tell(): void {}
  /** A value's own numbers; null for an engine object's. */
  own(): Float64Array | null { return this.owner === null ? this.values : null; }
  /** For a C function that reads the numbers during the call: their own bytes, or a copy of an engine object's members. */
  bytes(): Uint8Array {
    const known = this.view;
    if (known !== null) return known;
    if (this.name < 0) return (this.view = new Uint8Array(this.values.buffer, this.values.byteOffset + 8 * this.at, 8 * this.count));
    const copy = new Float64Array(this.count);
    this.load(copy);
    return new Uint8Array(copy.buffer);
  }
  load(to: Float64Array): void {
    const count = this.count;
    if (this.name >= 0) { for (let i = 0; i < count; i++) to[i] = this.member(i); return; }
    const values = this.values, at = this.at;
    for (let i = 0; i < count; i++) to[i] = values[at + i]!;
  }
  store(from: Float64Array): void {
    const count = this.count;
    if (this.name >= 0) { for (let i = 0; i < count; i++) this.setMember(i, from[i]!); return; }
    const values = this.values, at = this.at;
    for (let i = 0; i < count; i++) values[at + i] = from[i]!;
  }
  /** Stores the numbers of `now` that differ from `before`. */
  merge(now: Float64Array, before: Float64Array): void {
    let changed = false;
    for (let i = 0; i < this.count; i++) {
      if (Object.is(now[i]!, before[i]!)) continue;
      changed = true;
      if (this.name >= 0) this.setMember(i, now[i]!); else this.values[this.at + i] = now[i]!;
    }
    if (changed) this.changed();
  }
  /** The text member at `i`, after the numbers; null when the numbers are no members. */
  text(i: number): string | null {
    if (this.name < 0 || this.whole) return null;
    get(this.owner!, this.name + i);
    return resultText();
  }
  setText(i: number, value: string): boolean {
    if (this.name < 0 || this.whole) return false;
    pushText(value);
    set(this.owner!, this.name + i);
    return true;
  }
  private setMember(i: number, value: number): void {
    if (!this.whole) setNumber(this.owner!, this.name + i, value);
    else {
      get(this.owner!, this.name);
      const all = resultNumbers();
      all[i] = value;
      pushNumbers(all);
      set(this.owner!, this.name);
    }
  }
}
/** Numbers in an engine object's own memory, which stays where it is as long as the object lives. With `texts`, the value's
 * text member is an int32 after them, a place in `texts`. */
class MemoryNumbers extends Numbers {
  private readonly id: number;
  private readonly memory: number;
  private readonly texts: readonly string[];
  private readonly word: Int32Array | null;
  constructor(count: number, bytes: Uint8Array, owner: Handle | null, id: number, memory: number, told: boolean, texts: readonly string[]) {
    super(count, new Float64Array(bytes.buffer, bytes.byteOffset, count), 0, owner, told ? TOLD : PLAIN, false);
    this.id = id;
    this.memory = memory;
    this.texts = texts;
    this.word = texts.length > 0 ? new Int32Array(bytes.buffer, bytes.byteOffset + 8 * count, 1) : null;
  }
  protected override tell(): void { bindMemoryChanged(this.id, this.memory); }
  override text(_i: number): string | null { return this.word === null ? null : this.texts[this.word[0]!] ?? null; }
  override setText(_i: number, value: string): boolean {
    const at = this.texts.indexOf(value);
    if (this.word === null || at < 0) return false;
    this.word[0] = at;
    return true;
  }
}
/** `owner`'s value numbered `memory`, or null when the engine has no memory for it. */
export function memoryNumbers(owner: Handle, memory: number, count: number, told: boolean, texts: readonly string[]): Numbers | null {
  const bytes = bindMemory(owner.id, memory);
  return bytes.byteLength === 0 ? null : new MemoryNumbers(count, bytes, owner, owner.id, memory, told, texts);
}
export function ownNumbers(count: number): Numbers { return new Numbers(count, new Float64Array(count), 0, null, PLAIN, false); }
/** The `count` numbers of `owner` in a column. */
export function columnNumbers(owner: Handle, values: Float64Array, count: number): Numbers { return new Numbers(count, values, bindIndex(owner.id) * count, owner, PLAIN, false); }
/** Members of `owner` whose names follow each other from `name`. */
export function memberNumbers(owner: Handle, name: number, count: number): Numbers { return new Numbers(count, noColumn, 0, owner, name, false); }
/** One member of `owner` that is an array of `count` numbers. Every access moves the whole array. */
export function arrayNumbers(owner: Handle, name: number, count: number): Numbers { return new Numbers(count, noColumn, 0, owner, name, true); }

/** What a call can send as a value: the base of the two below. */
export class Passed {
  load(_to: Float64Array): void {}
  /** Stores the numbers of `now` that differ from `before`. */
  merge(_now: Float64Array, _before: Float64Array): void {}
  /** The text a value has besides its numbers: an Euler's order. */
  text(): string { return ""; }
}
/** The base of a value class whose numbers are always a `Numbers`: a matrix. */
export class Value extends Passed {
  readonly numbers: Numbers;
  constructor(numbers: Numbers) { super(); this.numbers = numbers; }
  override load(to: Float64Array): void { this.numbers.load(to); }
  override merge(now: Float64Array, before: Float64Array): void { this.numbers.merge(now, before); }
}
/** The base of a value class of two to four numbers: its own in fields, so that a new one is one small object, or an
 * engine object's in `place`. */
export class SmallValue extends Passed {
  protected readonly place: Numbers | null;
  protected n0 = 0;
  protected n1 = 0;
  protected n2 = 0;
  protected n3 = 0;
  constructor(place: Numbers | null) { super(); this.place = place; }
  /** Comes after the last change of one operation (`Numbers.changed`). */
  protected changed(): void { const place = this.place; if (place !== null) place.changed(); }
  override load(to: Float64Array): void {
    if (this.place !== null) { this.place.load(to); return; }
    to[0] = this.n0;
    to[1] = this.n1;
    if (to.length > 2) to[2] = this.n2;
    if (to.length > 3) to[3] = this.n3;
  }
  override merge(now: Float64Array, before: Float64Array): void {
    if (this.place !== null) { this.place.merge(now, before); return; }
    if (!Object.is(now[0], before[0])) this.n0 = now[0]!;
    if (!Object.is(now[1], before[1])) this.n1 = now[1]!;
    if (now.length > 2 && !Object.is(now[2], before[2])) this.n2 = now[2]!;
    if (now.length > 3 && !Object.is(now[3], before[3])) this.n3 = now[3]!;
  }
}

/** An engine object that stands for a value in a call, and the numbers it was sent. */
export class Lent {
  readonly id: number;
  readonly sent: Float64Array;
  /** Its numbers in the engine's memory, when the engine answers that. */
  readonly place: Numbers | null;
  constructor(id: number, count: number, place: Numbers | null) {
    this.id = id;
    this.sent = new Float64Array(count);
    this.place = place;
  }
}
const IDLE = 16;

/** A value class as the engine has it. The engine takes a value as an object of its own, so a call borrows one, sends it
 * the value's numbers, and afterwards stores those the call changed. A few are kept for the next calls. */
export class EngineValues {
  private readonly idle: Lent[] = [];
  private readonly name: number;
  private readonly write: number;
  private readonly read: number;
  private readonly first: number;
  private readonly text: number;
  private readonly memory: number;
  private readonly texts: readonly string[];
  private readonly now: Float64Array;
  /** `write` takes an array of numbers and `read` answers one; with `read` -1 they are members named from `first` on.
   * `text` is the name of the value's text member, or -1. With `memory` at least 0 the numbers go through the object's
   * memory of that number instead. */
  constructor(name: number, write: number, read: number, first: number, count: number, text: number, memory: number, texts: readonly string[]) {
    this.name = name;
    this.write = write;
    this.read = read;
    this.first = first;
    this.text = text;
    this.memory = memory;
    this.texts = texts;
    this.now = new Float64Array(count);
  }
  private place(id: number): Numbers | null {
    const bytes = this.memory < 0 ? null : bindMemory(id, this.memory);
    return bytes === null || bytes.byteLength === 0 ? null : new MemoryNumbers(this.now.length, bytes, null, id, this.memory, false, this.texts);
  }
  lend(value: Passed): Lent {
    const count = this.now.length;
    // The numbers first: reading them may call the engine.
    value.load(this.now);
    const text = this.text >= 0 ? value.text() : "";
    let lent: Lent;
    if (this.idle.length > 0) lent = this.idle.pop()!;
    else {
      const id = bindConstruct(this.name, 0);
      if (id === 0) fail();
      lent = new Lent(id, count, this.place(id));
    }
    lent.sent.set(this.now);
    const place = lent.place;
    if (place !== null) {
      place.store(lent.sent);
      if (this.text >= 0) place.setText(count, text);
      return lent;
    }
    bindPushNumbers(new Uint8Array(lent.sent.buffer, lent.sent.byteOffset, lent.sent.byteLength));
    check(bindInvoke(lent.id, this.write, 1));
    if (this.text >= 0) {
      bindPushText(encoder.encode(text));
      check(bindSet(lent.id, this.text));
    }
    return lent;
  }
  /** Ends a loan. Only numbers the call changed are stored: the value may be a place the call itself wrote to. */
  back(lent: Lent, value: Passed): void {
    this.load(lent.id, lent.place);
    value.merge(this.now, lent.sent);
    this.end(lent);
  }
  /** Ends a loan whose numbers nobody reads. */
  end(lent: Lent): void { if (this.idle.length < IDLE) this.idle.push(lent); else bindRelease(lent.id); }
  /** Ends a loan of an object the engine may have kept, which is then the engine's alone. */
  drop(lent: Lent): void { bindRelease(lent.id); }
  /** The numbers of an object the engine answered, which is then released. */
  take(id: number): Numbers {
    const numbers = ownNumbers(this.now.length);
    this.load(id, this.place(id));
    numbers.store(this.now);
    bindRelease(id);
    return numbers;
  }
  private load(id: number, place: Numbers | null): void {
    if (place !== null) { place.load(this.now); return; }
    if (this.read < 0) {
      for (let i = 0; i < this.now.length; i++) { check(bindGet(id, this.first + i)); this.now[i] = bindResultNumber(); }
      return;
    }
    check(bindInvoke(id, this.read, 0));
    const view = resultView();
    for (let i = 0; i < this.now.length; i++) this.now[i] = view[i]!;
  }
}
export function pushLent(lent: Lent | null): void { if (lent === null) bindPushUndefined(); else bindPushHandle(lent.id); }
export function pushAllLent(all: Lent[]): void {
  const ids = new Float64Array(all.length);
  for (let i = 0; i < all.length; i++) ids[i] = all[i]!.id;
  bindPushHandles(new Uint8Array(ids.buffer));
}
