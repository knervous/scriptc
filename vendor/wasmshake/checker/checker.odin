// The split checker as a WebAssembly module: `verify-parts` (../src/wasm/verify_parts.odin) without files. scriptw ships it
// (split-checker.wasm, built by build.mjs) and runs it in Node for `scriptw build --prove-split` and `scriptw prove-split`
// (packages/compiler/src/backend/wasmgc/split-proof.ts).
//
// One instance answers once: ask for a buffer for the original, the first module and each part, in that order, and one for
// each part's file name, fill them, and call `check`. The module imports nothing.
package checker

import "base:runtime"
import "core:fmt"
import "../src/wasm"

@(private)
modules, names: [dynamic][]u8
@(private)
answer: string
@(private)
arena: runtime.Arena

// Where to write the next module's bytes.
@(export)
module_buffer :: proc "contextless" (size: int) -> rawptr { context = checker_context(); append(&modules, make([]u8, size)); return raw_data(modules[len(modules) - 1]) }

// Where to write the next part's file name.
@(export)
name_buffer :: proc "contextless" (size: int) -> rawptr { context = checker_context(); append(&names, make([]u8, size)); return raw_data(names[len(names) - 1]) }

// 0: the parts are the original; `answer_text` has the counts, as JSON. 1: that is not shown, and it says why. 2: a module
// cannot be read, and it says which (0 the original, 1 the first, then the parts) and why.
@(export)
check :: proc "contextless" () -> int {
	context = checker_context()
	if len(modules) < 3 || len(names) != len(modules) - 2 { answer = "a split has a first module and parts, each with its file name"; return 1 }
	mods := make([]wasm.Module, len(modules))
	for data, i in modules {
		err: wasm.Error
		mods[i], err = wasm.parse_module(data)
		if err != .None { answer = fmt.aprintf("%d %s", i, wasm.describe_error(err)); return 2 }
	}
	parts, files := make([]^wasm.Module, len(names)), make([]string, len(names))
	for n, i in names { parts[i] = &mods[i + 2]; files[i] = string(n) }
	rep, reason := wasm.verify_parts(&mods[0], &mods[1], parts, files)
	if reason != "" { answer = reason; return 1 }
	answer = fmt.aprintf(`{{"functions":%d,"unreached":%d,"stubs":%d,"partStubs":%d,"globals":%d,"imports":%d,"twoReferences":%d}}`,
		rep.functions, rep.unreached, rep.stubs, rep.part_stubs, rep.globals, rep.imported, rep.two_references)
	return 0
}

@(export)
answer_text :: proc "contextless" () -> rawptr { return raw_data(answer) }
@(export)
answer_size :: proc "contextless" () -> int { return len(answer) }

// This target has no allocators of its own accord. The checker's memory goes with its instance, but for what checking one
// function takes (context.temp_allocator), which `verify_parts` frees after each.
@(private)
checker_context :: proc "contextless" () -> runtime.Context {
	context = runtime.default_context()
	context.allocator = runtime.default_wasm_allocator()
	arena.backing_allocator = context.allocator
	context.temp_allocator = runtime.arena_allocator(&arena)
	return context
}
