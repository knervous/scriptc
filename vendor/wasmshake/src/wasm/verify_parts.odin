package wasm

import "core:encoding/json"
import "core:fmt"
import "core:mem"
import "core:strings"

// A proof that a module split by scriptw (`--split`) is the module it was made from.
//
// The split is a first module and its parts. A function that went to part k and that something outside
// it can reach has a stub in the modules that reach it (in the first module alone, for schema 2):
//     global.get $ready_k; i32.eqz; if; call $load_k; end; local.get 0..n-1; i32.const s; return_call_indirect $t $cold
// and the host's load_k instantiates part k, whose one active segment writes its functions into the slots
// of $cold the split gave it, and sets $ready_k. A part takes state and functions from the first
// module's exports. That contract of the host (split-host.ts) is what this trusts, with the engine; it
// trusts nothing the split wrote: names and numbers only link, as they do for the host.
//
// What it shows: there is one renaming R from the original's functions, globals, tables, tags and
// segments to the split's, with stubs and imports between the modules read as what they lead to, such
// that everything the host can reach (exports, the start function, tables) corresponds, and every
// function reached has the same type and, under R, the same instructions. Then both programs take the
// same steps, except that a stub may load a part first, which has no effect the program can see: a part
// has no start function and no exports, and its globals are the original's with their constant initial
// values. State is one-to-one: two modules never hold copies of one global.
//
// Function references are compared apart. One to a moved function is the stub in one module and the
// function itself or another stub in the next. WebAssembly cannot tell (function references have no
// equality), but JavaScript would see two function objects. `two_references` counts such functions. JavaScript
// gets a function reference only as an export, from a function import's arguments, from an exported
// function's result, or in a table, global or tag that crosses. If there is only the first way, each function
// has one object, the first module's, and the proof holds; otherwise one such function refuses the split. (What
// is inside of a GC object JavaScript cannot read. Another WebAssembly module that gets the object could, and
// this looks at the one program.)
//
// `reason` is empty when the proof holds.

Parts_Report :: struct {
	functions:      int, // of the original, shown equal
	imported:       int,
	unreached:      int, // of the original's own functions: nothing kept leads to them
	stubs:          int, // in the first module
	part_stubs:     int,
	globals:        int,
	two_references: int,
	parts:          int,
}

@(private = "file")
NONE :: max(u32)

@(private = "file")
Place :: struct { mod: int, idx: u32 } // 0 is the first module, k + 1 part k

@(private = "file")
Space :: struct {
	to:   []Place, // the original's index -> its one place
	back: [][]u32, // per module: index -> the original's
}

@(private = "file")
Stub :: struct { part: u32, slot: u32, type: u32, is: bool }

@(private = "file")
Parts :: struct {
	o:        ^Module,
	files:    []string,
	mods:     []^Module,
	canon_o:  []u32,
	canon:    [][]u32,
	imports:  [][5][dynamic]^Import, // per module (the original last), by kind
	exports:  map[string]^Export,    // the first module's
	o_named:  map[string][dynamic]^Import, // the original's imports by kind, module and name
	funcs, globals, tables, tags: Space,
	data_back: [][]u32,
	stubs:    [][]Stub, // of each module's own functions
	slots:    []Place,
	own_stubs: bool, // schema 3: the host gives the parts the loaders too
	ident:    Index_Remap,
	work:     [dynamic]u32,
	ref_at:   []Place, // where a reference to the function was first seen to point
	two_refs: []bool,
	dropped, copied: []bool, // passive data segments of the original
	rep:      Parts_Report,
}

@(private = "file")
fail :: proc(format: string, args: ..any) -> string { return fmt.tprintf(format, ..args) }

// `files`: the parts' file names, which the record has to give in the same order; the host asks for them.
verify_parts :: proc(original, first: ^Module, parts: []^Module, files: []string, allocator := context.allocator) -> (rep: Parts_Report, reason: string) {
	arena: mem.Dynamic_Arena
	mem.dynamic_arena_init(&arena)
	defer mem.dynamic_arena_destroy(&arena)
	context.allocator = mem.dynamic_arena_allocator(&arena)
	defer free_all(context.temp_allocator)
	v := Parts{o = original, files = files}
	if len(files) != len(parts) { return v.rep, strings.clone("every part needs its file name", allocator) }
	v.mods = make([]^Module, len(parts) + 1)
	v.mods[0] = first
	copy(v.mods[1:], parts)
	v.rep.parts = len(parts)
	r := prove(&v)
	return v.rep, strings.clone(r, allocator)
}

@(private = "file")
make_space :: proc(v: ^Parts, n: int, count: proc(m: ^Module) -> int) -> Space {
	s := Space{to = make([]Place, n), back = make([][]u32, len(v.mods))}
	for &p in s.to { p.mod = -1 }
	for &b, k in s.back {
		b = make([]u32, count(v.mods[k]))
		for &x in b { x = NONE }
	}
	return s
}

