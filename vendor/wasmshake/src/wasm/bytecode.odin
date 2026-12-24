package wasm

// Exhaustive immediate-aware WebAssembly bytecode scanner & index rewriter.
// Single source of truth for scanning references and rewriting indices.

Indirect_Call_Ref :: struct {
	type_idx:  u32,
	table_idx: u32,
}

Table_Init_Ref :: struct {
	elem_idx:  u32,
	table_idx: u32,
}

Expr_Refs :: struct {
	calls:             [dynamic]u32,               // call, return_call
	ref_funcs:         [dynamic]u32,               // ref.func
	indirect_calls:    [dynamic]Indirect_Call_Ref, // call_indirect, return_call_indirect
	type_refs:         [dynamic]u32,               // every type index: block types, call_ref, ref.null, locals, 0xFB
	globals:           [dynamic]u32,               // global.get, global.set
	tags:              [dynamic]u32,               // catch, throw, try_table catch/catch_ref
	data_refs:         [dynamic]u32,               // memory.init, data.drop, array.new_data, array.init_data
	elem_refs:         [dynamic]u32,               // table.init, elem.drop, array.new_elem, array.init_elem
	array_elems:       [dynamic]u32,               // array.new_elem, array.init_elem: the items become array elements
	table_inits:       [dynamic]Table_Init_Ref,    // table.init
	table_escapes:     [dynamic]u32,               // tables touched by table.get/set/grow/fill/copy
}

expr_refs_destroy :: proc(refs: ^Expr_Refs) {
	delete(refs.calls)
	delete(refs.ref_funcs)
	delete(refs.indirect_calls)
	delete(refs.type_refs)
	delete(refs.globals)
	delete(refs.tags)
	delete(refs.data_refs)
	delete(refs.elem_refs)
	delete(refs.array_elems)
	delete(refs.table_inits)
	delete(refs.table_escapes)
}

Devirt_Target :: struct {
	enabled:   bool,
	unchecked: bool,
	slot:      u32, // exact table slot index (checked mode)
	func_idx:  u32, // already-remapped destination funcidx
}

Index_Remap :: struct {
	func_map:     []u32,             // old funcidx -> new funcidx
	type_map:     []u32,             // old typeidx -> new typeidx
	global_map:   []u32,             // old globalidx -> new globalidx
	tag_map:      []u32,             // old tagidx -> new tagidx
	data_map:     []u32,             // old dataidx -> new dataidx
	elem_map:     []u32,             // old elemidx -> new elemidx
	mem_map:      []u32,             // old memidx -> new memidx (multi-memory)
	table_map:    []u32,             // old tableidx -> new tableidx (multi-table)
	canon_type:   []u32,             // old typeidx -> canonical type ID (for devirt lookup)
	devirt:       [][]Devirt_Target, // [table_idx][canon_type_id]
	devirt_sites: ^int,              // optional counter of rewritten call_indirect sites
}

@(private="file")
map_idx :: proc(m: []u32, idx: u32) -> u32 {
	if len(m) == 0 || int(idx) >= len(m) { return idx }
	return m[idx]
}

Memarg :: struct {
	align:   u32,
	mem_idx: u32,
	offset:  u64,
}

read_memarg :: proc(r: ^Reader) -> (Memarg, Error) {
	ma: Memarg
	align, err := read_uleb32(r)
	if err != .None { return ma, err }
	ma.align = align
	if (align & 0x40) != 0 {
		// Multi-memory proposal: explicit memidx precedes offset.
		mi, merr := read_uleb32(r)
		if merr != .None { return ma, merr }
		ma.mem_idx = mi
	}
	off, oerr := read_uleb64(r)
	if oerr != .None { return ma, oerr }
	ma.offset = off
	return ma, .None
}

write_memarg :: proc(out: ^[dynamic]u8, ma: Memarg) {
	base_align := ma.align & ~u32(0x40)
	if ma.mem_idx != 0 {
		write_uleb32(out, base_align | 0x40)
		write_uleb32(out, ma.mem_idx)
	} else {
		write_uleb32(out, base_align)
	}
	write_uleb64(out, ma.offset)
}

