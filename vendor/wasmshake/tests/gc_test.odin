package wasmshake_tests

import "core:bytes"
import "core:strings"
import "core:testing"
import wasm "../src/wasm"

// WasmGC: the type section, every instruction behind 0xFB, type identity and pruning by whole groups.

@(private = "file")
section :: proc(out: ^[dynamic]u8, id: u8, count: u32, items: ..[]u8) {
	p := make([dynamic]u8, context.temp_allocator)
	wasm.write_uleb32(&p, count)
	for x in items { wasm.write_bytes(&p, x) }
	wasm.write_section(out, id, p[:])
}

@(private = "file")
code :: proc(body: []u8) -> []u8 {
	p := make([dynamic]u8, context.temp_allocator)
	wasm.write_uleb32(&p, u32(len(body)))
	wasm.write_bytes(&p, body)
	return p[:]
}

@(private = "file")
header :: proc() -> [dynamic]u8 {
	out := make([dynamic]u8, context.temp_allocator)
	append(&out, 0x00, 0x61, 0x73, 0x6D, 0x01, 0x00, 0x00, 0x00)
	return out
}

@(private = "file")
Instruction :: struct {
	bytes:  []u8,
	types:  []u32, // the type indices in it, in order
	others: int,   // data, element, global, table and function indices in it
}

// Type indices are 1 to 9 here, everything else that is an index 20 to 29, and what is not an index 40 up.
@(private = "file", rodata)
INSTRUCTIONS := []Instruction{
	{{0xFB, 0, 1}, {1}, 0}, {{0xFB, 1, 1}, {1}, 0},                                             // struct.new, _default
	{{0xFB, 2, 1, 40}, {1}, 0}, {{0xFB, 3, 1, 40}, {1}, 0}, {{0xFB, 4, 1, 40}, {1}, 0},          // struct.get, _s, _u
	{{0xFB, 5, 1, 40}, {1}, 0},                                                                  // struct.set
	{{0xFB, 6, 2}, {2}, 0}, {{0xFB, 7, 2}, {2}, 0}, {{0xFB, 8, 2, 40}, {2}, 0},                  // array.new, _default, _fixed
	{{0xFB, 9, 2, 20}, {2}, 1}, {{0xFB, 10, 2, 21}, {2}, 1},                                     // array.new_data, new_elem
	{{0xFB, 11, 2}, {2}, 0}, {{0xFB, 12, 2}, {2}, 0}, {{0xFB, 13, 2}, {2}, 0},                   // array.get, _s, _u
	{{0xFB, 14, 2}, {2}, 0}, {{0xFB, 15}, {}, 0}, {{0xFB, 16, 2}, {2}, 0},                       // array.set, len, fill
	{{0xFB, 17, 2, 3}, {2, 3}, 0}, {{0xFB, 18, 2, 20}, {2}, 1}, {{0xFB, 19, 2, 21}, {2}, 1},     // array.copy, init_data, init_elem
	{{0xFB, 20, 4}, {4}, 0}, {{0xFB, 21, 0x6D}, {}, 0}, {{0xFB, 22, 0x65, 0x6E}, {}, 0},         // ref.test, ref.test null, ref.cast (shared any)
	{{0xFB, 23, 0x62, 5}, {5}, 0},                                                               // ref.cast null (exact 5)
	{{0xFB, 24, 1, 0, 0x6E, 6}, {6}, 0}, {{0xFB, 25, 3, 0, 6, 7}, {6, 7}, 0},                    // br_on_cast, _fail
	{{0xFB, 26}, {}, 0}, {{0xFB, 27}, {}, 0},                                                    // any.convert_extern, extern.convert_any
	{{0xFB, 28}, {}, 0}, {{0xFB, 29}, {}, 0}, {{0xFB, 30}, {}, 0}, {{0xFB, 31}, {}, 0},          // ref.i31, i31.get_s, _u, ref.i31_shared
	{{0xFB, 32, 1}, {1}, 0}, {{0xFB, 33, 1}, {1}, 0}, {{0xFB, 34, 1}, {1}, 0},                   // struct.new_desc, _default_desc, ref.get_desc
	{{0xFB, 35, 1}, {1}, 0}, {{0xFB, 36, 0x62, 1}, {1}, 0},                                      // ref.cast_desc_eq
	{{0xFB, 37, 0, 0, 1, 2}, {1, 2}, 0}, {{0xFB, 38, 0, 0, 1, 2}, {1, 2}, 0},                    // br_on_cast_desc_eq, _fail
	{{0xD0, 0x71}, {}, 0}, {{0xD0, 8}, {8}, 0}, {{0xD0, 0x65, 0x71}, {}, 0},                     // ref.null none, 8, (shared none)
	{{0xD3}, {}, 0}, {{0xD4}, {}, 0}, {{0xD5, 0}, {}, 0}, {{0xD6, 0}, {}, 0},                    // ref.eq, ref.as_non_null, br_on_null, br_on_non_null
	{{0x14, 9}, {9}, 0}, {{0x15, 9}, {9}, 0},                                                    // call_ref, return_call_ref
	{{0x1C, 1, 0x63, 3}, {3}, 0}, {{0x1C, 2, 0x64, 0x6C, 0x7F}, {}, 0},                          // select
	{{0xFE, 0x4F, 0, 22}, {}, 1}, {{0xFE, 0x5B, 0x11, 0}, {}, 1},                                // global.atomic.get, table.atomic.rmw.cmpxchg
	{{0xFE, 0x5C, 1, 1, 40}, {1}, 0}, {{0xFE, 0x71, 0, 2}, {2}, 0},                              // struct.atomic.get, array.atomic.rmw.cmpxchg
}

