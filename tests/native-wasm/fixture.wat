;; The module tests/native-wasm/main.ts loads: exports of each kind, imports that call the program back, a memory
;; with text in it, a funcref table, globals, i64, externref and traps. run.mjs assembles it with binaryen.
(module
  (type $binop (func (param i32 i32) (result i32)))
  (import "env" "log" (func $log (param i32 i32)))
  (import "env" "twice" (func $twice (param i32) (result i32)))
  (import "env" "big" (func $big (param i64) (result i64)))
  (import "env" "base" (global $base i32))
  (memory (export "memory") 1 64)
  (data (i32.const 16) "hello from wasm")
  (global $counter (export "counter") (mut i32) (i32.const 0))
  (global (export "pi") f64 (f64.const 3.25))
  (table $tbl (export "tbl") 4 8 funcref)
  (elem (i32.const 0) $add $sub)

  (func $add (export "add") (type $binop) (i32.add (local.get 0) (local.get 1)))
  (func $sub (export "sub") (type $binop) (i32.sub (local.get 0) (local.get 1)))
  ;; tbl[index](a, b)
  (func (export "callTable") (param $index i32) (param $a i32) (param $b i32) (result i32)
    (call_indirect (type $binop) (local.get $a) (local.get $b) (local.get $index)))
  ;; Hands the program the data segment's text by address and length.
  (func (export "hello") (call $log (i32.const 16) (i32.const 15)))
  ;; twice(x) + 1, through the program.
  (func (export "viaImport") (param i32) (result i32) (i32.add (call $twice (local.get 0)) (i32.const 1)))
  (func (export "mul64") (param i64 i64) (result i64) (i64.mul (local.get 0) (local.get 1)))
  ;; big(x) + 1, an i64 through the program.
  (func (export "bigPlusOne") (param i64) (result i64) (i64.add (call $big (local.get 0)) (i64.const 1)))
  (func (export "bump") (result i32)
    (global.set $counter (i32.add (global.get $counter) (i32.const 1)))
    (global.get $counter))
  (func (export "getBase") (result i32) (global.get $base))
  ;; The sum of len bytes at ptr.
  (func (export "sum") (param $ptr i32) (param $len i32) (result i32)
    (local $total i32) (local $end i32)
    (local.set $end (i32.add (local.get $ptr) (local.get $len)))
    (block $done
      (loop $next
        (br_if $done (i32.ge_u (local.get $ptr) (local.get $end)))
        (local.set $total (i32.add (local.get $total) (i32.load8_u (local.get $ptr))))
        (local.set $ptr (i32.add (local.get $ptr) (i32.const 1)))
        (br $next)))
    (local.get $total))
  (func (export "grow") (param i32) (result i32) (memory.grow (local.get 0)))
  (func (export "size") (result i32) (memory.size))
  ;; Grows the memory by a page, then logs the text: the program's buffer from before must read as detached.
  (func (export "growThenLog") (drop (memory.grow (i32.const 1))) (call $log (i32.const 16) (i32.const 5)))
  (func (export "trap") unreachable)
  (func (export "div") (param i32 i32) (result i32) (i32.div_s (local.get 0) (local.get 1)))
  (func (export "load") (param i32) (result i32) (i32.load (local.get 0)))
  (func (export "echo") (param externref) (result externref) (local.get 0))
  (func $fib (export "fib") (param $n i32) (result i32)
    (if (result i32) (i32.lt_u (local.get $n) (i32.const 2))
      (then (local.get $n))
      (else (i32.add (call $fib (i32.sub (local.get $n) (i32.const 1))) (call $fib (i32.sub (local.get $n) (i32.const 2)))))))
  (func $deep (export "deep") (param i32) (result i32) (i32.add (call $deep (local.get 0)) (i32.const 1)))
)