@(private="file")
skip_memarg :: proc(r: ^Reader) -> Error {
	_, err := read_memarg(r)
	return err
}

skip_valtype :: proc(r: ^Reader) -> Error {
	return walk_valtype(r)
}

// Step a single WebAssembly instruction (opcode + all immediates), returning the opcode.
step_instruction :: proc(r: ^Reader) -> (u8, Error) {
	op, err := read_byte(r)
	if err != .None { return 0, err }
	switch op {
	case 0x00, 0x01, 0x05, 0x0A, 0x0B, 0x0F, 0x19, 0x1A, 0x1B, 0xD1, 0xD3, 0xD4:
	case 0x02, 0x03, 0x04, 0x06:
		err = walk_blocktype(r)
	case 0xD0:
		err = walk_heaptype(r)
	case 0x07, 0x08, 0x09, 0x0C, 0x0D, 0x10, 0x12, 0x14, 0x15, 0x18,
	     0x20, 0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x3F, 0x40, 0xD2, 0xD5, 0xD6:
		_, err = read_uleb32(r)
	case 0x0E:
		cnt, cerr := read_uleb32(r)
		if cerr != .None { return op, cerr }
		for _ in 0 ..= cnt {
			_, err = read_uleb32(r)
			if err != .None { return op, err }
		}
	case 0x11, 0x13:
		_, err = read_uleb32(r)
		if err != .None { return op, err }
		_, err = read_uleb32(r)
	case 0x1C:
		cnt, cerr := read_uleb32(r)
		if cerr != .None { return op, cerr }
		for _ in 0 ..< cnt {
			err = skip_valtype(r)
			if err != .None { return op, err }
		}
	case 0x1F:
		err = walk_blocktype(r)
		if err != .None { return op, err }
		n_clauses, cerr := read_uleb32(r)
		if cerr != .None { return op, cerr }
		for _ in 0 ..< n_clauses {
			kind, kerr := read_byte(r)
			if kerr != .None { return op, kerr }
			switch kind {
			case 0x00, 0x01:
				_, err = read_uleb32(r)
				if err != .None { return op, err }
				_, err = read_uleb32(r)
				if err != .None { return op, err }
			case 0x02, 0x03:
				_, err = read_uleb32(r)
				if err != .None { return op, err }
			case:
				return op, unsupported_sub_opcode(op, u32(kind))
			}
		}
	case 0x28 ..= 0x3E:
		err = skip_memarg(r)
	case 0x41:
		_, err = read_sleb32(r)
	case 0x42:
		_, err = read_sleb64(r)
	case 0x43:
		_, err = read_bytes(r, 4)
	case 0x44:
		_, err = read_bytes(r, 8)
	case 0x45 ..= 0xC4:
	case 0xFB:
		err = walk_gc_instruction(r, nil, nil, nil)
	case 0xFC:
		sub, serr := read_uleb32(r)
		if serr != .None { return op, serr }
		switch sub {
		case 0 ..= 7:
		case 8, 10, 12, 14:
			_, err = read_uleb32(r)
			if err != .None { return op, err }
			_, err = read_uleb32(r)
		case 9, 11, 13, 15, 16, 17:
			_, err = read_uleb32(r)
		case:
			return op, unsupported_sub_opcode(op, sub)
		}
	case 0xFD:
		sub, serr := read_uleb32(r)
		if serr != .None { return op, serr }
		switch sub {
		case 0x00 ..= 0x0B, 0x5C, 0x5D:
			err = skip_memarg(r)
		case 0x0C, 0x0D:
			_, err = read_bytes(r, 16)
		case 0x15 ..= 0x22:
			_, err = read_byte(r)
		case 0x54 ..= 0x5B:
			err = skip_memarg(r)
			if err != .None { return op, err }
			_, err = read_byte(r)
		case 0x0E ..= 0x14, 0x23 ..= 0x53, 0x5E ..= 0x114:
		case:
			return op, unsupported_sub_opcode(op, sub)
		}
	case 0xFE:
		sub, serr := read_uleb32(r)
		if serr != .None { return op, serr }
		switch sub {
		case 0x03:
			_, err = read_byte(r)
		case 0x00 ..= 0x02, 0x10 ..= 0x4E:
			err = skip_memarg(r)
		case 0x4F ..= 0x71:
			err = walk_ref_atomic(r, sub, nil, nil, nil)
		case:
			return op, unsupported_sub_opcode(op, sub)
		}
	case:
		return op, unsupported_opcode(op)
	}
	return op, err
}