@(test)
test_gc_instructions_scan_and_rewrite :: proc(t: ^testing.T) {
	up: [64]u32
	for &x, i in up { x = u32(i) + 200 } // two LEB128 bytes, so a length cannot pass by luck
	for ins, n in INSTRUCTIONS {
		expr := make([dynamic]u8, context.temp_allocator)
		append(&expr, ..ins.bytes)
		append(&expr, 0x0B)

		step := wasm.reader_init(expr[:])
		_, serr := wasm.step_instruction(&step)
		testing.expectf(t, serr == .None && step.pos == len(ins.bytes), "instruction %d: step read %d of %d bytes (%v)", n, step.pos, len(ins.bytes), serr)

		refs: wasm.Expr_Refs
		defer wasm.expr_refs_destroy(&refs)
		r := wasm.reader_init(expr[:])
		testing.expect_value(t, wasm.walk_expr(&r, &refs), wasm.Error.None)
		testing.expectf(t, len(refs.type_refs) == len(ins.types), "instruction %d: types %v", n, refs.type_refs[:])
		for x, i in ins.types { if i < len(refs.type_refs) { testing.expect_value(t, refs.type_refs[i], x) } }
		others := len(refs.data_refs) + len(refs.elem_refs) + len(refs.globals) + len(refs.table_escapes)
		testing.expectf(t, others == ins.others, "instruction %d: %d other indices", n, others)

		// Every index moves by 200 and nothing else does.
		remap := wasm.Index_Remap{type_map = up[:], data_map = up[:], elem_map = up[:], global_map = up[:], table_map = up[:]}
		moved, merr := wasm.rewrite_const_expr(expr[:], &remap)
		defer delete(moved)
		testing.expect_value(t, merr, wasm.Error.None)
		again: wasm.Expr_Refs
		defer wasm.expr_refs_destroy(&again)
		r2 := wasm.reader_init(moved)
		testing.expect_value(t, wasm.walk_expr(&r2, &again), wasm.Error.None)
		testing.expect_value(t, r2.pos, len(moved))
		for x, i in ins.types { if i < len(again.type_refs) { testing.expect_value(t, again.type_refs[i], x + 200) } }
		for list in ([4][]u32{again.data_refs[:], again.elem_refs[:], again.globals[:], again.table_escapes[:]}) {
			for x in list { testing.expect(t, x >= 200) }
		}
		testing.expect_value(t, len(moved) - len(expr), len(ins.types) + ins.others)
	}
}

