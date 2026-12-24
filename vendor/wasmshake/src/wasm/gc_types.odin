package wasm

import "core:fmt"

// WasmGC: the type section (recursion groups, sub types, struct/array/func composite types, packed
// fields), value and heap types, and every instruction behind the 0xFB prefix, with the shared and
// exact forms of the shared-everything-threads and custom-descriptors proposals.
//
// Everything here is one kind of procedure, `walk_*`: it reads one construct at `r`, appends the type
// indices it names to `refs` (when given), and writes the construct to `out` (when given) with those
// indices sent through `tmap`. Scanning, rewriting and skipping are the same walk, so they cannot
// disagree about an encoding. An empty `tmap` keeps every index.
//
// Encodings: WebAssembly/gc proposals/gc/MVP.md, WebAssembly/shared-everything-threads and
// WebAssembly/custom-descriptors Overview.md (read 2026-12-23).

TYPE_FORM_FUNC       :: u8(0x60)
TYPE_FORM_STRUCT     :: u8(0x5F)
TYPE_FORM_ARRAY      :: u8(0x5E)
TYPE_FORM_SUB        :: u8(0x50) // sub $t* ct
TYPE_FORM_SUB_FINAL  :: u8(0x4F) // sub final $t* ct
TYPE_FORM_REC        :: u8(0x4E) // rec st*
TYPE_FORM_DESCRIPTOR :: u8(0x4D) // descriptor $t ct
TYPE_FORM_DESCRIBES  :: u8(0x4C) // describes $t ct
TYPE_FORM_SHARED     :: u8(0x65) // shared ct, and as a heap type prefix: shared ht
HEAP_FORM_EXACT      :: u8(0x62) // exact $t
REF_FORM_NON_NULL    :: u8(0x64) // (ref ht)
REF_FORM_NULL        :: u8(0x63) // (ref null ht)

Type_Kind :: enum u8 {
	Func = 0, // the zero value, so types built from bytes alone (`Func_Type{raw = ...}`) are functions
	Struct,
	Array,
}

// Consecutive types that were defined together. A type's identity is its whole group's shape plus its
// position in it, so passes keep, drop and compare groups, never single members. `explicit` is the
// 0x4E form; a type outside any group is a group of one.
Rec_Group :: struct {
	start:    u32,
	count:    u32,
	explicit: bool,
}

// What the last decoding error was about, for a message that names the opcode.
Decode_Fault :: struct {
	op:      u8,
	sub:     u32,
	has_sub: bool,
	what:    string,
}

@(private = "package")
decode_fault: Decode_Fault

@(private = "package")
unsupported_opcode :: proc(op: u8) -> Error {
	decode_fault = Decode_Fault{op = op, what = "opcode"}
	return .Unsupported_Opcode
}

@(private = "package")
unsupported_sub_opcode :: proc(op: u8, sub: u32) -> Error {
	decode_fault = Decode_Fault{op = op, sub = sub, has_sub = true, what = "opcode"}
	return .Unsupported_Opcode
}

@(private = "package")
bad_type_byte :: proc(b: u8, what: string, err: Error) -> Error {
	decode_fault = Decode_Fault{op = b, what = what}
	return err
}

// "Unsupported_Opcode (opcode 0xfb 99)": an error with the byte it is about, when there is one.
describe_error :: proc(err: Error, allocator := context.allocator) -> string {
	#partial switch err {
	case .Unsupported_Opcode, .Invalid_Type, .Invalid_Heap_Type, .Unsupported_Type_Form:
		if decode_fault.what == "" { break }
		if decode_fault.has_sub {
			return fmt.aprintf("%v (%s 0x%02x %d)", err, decode_fault.what, decode_fault.op, decode_fault.sub, allocator = allocator)
		}
		return fmt.aprintf("%v (%s 0x%02x)", err, decode_fault.what, decode_fault.op, allocator = allocator)
	}
	return fmt.aprintf("%v", err, allocator = allocator)
}

