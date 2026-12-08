;; A second module, linked to what the program and the first module made: a memory the program constructed and the
;; first instance's exported `add`.
(module
  (import "env" "mem" (memory 1 2))
  (import "env" "add" (func $add (param i32 i32) (result i32)))
  (func (export "poke") (param i32 i32) (i32.store (local.get 0) (local.get 1)))
  (func (export "callAdd") (param i32 i32) (result i32) (call $add (local.get 0) (local.get 1)))
)
