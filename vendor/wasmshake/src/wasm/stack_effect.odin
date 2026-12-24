package wasm

// How many operands an instruction takes and leaves, for passes that have to know whether a stretch of
// code reaches below its own operands. Control instructions are the caller's (their effect depends on
// the labels around them); `known` is false for what this table leaves out (most SIMD, descriptors).

Stack_Effect :: struct {
	pops, pushes: int,
	known:        bool,
}

@(private = "file")
vec_len :: proc(types: []u8) -> int {
	r := reader_init(types)
	n := 0
	for r.pos < len(types) {
		if skip_valtype(&r) != .None { return n }
		n += 1
	}
	return n
}

func_type_counts :: proc(m: ^Module, ti: u32) -> (params, results: int) {
	if int(ti) >= len(m.types) { return 0, 0 }
	return vec_len(m.types[ti].params), vec_len(m.types[ti].results)
}

struct_field_count :: proc(m: ^Module, ti: u32) -> int {
	if int(ti) >= len(m.types) || m.types[ti].kind != .Struct { return 0 }
	r := reader_init(m.types[ti].raw[m.types[ti].comp_off + 1:])
	n, _ := read_uleb32(&r)
	return int(n)
}

// `inst` is one whole instruction, `op` its first byte.
stack_effect :: proc(m: ^Module, op: u8, inst: []u8) -> Stack_Effect {
	r := reader_init(inst[1:])
	e :: proc(pops, pushes: int) -> Stack_Effect { return {pops, pushes, true} }
	switch op {
	case 0x01: return e(0, 0)
	case 0x10:
		f, _ := read_uleb32(&r)
		ti, _ := func_type_index(m, f)
		return e(func_type_counts(m, ti))
	case 0x11, 0x14: // call_indirect takes the index, call_ref the function
		ti, _ := read_uleb32(&r)
		p, q := func_type_counts(m, ti)
		return e(p + 1, q)
	case 0x1A: return e(1, 0)
	case 0x1B, 0x1C: return e(3, 1)
	case 0x20, 0x23, 0x3F, 0x41, 0x42, 0x43, 0x44, 0xD0, 0xD2: return e(0, 1)
	case 0x21, 0x24: return e(1, 0)
	case 0x22, 0x25, 0x40, 0x28 ..= 0x35, 0x45, 0x50, 0x67 ..= 0x69, 0x79 ..= 0x7B, 0x8B ..= 0x91, 0x99 ..= 0x9F, 0xA7 ..= 0xC4, 0xD1, 0xD4: return e(1, 1)
	case 0x26, 0x36 ..= 0x3E: return e(2, 0)
	case 0x46 ..= 0x4F, 0x51 ..= 0x66, 0x6A ..= 0x78, 0x7C ..= 0x8A, 0x92 ..= 0x98, 0xA0 ..= 0xA6, 0xD3: return e(2, 1)
	case 0xFB:
		sub, _ := read_uleb32(&r)
		switch sub {
		case 0:
			ti, _ := read_uleb32(&r)
			return e(struct_field_count(m, ti), 1)
		case 1: return e(0, 1)
		case 2, 3, 4, 7, 15, 20 ..= 23, 26 ..= 31: return e(1, 1)
		case 5: return e(2, 0)
		case 6, 9, 10, 11, 12, 13: return e(2, 1)
		case 8:
			_, _ = read_uleb32(&r)
			n, _ := read_uleb32(&r)
			return e(int(n), 1)
		case 14: return e(3, 0)
		case 16, 18, 19: return e(4, 0)
		case 17: return e(5, 0)
		}
	case 0xFC:
		sub, _ := read_uleb32(&r)
		switch sub {
		case 0 ..= 7: return e(1, 1)
		case 8, 10, 11, 12, 14, 17: return e(3, 0)
		case 9, 13: return e(0, 0)
		case 15: return e(2, 1)
		case 16: return e(0, 1)
		}
	case 0xFD:
		sub, _ := read_uleb32(&r)
		switch sub {
		case 0 ..= 10, 15 ..= 20, 92, 93: return e(1, 1)
		case 11: return e(2, 0)
		case 12: return e(0, 1)
		}
	case 0xFE:
		sub, _ := read_uleb32(&r)
		switch sub {
		case 0: return e(2, 1)
		case 1, 2: return e(3, 1)
		case 3: return e(0, 0)
		case 0x10 ..= 0x16: return e(1, 1)
		case 0x17 ..= 0x1D: return e(2, 0)
		case 0x1E ..= 0x47: return e(2, 1)
		case 0x48 ..= 0x4E: return e(3, 1)
		}
	}
	return {}
}
