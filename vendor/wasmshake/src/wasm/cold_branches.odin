package wasm

import "core:slice"

// Cold branches: the arms of functions a recording ran that the recording skipped, and what the module
// would weigh with them in another one. Only measured here. Three modules come out of it:
//   gross  every cold arm is an `unreachable`: the bound no way of moving them can pass
//   net    each arm that can move is the call that would reach it: the locals it reads as arguments, the
//          ones it leaves behind as results, then the exit it took. Valid, and it traps on the call.
//   closed the net one without what only the moved arms named, plus the exports they would need

Cold_Report :: struct {
	code_bytes, ran_funcs, ran_bytes: int,
	sites, ran_sites:                 int,
	cold_arms, cold_bytes:            int,
	arms_by_size, bytes_by_size:      [8]int, // under 8, 16, 32, 64, 128, 256, 512 bytes, and larger
	moved_arms, moved_bytes:          int,    // of the net module
	left_bytes:                       int,    // the calls in their place
	args, results:                    int,
	signatures:                       int,
	stays:                            [Arm_Stays]int, // bytes of cold arms (outermost) that cannot move, by reason
	exports:                          int,
}

Arm_Stays :: enum { Moves, Small, Operands, Exits, Unknown_Op }

@(private = "file")
Label :: struct {
	op:              u8, // what opened it; 0 for the function's own
	params, results: []u8, // value types
	height:          int, // operands under it, counted from where the walk began
}

@(private = "file")
block_types :: proc(m: ^Module, inst: []u8) -> (params, results: []u8) {
	t := inst[1:]
	if t[0] == 0x40 { return nil, nil }
	if t[0] & 0xC0 == 0x40 {
		r := reader_init(t)
		_ = walk_valtype(&r)
		return nil, t[:r.pos]
	}
	r := reader_init(t)
	idx, _ := read_sleb33(&r)
	if idx < 0 || int(idx) >= len(m.types) { return nil, nil }
	return m.types[idx].params, m.types[idx].results
}

@(private = "file")
type_list :: proc(types: []u8, out: ^[dynamic][]u8) {
	r := reader_init(types)
	for r.pos < len(types) {
		start := r.pos
		if walk_valtype(&r) != .None { return }
		append(out, types[start:r.pos])
	}
}

@(private = "file")
count_types :: proc(types: []u8) -> int {
	r := reader_init(types)
	n := 0
	for r.pos < len(types) { if walk_valtype(&r) != .None { break }; n += 1 }
	return n
}

// The labels an instruction can jump to, as written.
@(private = "file")
jump_labels :: proc(op: u8, inst: []u8, out: ^[dynamic]u32) {
	r := reader_init(inst[1:])
	switch op {
	case 0x0C, 0x0D, 0xD5, 0xD6:
		l, _ := read_uleb32(&r)
		append(out, l)
	case 0x0E:
		n, _ := read_uleb32(&r)
		for _ in 0 ..= n { l, _ := read_uleb32(&r); append(out, l) }
	case 0xFB:
		sub, _ := read_uleb32(&r)
		if sub == 24 || sub == 25 || sub == 37 || sub == 38 {
			_, _ = read_byte(&r)
			l, _ := read_uleb32(&r)
			append(out, l)
		}
	}
}

@(private = "file")
Exit :: enum { Falls, Returns, Jumps }

@(private = "file")
Arm :: struct {
	reads, writes: [dynamic]u32, // locals: read before the arm surely wrote them; written
	sure:          [dynamic]u32, // written on every way through, first thing
	falls:         bool,
	returns:       bool,
	labels:        [dynamic]u32, // outer labels it jumps to, from the arm's own level (0: the block around it)
	leaves:        int, // operands at its end, when it falls through
	stays:         Arm_Stays,
}

@(private = "file")
has :: proc(xs: []u32, x: u32) -> bool { return slice.contains(xs, x) }
@(private = "file")
add :: proc(xs: ^[dynamic]u32, x: u32) { if !has(xs[:], x) { append(xs, x) } }