@(private = "file")
n_funcs :: proc(m: ^Module) -> int { return int(m.n_func_imports) + len(m.func_types) }
@(private = "file")
n_globals :: proc(m: ^Module) -> int { return int(m.n_global_imports) + len(m.globals) }
@(private = "file")
n_tables :: proc(m: ^Module) -> int { return int(m.n_table_imports) + len(m.tables) }
@(private = "file")
n_tags :: proc(m: ^Module) -> int { return int(m.n_tag_imports) + len(m.tags) }

@(private = "file")
import_named :: proc(v: ^Parts, mod: int, kind: Export_Kind, idx: u32) -> ^Import { return v.imports[mod][int(kind)][idx] }

@(private = "file")
identity :: proc(n: int) -> []u32 {
	m := make([]u32, n)
	for &x, i in m { x = u32(i) }
	return m
}

@(private = "file")
prove :: proc(v: ^Parts) -> string {
	o, first := v.o, v.mods[0]
	id: Type_Identity
	v.canon_o = identify_types(&id, o)
	v.canon = make([][]u32, len(v.mods))
	for m, k in v.mods { v.canon[k] = identify_types(&id, m) }
	v.imports = make([][5][dynamic]^Import, len(v.mods) + 1)
	for k in 0 ..= len(v.mods) {
		m := v.mods[k] if k < len(v.mods) else o
		for &imp in m.imports { append(&v.imports[k][int(imp.kind)], &imp) }
	}
	for &e in first.exports {
		if e.name in v.exports { return fail("the first module exports %q twice", e.name) }
		v.exports[e.name] = &e
	}
	for &imp in o.imports {
		key := import_key(imp)
		if key not_in v.o_named { v.o_named[key] = make([dynamic]^Import) }
		append(&v.o_named[key], &imp)
	}
	v.work = make([dynamic]u32)
	v.funcs = make_space(v, n_funcs(o), n_funcs)
	v.globals = make_space(v, n_globals(o), n_globals)
	v.tables = make_space(v, n_tables(o), n_tables)
	v.tags = make_space(v, n_tags(o), n_tags)
	v.data_back = make([][]u32, len(v.mods))
	for &b, k in v.data_back { b = make([]u32, len(v.mods[k].datas)); for &x in b { x = NONE } }
	v.dropped, v.copied = make([]bool, len(o.datas)), make([]bool, len(o.datas))
	v.ref_at = make([]Place, n_funcs(o))
	for &p in v.ref_at { p.mod = -1 }
	v.two_refs = make([]bool, n_funcs(o))
	v.ident = Index_Remap{
		func_map = identity(n_funcs(o)), type_map = v.canon_o, global_map = identity(n_globals(o)), tag_map = identity(n_tags(o)),
		data_map = identity(len(o.datas)), elem_map = identity(len(o.elems)), mem_map = identity(memories(o)), table_map = identity(n_tables(o)),
	}

	if r := check_shape(v); r != "" { return r }
	if r := check_record(v); r != "" { return r }
	if r := find_stubs(v); r != "" { return r }

	// What the host can reach.
	for e in o.exports {
		if strings.has_prefix(e.name, "~") { return fail("the original exports %q, a name the split keeps for itself", e.name) }
		at := v.exports[e.name]
		if at == nil || at.kind != e.kind { return fail("export %q is missing or of another kind", e.name) }
		r := ""
		switch e.kind {
		case .Func:   r = pair_func(v, e.index, 0, at.index, true)
		case .Global: r = pair_global(v, e.index, 0, at.index)
		case .Table:  r = pair_table(v, e.index, 0, at.index)
		case .Tag:    r = pair_tag(v, e.index, 0, at.index)
		case .Memory: if e.index != at.index { r = "another memory" }
		}
		if r != "" { return fail("export %q: %s", e.name, r) }
	}
	for e in first.exports {
		if !strings.has_prefix(e.name, "~") && find_export(o, e.name) == nil { return fail("export %q is not in the original", e.name) }
	}
	start := v.exports["~start"]
	if o.has_start != (start != nil) { return "the start function was added or lost" }
	if start != nil { if r := pair_func(v, o.start_func, 0, start.index); r != "" { return fail("the start function: %s", r) } }
	if r := check_segments(v); r != "" { return r }

	for len(v.work) > 0 {
		f := pop(&v.work)
		persist := context.allocator
		context.allocator = context.temp_allocator
		r := check_function(v, f)
		context.allocator = persist
		if r != "" { return fail("function %d of the original: %s", f, r) }
		free_all(context.temp_allocator)
	}
	for d, i in v.dropped { if d && v.copied[i] { return fail("data segment %d is dropped by one module and copied into another", i) } }
	for i in int(o.n_func_imports) ..< n_funcs(o) { if v.funcs.to[i].mod < 0 { v.rep.unreached += 1 } }
	one := -1
	for b, i in v.two_refs { if b { v.rep.two_references += 1; one = i } }
	if way := hands_out_functions(o); way != "" && one >= 0 {
		return fail("function %d of the original would be two objects to JavaScript, which gets function references from %s", one, way)
	}
	return ""
}

