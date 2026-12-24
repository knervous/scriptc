// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
import { BOOL, BYTES_U8, DYN, F64, JSVAL, STRING, VOID } from "../ir.js";
import { defineLibFnSignatures } from "./shared.js";

/** The bytes builtin call slots. */
export const bytesSignatures = defineLibFnSignatures({
  "bytes.equalsChk": { argTypes: [BYTES_U8, DYN], result: BOOL },
  "bytes.compareChk": { argTypes: [BYTES_U8, DYN, DYN, DYN, DYN, DYN], result: F64 },
  "bytes.constructor": { argTypes: [STRING], result: DYN },
  "bytes.instanceOf": { argTypes: [DYN, DYN, STRING], result: BOOL },
  "bytes.construct": { argTypes: [DYN, DYN, STRING], result: DYN },
  "bytes.bufferSource": { argTypes: [DYN], result: BYTES_U8 },
  /** Whether an error-first callback's Buffer result is absent: the zlib
   * and crypto callback adapters pass NULL after an error. Borrowed arg;
   * never throws. */
  "bytes.isAbsent": { argTypes: [BYTES_U8], result: BOOL },
  /** Whether two typed arrays share no byte: their element ranges in
   * memory do not overlap. Borrowed args of any element kind; never throws. */
  "bytes.disjoint": { argTypes: [null, null], result: BOOL },
  /** The compiled copy of a page's typed array and that array (WasmGC with a JavaScript host;
   * ir/page-array-writes-wasmgc.ts): whether it is one; read all of the page's array into the copy again; write into it the copy's element at
   * an index, `count` elements from an index on, those in [from, to), those `fill` from start to end or `copyWithin` of
   * target, start and end wrote; note an element or [from, to) for the next pageFlush, which writes what is noted. Any
   * other typed array: nothing. pageLend answers a mark for the pageReturn after the calls that get such arrays, which
   * reads the copies of those handed over since. Borrowed args; never throw. */
  "bytes.isPageCopy": { argTypes: [null], result: BOOL },
  /** Of a record's typed-array field (its recordGet, not evaluated as one): whether the record is a page object, 1 or 0
   * answering for a missing one; and then the page's array. */
  "bytes.isPageField": { argTypes: [null, F64], result: BOOL },
  "bytes.pageField": { argTypes: [null], result: JSVAL },
  "bytes.pageLoad": { argTypes: [null], result: VOID },
  "bytes.pageSyncAt": { argTypes: [null, F64], result: VOID },
  "bytes.pageSyncRange": { argTypes: [null, F64, F64], result: VOID },
  "bytes.pageSyncSpan": { argTypes: [null, F64, F64], result: VOID },
  "bytes.pageSyncFill": { argTypes: [null, F64, F64], result: VOID },
  "bytes.pageSyncMove": { argTypes: [null, F64, F64, F64], result: VOID },
  "bytes.pageNoteAt": { argTypes: [null, F64], result: VOID },
  "bytes.pageNoteSpan": { argTypes: [null, F64, F64], result: VOID },
  "bytes.pageFlush": { argTypes: [], result: VOID },
  "bytes.pageLend": { argTypes: [], result: F64 },
  "bytes.pageReturn": { argTypes: [F64], result: VOID },
  /** The absent Buffer result itself (NULL), where an error-path callback
   * body passes its undefined result on into a Buffer slot. Owned (+1);
   * never throws. */
  "bytes.absent": { argTypes: [], result: BYTES_U8 },
  /** The Buffer brand of a Uint8Array source onto a fresh Uint8Array
   * result (map and filter of a Buffer return a Buffer). */
  "bytes.copyBrand": { argTypes: [BYTES_U8, BYTES_U8], result: VOID },
  /** The typed-array callback methods' entry guard (t262-dc2), for a
   * mutableBuffers program: Node's ValidateTypedArray throws for a
   * detached or out-of-bounds receiver before the visit starts. The
   * second argument names the method in Node's message (%TypedArray%.prototype.<name>).
   * Borrowed args; VOID, may throw. */
  "bytes.requireLive": { argTypes: [null, STRING], result: VOID },
  /** The element at an index as a JavaScript value (t262-dc2): undefined
   * past the live length, where a visit's captured bound can run past a
   * shrink. Owned (+1) checked-dynamic result; never throws. */
  "bytes.itemDyn": { argTypes: [null, F64], result: DYN },
});
