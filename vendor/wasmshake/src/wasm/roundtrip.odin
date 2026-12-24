package wasm

import "core:mem"

// Decode a whole module and encode it again with every index written anew. It proves the decoder: with
// identity maps the output has to be the input, and with `shift`, which puts a new type group, function,
// table, global, tag, element and data segment in front of the defined ones, any index the decoder does
// not know about keeps its old number and names something else.

// `types`, `raw_desc`, bodies, constant expressions: everything goes through the remap's maps, which
// have to cover the module's index spaces. Appended or prepended entities are the caller's to add.
rewrite_all :: proc(m: ^Module, remap: ^Index_Remap, allocator := context.allocator) -> (out: Module, err: Error) {
	context.allocator = allocator
	out = m^
	out.types = make([dynamic]Func_Type, 0, len(m.types))
	for t in m.types { append(&out.types, rewrite_subtype(t, remap.type_map) or_return) }
	out.rec_groups = make([dynamic]Rec_Group, 0, len(m.rec_groups))
	append(&out.rec_groups, ..m.rec_groups[:])

	out.imports = make([dynamic]Import, 0, len(m.imports))
	for imp in m.imports {
		ni := imp
		#partial switch imp.kind {
		case .Func, .Tag:     ni.type_idx = remap.type_map[imp.type_idx]
		case .Table, .Global: ni.raw_desc = rewrite_import_desc(imp, remap.type_map) or_return
		}
		append(&out.imports, ni)
	}
	out.func_types = make([dynamic]u32, 0, len(m.func_types))
	for t in m.func_types { append(&out.func_types, remap.type_map[t]) }
	out.tables = make([dynamic]Table_Def, 0, len(m.tables))
	for t in m.tables { append(&out.tables, rewrite_table(t, remap) or_return) }
	out.tags = make([dynamic]Tag_Def, 0, len(m.tags))
	for t in m.tags { append(&out.tags, Tag_Def{attribute = t.attribute, type_idx = remap.type_map[t.type_idx]}) }
	out.globals = make([dynamic]Global_Def, 0, len(m.globals))
	for g in m.globals {
		append(&out.globals, Global_Def{
			valtype   = rewrite_valtype(g.valtype, remap.type_map) or_return,
			mutable   = g.mutable,
			init_expr = rewrite_const_expr(g.init_expr, remap) or_return,
		})
	}
	out.exports = make([dynamic]Export, 0, len(m.exports))
	for e in m.exports {
		ne := e
		switch e.kind {
		case .Func:   ne.index = map_index(remap.func_map, e.index)
		case .Table:  ne.index = map_index(remap.table_map, e.index)
		case .Memory: ne.index = map_index(remap.mem_map, e.index)
		case .Global: ne.index = map_index(remap.global_map, e.index)
		case .Tag:    ne.index = map_index(remap.tag_map, e.index)
		}
		append(&out.exports, ne)
	}
	if m.has_start { out.start_func = map_index(remap.func_map, m.start_func) }
	out.elems = make([dynamic]Elem_Segment, 0, len(m.elems))
	for e in m.elems {
		ne := e
		ne.table_idx = map_index(remap.table_map, e.table_idx)
		if ne.table_idx != 0 { // forms 0 and 4 have table 0 in them; 2 and 6 name it
			if ne.flags == 0 { ne.flags = 2; ne.elem_kind = 0 }
			if ne.flags == 4 { ne.flags = 6; ne.ref_type = FUNCREF[:] }
		}
		if len(e.offset_expr) > 0 { ne.offset_expr = rewrite_const_expr(e.offset_expr, remap) or_return }
		if len(e.ref_type) > 0 { ne.ref_type = rewrite_valtype(e.ref_type, remap.type_map) or_return }
		ne.func_indices = make([dynamic]u32, 0, len(e.func_indices))
		for f in e.func_indices { append(&ne.func_indices, map_index(remap.func_map, f)) }
		ne.exprs = make([dynamic][]u8, 0, len(e.exprs))
		for x in e.exprs { append(&ne.exprs, rewrite_const_expr(x, remap) or_return) }
		append(&out.elems, ne)
	}
	out.codes = make([dynamic][]u8, 0, len(m.codes))
	for body in m.codes { append(&out.codes, rewrite_code_body(body, remap) or_return) }
	out.datas = make([dynamic]Data_Segment, 0, len(m.datas))
	for d in m.datas {
		nd := d
		if len(d.offset_expr) > 0 { nd.offset_expr = rewrite_const_expr(d.offset_expr, remap) or_return }
		nd.mem_idx = map_index(remap.mem_map, d.mem_idx)
		append(&out.datas, nd)
	}
	return out, .None
}

@(private = "file")
map_index :: proc(m: []u32, i: u32) -> u32 {
	return m[i] if int(i) < len(m) else i
}