@(private = "file")
analyze_arm :: proc(m: ^Module, code: []u8, outer: []Label, n_results: int) -> (a: Arm, err: Error) {
	Frame :: struct { op: u8, params, results, height, sure: int }
	frames := make([dynamic]Frame)
	assigned := make([dynamic]u32)
	h := 0
	dead := false // the rest of this block is never reached
	arity :: proc(frames: []Frame, outer: []Label, l: u32) -> int {
		if int(l) < len(frames) {
			f := frames[len(frames) - 1 - int(l)]
			return f.params if f.op == 0x03 else f.results
		}
		o := outer[len(outer) - 1 - (int(l) - len(frames))]
		return count_types(o.params if o.op == 0x03 else o.results)
	}
	take :: proc(a: ^Arm, h: ^int, n: int, base: int) { h^ -= n; if h^ < base { a.stays = .Operands } }
	r := reader_init(code)
	labels := make([dynamic]u32)
	for r.pos < len(code) {
		at := r.pos
		op := step_instruction(&r) or_return
		inst := code[at:r.pos]
		base := frames[len(frames) - 1].height if len(frames) > 0 else 0
		if dead {
			// Only the block structure matters here.
			switch op {
			case 0x02, 0x03, 0x04, 0x06, 0x1F: skip_to_end(&r) or_return; continue
			case 0x05, 0x07, 0x19, 0x0B, 0x18:
			case: continue
			}
		}
		clear(&labels)
		jump_labels(op, inst, &labels)
		if op == 0x1F { // its catches jump from outside the block it opens
			tr := reader_init(inst[1:])
			walk_blocktype(&tr) or_return
			n := read_uleb32(&tr) or_return
			for _ in 0 ..< n {
				kind := read_byte(&tr) or_return
				if kind < 2 { _ = read_uleb32(&tr) or_return }
				l := read_uleb32(&tr) or_return
				if int(l) >= len(frames) { a.stays = .Exits }
			}
		}
		for l in labels {
			if int(l) >= len(frames) { add(&a.labels, l - u32(len(frames))) }
		}
		switch op {
		case 0x00: dead = true
		case 0x02, 0x03, 0x06, 0x1F, 0x04:
			p, q := block_types(m, inst)
			np, nq := count_types(p), count_types(q)
			take(&a, &h, np + (1 if op == 0x04 else 0), base)
			append(&frames, Frame{op, np, nq, h, len(assigned)})
			h += np
		case 0x05, 0x07, 0x19:
			if len(frames) == 0 { a.stays = .Exits; return a, .None } // the arm ends before its delimiter
			f := frames[len(frames) - 1]
			resize(&assigned, f.sure)
			h = f.height + (f.params if op == 0x05 else 0)
			if op == 0x07 {
				tr := reader_init(inst[1:])
				tag := read_uleb32(&tr) or_return
				h += tag_param_count(m, tag)
			}
			dead = false
		case 0x0B, 0x18:
			if len(frames) == 0 { a.stays = .Exits; return a, .None }
			f := pop(&frames)
			resize(&assigned, f.sure)
			h = f.height + f.results
			dead = false
		case 0x0C, 0x0E:
			most := 0
			for l in labels { most = max(most, arity(frames[:], outer, l)) }
			take(&a, &h, most + (1 if op == 0x0E else 0), base)
			dead = true
		case 0x0D:
			take(&a, &h, 1, base)
			n := arity(frames[:], outer, labels[0])
			take(&a, &h, n, base); h += n
		case 0xD5, 0xD6:
			n := arity(frames[:], outer, labels[0])
			take(&a, &h, 1, base)
			if op == 0xD6 { n -= 1 }
			take(&a, &h, n, base); h += n
			if op == 0xD5 { h += 1 }
		case 0x0F: take(&a, &h, n_results, base); a.returns = true; dead = true
		case 0x12, 0x13, 0x15: // tail calls: the arm returns what they return
			call_op: u8 = 0x10 if op == 0x12 else 0x11 if op == 0x13 else 0x14
			e := stack_effect(m, call_op, inst)
			take(&a, &h, e.pops, base)
			a.returns = true
			dead = true
		case 0x08:
			tr := reader_init(inst[1:])
			tag := read_uleb32(&tr) or_return
			take(&a, &h, tag_param_count(m, tag), base)
			dead = true
		case 0x0A: take(&a, &h, 1, base); dead = true
		case 0x09: a.stays = .Exits; dead = true // rethrow names a catch around it
		case 0x20, 0x21, 0x22:
			lr := reader_init(inst[1:])
			x := read_uleb32(&lr) or_return
			if op == 0x20 { if !has(assigned[:], x) { add(&a.reads, x) }; h += 1 } else {
				take(&a, &h, 1, base)
				if op == 0x22 { h += 1 }
				add(&a.writes, x)
				append(&assigned, x)
				if len(frames) == 0 && len(a.labels) == 0 && !a.returns { add(&a.sure, x) }
			}
		case:
			if len(labels) > 0 { // br_on_cast and its variants
				n := arity(frames[:], outer, labels[0])
				take(&a, &h, max(n, 1), base); h += max(n, 1)
				continue
			}
			e := stack_effect(m, op, inst)
			if !e.known { a.stays = .Unknown_Op; return a, .None }
			take(&a, &h, e.pops, base)
			h += e.pushes
		}
	}
	a.falls = !dead
	a.leaves = h
	return a, .None
}