@(test)
test_gc_unknown_opcodes_are_named :: proc(t: ^testing.T) {
	cases := []struct { bytes: []u8, err: wasm.Error, says: string }{
		{{0xFB, 39, 0x0B}, .Unsupported_Opcode, "0xfb 39"},
		{{0xFC, 40, 0x0B}, .Unsupported_Opcode, "0xfc 40"},
		{{0xFE, 0x72, 0, 0x0B}, .Unsupported_Opcode, "0xfe 114"},
		{{0xE0, 0, 0x0B}, .Unsupported_Opcode, "0xe0"},
		{{0xD0, 0x67, 0x0B}, .Invalid_Heap_Type, "0x67"},
		{{0xFB, 22, 0x65, 0x01, 0x0B}, .Invalid_Heap_Type, "0x01"},
		{{0x02, 0x78, 0x0B, 0x0B}, .Invalid_Type, "0x78"}, // i8 is a storage type only
	}
	for c in cases {
		r := wasm.reader_init(c.bytes)
		err := wasm.walk_expr(&r)
		testing.expect_value(t, err, c.err)
		said := wasm.describe_error(err, context.temp_allocator)
		testing.expectf(t, strings.contains(said, c.says), "%q does not name %q", said, c.says)
	}
}

// (rec (sub (struct (ref null 1))) (sub (struct (ref null 0)))) and its twin, a group that differs in
// order only, one type three ways, and a user of the second twin.
@(private = "file")
types_module :: proc() -> [dynamic]u8 {
	out := header()
	section(&out, 1, 7,
		{0x4E, 2, 0x50, 0, 0x5F, 1, 0x63, 1, 0, 0x50, 0, 0x5F, 1, 0x63, 0, 1}, // 0, 1
		{0x4E, 2, 0x50, 0, 0x5F, 1, 0x63, 3, 0, 0x50, 0, 0x5F, 1, 0x63, 2, 1}, // 2, 3: the same two
		{0x4E, 2, 0x50, 0, 0x5F, 1, 0x63, 4, 1, 0x50, 0, 0x5F, 1, 0x63, 5, 0}, // 4, 5: each names itself
		{0x5E, 0x78, 1},                       // 6: array i8
		{0x4F, 0, 0x5E, 0x78, 1},              // 7: the same, spelled out
		{0x4E, 1, 0x5E, 0x78, 1},              // 8: the same, in a group of its own
		{0x60, 1, 0x63, 3, 0},                 // 9: (func (param (ref null 3)))
	)
	section(&out, 3, 1, {9})
	section(&out, 7, 1, {1, 'f', 0, 0})
	section(&out, 10, 1, code({1, 1, 0x63, 8, 0x20, 1, 0x1A, 0x0B})) // a local of type 8
	return out
}

@(test)
test_gc_type_identity_is_structural :: proc(t: ^testing.T) {
	input := types_module()
	m, err := wasm.parse_module(input[:])
	testing.expect_value(t, err, wasm.Error.None)
	defer wasm.module_destroy(&m)
	testing.expect_value(t, len(m.types), 10)
	testing.expect_value(t, len(m.rec_groups), 7)
	canon, n := wasm.compute_canonical_types(&m)
	defer delete(canon)
	testing.expect(t, canon[0] == canon[2] && canon[1] == canon[3], "equal groups are the same types")
	testing.expect(t, canon[0] != canon[1], "the place in the group counts")
	testing.expect(t, canon[4] != canon[0] && canon[5] != canon[1] && canon[4] != canon[1], "another shape is another type")
	testing.expect(t, canon[6] == canon[7] && canon[7] == canon[8], "three spellings of one type")
	testing.expect_value(t, n, 6)
}

