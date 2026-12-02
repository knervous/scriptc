// @native-only: the engine model keeps page values in its island, whose symbol-keyed access is a separate lowering
// A symbol-keyed write on the page's window (`window[Symbol.for("radix-ui")] = true`, Radix UI's marker): it lands on
// the page object, where the same registered symbol reads it back. (Node has no window: its global object stands in.)
(globalThis as unknown as { window: unknown }).window ??= globalThis;
const { run } = await import("./js-page-symbol-key-write-helper.js");
run((line: string) => console.log(line));