// How JavaScript can get a function reference from the module other than as an export; empty if it cannot.
@(private = "file")
hands_out_functions :: proc(m: ^Module) -> string {
	Side :: enum { Params, Results }
	is_function :: proc(m: ^Module, r: ^Reader) -> bool {
		at := r.pos
		if walk_valtype(r) != .None { return true }
		b := r.data[at]
		if b == REF_FORM_NULL || b == REF_FORM_NON_NULL { at += 1; b = r.data[at] }
		if b == HEAP_FORM_EXACT { return true } // (an index: not looked up)
		if b == TYPE_FORM_SHARED { at += 1; b = r.data[at] }
		if b == 0x70 || b == 0x73 { return true } // func, nofunc
		s := reader_init(r.data[:r.pos])
		s.pos = at
		if b == 0x7F || b >= 0x68 && b <= 0x7E { return false } // another abstract or numeric type
		idx, e := read_sleb33(&s)
		return e != .None || int(idx) >= len(m.types) || idx < 0 || m.types[idx].kind == .Func
	}
	any_function :: proc(m: ^Module, t: u32, side: Side) -> bool {
		if int(t) >= len(m.types) { return true }
		r := reader_init(m.types[t].params if side == .Params else m.types[t].results)
		for r.pos < len(r.data) { if is_function(m, &r) { return true } }
		return false
	}
	leads_with :: proc(m: ^Module, raw: []u8) -> bool { r := reader_init(raw); return is_function(m, &r) }
	import_at := [5][dynamic]^Import{}
	for &imp in m.imports {
		out := false
		switch imp.kind {
		case .Func:          out = any_function(m, imp.type_idx, .Params)
		case .Tag:           out = any_function(m, imp.type_idx, .Params)
		case .Table, .Global: out = leads_with(m, imp.raw_desc)
		case .Memory:
		}
		if out { return fail("the import %q.%q", imp.module_name, imp.field_name) }
		append(&import_at[int(imp.kind)], &imp)
	}
	for e in m.exports {
		own := int(e.index) - len(import_at[int(e.kind)])
		out := false // (an import exported again was looked at above, but for a function's results)
		switch e.kind {
		case .Func:   out = any_function(m, type_of(m, e.index), .Results)
		case .Tag:    out = own >= 0 && any_function(m, m.tags[own].type_idx, .Params)
		case .Table:  out = own >= 0 && leads_with(m, m.tables[own].reftype)
		case .Global: out = own >= 0 && leads_with(m, m.globals[own].valtype)
		case .Memory:
		}
		if out { return fail("the export %q", e.name) }
	}
	return ""
}

@(private = "file")
memories :: proc(m: ^Module) -> int {
	n := int(m.n_memory_imports)
	if m.has_memory {
		r := reader_init(m.memory_raw)
		k, _ := read_uleb32(&r)
		n += int(k)
	}
	return n
}

@(private = "file")
find_export :: proc(m: ^Module, name: string) -> ^Export {
	for &e in m.exports { if e.name == name { return &e } }
	return nil
}

// What a first module and a part may consist of.
@(private = "file")
check_shape :: proc(v: ^Parts) -> string {
	o, first := v.o, v.mods[0]
	if first.has_start { return "the first module has a start function of its own" }
	if memories(o) > 1 { return "several memories are not supported" }
	if memories(first) != memories(o) || first.has_memory != o.has_memory || string(first.memory_raw) != string(o.memory_raw) { return "the memory differs" }
	for m, k in v.mods {
		for imp in m.imports {
			if imp.module_name == "split" { continue } // find_stubs
			if imp.module_name == "first" {
				if k == 0 { return "the first module imports from itself" }
				at := v.exports[imp.field_name]
				if at == nil || at.kind != imp.kind { return fail("part %d takes %q, which the first module does not export", k - 1, imp.field_name) }
				if imp.kind == .Memory && at.index != 0 { return fail("part %d takes another memory", k - 1) }
				continue
			}
			if k > 0 && imp.kind != .Func && imp.kind != .Global { return fail("part %d takes a %v from the host", k - 1, imp.kind) }
			if host_import(v, k, imp) == nil { return fail("module %d imports %q.%q, which the original does not", k, imp.module_name, imp.field_name) }
		}
		if k == 0 { continue }
		if m.has_start || len(m.exports) > 0 { return fail("part %d has a start function or exports", k - 1) }
		if m.has_memory || len(m.tables) > 0 || len(m.tags) > 0 { return fail("part %d has a memory, tables or tags of its own", k - 1) }
		for d in m.datas { if d.flags != 1 { return fail("part %d writes to memory when it loads", k - 1) } }
	}
	for c in o.customs {
		if c.name == "name" { continue }
		found := false
		for d in first.customs { if d.name == c.name && string(d.raw_full) == string(c.raw_full) { found = true; break } }
		if !found { return fail("the custom section %q is missing or changed", c.name) }
	}
	return ""
}