// Walk a WebAssembly expression starting at `r.pos` until the matching `end` (0x0B)
// at depth 0. Works for both function bodies (after locals) and const expressions.
walk_expr :: proc(
	r: ^Reader,
	refs: ^Expr_Refs = nil,
	remap: ^Index_Remap = nil,
	out: ^[dynamic]u8 = nil,
) -> Error {
	depth := 1
	for depth > 0 {
		inst_start := r.pos
		op, err := read_byte(r)
		if err != .None { return err }

		rewritten := false

		switch op {
		case 0x00, 0x01, 0x05, 0x0A, 0x0F, 0x19, 0x1A, 0x1B, 0xD1, 0xD3, 0xD4:
			// unreachable, nop, else, throw_ref, return, catch_all, drop, select, ref.is_null, ref.eq, ref.as_non_null

		case 0x0B: // end
			depth -= 1

		case 0x02, 0x03, 0x04, 0x06: // block, loop, if, try (legacy EH)
			depth += 1
			rewritten = out != nil && remap != nil && len(remap.type_map) > 0
			if rewritten { write_byte(out, op) }
			berr := walk_blocktype(r, &refs.type_refs if refs != nil else nil, remap.type_map if remap != nil else nil, out if rewritten else nil)
			if berr != .None { return berr }

		case 0x07, 0x08: // catch <tagidx>, throw <tagidx>
			tgidx, tgerr := read_uleb32(r)
			if tgerr != .None { return tgerr }
			if refs != nil { append(&refs.tags, tgidx) }
			if out != nil && remap != nil && len(remap.tag_map) > 0 {
				write_byte(out, op)
				write_uleb32(out, map_idx(remap.tag_map, tgidx))
				rewritten = true
			}

		case 0x18: // delegate <labelidx> (legacy EH: closes innermost `try` block instead of `end`)
			depth -= 1
			_, err = read_uleb32(r)
			if err != .None { return err }

		case 0x1F: // try_table <blocktype> <vec(catch_clause)> (modern EH)
			depth += 1
			need_rewrite := out != nil && remap != nil && (len(remap.type_map) > 0 || len(remap.tag_map) > 0)
			if need_rewrite {
				write_byte(out, 0x1F)
				rewritten = true
			}
			berr := walk_blocktype(r, &refs.type_refs if refs != nil else nil, remap.type_map if remap != nil else nil, out if need_rewrite else nil)
			if berr != .None { return berr }
			n_clauses, cerr := read_uleb32(r)
			if cerr != .None { return cerr }
			if need_rewrite { write_uleb32(out, n_clauses) }
			for _ in 0 ..< n_clauses {
				kind, kerr := read_byte(r)
				if kerr != .None { return kerr }
				switch kind {
				case 0x00, 0x01: // catch <tagidx> <labelidx>, catch_ref <tagidx> <labelidx>
					tg, tgerr := read_uleb32(r)
					if tgerr != .None { return tgerr }
					lbl, lerr := read_uleb32(r)
					if lerr != .None { return lerr }
					if refs != nil { append(&refs.tags, tg) }
					if need_rewrite {
						write_byte(out, kind)
						write_uleb32(out, map_idx(remap.tag_map, tg))
						write_uleb32(out, lbl)
					}
				case 0x02, 0x03: // catch_all <labelidx>, catch_all_ref <labelidx>
					lbl, lerr := read_uleb32(r)
					if lerr != .None { return lerr }
					if need_rewrite {
						write_byte(out, kind)
						write_uleb32(out, lbl)
					}
				case:
					return unsupported_sub_opcode(op, u32(kind))
				}
			}

		case 0x09, 0x0C, 0x0D, 0xD5, 0xD6: // rethrow, br, br_if, br_on_null, br_on_non_null
			_, err = read_uleb32(r)
			if err != .None { return err }

		case 0x0E: // br_table
			cnt, cerr := read_uleb32(r)
			if cerr != .None { return cerr }
			for _ in 0 ..< cnt {
				_, err = read_uleb32(r)
				if err != .None { return err }
			}
			_, err = read_uleb32(r) // default label
			if err != .None { return err }

		case 0x10, 0x12: // call, return_call
			fidx, ferr := read_uleb32(r)
			if ferr != .None { return ferr }
			if refs != nil { append(&refs.calls, fidx) }
			if out != nil && remap != nil && len(remap.func_map) > 0 {
				write_byte(out, op)
				write_uleb32(out, map_idx(remap.func_map, fidx))
				rewritten = true
			}

		case 0x11, 0x13: // call_indirect, return_call_indirect
			tidx, terr := read_uleb32(r)
			if terr != .None { return terr }
			tbl, tberr := read_uleb32(r)
			if tberr != .None { return tberr }
			if refs != nil {
				append(&refs.indirect_calls, Indirect_Call_Ref{type_idx = tidx, table_idx = tbl})
				append(&refs.type_refs, tidx)
			}
			if out != nil && remap != nil {
				did_devirt := false
				if int(tbl) < len(remap.devirt) && int(tidx) < len(remap.canon_type) {
					cs := remap.canon_type[tidx]
					if int(cs) < len(remap.devirt[tbl]) && remap.devirt[tbl][cs].enabled {
						dt := remap.devirt[tbl][cs]
						call_op: u8 = 0x10 if op == 0x11 else 0x12
						if dt.unchecked {
							write_byte(out, 0x1A) // drop index
							write_byte(out, call_op)
							write_uleb32(out, dt.func_idx)
						} else {
							// Guarded 100% trap-preserving devirtualization via multi-value `if (type $t)`:
							// stack before: [args..., idx]
							// i32.const slot; i32.eq; if (type $t) call $f else unreachable end
							write_byte(out, 0x41) // i32.const
							write_sleb32(out, i32(dt.slot))
							write_byte(out, 0x46) // i32.eq
							write_byte(out, 0x04) // if
							write_sleb33(out, i64(map_idx(remap.type_map, tidx)))
							write_byte(out, call_op)
							write_uleb32(out, dt.func_idx)
							write_byte(out, 0x05) // else
							write_byte(out, 0x00) // unreachable
							write_byte(out, 0x0B) // end
						}
						if remap.devirt_sites != nil {
							remap.devirt_sites^ += 1
						}
						did_devirt = true
						rewritten = true
					}
				}
				if !did_devirt && (len(remap.type_map) > 0 || len(remap.table_map) > 0) {
					write_byte(out, op)
					write_uleb32(out, map_idx(remap.type_map, tidx))
					write_uleb32(out, map_idx(remap.table_map, tbl))
					rewritten = true
				}
			}

		case 0x14, 0x15: // call_ref, return_call_ref
			tidx, terr := read_uleb32(r)
			if terr != .None { return terr }
			if refs != nil { append(&refs.type_refs, tidx) }
			if out != nil && remap != nil && len(remap.type_map) > 0 {
				write_byte(out, op)
				write_uleb32(out, map_idx(remap.type_map, tidx))
				rewritten = true
			}

		case 0x1C: // typed select
			cnt, cerr := read_uleb32(r)
			if cerr != .None { return cerr }
			need_rewrite := out != nil && remap != nil && len(remap.type_map) > 0
			if need_rewrite {
				write_byte(out, 0x1C)
				write_uleb32(out, cnt)
				rewritten = true
			}
			for _ in 0 ..< cnt {
				verr := walk_valtype(r, &refs.type_refs if refs != nil else nil, remap.type_map if remap != nil else nil, out if need_rewrite else nil)
				if verr != .None { return verr }
			}

		case 0x20, 0x21, 0x22: // local.get, local.set, local.tee
			_, err = read_uleb32(r)
			if err != .None { return err }

		case 0x23, 0x24: // global.get, global.set
			gidx, gerr := read_uleb32(r)
			if gerr != .None { return gerr }
			if refs != nil { append(&refs.globals, gidx) }
			if out != nil && remap != nil && len(remap.global_map) > 0 {
				write_byte(out, op)
				write_uleb32(out, map_idx(remap.global_map, gidx))
				rewritten = true
			}

		case 0x25, 0x26: // table.get, table.set
			tbl, tberr := read_uleb32(r)
			if tberr != .None { return tberr }
			if refs != nil { append(&refs.table_escapes, tbl) }
			if out != nil && remap != nil && len(remap.table_map) > 0 {
				write_byte(out, op)
				write_uleb32(out, map_idx(remap.table_map, tbl))
				rewritten = true
			}

		case 0x28 ..= 0x3E: // memory loads & stores
			ma, merr := read_memarg(r)
			if merr != .None { return merr }
			if out != nil && remap != nil && len(remap.mem_map) > 0 {
				ma.mem_idx = map_idx(remap.mem_map, ma.mem_idx)
				write_byte(out, op)
				write_memarg(out, ma)
				rewritten = true
			}

		case 0x3F, 0x40: // memory.size, memory.grow
			mi, merr := read_uleb32(r)
			if merr != .None { return merr }
			if out != nil && remap != nil && len(remap.mem_map) > 0 {
				write_byte(out, op)
				write_uleb32(out, map_idx(remap.mem_map, mi))
				rewritten = true
			}

		case 0x41: // i32.const
			_, err = read_sleb32(r)
			if err != .None { return err }

		case 0x42: // i64.const
			_, err = read_sleb64(r)
			if err != .None { return err }

		case 0x43: // f32.const
			_, err = read_bytes(r, 4)
			if err != .None { return err }

		case 0x44: // f64.const
			_, err = read_bytes(r, 8)
			if err != .None { return err }

		case 0x45 ..= 0xC4:
			// Numeric ops, comparisons, conversions, sign-extension ops (0xC0..0xC4): no immediates.

		case 0xD0: // ref.null
			rewritten = out != nil && remap != nil && len(remap.type_map) > 0
			if rewritten { write_byte(out, op) }
			herr := walk_heaptype(r, &refs.type_refs if refs != nil else nil, remap.type_map if remap != nil else nil, out if rewritten else nil)
			if herr != .None { return herr }

		case 0xD2: // ref.func
			fidx, ferr := read_uleb32(r)
			if ferr != .None { return ferr }
			if refs != nil { append(&refs.ref_funcs, fidx) }
			if out != nil && remap != nil && len(remap.func_map) > 0 {
				write_byte(out, op)
				write_uleb32(out, map_idx(remap.func_map, fidx))
				rewritten = true
			}

		case 0xFB: // WasmGC
			rewritten = out != nil && remap != nil
			gerr := walk_gc_instruction(r, refs, remap, out if rewritten else nil)
			if gerr != .None { return gerr }

		case 0xFC: // saturating truncations + bulk memory + table ops
			sub, serr := read_uleb32(r)
			if serr != .None { return serr }
			switch sub {
			case 0 ..= 7: // i32/i64.trunc_sat_f32/f64_s/u: no immediates
			case 8: // memory.init dataidx memidx
				didx, derr := read_uleb32(r)
				if derr != .None { return derr }
				midx, merr := read_uleb32(r)
				if merr != .None { return merr }
				if refs != nil { append(&refs.data_refs, didx) }
				if out != nil && remap != nil && (len(remap.data_map) > 0 || len(remap.mem_map) > 0) {
					write_byte(out, 0xFC)
					write_uleb32(out, sub)
					write_uleb32(out, map_idx(remap.data_map, didx))
					write_uleb32(out, map_idx(remap.mem_map, midx))
					rewritten = true
				}
			case 9: // data.drop dataidx
				didx, derr := read_uleb32(r)
				if derr != .None { return derr }
				if refs != nil { append(&refs.data_refs, didx) }
				if out != nil && remap != nil && len(remap.data_map) > 0 {
					write_byte(out, 0xFC)
					write_uleb32(out, sub)
					write_uleb32(out, map_idx(remap.data_map, didx))
					rewritten = true
				}
			case 10: // memory.copy dst src
				dst, derr := read_uleb32(r)
				if derr != .None { return derr }
				src, serr2 := read_uleb32(r)
				if serr2 != .None { return serr2 }
				if out != nil && remap != nil && len(remap.mem_map) > 0 {
					write_byte(out, 0xFC)
					write_uleb32(out, sub)
					write_uleb32(out, map_idx(remap.mem_map, dst))
					write_uleb32(out, map_idx(remap.mem_map, src))
					rewritten = true
				}
			case 11: // memory.fill memidx
				mi, merr := read_uleb32(r)
				if merr != .None { return merr }
				if out != nil && remap != nil && len(remap.mem_map) > 0 {
					write_byte(out, 0xFC)
					write_uleb32(out, sub)
					write_uleb32(out, map_idx(remap.mem_map, mi))
					rewritten = true
				}
			case 12: // table.init elemidx tableidx
				eidx, eerr := read_uleb32(r)
				if eerr != .None { return eerr }
				tidx, terr := read_uleb32(r)
				if terr != .None { return terr }
				if refs != nil {
					append(&refs.elem_refs, eidx)
					append(&refs.table_inits, Table_Init_Ref{elem_idx = eidx, table_idx = tidx})
				}
				if out != nil && remap != nil && (len(remap.elem_map) > 0 || len(remap.table_map) > 0) {
					write_byte(out, 0xFC)
					write_uleb32(out, sub)
					write_uleb32(out, map_idx(remap.elem_map, eidx))
					write_uleb32(out, map_idx(remap.table_map, tidx))
					rewritten = true
				}
			case 13: // elem.drop elemidx
				eidx, eerr := read_uleb32(r)
				if eerr != .None { return eerr }
				if refs != nil { append(&refs.elem_refs, eidx) }
				if out != nil && remap != nil && len(remap.elem_map) > 0 {
					write_byte(out, 0xFC)
					write_uleb32(out, sub)
					write_uleb32(out, map_idx(remap.elem_map, eidx))
					rewritten = true
				}
			case 14: // table.copy dst src
				dst, derr := read_uleb32(r)
				if derr != .None { return derr }
				src, serr2 := read_uleb32(r)
				if serr2 != .None { return serr2 }
				if refs != nil {
					append(&refs.table_escapes, dst)
					append(&refs.table_escapes, src)
				}
				if out != nil && remap != nil && len(remap.table_map) > 0 {
					write_byte(out, 0xFC)
					write_uleb32(out, sub)
					write_uleb32(out, map_idx(remap.table_map, dst))
					write_uleb32(out, map_idx(remap.table_map, src))
					rewritten = true
				}
			case 15, 16, 17: // table.grow, table.size, table.fill
				tbl, terr := read_uleb32(r)
				if terr != .None { return terr }
				if refs != nil && (sub == 15 || sub == 17) {
					append(&refs.table_escapes, tbl)
				}
				if out != nil && remap != nil && len(remap.table_map) > 0 {
					write_byte(out, 0xFC)
					write_uleb32(out, sub)
					write_uleb32(out, map_idx(remap.table_map, tbl))
					rewritten = true
				}
			case:
				return unsupported_sub_opcode(op, sub)
			}

		case 0xFD: // SIMD v128
			sub, serr := read_uleb32(r)
			if serr != .None { return serr }
			switch sub {
			case 0x00 ..= 0x0B, 0x5C, 0x5D:
				ma, merr := read_memarg(r)
				if merr != .None { return merr }
				if out != nil && remap != nil && len(remap.mem_map) > 0 {
					ma.mem_idx = map_idx(remap.mem_map, ma.mem_idx)
					write_byte(out, 0xFD)
					write_uleb32(out, sub)
					write_memarg(out, ma)
					rewritten = true
				}
			case 0x0C, 0x0D: // v128.const, i8x16.shuffle
				_, err = read_bytes(r, 16)
				if err != .None { return err }
			case 0x15 ..= 0x22: // extract_lane / replace_lane
				_, err = read_byte(r)
				if err != .None { return err }
			case 0x54 ..= 0x5B: // v128.load/store_lane
				ma, merr := read_memarg(r)
				if merr != .None { return merr }
				lane, lerr := read_byte(r)
				if lerr != .None { return lerr }
				if out != nil && remap != nil && len(remap.mem_map) > 0 {
					ma.mem_idx = map_idx(remap.mem_map, ma.mem_idx)
					write_byte(out, 0xFD)
					write_uleb32(out, sub)
					write_memarg(out, ma)
					write_byte(out, lane)
					rewritten = true
				}
			case 0x0E ..= 0x14, 0x23 ..= 0x53, 0x5E ..= 0x114:
				// No immediates.
			case:
				return unsupported_sub_opcode(op, sub)
			}

		case 0xFE: // Atomics / Threads
			sub, serr := read_uleb32(r)
			if serr != .None { return serr }
			switch sub {
			case 0x03: // atomic.fence
				_, err = read_byte(r)
				if err != .None { return err }
			case 0x00 ..= 0x02, 0x10 ..= 0x4E:
				ma, merr := read_memarg(r)
				if merr != .None { return merr }
				if out != nil && remap != nil && len(remap.mem_map) > 0 {
					ma.mem_idx = map_idx(remap.mem_map, ma.mem_idx)
					write_byte(out, 0xFE)
					write_uleb32(out, sub)
					write_memarg(out, ma)
					rewritten = true
				}
			case 0x4F ..= 0x71: // atomic access to globals, tables, structs and arrays
				rewritten = out != nil && remap != nil
				aerr := walk_ref_atomic(r, sub, refs, remap, out if rewritten else nil)
				if aerr != .None { return aerr }
			case:
				return unsupported_sub_opcode(op, sub)
			}

		case:
			return unsupported_opcode(op)
		}

		if out != nil && !rewritten {
			write_bytes(out, r.data[inst_start : r.pos])
		}
	}
	return .None
}