@(private = "file")
skip_to_end :: proc(r: ^Reader) -> Error {
	depth := 1
	for depth > 0 {
		op := step_instruction(r) or_return
		switch op {
		case 0x02, 0x03, 0x04, 0x06, 0x1F: depth += 1
		case 0x0B, 0x18: depth -= 1
		}
	}
	return .None
}

@(private = "file")
tag_param_count :: proc(m: ^Module, tag: u32) -> int {
	ti: u32
	if tag < m.n_tag_imports {
		n: u32 = 0
		for imp in m.imports { if imp.kind == .Tag { if n == tag { ti = imp.type_idx }; n += 1 } }
	} else { ti = m.tags[tag - m.n_tag_imports].type_idx }
	p, _ := func_type_counts(m, ti)
	return p
}

// The call that stands for an arm, or why there is none. `initialized`: locals that may be read at the
// arm's start; `outside`: reads of each local in the whole function; `in_loop`: the arm can come again.
@(private = "file")
replace_arm :: proc(m: ^Module, code: []u8, outer: []Label, func_results: []u8, local_types: [][]u8, initialized: []bool, reads_in_func: []int, in_loop: bool,
                    find_type: proc(sigs: ^Signatures, key: []u8) -> u32, sigs: ^Signatures, ensure: u32, slot: int) -> (bytes: []u8, stays: Arm_Stays, n_args, n_results: int, err: Error) {
	a := analyze_arm(m, code, outer, count_types(func_results)) or_return
	if a.stays != .Moves { return nil, a.stays, 0, 0, .None }
	// What it writes and something else reads.
	inside := make(map[u32]int)
	r := reader_init(code)
	for r.pos < len(code) {
		at := r.pos
		op := step_instruction(&r) or_return
		if op == 0x20 { lr := reader_init(code[at + 1:r.pos]); x := read_uleb32(&lr) or_return; inside[x] += 1 }
	}
	goes_on := a.falls || len(a.labels) > 0
	outs := make([dynamic]u32)
	if goes_on {
		for x in a.writes {
			if !initialized[x] { continue } // a non-null local nothing outside can read before writing it
			if reads_in_func[x] > inside[x] || (in_loop && has(a.reads[:], x)) {
				append(&outs, x)
				if !has(a.sure[:], x) { add(&a.reads, x) }
			}
		}
	}
	exits := len(a.labels) + (1 if a.falls else 0) + (1 if a.returns else 0)
	// The values each exit carries.
	carried := make([dynamic][]u8)
	block := outer[len(outer) - 1]
	if a.falls {
		all := make([dynamic][]u8)
		type_list(block.results, &all)
		if a.leaves > len(all) { return nil, .Operands, 0, 0, .None }
		append(&carried, ..all[len(all) - a.leaves:])
	}
	with_values := a.falls && a.leaves > 0
	for l in a.labels {
		o := outer[len(outer) - 1 - int(l)]
		types := o.params if o.op == 0x03 else o.results
		if len(types) > 0 { with_values = true; type_list(types, &carried) }
	}
	if a.returns && len(func_results) > 0 { with_values = true; type_list(func_results, &carried) }
	if exits > 1 && with_values { return nil, .Exits, 0, 0, .None }

	sig := make([dynamic]u8)
	write_byte(&sig, 0x60)
	write_uleb32(&sig, u32(len(a.reads)))
	for x in a.reads { write_bytes(&sig, local_types[x]) }
	write_uleb32(&sig, u32(len(carried) + len(outs) + (1 if exits > 1 else 0)))
	if exits > 1 { write_byte(&sig, 0x7F) } // which exit
	for t in carried { write_bytes(&sig, t) }
	for x in outs { write_bytes(&sig, local_types[x]) }
	ti := find_type(sigs, sig[:])

	b := make([dynamic]u8)
	write_byte(&b, 0x10); write_uleb32(&b, ensure)
	for x in a.reads { write_byte(&b, 0x20); write_uleb32(&b, x) }
	write_byte(&b, 0x41); write_sleb32(&b, i32(slot))
	write_byte(&b, 0x13 if exits == 1 && a.returns else 0x11)
	write_uleb32(&b, ti)
	write_uleb32(&b, 0) // the split's table
	#reverse for x in outs { write_byte(&b, 0x21); write_uleb32(&b, x) }
	switch {
	case exits == 0: write_byte(&b, 0x00)
	case exits == 1 && len(a.labels) == 1: write_byte(&b, 0x0C); write_uleb32(&b, a.labels[0])
	case exits == 1:
	case exits == 2 && a.falls && len(a.labels) == 1: write_byte(&b, 0x0D); write_uleb32(&b, a.labels[0])
	case: // br_table over the exits, the function's label for a return; falling through leaves a block
		if a.falls { // the number stands under the block, so the block takes it
			write_byte(&b, 0x02); write_sleb33(&b, i64(find_type(sigs, []u8{0x60, 0x01, 0x7F, 0x00})))
		}
		over: u32 = 1 if a.falls else 0
		write_byte(&b, 0x0E)
		write_uleb32(&b, u32(exits - 1))
		n := 0
		for l in a.labels { write_uleb32(&b, l + over); n += 1 }
		if a.returns { write_uleb32(&b, u32(len(outer)) - 1 + over) }
		if a.falls { write_uleb32(&b, 0) }
		if a.falls { write_byte(&b, 0x0B) }
	}
	if len(b) + 8 > len(code) { return nil, .Small, 0, 0, .None }
	return b[:], .Moves, len(a.reads), len(outs), .None
}