@(private = "file")
mapped :: #force_inline proc(tmap: []u32, idx: u32) -> u32 {
	if int(idx) >= len(tmap) { return idx }
	return tmap[idx]
}

// Abstract heap types, as the single byte both `heaptype` and the reference-type shorthands use.
// 0x68 is `cont` in stack-switching and `waitqueue` in shared-everything-threads.
@(private = "file")
is_abstract_heap_type :: proc(b: u8) -> bool {
	switch b {
	case 0x68 ..= 0x75: return true // cont/waitqueue exn array struct i31 eq any extern func none noextern nofunc noexn nocont
	}
	return false
}

@(private = "file")
is_numeric_type :: proc(b: u8) -> bool {
	switch b {
	case 0x7B ..= 0x7F: return true // v128 f64 f32 i64 i32
	}
	return false
}

@(private = "file")
walk_type_index :: proc(r: ^Reader, refs: ^[dynamic]u32, tmap: []u32, out: ^[dynamic]u8) -> Error {
	idx := read_uleb32(r) or_return
	if refs != nil { append(refs, idx) }
	if out != nil { write_uleb32(out, mapped(tmap, idx)) }
	return .None
}

// heaptype: a type index (s33 >= 0), an abstract type's byte, `shared` abstract, or `exact` index.
walk_heaptype :: proc(r: ^Reader, refs: ^[dynamic]u32 = nil, tmap: []u32 = nil, out: ^[dynamic]u8 = nil) -> Error {
	if r.pos >= len(r.data) { return .Unexpected_EOF }
	b := r.data[r.pos]
	switch {
	case b == TYPE_FORM_SHARED:
		r.pos += 1
		abs := read_byte(r) or_return
		if !is_abstract_heap_type(abs) { return bad_type_byte(abs, "shared heap type", .Invalid_Heap_Type) }
		if out != nil { write_byte(out, b); write_byte(out, abs) }
	case b == HEAP_FORM_EXACT:
		r.pos += 1
		if out != nil { write_byte(out, b) }
		return walk_type_index(r, refs, tmap, out)
	case is_abstract_heap_type(b):
		r.pos += 1
		if out != nil { write_byte(out, b) }
	case:
		idx := read_sleb33(r) or_return
		if idx < 0 { return bad_type_byte(b, "heap type", .Invalid_Heap_Type) }
		if refs != nil { append(refs, u32(idx)) }
		if out != nil { write_sleb33(out, i64(mapped(tmap, u32(idx)))) }
	}
	return .None
}

// valtype: a numeric type, a reference shorthand, or `(ref null? ht)`.
walk_valtype :: proc(r: ^Reader, refs: ^[dynamic]u32 = nil, tmap: []u32 = nil, out: ^[dynamic]u8 = nil) -> Error {
	b := read_byte(r) or_return
	if b == REF_FORM_NULL || b == REF_FORM_NON_NULL {
		if out != nil { write_byte(out, b) }
		return walk_heaptype(r, refs, tmap, out)
	}
	if !is_numeric_type(b) && !is_abstract_heap_type(b) { return bad_type_byte(b, "value type", .Invalid_Type) }
	if out != nil { write_byte(out, b) }
	return .None
}

// blocktype: empty (0x40), a value type, or a function type's index (s33 >= 0).
walk_blocktype :: proc(r: ^Reader, refs: ^[dynamic]u32 = nil, tmap: []u32 = nil, out: ^[dynamic]u8 = nil) -> Error {
	if r.pos >= len(r.data) { return .Unexpected_EOF }
	b := r.data[r.pos]
	if b == 0x40 {
		r.pos += 1
		if out != nil { write_byte(out, b) }
		return .None
	}
	if b & 0xC0 == 0x40 { return walk_valtype(r, refs, tmap, out) } // one byte, negative: a value type
	idx := read_sleb33(r) or_return
	if idx < 0 { return bad_type_byte(b, "block type", .Invalid_Type) }
	if refs != nil { append(refs, u32(idx)) }
	if out != nil { write_sleb33(out, i64(mapped(tmap, u32(idx)))) }
	return .None
}

