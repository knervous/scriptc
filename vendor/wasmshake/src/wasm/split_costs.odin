package wasm

import "core:strings"

// What the first module of a split spends on what did not run: its stubs, by who needs each one, and the
// exports its parts link with. `needs[k]` counts stubs by the set of reasons, a bit each: 1 a function
// that stays calls it, 2 a table holds it, 4 the initial value of a global names it, 8 `ref.func` in a
// function that stays, 16 the program exports it, 32 a part takes it from here.

Split_Costs :: struct {
	functions, stubs, stub_bytes:         int,
	needs:                                [64]int,
	exports_own:                          int,
	exports_shared, exports_shared_bytes: [5]int, // by Export_Kind: what is named `~...`
	table_items, table_items_stubs:       int,
	declared:                             int,
}

split_costs :: proc(m: ^Module) -> (c: Split_Costs, err: Error) {
	cold, n: u32 = max(u32), 0
	for imp in m.imports { if imp.kind == .Table { if imp.module_name == "split" { cold = n }; n += 1 } }
	why := make([]u8, len(m.codes))
	defer delete(why)
	is_stub := make([]bool, len(m.codes))
	defer delete(is_stub)
	mark :: proc(m: ^Module, why: []u8, f: u32, bit: u8) { if f >= m.n_func_imports { why[f - m.n_func_imports] |= bit } }
	for body, i in m.codes {
		refs: Expr_Refs
		defer expr_refs_destroy(&refs)
		scan_code_body(body, &refs) or_return
		for x in refs.indirect_calls { if x.table_idx == cold { is_stub[i] = true } }
		if is_stub[i] { c.stubs += 1; c.stub_bytes += len(body) + 1; continue }
		c.functions += 1
		for f in refs.calls { mark(m, why, f, 1) }
		for f in refs.ref_funcs { mark(m, why, f, 8) }
	}
	for g in m.globals {
		refs: Expr_Refs
		defer expr_refs_destroy(&refs)
		r := reader_init(g.init_expr)
		walk_expr(&r, &refs) or_return
		for f in refs.ref_funcs { mark(m, why, f, 4) }
	}
	for e in m.elems {
		if e.flags == 3 { c.declared += len(e.func_indices); continue }
		for f in e.func_indices { mark(m, why, f, 2); c.table_items += 1; if f >= m.n_func_imports && is_stub[f - m.n_func_imports] { c.table_items_stubs += 1 } }
		for x in e.exprs {
			refs: Expr_Refs
			defer expr_refs_destroy(&refs)
			r := reader_init(x)
			walk_expr(&r, &refs) or_return
			for f in refs.ref_funcs { mark(m, why, f, 2) }
		}
	}
	for e in m.exports {
		shared := strings.has_prefix(e.name, "~")
		if shared { c.exports_shared[int(e.kind)] += 1; c.exports_shared_bytes[int(e.kind)] += len(e.name) + 3 } else { c.exports_own += 1 }
		if e.kind == .Func { mark(m, why, e.index, 32 if shared else 16) }
	}
	for s, i in is_stub { if s { c.needs[why[i]] += 1 } }
	return c, .None
}