@(test)
test_gc_prune_keeps_whole_groups :: proc(t: ^testing.T) {
	input := types_module()
	m, err := wasm.parse_module(input[:])
	testing.expect_value(t, err, wasm.Error.None)
	defer wasm.module_destroy(&m)
	out, _, serr := wasm.shake_module(&m, wasm.Shake_Options{})
	testing.expect_value(t, serr, wasm.Error.None)
	defer delete(out)
	s, perr := wasm.parse_module(out)
	testing.expect_value(t, perr, wasm.Error.None)
	defer wasm.module_destroy(&s)
	// The function names type 3 alone; its group comes whole, once, as the first of the twins. The local
	// brings the array. The group nobody names is gone.
	testing.expect_value(t, len(s.types), 4)
	testing.expect_value(t, len(s.rec_groups), 3)
	testing.expect_value(t, s.rec_groups[0].count, 2)
	testing.expect(t, bytes.equal(s.types[2].raw, []u8{0x5E, 0x78, 1}))
	testing.expect(t, bytes.equal(s.types[3].raw, []u8{0x60, 1, 0x63, 1, 0}))
	testing.expect_value(t, s.func_types[0], 3)
	testing.expect(t, bytes.equal(s.codes[0][:4], []u8{1, 1, 0x63, 2})) // the local's type moved too
}

@(test)
test_gc_roundtrip_and_shift :: proc(t: ^testing.T) {
	input := types_module()
	m, err := wasm.parse_module(input[:])
	testing.expect_value(t, err, wasm.Error.None)
	defer wasm.module_destroy(&m)
	same, serr := wasm.roundtrip_module(&m, false)
	testing.expect_value(t, serr, wasm.Error.None)
	defer delete(same)
	testing.expect_value(t, string(same), string(input[:]))
	moved, merr := wasm.roundtrip_module(&m, true)
	testing.expect_value(t, merr, wasm.Error.None)
	defer delete(moved)
	s, perr := wasm.parse_module(moved)
	testing.expect_value(t, perr, wasm.Error.None)
	defer wasm.module_destroy(&s)
	testing.expect_value(t, s.exports[0].index, 1)
	testing.expect_value(t, s.func_types[1], 12)
	testing.expect(t, bytes.equal(s.types[12].raw, []u8{0x60, 1, 0x63, 6, 0}))
}

@(test)
test_same_content_forgives_padding_only :: proc(t: ^testing.T) {
	a := []u8{0, 0x61, 0x73, 0x6D, 1, 0, 0, 0, 1, 8, 1, 0x50, 1, 0xC1, 0x00, 0x5F, 0, 0}
	b := []u8{0, 0x61, 0x73, 0x6D, 1, 0, 0, 0, 1, 7, 1, 0x50, 1, 0x41, 0x5F, 0, 0}
	same, padded, _ := wasm.same_content(a, b)
	testing.expect(t, same && padded == 1)
	b[13] = 0x42
	same, _, _ = wasm.same_content(a, b)
	testing.expect(t, !same)
	c := []u8{0, 0x61, 0x73, 0x6D, 1, 0, 0, 0, 1, 7, 1, 0x50, 1, 0x41, 0x5F, 0, 1}
	same, _, _ = wasm.same_content(a, c)
	testing.expect(t, !same)
}