// fieldtype: a storage type (a value type, i8 or i16) and its mutability.
@(private = "file")
walk_fieldtype :: proc(r: ^Reader, refs: ^[dynamic]u32, tmap: []u32, out: ^[dynamic]u8) -> Error {
	if r.pos >= len(r.data) { return .Unexpected_EOF }
	b := r.data[r.pos]
	if b == 0x78 || b == 0x77 { // i8, i16
		r.pos += 1
		if out != nil { write_byte(out, b) }
	} else {
		walk_valtype(r, refs, tmap, out) or_return
	}
	mutability := read_byte(r) or_return
	if mutability > 1 { return bad_type_byte(mutability, "field mutability", .Invalid_Type) }
	if out != nil { write_byte(out, mutability) }
	return .None
}

@(private = "file")
walk_vec_count :: proc(r: ^Reader, out: ^[dynamic]u8) -> (n: u32, err: Error) {
	n = read_uleb32(r) or_return
	if out != nil { write_uleb32(out, n) }
	return n, .None
}

// subtype: `sub final? $super* `, then `shared`, `describes $t`, `descriptor $t`, each optional, then
// the composite type. `info`, when given, receives the parts later passes ask for, as slices of r.data.
walk_subtype :: proc(r: ^Reader, refs: ^[dynamic]u32 = nil, tmap: []u32 = nil, out: ^[dynamic]u8 = nil, info: ^Func_Type = nil) -> Error {
	start := r.pos
	form := read_byte(r) or_return
	if form == TYPE_FORM_SUB || form == TYPE_FORM_SUB_FINAL {
		if out != nil { write_byte(out, form) }
		n := walk_vec_count(r, out) or_return
		for _ in 0 ..< n { walk_type_index(r, refs, tmap, out) or_return }
		form = read_byte(r) or_return
	}
	if form == TYPE_FORM_SHARED {
		if out != nil { write_byte(out, form) }
		form = read_byte(r) or_return
	}
	if form == TYPE_FORM_DESCRIBES {
		if out != nil { write_byte(out, form) }
		walk_type_index(r, refs, tmap, out) or_return
		form = read_byte(r) or_return
	}
	if form == TYPE_FORM_DESCRIPTOR {
		if out != nil { write_byte(out, form) }
		walk_type_index(r, refs, tmap, out) or_return
		form = read_byte(r) or_return
	}
	if info != nil { info.comp_off = r.pos - 1 - start }
	if out != nil { write_byte(out, form) }
	switch form {
	case TYPE_FORM_FUNC:
		for side in 0 ..< 2 {
			n := walk_vec_count(r, out) or_return
			from := r.pos
			for _ in 0 ..< n { walk_valtype(r, refs, tmap, out) or_return }
			if info != nil {
				if side == 0 { info.params = r.data[from:r.pos] } else { info.results = r.data[from:r.pos] }
			}
		}
		if info != nil { info.kind = .Func }
	case TYPE_FORM_STRUCT:
		n := walk_vec_count(r, out) or_return
		for _ in 0 ..< n { walk_fieldtype(r, refs, tmap, out) or_return }
		if info != nil { info.kind = .Struct }
	case TYPE_FORM_ARRAY:
		walk_fieldtype(r, refs, tmap, out) or_return
		if info != nil { info.kind = .Array }
	case:
		return bad_type_byte(form, "type form", .Unsupported_Type_Form)
	}
	if info != nil { info.raw = r.data[start:r.pos] }
	return .None
}

// The whole type section after its count: `cnt` recursion groups.
@(private = "package")
parse_type_section :: proc(m: ^Module, r: ^Reader, cnt: u32) -> Error {
	for _ in 0 ..< cnt {
		group := Rec_Group{start = u32(len(m.types)), count = 1}
		if r.pos < len(r.data) && r.data[r.pos] == TYPE_FORM_REC {
			r.pos += 1
			group.count = read_uleb32(r) or_return
			group.explicit = true
		}
		for _ in 0 ..< group.count {
			t: Func_Type
			walk_subtype(r, info = &t) or_return
			append(&m.types, t)
		}
		append(&m.rec_groups, group)
	}
	return .None
}