// Parse local declarations prefix of a function body, returning the byte offset
// immediately after the locals vector (where instructions begin).
skip_locals :: proc(body: []u8) -> (expr_offset: int, err: Error) {
	r := reader_init(body)
	if e := walk_locals(&r); e != .None { return 0, e }
	return r.pos, .None
}

// Scan an entire function body (locals + expression), returning all references.
scan_code_body :: proc(body: []u8, refs: ^Expr_Refs) -> Error {
	r := reader_init(body)
	walk_locals(&r, &refs.type_refs) or_return
	walk_expr(&r, refs, nil, nil) or_return
	if r.pos != len(body) {
		return .Unexpected_End
	}
	return .None
}

// Rewrite a function body: the type indices of its locals and every index in its expression.
// Without a type map the locals keep their bytes.
rewrite_code_body :: proc(body: []u8, remap: ^Index_Remap, allocator := context.allocator) -> ([]u8, Error) {
	out := make([dynamic]u8, 0, len(body), allocator)
	r := reader_init(body)
	err: Error
	if len(remap.type_map) > 0 {
		err = walk_locals(&r, nil, remap.type_map, &out)
	} else {
		err = walk_locals(&r)
		write_bytes(&out, body[:r.pos])
	}
	if err == .None { err = walk_expr(&r, nil, remap, &out) }
	if err != .None {
		delete(out)
		return nil, err
	}
	if r.pos != len(body) {
		delete(out)
		return nil, .Unexpected_End
	}
	return out[:], .None
}

