;; A module built for threads: it imports a shared memory (the program's) and uses atomics on it.
(module
  (import "env" "mem" (memory 1 4 shared))
  (func (export "addAt") (param i32 i32) (result i32) (i32.atomic.rmw.add (local.get 0) (local.get 1)))
  (func (export "load") (param i32) (result i32) (i32.atomic.load (local.get 0)))
  (func (export "notify") (param i32) (result i32) (memory.atomic.notify (local.get 0) (i32.const 1)))
  (func (export "grow") (param i32) (result i32) (memory.grow (local.get 0)))
)
