// @native-any-only: the Blob part crossing; the plain native lane fences a compiled ArrayBuffer in a page-typed any (plain-any-arraybuffer-store)
// @options: {"npmStatic": ["pagebufs"]}
// @known-defect(native-any): a page ArrayBuffer is copied into compiled memory when it enters untyped code, so the aliased view writes the copy: the Blob, made from the copy, carries the write, but the page's own view of its buffer does not
// @known-defect-expect: stdout: blob 97,90,99,100 held 97,98,99,100
// A page ArrayBuffer written through an aliased view in untyped code, then handed to a Blob: the Blob and the page's own view carry the write.
import { blob } from "./page-buffer-stays-page-lib/entry.ts";
void blob();