// Rewrite a constant expression (global init, elem offset/expr, data offset).
rewrite_const_expr :: proc(expr: []u8, remap: ^Index_Remap, allocator := context.allocator) -> ([]u8, Error) {
	out := make([dynamic]u8, 0, len(expr), allocator)
	r := reader_init(expr)
	err := walk_expr(&r, nil, remap, &out)
	if err != .None {
		delete(out)
		return nil, err
	}
	if r.pos != len(expr) {
		delete(out)
		return nil, .Unexpected_End
	}
	return out[:], .None
}

// Evaluate a pure constant i32 expression (including Extended Const Expressions:
// i32.const, i32.add, i32.sub, i32.mul). Returns (val, true) if purely constant.
eval_const_i32_expr :: proc(expr: []u8) -> (i32, bool) {
	r := reader_init(expr)
	stack: [32]i32
	sp := 0
	for {
		op, err := read_byte(&r)
		if err != .None { return 0, false }
		switch op {
		case 0x0B: // end
			if r.pos != len(expr) || sp != 1 { return 0, false }
			return stack[0], true
		case 0x41: // i32.const
			v, e := read_sleb32(&r)
			if e != .None || sp >= len(stack) { return 0, false }
			stack[sp] = v
			sp += 1
		case 0x6A: // i32.add
			if sp < 2 { return 0, false }
			stack[sp - 2] = i32(u32(stack[sp - 2]) + u32(stack[sp - 1]))
			sp -= 1
		case 0x6B: // i32.sub
			if sp < 2 { return 0, false }
			stack[sp - 2] = i32(u32(stack[sp - 2]) - u32(stack[sp - 1]))
			sp -= 1
		case 0x6C: // i32.mul
			if sp < 2 { return 0, false }
			stack[sp - 2] = i32(u32(stack[sp - 2]) * u32(stack[sp - 1]))
			sp -= 1
		case:
			return 0, false
		}
	}
}