@(private = "file")
import_key :: proc(imp: Import, allocator := context.allocator) -> string {
	return fmt.aprintf("%d %d %s %s", int(imp.kind), len(imp.module_name), imp.module_name, imp.field_name, allocator = allocator)
}

// The original's import of the same names, kind and type.
@(private = "file")
host_import :: proc(v: ^Parts, mod: int, imp: Import) -> ^Import {
	for x in v.o_named[import_key(imp, context.temp_allocator)] { if same_import_type(v, x^, mod, imp) { return x } }
	return nil
}

@(private = "file")
same_import_type :: proc(v: ^Parts, x: Import, mod: int, y: Import) -> bool {
	switch x.kind {
	case .Func: return x.exact == y.exact && v.canon_o[x.type_idx] == v.canon[mod][y.type_idx]
	case .Tag:  return x.tag_attr == y.tag_attr && v.canon_o[x.type_idx] == v.canon[mod][y.type_idx]
	case .Table, .Global, .Memory:
		a, e1 := rewrite_import_desc(x, v.canon_o, context.temp_allocator)
		b, e2 := rewrite_import_desc(y, v.canon[mod], context.temp_allocator)
		return e1 == .None && e2 == .None && string(a) == string(b)
	}
	return false
}

// The split's own record and each part's stamp: the host loads by them.
@(private = "file")
check_record :: proc(v: ^Parts) -> string {
	Record :: struct { schema, id: string, parts: []string, slots: int, imports: [][]string }
	record: Record
	found := false
	for c in v.mods[0].customs {
		if c.name != "scriptc.split" { continue }
		if found { return "the first module has two split records" }
		found = true
		if json.unmarshal(c.payload, &record) != nil { return "the split record is not readable" }
	}
	if !found { return "the first module has no split record" }
	if record.schema != "scriptw-split/2" && record.schema != "scriptw-split/3" { return fail("the split record is %q, neither \"scriptw-split/2\" nor \"scriptw-split/3\"", record.schema) }
	v.own_stubs = record.schema == "scriptw-split/3"
	if len(record.parts) != len(v.mods) - 1 { return fail("the split record names %d parts, not %d", len(record.parts), len(v.mods) - 1) }
	for f, k in record.parts { if f != v.files[k] { return fail("the split record calls part %d %q, not %q", k, f, v.files[k]) } }
	v.slots = make([]Place, max(record.slots, 0))
	for &s in v.slots { s.mod = -1 }
	listed := make(map[string]bool)
	for x in v.imports[0][0] { listed[import_key(x^)] = true }
	for x in record.imports { if len(x) == 2 { listed[import_key(Import{module_name = x[0], field_name = x[1]})] = true } }
	for m, k in v.mods[1:] {
		stamp := fail("%s %d", record.id, k)
		ok := false
		for c in m.customs { if c.name == "scriptc.split.part" { ok = string(c.payload) == stamp } }
		if !ok { return fail("part %d is not stamped as part %d of this build", k, k) }
		// The host finds a function only a part imports by the record.
		for imp in m.imports {
			if imp.kind != .Func || imp.module_name == "first" || strings.has_prefix(imp.module_name, "wasm:") { continue }
			if !listed[import_key(imp, context.temp_allocator)] { return fail("part %d needs %q.%q, which the record does not list", k, imp.module_name, imp.field_name) }
		}
	}
	return ""
}