@(private = "file")
Signatures :: struct {
	types: ^[dynamic]Func_Type,
	seen:  map[string]u32,
}

@(private = "file")
Moved :: struct { func: int, start, end: int, call: []u8 }

cold_branches :: proc(m: ^Module, profile_json: []u8, min_arm: int, allocator := context.allocator) -> (rep: Cold_Report, gross, net, closed: []u8, err: Error) {
	// Scratch lives until the command ends.
	context.allocator = allocator
	profile := parse_profile_data(profile_json, len(m.codes)) or_return
	if !profile.has_blocks || profile.min_block_func != 1 || profile.min_block_arm != 1 { return rep, nil, nil, nil, .Invalid_Profile }
	dl := analyze_data_layout(m)

	bare, moved := m^, m^
	bare.codes = make([dynamic][]u8, len(m.codes))
	moved.codes = make([dynamic][]u8, len(m.codes))
	copy(bare.codes[:], m.codes[:])
	copy(moved.codes[:], m.codes[:])
	moved.types = make([dynamic]Func_Type)
	append(&moved.types, ..m.types[:])
	sigs := Signatures{types = &moved.types, seen = make(map[string]u32)}
	find_type :: proc(sigs: ^Signatures, key: []u8) -> u32 {
		if ti, ok := sigs.seen[string(key)]; ok { return ti }
		kept := slice.clone(key)
		t: Func_Type
		r := reader_init(kept)
		_ = walk_subtype(&r, info = &t)
		ti := u32(len(sigs.types))
		append(sigs.types, t)
		sigs.seen[string(kept)] = ti
		return ti
	}
	// `ensure` loads the other module; here it traps, as reaching a cold arm would show the recording wrong.
	ensure := total_func_count(m)
	named: Expr_Refs // what the moved arms use
	slot := 0
	base := 0
	for body, di in m.codes {
		rep.code_bytes += len(body)
		if di == dl.start_def_idx { continue } // not instrumented either
		expr_off := skip_locals(body) or_return
		expr := body[expr_off:]
		sites := find_block_sites(expr, 1, true) or_return
		first := base
		base += len(sites)
		if base > len(profile.block_hot_sites) { return rep, nil, nil, nil, .Invalid_Profile }
		if !profile.hot_defs[di] { continue }
		rep.ran_funcs += 1
		rep.ran_bytes += len(body)
		rep.sites += len(sites)
		cold := make([dynamic]Block_Site)
		until := 0 // the end of the last cold arm: sites inside it are part of it
		for s, i in sites {
			if profile.block_hot_sites[first + i] { rep.ran_sites += 1; continue }
			size := s.arm_end - s.arm_start
			if s.arm_start < until || size < min_arm { continue }
			until = s.arm_end
			append(&cold, s)
			k := 0
			for k < 7 && size >= 8 << uint(k) { k += 1 }
			rep.arms_by_size[k] += 1
			rep.bytes_by_size[k] += size
			rep.cold_arms += 1
			rep.cold_bytes += size
		}
		if len(cold) == 0 { continue }
		pruned, changed := prune_code_body(body, m.n_func_imports, nil, false, cold[:], 0, nil, nil) or_return
		if changed { bare.codes[di] = pruned }

		// The same function with calls. A cold arm that cannot move is searched for ones inside it that can.
		ft := m.types[m.func_types[di]]
		local_types := make([dynamic][]u8)
		type_list(ft.params, &local_types)
		n_params := len(local_types)
		lr := reader_init(body)
		groups := read_uleb32(&lr) or_return
		for _ in 0 ..< groups {
			n := read_uleb32(&lr) or_return
			from := lr.pos
			walk_valtype(&lr) or_return
			for _ in 0 ..< n { append(&local_types, body[from:lr.pos]) }
		}
		initialized := make([]bool, len(local_types))
		for t, i in local_types { initialized[i] = i < n_params || t[0] != REF_FORM_NON_NULL }
		reads := make([]int, len(local_types))
		cr := reader_init(expr)
		for cr.pos < len(expr) {
			at := cr.pos
			op := step_instruction(&cr) or_return
			if op == 0x20 { ir := reader_init(expr[at + 1:cr.pos]); x := read_uleb32(&ir) or_return; reads[x] += 1 }
		}
		out := make([dynamic]u8)
		write_bytes(&out, body[:expr_off])
		labels := make([dynamic]Label)
		append(&labels, Label{results = ft.results})
		Set :: struct { local: u32, depth: int }
		sets := make([dynamic]Set) // non-null locals written in an open block
		r := reader_init(expr)
		si := 0
		outermost := 0
		for r.pos < len(expr) {
			at := r.pos
			for si < len(sites) && sites[si].arm_start < at { si += 1 }
			if si < len(sites) && sites[si].arm_start == at && !profile.block_hot_sites[first + si] && sites[si].arm_end - at >= min_arm {
				s := sites[si]
				in_loop := false
				for l in labels { if l.op == 0x03 { in_loop = true } }
				call, stays, n_args, n_results := replace_arm(m, expr[s.arm_start:s.arm_end], labels[:], ft.results, local_types[:], initialized, reads, in_loop, find_type, &sigs, ensure, slot) or_return
				if s.arm_start >= outermost {
					outermost = s.arm_end
					if stays != .Moves { rep.stays[stays] += s.arm_end - s.arm_start }
				}
				if stays == .Moves {
					rep.moved_arms += 1
					rep.moved_bytes += s.arm_end - s.arm_start
					rep.left_bytes += len(call)
					rep.args += n_args
					rep.results += n_results
					slot += 1
					write_bytes(&out, call)
					arm := make([dynamic]u8)
					write_bytes(&arm, expr[s.arm_start:s.arm_end])
					write_byte(&arm, 0x0B)
					ar := reader_init(arm[:])
					walk_expr(&ar, &named) or_return
					r.pos = s.arm_end
					continue
				}
			}
			op := step_instruction(&r) or_return
			inst := expr[at:r.pos]
			write_bytes(&out, inst)
			switch op {
			case 0x02, 0x03, 0x04, 0x06, 0x1F:
				p, q := block_types(m, inst)
				append(&labels, Label{op = op, params = p, results = q})
			case 0x05, 0x07, 0x19, 0x0B, 0x18:
				for len(sets) > 0 && sets[len(sets) - 1].depth >= len(labels) { initialized[pop(&sets).local] = false }
				if op == 0x0B || op == 0x18 { pop(&labels) }
			case 0x21, 0x22:
				ir := reader_init(inst[1:])
				x := read_uleb32(&ir) or_return
				if !initialized[x] { initialized[x] = true; append(&sets, Set{x, len(labels)}) }
			}
		}
		moved.codes[di] = out[:]
	}
	if base != len(profile.block_hot_sites) { return rep, nil, nil, nil, .Invalid_Profile }
	rep.signatures = len(moved.types) - len(m.types)
	gross = encode_module(&bare)
	moved.func_types = make([dynamic]u32)
	append(&moved.func_types, ..m.func_types[:])
	append(&moved.func_types, find_type(&sigs, []u8{0x60, 0x00, 0x00}))
	append(&moved.codes, []u8{0x00, 0x00, 0x0B})
	net = encode_module(&moved)

	// Without what only the moved arms named; then what they name and the module still has is exported for them.
	rc := analyze_reachability(&moved, Shake_Options{}) or_return
	exported := make(map[[2]u32]bool)
	moved.exports = make([dynamic]Export)
	append(&moved.exports, ..m.exports[:])
	for e in m.exports { exported[{u32(e.kind), e.index}] = true }
	need :: proc(out: ^Module, exported: ^map[[2]u32]bool, kind: Export_Kind, index: u32, rep: ^Cold_Report) {
		key := [2]u32{u32(kind), index}
		if exported[key] { return }
		exported[key] = true
		name := make([dynamic]u8)
		letters, digit := "ftmgx", "0123456789abcdefghijklmnopqrstuvwxyz"
		append(&name, '!', letters[int(kind)])
		digits: [8]u8
		n, i := index, 0
		for { digits[i] = digit[n % 36]; i += 1; n /= 36; if n == 0 { break } }
		for i > 0 { i -= 1; append(&name, digits[i]) }
		append(&out.exports, Export{name = string(name[:]), kind = kind, index = index})
		rep.exports += 1
	}
	for list in ([2][]u32{named.calls[:], named.ref_funcs[:]}) {
		for f in list { if f >= m.n_func_imports && rc.live_func[f] { need(&moved, &exported, .Func, f, &rep) } }
	}
	for g in named.globals { if g >= m.n_global_imports && rc.live_global[g] { need(&moved, &exported, .Global, g, &rep) } }
	for t in named.tags { need(&moved, &exported, .Tag, t, &rep) }
	for t in named.table_escapes { need(&moved, &exported, .Table, t, &rep) }
	for c in named.indirect_calls { need(&moved, &exported, .Table, c.table_idx, &rep) }
	closed, _ = shake_module(&moved, Shake_Options{}) or_return
	return rep, gross, net, closed, .None
}
