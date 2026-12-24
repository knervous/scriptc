// @native-only: the engine model lets a write to a frozen typed record land
// Errors whose text differs only in the property or binding they name share the words around it, and a `throw new
// TypeError("...")` shares its class's thrower (SCRIPTC_WASMGC_NO_SHARED_THROWS=1 builds each at its site): the class, the
// name, the whole message and what catches it are Node's, for ordinary names, names with quotes and line breaks, and a
// program's own errors that happen to use the same words.
const page: any = globalThis;
const caught = (run: () => unknown): string => {
  try { return `no error: ${String(run())}`; } catch (e) {
    const x = e as Error;
    return `${x.name} | ${JSON.stringify(x.message)} | ${x instanceof TypeError} ${x instanceof RangeError} ${x instanceof ReferenceError} ${x instanceof Error} | ${String(x) === `${x.name}: ${x.message}`}`;
  }
};

/* A frozen record's write, one message per property. */
interface Row { id: number; name: string; "it's": number; "two\nlines": number; "": number }
const row: Row = Object.freeze({ id: 1, name: "a", "it's": 2, "two\nlines": 3, "": 4 });
console.log(caught(() => { row.id = 2; }));
console.log(caught(() => { row.name = "b"; }));
console.log(caught(() => { row["it's"] = 2; }));
console.log(caught(() => { row["two\nlines"] = 2; }));
console.log(caught(() => { row[""] = 2; }));
console.log(JSON.stringify(row));

/* A member of undefined and of null. */
const nothing: any = undefined, none: any = null;
console.log(caught(() => nothing.length));
console.log(caught(() => none.length));
console.log(caught(() => nothing["a 'b' c"]));
console.log(caught(() => { nothing.left = 1; }));
console.log(caught(() => { none.right = 1; }));

/* A binding read before its declaration runs. */
const early = (): number => late;
console.log(caught(early));
const late = page.auditIdentity(5) as number;
console.log(early());

/* The program's own errors, some in those very words. */
console.log(caught(() => { throw new TypeError("Cannot access 'x' before initialization"); }));
console.log(caught(() => { throw new RangeError("Cannot read properties of undefined (reading '')')"); }));
console.log(caught(() => { throw new Error("Cannot assign to read only property 'a' of object '#<Object>' of object '#<Object>'"); }));
console.log(caught(() => { throw new Error(""); }));
console.log(caught(() => { throw new SyntaxError("plain"); }));
class Mine extends TypeError { code = 7; }
try { throw new Mine("Cannot access 'y' before initialization"); } catch (e) { console.log(e instanceof Mine && e.code, (e as Error).message); }

/* Thrown through finally, a nested catch and an async function: the statement still leaves where it stands. */
function leave(n: number): string {
  try {
    if (n > 1) throw new TypeError("too many");
    return "kept";
  } catch (e) {
    if (n > 2) throw new RangeError("far too many");
    return (e as Error).message;
  } finally {
    console.log("finally", n);
  }
}
console.log(leave(1), leave(2), caught(() => leave(3)));
async function later(n: number): Promise<number> {
  await null;
  if (n < 0) throw new RangeError("negative");
  return n;
}
Promise.allSettled([later(1), later(-1)]).then((all) => console.log(all.map((r) => (r.status === "fulfilled" ? r.value : `${(r.reason as Error).name} ${(r.reason as Error).message}`)).join(", ")));
export {};