// Maps that keep imports where they are and move each defined entity up by `by`.
shifted_maps :: proc(m: ^Module, by: u32, types_by: u32, allocator := context.allocator) -> Index_Remap {
	space :: proc(imports: u32, defined: int, by: u32) -> []u32 {
		out := make([]u32, int(imports) + defined)
		for &x, i in out { x = u32(i) + (by if u32(i) >= imports else 0) }
		return out
	}
	context.allocator = allocator
	return Index_Remap{
		func_map   = space(m.n_func_imports, len(m.func_types), by),
		type_map   = space(0, len(m.types), types_by),
		global_map = space(m.n_global_imports, len(m.globals), by),
		tag_map    = space(m.n_tag_imports, len(m.tags), by),
		data_map   = space(0, len(m.datas), by),
		elem_map   = space(0, len(m.elems), by),
		mem_map    = space(m.n_memory_imports, 1 if m.has_memory else 0, 0),
		table_map  = space(m.n_table_imports, len(m.tables), by),
	}
}

@(private = "file", rodata)
FUNCREF := [1]u8{0x70}

@(private = "file")
SHIFT_TYPES := [][]u8{ // one group: a struct that names itself and the array, the array, a function
	{0x50, 0x00, 0x5F, 0x02, 0x63, 0x00, 0x01, 0x63, 0x01, 0x00},
	{0x4F, 0x00, 0x5E, 0x78, 0x01},
	{0x60, 0x00, 0x00},
}

roundtrip_module :: proc(m: ^Module, shift: bool, allocator := context.allocator) -> (bytes: []u8, err: Error) {
	arena: mem.Dynamic_Arena
	mem.dynamic_arena_init(&arena)
	defer mem.dynamic_arena_destroy(&arena)
	scratch := mem.dynamic_arena_allocator(&arena)
	by: u32 = 1 if shift else 0
	remap := shifted_maps(m, by, u32(len(SHIFT_TYPES)) * by, scratch)
	out := rewrite_all(m, &remap, scratch) or_return
	if shift {
		context.allocator = scratch
		n := u32(len(SHIFT_TYPES))
		for &g in out.rec_groups { g.start += n }
		inject_at(&out.rec_groups, 0, Rec_Group{start = 0, count = n, explicit = true})
		for raw, i in SHIFT_TYPES { inject_at(&out.types, i, Func_Type{raw = raw}) }
		inject_at(&out.func_types, 0, n - 1)
		inject_at(&out.codes, 0, []u8{0x00, 0x0B})
		inject_at(&out.tables, 0, Table_Def{raw = []u8{0x70, 0x00, 0x00}})
		inject_at(&out.tags, 0, Tag_Def{type_idx = n - 1})
		inject_at(&out.globals, 0, Global_Def{valtype = []u8{0x7F}, init_expr = []u8{0x41, 0x00, 0x0B}})
		inject_at(&out.elems, 0, Elem_Segment{flags = 1})
		inject_at(&out.datas, 0, Data_Segment{flags = 1})
		out.has_data_count = true
		out.data_count = u32(len(out.datas))
		out.customs = make([dynamic]Custom_Section, 0, len(m.customs))
		every := make([]bool, len(remap.func_map))
		for &x in every { x = true }
		for c in m.customs {
			nc := c
			if c.name == "name" { nc.raw_full = rewrite_name_section(c.payload, every, remap.func_map) }
			append(&out.customs, nc)
		}
	}
	return encode_module(&out, allocator), .None
}

// Whether `b` is `a` with its numbers written as short as they can be: the same sections in the same
// order, and the same payload bytes except for the redundant zero groups that end a padded LEB128 in `a`
// (Binaryen writes a super type's index of 64 and up that way). `padded` counts those numbers. Bodies
// carry their length, so a padded number inside one is reported as a difference.
same_content :: proc(a, b: []u8) -> (same: bool, padded: int, at: int) {
	if len(a) < 8 || len(b) < 8 || string(a[:8]) != string(b[:8]) { return false, 0, 0 }
	ra, rb := reader_init(a), reader_init(b)
	ra.pos, rb.pos = 8, 8
	for ra.pos < len(a) {
		start := ra.pos
		id_a, _ := read_byte(&ra)
		id_b, _ := read_byte(&rb)
		size_a, ea := read_uleb32(&ra)
		size_b, eb := read_uleb32(&rb)
		if id_a != id_b || ea != .None || eb != .None { return false, padded, start }
		from := ra.pos
		pa, e1 := read_bytes(&ra, int(size_a))
		pb, e2 := read_bytes(&rb, int(size_b))
		if e1 != .None || e2 != .None { return false, padded, start }
		i := 0
		for x in pb {
			if i >= len(pa) { return false, padded, from + i }
			if pa[i] == x { i += 1; continue }
			if pa[i] != x | 0x80 || x & 0x80 != 0 { return false, padded, from + i }
			first := i
			i += 1
			for i < len(pa) && pa[i] == 0x80 { i += 1 }
			if i >= len(pa) || pa[i] != 0x00 { return false, padded, from + first }
			i += 1
			padded += 1
		}
		if i != len(pa) { return false, padded, from + i }
	}
	return rb.pos == len(b), padded, ra.pos
}