@(private = "file")
find_stubs :: proc(v: ^Parts) -> string {
	n_parts := u32(len(v.mods) - 1)
	v.stubs = make([][]Stub, len(v.mods))
	// Per module, its indexes of the split's own imports.
	load, ready := make([][]u32, len(v.mods)), make([][]u32, len(v.mods))
	cold := make([]u32, len(v.mods))
	for _, k in v.mods {
		load[k], ready[k], cold[k] = make([]u32, n_parts), make([]u32, n_parts), NONE
		for j in 0 ..< n_parts { load[k][j], ready[k][j] = NONE, NONE }
		if r := split_imports(v, k, load[k], ready[k], &cold[k]); r != "" { return r }
	}
	if cold[0] == NONE { return "the first module has no split table" }
	for k in 0 ..< n_parts { if load[0][k] == NONE || ready[0][k] == NONE { return fail("the first module cannot load part %d", k) } }

	// Each part fills its own slots, once.
	for m, k in v.mods[1:] {
		if cold[k + 1] != NONE { v.tables.back[k + 1][cold[k + 1]] = NONE - 1 }
		for e in m.elems {
			if e.flags == 3 { continue } // declares what ref.func may name
			off, ok := eval_const_i32_expr(e.offset_expr)
			if e.flags != 0 && e.flags != 2 || cold[k + 1] == NONE || e.table_idx != cold[k + 1] || !ok || off < 0 { return fail("part %d has an element segment that is not its slots", k) }
			for f, i in e.func_indices {
				s := int(off) + i
				if s >= len(v.slots) { return fail("part %d fills slot %d of %d", k, s, len(v.slots)) }
				if v.slots[s].mod >= 0 { return fail("slot %d is filled twice", s) }
				if f < m.n_func_imports { return fail("part %d puts an imported function into slot %d", k, s) }
				v.slots[s] = Place{k + 1, f}
			}
		}
	}

	// The stubs, exactly; and nothing else may touch what they are made of.
	for m, k in v.mods {
		v.stubs[k] = make([]Stub, len(m.codes))
		for body, i in m.codes {
			refs: Expr_Refs
			context.allocator = context.temp_allocator
			if e := scan_code_body(body, &refs); e != .None { return fail("function %d of module %d: %s", i, k, describe_error(e)) }
			touches := false
			for f in refs.calls { for l in load[k] { if f == l { touches = true } } }
			for f in refs.ref_funcs { for l in load[k] { if f == l { touches = true } } }
			for g in refs.globals { for r in ready[k] { if g == r { touches = true } } }
			for t in refs.table_escapes { if t == cold[k] { touches = true } }
			for t in refs.table_inits { if t.table_idx == cold[k] { touches = true } }
			for c in refs.indirect_calls { if c.table_idx == cold[k] { touches = true } }
			if !touches { free_all(context.temp_allocator); continue }
			s, ok := read_stub(m, m.func_types[i], body, load[k], ready[k], cold[k])
			free_all(context.temp_allocator)
			if !ok { return fail("function %d of module %d uses the split's loader or table and is not a stub", i, k) }
			if int(s.slot) >= len(v.slots) || v.slots[s.slot].mod != int(s.part) + 1 { return fail("a stub loads part %d for slot %d, which that part does not fill", s.part, s.slot) }
			v.stubs[k][i] = s
			if k == 0 { v.rep.stubs += 1 } else { v.rep.part_stubs += 1 }
		}
	}
	// A stub in a slot could call itself for ever.
	for s, i in v.slots {
		if s.mod >= 0 && v.stubs[s.mod][s.idx - v.mods[s.mod].n_func_imports].is { return fail("slot %d is filled with a stub", i) }
	}
	for e in v.mods[0].exports {
		if e.kind == .Table && e.index == cold[0] { return "the first module exports the split's table" }
		if e.kind == .Global { for r in ready[0] { if e.index == r { return "the first module exports a part's ready flag" } } }
		if e.kind == .Func { for l in load[0] { if e.index == l { return "the first module exports a part's loader" } } }
	}
	return ""
}

// What module `k` imports from the split: the shared table, and loaders and flags by their part's number.
@(private = "file")
split_imports :: proc(v: ^Parts, k: int, load, ready: []u32, cold: ^u32) -> string {
	who := "the first module" if k == 0 else fail("part %d", k - 1)
	for kind in ([?]Export_Kind{.Func, .Table, .Memory, .Global, .Tag}) {
		for imp, i in v.imports[k][int(kind)] {
			if imp.module_name != "split" { continue }
			known := false
			#partial switch kind {
			case .Table:
				if imp.field_name == "cold" && cold^ == NONE { cold^ = u32(i); known = true }
			case .Func, .Global:
				if k > 0 && !v.own_stubs { break } // that host gives the parts the table alone
				list := load if kind == .Func else ready
				for j in 0 ..< len(list) {
					if imp.field_name != fail("load%d" if kind == .Func else "ready%d", j) || list[j] != NONE { continue }
					if kind == .Func { p, q := func_type_counts(v.mods[k], imp.type_idx); known = p == 0 && q == 0 }
					else { known = string(imp.raw_desc) == "\x7f\x01" }
					list[j] = u32(i)
				}
			}
			if !known { return fail("%s imports split.%s, which the split does not have for it", who, imp.field_name) }
		}
	}
	return ""
}

@(private = "file")
read_stub :: proc(m: ^Module, ti: u32, body: []u8, load, ready: []u32, cold: u32) -> (s: Stub, ok: bool) {
	r := reader_init(body)
	byte_is :: proc(r: ^Reader, b: u8) -> bool { x, e := read_byte(r); return e == .None && x == b }
	num_is :: proc(r: ^Reader, n: u32) -> bool { x, e := read_uleb32(r); return e == .None && x == n }
	if !byte_is(&r, 0x00) || !byte_is(&r, 0x23) { return }
	g, e1 := read_uleb32(&r)
	if e1 != .None { return }
	part := NONE
	for x, k in ready { if x == g { part = u32(k) } }
	if part == NONE || load[part] == NONE || cold == NONE || !byte_is(&r, 0x45) || !byte_is(&r, 0x04) || !byte_is(&r, 0x40) || !byte_is(&r, 0x10) || !num_is(&r, load[part]) || !byte_is(&r, 0x0B) { return }
	n, _ := func_type_counts(m, ti)
	for p in 0 ..< n { if !byte_is(&r, 0x20) || !num_is(&r, u32(p)) { return } }
	if !byte_is(&r, 0x41) { return }
	slot, e2 := read_sleb32(&r)
	if e2 != .None || slot < 0 || !byte_is(&r, 0x13) || !num_is(&r, ti) || !num_is(&r, cold) || !byte_is(&r, 0x0B) || r.pos != len(body) { return }
	return Stub{part = part, slot = u32(slot), type = ti, is = true}, true
}