// The type section's payload. Types past the last recorded group (a pass appended them, or built the
// whole list itself) are groups of one.
@(private = "package")
encode_type_section :: proc(m: ^Module, sec: ^[dynamic]u8) {
	grouped := rec_groups_end(m)
	write_uleb32(sec, u32(len(m.rec_groups) + len(m.types) - int(grouped)))
	for g in m.rec_groups {
		if g.explicit {
			write_byte(sec, TYPE_FORM_REC)
			write_uleb32(sec, g.count)
		}
		for t in m.types[g.start:][:g.count] { write_bytes(sec, t.raw) }
	}
	for t in m.types[grouped:] { write_bytes(sec, t.raw) }
}

@(private = "file")
rec_groups_end :: proc(m: ^Module) -> u32 {
	if len(m.rec_groups) == 0 { return 0 }
	last := m.rec_groups[len(m.rec_groups) - 1]
	return last.start + last.count
}

// Every group in order, the ungrouped tail included.
@(private = "package")
all_rec_groups :: proc(m: ^Module, allocator := context.allocator) -> []Rec_Group {
	grouped := rec_groups_end(m)
	out := make([]Rec_Group, len(m.rec_groups) + len(m.types) - int(grouped), allocator)
	copy(out, m.rec_groups[:])
	for i in int(grouped) ..< len(m.types) {
		out[len(m.rec_groups) + i - int(grouped)] = Rec_Group{start = u32(i), count = 1}
	}
	return out
}

// Whether the module's types need the GC proposal: a struct or an array, a sub type, or a group.
// Passes that reason about function signatures alone refuse such a module (require_plain_types).
module_uses_gc :: proc(m: ^Module) -> bool {
	for g in m.rec_groups { if g.explicit { return true } }
	for t in m.types { if t.kind != .Func || t.comp_off != 0 { return true } }
	return false
}

// For passes that were written for function types only and would write a wrong module.
require_plain_types :: proc(m: ^Module) -> Error {
	return .Unsupported_GC_Module if module_uses_gc(m) else .None
}

// The function type's own bytes (from 0x60), without a sub type's prefix; empty for a struct or array.
func_comp :: proc(ft: Func_Type) -> []u8 {
	if ft.kind != .Func || ft.comp_off >= len(ft.raw) { return nil }
	return ft.raw[ft.comp_off:]
}

// Structural identity. Two types are the same type when their groups have the same shape and they stand
// at the same place in them: inside a group its own members count by position, and everything else by the
// identity of what it names. `(sub final (func))`, `(func)` and a group of one around it are one type.
// The ids are dense, in order of first appearance; members of a group have consecutive ones.
compute_canonical_types :: proc(m: ^Module, allocator := context.allocator) -> ([]u32, int) {
	id: Type_Identity
	defer type_identity_destroy(&id)
	canon := identify_types(&id, m, allocator)
	return canon, int(id.next)
}

// The types seen so far, for giving the types of several modules ids that compare between them.
Type_Identity :: struct {
	seen: map[string]u32,
	keys: [dynamic][]u8,
	next: u32,
}

type_identity_destroy :: proc(id: ^Type_Identity) {
	for k in id.keys { delete(k) }
	delete(id.keys)
	delete(id.seen)
}