// Parse a global-relative i32 active offset expression:
//   - `global.get $g; end`                          -> (g, 0, true)
//   - `global.get $g; i32.const $c; i32.add; end`   -> (g, c, true)
//   - `i32.const $c; global.get $g; i32.add; end`   -> (g, c, true)
eval_global_rel_i32_expr :: proc(expr: []u8) -> (gidx: u32, off: i32, ok: bool) {
	r := reader_init(expr)
	op0, e0 := read_byte(&r)
	if e0 != .None { return 0, 0, false }

	if op0 == 0x23 { // global.get $g ...
		g, eg := read_uleb32(&r)
		if eg != .None { return 0, 0, false }
		op1, e1 := read_byte(&r)
		if e1 != .None { return 0, 0, false }
		if op1 == 0x0B && r.pos == len(expr) {
			return g, 0, true
		}
		if op1 == 0x41 { // i32.const $c; i32.add; end
			c, ec := read_sleb32(&r)
			if ec != .None { return 0, 0, false }
			op2, e2 := read_byte(&r)
			op3, e3 := read_byte(&r)
			if e2 == .None && e3 == .None && op2 == 0x6A && op3 == 0x0B && r.pos == len(expr) {
				return g, c, true
			}
		}
		return 0, 0, false
	}

	if op0 == 0x41 { // i32.const $c; global.get $g; i32.add; end
		c, ec := read_sleb32(&r)
		if ec != .None { return 0, 0, false }
		op1, e1 := read_byte(&r)
		if e1 != .None || op1 != 0x23 { return 0, 0, false }
		g, eg := read_uleb32(&r)
		if eg != .None { return 0, 0, false }
		op2, e2 := read_byte(&r)
		op3, e3 := read_byte(&r)
		if e2 == .None && e3 == .None && op2 == 0x6A && op3 == 0x0B && r.pos == len(expr) {
			return g, c, true
		}
	}
	return 0, 0, false
}