// --- Pairing ---

@(private = "file")
type_of :: proc(m: ^Module, f: u32) -> u32 { t, _ := func_type_index(m, f); return t }

// Which function a reference from `mod` leads to: through the first module's exports, then through a stub.
@(private = "file")
pair_func :: proc(v: ^Parts, f: u32, mod: int, idx: u32, by_reference := false) -> string {
	if int(idx) >= len(v.funcs.back[mod]) || int(f) >= len(v.funcs.to) { return "a function index out of range" }
	want := v.canon_o[type_of(v.o, f)]
	at := Place{mod, idx}
	seen := v.funcs.back[mod][idx]
	if seen == f && !by_reference { return "" } // shown before
	if seen != NONE && seen != f { return fail("function %d of module %d stands for functions %d and %d", idx, mod, seen, f) }
	v.funcs.back[mod][idx] = f
	if v.canon[mod][type_of(v.mods[mod], idx)] != want { return fail("function %d has another type in module %d", f, mod) }
	if at.idx < v.mods[at.mod].n_func_imports {
		imp := import_named(v, at.mod, .Func, at.idx)
		if imp.module_name == "split" { return "it leads to the split's loader" }
		if imp.module_name != "first" { // the host's
			if f >= v.o.n_func_imports { return fail("function %d became the import %q.%q", f, imp.module_name, imp.field_name) }
			x := import_named(v, len(v.mods), .Func, f)
			if x.module_name != imp.module_name || x.field_name != imp.field_name || !same_import_type(v, x^, mod, imp^) { return fail("import %q.%q became %q.%q", x.module_name, x.field_name, imp.module_name, imp.field_name) }
			if v.funcs.to[f].mod < 0 { v.funcs.to[f] = at; v.rep.imported += 1 }
			return ""
		}
		at = Place{0, v.exports[imp.field_name].index}
		// (what the first module exports may itself be an import of the host's)
		if at.idx < v.mods[0].n_func_imports { return pair_func(v, f, 0, at.idx, by_reference) }
		if r := claim(v, &v.funcs, f, at); r != "" { return r }
	}
	if f < v.o.n_func_imports { return fail("import %d became a function of module %d", f, at.mod) }
	if by_reference {
		if v.ref_at[f].mod < 0 { v.ref_at[f] = at } else if v.ref_at[f] != at { v.two_refs[f] = true }
	}
	if s := v.stubs[at.mod][at.idx - v.mods[at.mod].n_func_imports]; s.is {
		if v.canon[at.mod][s.type] != want { return fail("the stub of function %d calls another type", f) }
		at = v.slots[s.slot]
	}
	if v.canon[at.mod][type_of(v.mods[at.mod], at.idx)] != want { return fail("function %d has another type in module %d", f, at.mod) }
	if r := claim(v, &v.funcs, f, at); r != "" { return r }
	if v.funcs.to[f].mod < 0 {
		v.funcs.to[f] = at
		append(&v.work, f)
	} else if v.funcs.to[f] != at { return fail("function %d is in two places", f) }
	return ""
}

@(private = "file")
claim :: proc(v: ^Parts, s: ^Space, i: u32, at: Place) -> string {
	have := s.back[at.mod][at.idx]
	if have != NONE && have != i { return fail("%d of module %d stands for both %d and %d", at.idx, at.mod, have, i) }
	s.back[at.mod][at.idx] = i
	return ""
}

// Globals, tables and tags: the place an index of `mod` leads to, or the host's import it is.
@(private = "file")
pair_state :: proc(v: ^Parts, s: ^Space, kind: Export_Kind, i: u32, mod: int, idx: u32, o_imports: u32, imports: proc(m: ^Module) -> u32) -> (at: Place, fresh: bool, reason: string) {
	if int(idx) >= len(s.back[mod]) || int(i) >= len(s.to) { return {}, false, "an index out of range" }
	if s.back[mod][idx] == i { return {}, false, "" } // shown before
	if r := claim(v, s, i, Place{mod, idx}); r != "" { return {}, false, fail("%v %s", kind, r) }
	at = Place{mod, idx}
	if idx < imports(v.mods[mod]) {
		imp := import_named(v, mod, kind, idx)
		if imp.module_name == "split" { return {}, false, fail("a %v of the split's own", kind) }
		if imp.module_name == "first" {
			at = Place{0, v.exports[imp.field_name].index}
			_, more, r := pair_state(v, s, kind, i, 0, at.idx, o_imports, imports)
			return at, more, r
		}
		if i >= o_imports { return {}, false, fail("%v %d became an import", kind, i) }
		x := import_named(v, len(v.mods), kind, i)
		if x.module_name != imp.module_name || x.field_name != imp.field_name || !same_import_type(v, x^, mod, imp^) { return {}, false, fail("the imported %v %d differs", kind, i) }
		return at, false, ""
	}
	if i < o_imports { return {}, false, fail("the imported %v %d became a definition", kind, i) }
	if s.to[i].mod >= 0 && s.to[i] != at { return {}, false, fail("%v %d is in two places", kind, i) }
	s.to[i] = at
	return at, true, ""
}