identify_types :: proc(id: ^Type_Identity, m: ^Module, allocator := context.allocator) -> []u32 {
	canon := make([]u32, len(m.types), allocator)
	// What a type index becomes in a key: twice the identity of an earlier type, or twice the position
	// in this group plus one. A reference past the group is invalid and keeps its number, marked apart.
	name := make([]u32, len(m.types))
	defer delete(name)
	for &x, i in name { x = max(u32) - u32(i) }

	groups := all_rec_groups(m)
	defer delete(groups)
	for g in groups {
		for i in 0 ..< g.count { name[g.start + i] = i * 2 + 1 }
		key := make([dynamic]u8)
		write_uleb32(&key, g.count)
		for t in m.types[g.start:][:g.count] {
			raw := t.raw
			if len(raw) >= 2 && raw[0] == TYPE_FORM_SUB_FINAL && raw[1] == 0 { raw = raw[2:] }
			r := reader_init(raw)
			if walk_subtype(&r, nil, name, &key) != .None { write_bytes(&key, raw) }
		}
		base, known := id.seen[string(key[:])]
		if known {
			delete(key)
		} else {
			base = id.next
			id.next += g.count
			append(&id.keys, key[:])
			id.seen[string(key[:])] = base
		}
		for i in 0 ..< g.count {
			canon[g.start + i] = base + i
			name[g.start + i] = (base + i) * 2
		}
	}
	return canon
}

Type_Plan :: struct {
	types:      [dynamic]Func_Type,
	rec_groups: [dynamic]Rec_Group,
	type_map:   []u32, // old type -> new type; the first one for a type that was dropped
	owned:      [dynamic][]u8, // the rewritten types' bytes
}

type_plan_destroy :: proc(p: ^Type_Plan) {
	delete(p.types)
	delete(p.rec_groups)
	delete(p.type_map)
	for b in p.owned { delete(b) }
	delete(p.owned)
}

// The type section with only the groups that `live` (per type) needs: each such group whole, with every
// group its members name. Equal groups become one, which changes no type's identity. Groups keep the
// order of their first appearance, so a group still follows everything it refers to.
prune_types :: proc(m: ^Module, canon: []u32, n_canon: int, live: []bool, allocator := context.allocator) -> (plan: Type_Plan, err: Error) {
	context.allocator = allocator
	groups := all_rec_groups(m)
	defer delete(groups)
	group_of := make([]u32, len(m.types))
	defer delete(group_of)
	first := make([]u32, n_canon) // canonical type -> the first group that has it
	defer delete(first)
	for &x in first { x = max(u32) }
	for g, gi in groups {
		for i in g.start ..< g.start + g.count {
			group_of[i] = u32(gi)
			if first[canon[i]] == max(u32) { first[canon[i]] = u32(gi) }
		}
	}
	keep := make([]bool, len(groups))
	defer delete(keep)
	work := make([dynamic]u32)
	defer delete(work)
	need :: proc(keep: []bool, work: ^[dynamic]u32, gi: u32) {
		if keep[gi] { return }
		keep[gi] = true
		append(work, gi)
	}
	for l, i in live { if l && i < len(canon) { need(keep, &work, first[canon[i]]) } }
	refs := make([dynamic]u32)
	defer delete(refs)
	for len(work) > 0 {
		g := groups[pop(&work)]
		clear(&refs)
		for t in m.types[g.start:][:g.count] {
			r := reader_init(t.raw)
			walk_subtype(&r, &refs) or_return
		}
		for x in refs {
			if int(x) >= len(canon) { return plan, .Invalid_Type }
			need(keep, &work, first[canon[x]])
		}
	}

	plan.type_map = make([]u32, len(m.types))
	new_of := make([]u32, n_canon) // canonical type -> new index
	defer delete(new_of)
	n: u32 = 0
	for g, gi in groups {
		if !keep[gi] { continue }
		append(&plan.rec_groups, Rec_Group{start = n, count = g.count, explicit = g.explicit})
		for i in g.start ..< g.start + g.count { new_of[canon[i]] = n; n += 1 }
	}
	for i in 0 ..< len(m.types) { if keep[first[canon[i]]] { plan.type_map[i] = new_of[canon[i]] } }
	for g, gi in groups {
		if !keep[gi] { continue }
		for t in m.types[g.start:][:g.count] {
			nt := rewrite_subtype(t, plan.type_map) or_return
			append(&plan.owned, nt.raw)
			append(&plan.types, nt)
		}
	}
	return plan, .None
}