// Types: 0 (sub (func)), 1 (sub 0 (func)), 2 (func), 3 (array (mut funcref)). The exported function calls
// table 0 as type 0 and makes an array of segment 1.
@(private = "file")
elements_module :: proc() -> [dynamic]u8 {
	out := header()
	section(&out, 1, 4, {0x50, 0, 0x60, 0, 0}, {0x50, 1, 0, 0x60, 0, 0}, {0x60, 0, 0}, {0x5E, 0x70, 1})
	section(&out, 3, 5, {2, 0, 1, 2, 2})
	section(&out, 4, 1, {0x70, 0, 3})
	section(&out, 7, 1, {1, 'f', 0, 0})
	section(&out, 9, 3,
		{0, 0x41, 0, 0x0B, 3, 1, 2, 3}, // table 0: functions of types 0, 1 and 2
		{5, 0x70, 1, 0xD2, 4, 0x0B},    // passive, for the array
		{5, 0x70, 1, 0xD2, 3, 0x0B})    // passive, used by nothing
	section(&out, 10, 5,
		code({0, 0x41, 0, 0x11, 0, 0, 0x41, 0, 0x41, 1, 0xFB, 10, 3, 1, 0x1A, 0x0B}),
		code({0, 0x01, 0x0B}), code({0, 0x01, 0x01, 0x0B}), code({0, 0x01, 0x01, 0x01, 0x0B}), code({0, 0x01, 0x01, 0x01, 0x01, 0x0B}))
	return out
}

@(test)
test_gc_shake_elements_and_sub_types :: proc(t: ^testing.T) {
	input := elements_module()
	m, err := wasm.parse_module(input[:])
	testing.expect_value(t, err, wasm.Error.None)
	defer wasm.module_destroy(&m)
	rc, rerr := wasm.analyze_reachability(&m, wasm.Shake_Options{prune_indirect_by_sig = true})
	testing.expect_value(t, rerr, wasm.Error.None)
	defer wasm.reachability_destroy(&rc)
	testing.expect(t, rc.live_func[1], "its own type is called")
	testing.expect(t, rc.live_func[2], "call_indirect accepts a declared sub type")
	testing.expect(t, !rc.live_func[3], "a type no call names")
	testing.expect(t, rc.live_func[4], "an item of array.new_elem can be called through the array")

	out, _, serr := wasm.shake_module(&m, wasm.Shake_Options{prune_indirect_by_sig = true})
	testing.expect_value(t, serr, wasm.Error.None)
	defer delete(out)
	s, perr := wasm.parse_module(out)
	testing.expect_value(t, perr, wasm.Error.None)
	defer wasm.module_destroy(&s)
	// The unused passive segment is empty but still there, so the numbers of the others stand.
	last := s.elems[len(s.elems) - 1]
	testing.expect(t, last.flags == 5 && len(last.exprs) == 0)
	testing.expect_value(t, len(s.types), 4)
}

@(test)
test_gc_passes_for_plain_types_refuse :: proc(t: ^testing.T) {
	input := elements_module()
	m, err := wasm.parse_module(input[:])
	testing.expect_value(t, err, wasm.Error.None)
	defer wasm.module_destroy(&m)
	testing.expect(t, wasm.module_uses_gc(&m))
	_, _, oerr := wasm.opt_module(&m, .None, false)
	testing.expect_value(t, oerr, wasm.Error.Unsupported_GC_Module)
	_, serr := wasm.split_module(&m, wasm.Shake_Options{})
	testing.expect_value(t, serr, wasm.Error.Unsupported_GC_Module)
}

@(test)
test_branch_sites :: proc(t: ^testing.T) {
	expr := []u8{
		0x02, 0x40,             // block
		0x20, 0, 0x0D, 0,       //   br_if 0
		0x01, 0x01,             //   [6, 15): reached when it is not taken
		0x20, 1, 0xD5, 0,       //   br_on_null 0
		0x1A, 0x01, 0x01,       //   [12, 15)
		0x0B,                   // end
		0x01, 0x0B,             // [16, 17)
	}
	few, e1 := wasm.find_block_sites(expr, 1)
	defer delete(few)
	testing.expect_value(t, e1, wasm.Error.None)
	testing.expect_value(t, len(few), 1)
	all, e2 := wasm.find_block_sites(expr, 1, true)
	defer delete(all)
	testing.expect_value(t, e2, wasm.Error.None)
	testing.expect_value(t, len(all), 3)
	want := [3][2]int{{6, 15}, {12, 15}, {16, 17}}
	for s, i in all { testing.expect_value(t, [2]int{s.arm_start, s.arm_end}, want[i]) }
}