@(private = "file")
pair_global :: proc(v: ^Parts, g: u32, mod: int, idx: u32) -> string {
	at, fresh, r := pair_state(v, &v.globals, .Global, g, mod, idx, v.o.n_global_imports, proc(m: ^Module) -> u32 { return m.n_global_imports })
	if r != "" || !fresh { return r }
	x, y := v.o.globals[g - v.o.n_global_imports], v.mods[at.mod].globals[at.idx - v.mods[at.mod].n_global_imports]
	if x.mutable != y.mutable || !same_valtype(v, x.valtype, at.mod, y.valtype) { return fail("global %d has another type", g) }
	v.rep.globals += 1
	if e := same_expression(v, x.init_expr, at.mod, y.init_expr); e != "" { return fail("the initial value of global %d: %s", g, e) }
	return ""
}

@(private = "file")
pair_table :: proc(v: ^Parts, t: u32, mod: int, idx: u32) -> string {
	at, fresh, r := pair_state(v, &v.tables, .Table, t, mod, idx, v.o.n_table_imports, proc(m: ^Module) -> u32 { return m.n_table_imports })
	if r != "" || !fresh { return r }
	x, y := v.o.tables[t - v.o.n_table_imports], v.mods[at.mod].tables[at.idx - v.mods[at.mod].n_table_imports]
	if x.has_init != y.has_init || x.flags != y.flags || x.min != y.min || x.max != y.max || !same_valtype(v, x.reftype, at.mod, y.reftype) { return fail("table %d differs", t) }
	if x.has_init { return same_expression(v, x.init_expr, at.mod, y.init_expr) }
	return ""
}

@(private = "file")
pair_tag :: proc(v: ^Parts, t: u32, mod: int, idx: u32) -> string {
	at, fresh, r := pair_state(v, &v.tags, .Tag, t, mod, idx, v.o.n_tag_imports, proc(m: ^Module) -> u32 { return m.n_tag_imports })
	if r != "" || !fresh { return r }
	x, y := v.o.tags[t - v.o.n_tag_imports], v.mods[at.mod].tags[at.idx - v.mods[at.mod].n_tag_imports]
	if x.attribute != y.attribute || v.canon_o[x.type_idx] != v.canon[at.mod][y.type_idx] { return fail("tag %d differs", t) }
	return ""
}

@(private = "file")
same_valtype :: proc(v: ^Parts, x: []u8, mod: int, y: []u8) -> bool {
	a, e1 := rewrite_valtype(x, v.canon_o, context.temp_allocator)
	b, e2 := rewrite_valtype(y, v.canon[mod], context.temp_allocator)
	return e1 == .None && e2 == .None && string(a) == string(b)
}

// Pairs every index the two name, in order. If the code is the same under some renaming this finds it;
// whether it is, the comparison after the renaming says.
@(private = "file")
pair_refs :: proc(v: ^Parts, x: ^Expr_Refs, mod: int, y: ^Expr_Refs) -> string {
	if len(x.calls) != len(y.calls) || len(x.ref_funcs) != len(y.ref_funcs) || len(x.globals) != len(y.globals) || len(x.tags) != len(y.tags) ||
	   len(x.indirect_calls) != len(y.indirect_calls) || len(x.table_escapes) != len(y.table_escapes) || len(x.data_refs) != len(y.data_refs) ||
	   len(x.type_refs) != len(y.type_refs) { return "its code has another shape" }
	if len(x.elem_refs) + len(y.elem_refs) > 0 { return "it uses element segments, which the split does not move" }
	for f, i in x.calls { if r := pair_func(v, f, mod, y.calls[i]); r != "" { return r } }
	for f, i in x.ref_funcs { if r := pair_func(v, f, mod, y.ref_funcs[i], true); r != "" { return r } }
	for g, i in x.globals { if r := pair_global(v, g, mod, y.globals[i]); r != "" { return r } }
	for t, i in x.tags { if r := pair_tag(v, t, mod, y.tags[i]); r != "" { return r } }
	for c, i in x.indirect_calls { if r := pair_table(v, c.table_idx, mod, y.indirect_calls[i].table_idx); r != "" { return r } }
	for t, i in x.table_escapes { if r := pair_table(v, t, mod, y.table_escapes[i]); r != "" { return r } }
	for d, i in x.data_refs {
		e := y.data_refs[i]
		if int(d) >= len(v.o.datas) || int(e) >= len(v.mods[mod].datas) { return "a data segment out of range" }
		if v.data_back[mod][e] != NONE && v.data_back[mod][e] != d { return fail("data segment %d stands for two", e) }
		v.data_back[mod][e] = d
		a, b := v.o.datas[d], v.mods[mod].datas[e]
		if a.flags != b.flags || a.shared != b.shared || string(a.bytes) != string(b.bytes) { return fail("data segment %d differs", d) }
		if mod > 0 { v.copied[d] = true }
	}
	return ""
}