rewrite_subtype :: proc(t: Func_Type, tmap: []u32, allocator := context.allocator) -> (nt: Func_Type, err: Error) {
	buf := make([dynamic]u8, 0, len(t.raw) + 4, allocator)
	r := reader_init(t.raw)
	if werr := walk_subtype(&r, nil, tmap, &buf); werr != .None { delete(buf); return nt, werr }
	again := reader_init(buf[:])
	if werr := walk_subtype(&again, info = &nt); werr != .None { delete(buf); return nt, werr }
	return nt, .None
}

// One value type (a global's, a local's, an element segment's) with its index sent through `tmap`.
rewrite_valtype :: proc(vt: []u8, tmap: []u32, allocator := context.allocator) -> ([]u8, Error) {
	buf := make([dynamic]u8, 0, len(vt) + 2, allocator)
	r := reader_init(vt)
	if err := walk_valtype(&r, nil, tmap, &buf); err != .None { delete(buf); return nil, err }
	return buf[:], .None
}

// The type indices of an import's descriptor or a table's, whose reference or value type comes first.
scan_leading_valtype :: proc(desc: []u8, refs: ^[dynamic]u32) -> Error {
	r := reader_init(desc)
	return walk_valtype(&r, refs)
}

// A table or global import's descriptor: its type, then limits or mutability, which name no index.
rewrite_import_desc :: proc(imp: Import, tmap: []u32, allocator := context.allocator) -> ([]u8, Error) {
	buf := make([dynamic]u8, 0, len(imp.raw_desc) + 2, allocator)
	r := reader_init(imp.raw_desc)
	if imp.kind == .Table || imp.kind == .Global {
		if err := walk_valtype(&r, nil, tmap, &buf); err != .None { delete(buf); return nil, err }
	}
	write_bytes(&buf, imp.raw_desc[r.pos:])
	return buf[:], .None
}

// A table definition whose type and initial value are rewritten. `raw` is what the encoder writes.
rewrite_table :: proc(t: Table_Def, remap: ^Index_Remap, allocator := context.allocator) -> (nt: Table_Def, err: Error) {
	buf := make([dynamic]u8, 0, len(t.raw) + 4, allocator)
	defer if err != .None { delete(buf) }
	r := reader_init(t.raw)
	if t.has_init {
		write_bytes(&buf, t.raw[:2]) // 0x40 0x00
		r.pos = 2
	}
	type_at := len(buf)
	walk_valtype(&r, nil, remap.type_map, &buf) or_return
	type_end := len(buf)
	limits_at := r.pos
	read_limits(&r) or_return
	write_bytes(&buf, t.raw[limits_at:r.pos])
	init_at := len(buf)
	if t.has_init { walk_expr(&r, nil, remap, &buf) or_return }
	nt = t
	nt.raw = buf[:]
	nt.reftype = buf[type_at:type_end]
	nt.init_expr = buf[init_at:] if t.has_init else nil
	return nt, .None
}

// Local declarations: a count of groups, each a count and a type.
walk_locals :: proc(r: ^Reader, refs: ^[dynamic]u32 = nil, tmap: []u32 = nil, out: ^[dynamic]u8 = nil) -> Error {
	n := walk_vec_count(r, out) or_return
	for _ in 0 ..< n {
		walk_vec_count(r, out) or_return
		walk_valtype(r, refs, tmap, out) or_return
	}
	return .None
}

// The immediates of an instruction behind 0xFB, whose prefix has been read. With `out`, the whole
// instruction is written, prefix included. Field numbers, lengths and labels name nothing that moves.
walk_gc_instruction :: proc(r: ^Reader, refs: ^Expr_Refs, remap: ^Index_Remap, out: ^[dynamic]u8) -> Error {
	sub := read_uleb32(r) or_return
	if out != nil { write_byte(out, 0xFB); write_uleb32(out, sub) }
	types: ^[dynamic]u32 = &refs.type_refs if refs != nil else nil
	tmap: []u32 = remap.type_map if remap != nil else nil
	copy_u32 :: proc(r: ^Reader, out: ^[dynamic]u8) -> Error {
		x := read_uleb32(r) or_return
		if out != nil { write_uleb32(out, x) }
		return .None
	}
	switch sub {
	case 0, 1, 6, 7, 11, 12, 13, 14, 16, 32, 33, 34:
		// struct.new(_default), array.new(_default), array.get(_s|_u), array.set, array.fill,
		// struct.new(_default)_desc, ref.get_desc: type
		walk_type_index(r, types, tmap, out) or_return
	case 2, 3, 4, 5, 8: // struct.get(_s|_u), struct.set: type, field; array.new_fixed: type, length
		walk_type_index(r, types, tmap, out) or_return
		copy_u32(r, out) or_return
	case 9, 18: // array.new_data, array.init_data: type, data
		walk_type_index(r, types, tmap, out) or_return
		d := read_uleb32(r) or_return
		if refs != nil { append(&refs.data_refs, d) }
		if out != nil { write_uleb32(out, mapped(remap.data_map if remap != nil else nil, d)) }
	case 10, 19: // array.new_elem, array.init_elem: type, elem
		walk_type_index(r, types, tmap, out) or_return
		e := read_uleb32(r) or_return
		if refs != nil {
			append(&refs.elem_refs, e)
			append(&refs.array_elems, e)
		}
		if out != nil { write_uleb32(out, mapped(remap.elem_map if remap != nil else nil, e)) }
	case 17: // array.copy: type, type
		walk_type_index(r, types, tmap, out) or_return
		walk_type_index(r, types, tmap, out) or_return
	case 20, 21, 22, 23, 35, 36: // ref.test, ref.cast, ref.cast_desc_eq, each (ref ht) then (ref null ht)
		walk_heaptype(r, types, tmap, out) or_return
	case 24, 25, 37, 38: // br_on_cast(_fail), br_on_cast_desc_eq(_fail): flags, label, from, to
		flags := read_byte(r) or_return
		if flags > 3 { return bad_type_byte(flags, "cast flags", .Invalid_Type) }
		if out != nil { write_byte(out, flags) }
		copy_u32(r, out) or_return
		walk_heaptype(r, types, tmap, out) or_return
		walk_heaptype(r, types, tmap, out) or_return
	case 15, 26, 27, 28, 29, 30, 31:
		// array.len, any.convert_extern, extern.convert_any, ref.i31, i31.get_s, i31.get_u, ref.i31_shared
	case:
		return unsupported_sub_opcode(0xFB, sub)
	}
	return .None
}

// 0xFE 0x4F..0x71, whose sub-opcode has been read: atomic access to globals, tables, structs and arrays
// (shared-everything-threads). Each has an ordering byte, then its indices.
@(private = "package")
walk_ref_atomic :: proc(r: ^Reader, sub: u32, refs: ^Expr_Refs, remap: ^Index_Remap, out: ^[dynamic]u8) -> Error {
	ordering := read_byte(r) or_return
	if out != nil { write_byte(out, 0xFE); write_uleb32(out, sub); write_byte(out, ordering) }
	switch sub {
	case 0x4F ..= 0x57: // global.atomic.*
		g := read_uleb32(r) or_return
		if refs != nil { append(&refs.globals, g) }
		if out != nil { write_uleb32(out, mapped(remap.global_map if remap != nil else nil, g)) }
	case 0x58 ..= 0x5B: // table.atomic.*
		t := read_uleb32(r) or_return
		if refs != nil { append(&refs.table_escapes, t) }
		if out != nil { write_uleb32(out, mapped(remap.table_map if remap != nil else nil, t)) }
	case 0x5C ..= 0x66: // struct.atomic.*: type, field
		walk_type_index(r, &refs.type_refs if refs != nil else nil, remap.type_map if remap != nil else nil, out) or_return
		f := read_uleb32(r) or_return
		if out != nil { write_uleb32(out, f) }
	case 0x67 ..= 0x71: // array.atomic.*: type
		walk_type_index(r, &refs.type_refs if refs != nil else nil, remap.type_map if remap != nil else nil, out) or_return
	case:
		return unsupported_sub_opcode(0xFE, sub)
	}
	return .None
}