@(private = "file")
renaming :: proc(v: ^Parts, mod: int) -> Index_Remap {
	return Index_Remap{func_map = v.funcs.back[mod], type_map = v.canon[mod], global_map = v.globals.back[mod], tag_map = v.tags.back[mod],
		data_map = v.data_back[mod], elem_map = v.ident.elem_map, mem_map = v.ident.mem_map, table_map = v.tables.back[mod]}
}

@(private = "file")
same_expression :: proc(v: ^Parts, x: []u8, mod: int, y: []u8) -> string {
	a, b: Expr_Refs
	r1, r2 := reader_init(x), reader_init(y)
	if walk_expr(&r1, &a) != .None || walk_expr(&r2, &b) != .None { return "it cannot be read" }
	if r := pair_refs(v, &a, mod, &b); r != "" { return r }
	back := renaming(v, mod)
	p, e1 := rewrite_const_expr(x, &v.ident)
	q, e2 := rewrite_const_expr(y, &back)
	if e1 != .None || e2 != .None || string(p) != string(q) { return "it changed" }
	return ""
}

@(private = "file")
check_function :: proc(v: ^Parts, f: u32) -> string {
	at := v.funcs.to[f]
	x, y := v.o.codes[f - v.o.n_func_imports], v.mods[at.mod].codes[at.idx - v.mods[at.mod].n_func_imports]
	a, b: Expr_Refs
	if e := scan_code_body(x, &a); e != .None { return describe_error(e) }
	if e := scan_code_body(y, &b); e != .None { return describe_error(e) }
	if r := pair_refs(v, &a, at.mod, &b); r != "" { return r }
	if len(a.data_refs) > 0 {
		off, _ := skip_locals(x)
		r := reader_init(x[off:])
		for r.pos < len(r.data) {
			from := r.pos
			op, _ := step_instruction(&r)
			if op != 0xFC { continue }
			s := reader_init(r.data[from + 1:])
			if sub, _ := read_uleb32(&s); sub == 9 { d, _ := read_uleb32(&s); v.dropped[d] = true }
		}
	}
	back := renaming(v, at.mod)
	p, e1 := rewrite_code_body(x, &v.ident)
	q, e2 := rewrite_code_body(y, &back)
	if e1 != .None || e2 != .None { return "it cannot be read" }
	if string(p) != string(q) { return fail("its code differs from function %d of module %d", at.idx, at.mod) }
	v.rep.functions += 1
	return ""
}

// What instantiation writes: the active segments, in order.
@(private = "file")
check_segments :: proc(v: ^Parts) -> string {
	o, first := v.o, v.mods[0]
	ours := make([dynamic]^Elem_Segment)
	for &e in first.elems {
		if e.flags & 1 == 0 { append(&ours, &e) } else if e.flags & 3 != 3 { return "the first module has a passive element segment" }
	}
	n := 0
	for &e in o.elems {
		if e.flags & 1 != 0 { continue }
		if n >= len(ours) { return "an element segment is missing" }
		x := ours[n]
		n += 1
		if r := pair_table(v, e.table_idx, 0, x.table_idx); r != "" { return r }
		if r := same_expression(v, e.offset_expr, 0, x.offset_expr); r != "" { return fail("the place of element segment %d: %s", n - 1, r) }
		if len(e.func_indices) != len(x.func_indices) || len(e.exprs) != len(x.exprs) || (e.flags & 4) != (x.flags & 4) { return fail("element segment %d has another length or form", n - 1) }
		for f, i in e.func_indices { if r := pair_func(v, f, 0, x.func_indices[i], true); r != "" { return fail("element segment %d: %s", n - 1, r) } }
		for c, i in e.exprs { if r := same_expression(v, c, 0, x.exprs[i]); r != "" { return fail("element segment %d, item %d: %s", n - 1, i, r) } }
	}
	if n != len(ours) { return "the first module has an element segment more" }
	if len(o.datas) != len(first.datas) { return "the data segments differ in number" }
	for d, i in o.datas {
		e := first.datas[i]
		if d.flags != e.flags || d.mem_idx != e.mem_idx || string(d.bytes) != string(e.bytes) { return fail("data segment %d differs", i) }
		if len(d.offset_expr) > 0 { if r := same_expression(v, d.offset_expr, 0, e.offset_expr); r != "" { return fail("the place of data segment %d: %s", i, r) } }
	}
	return ""
}
