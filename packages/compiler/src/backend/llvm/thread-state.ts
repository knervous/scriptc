// This file is part of this fork of scriptc (Apache-2.0); see MODIFICATIONS.md.
/* The running thread's ScrThreadState (scr_rc.h) in a thread-instanced executable on arm64 macOS: what emitted code reads
 * per thread without a thread-local variable, which costs a call there that changes more registers. */

/** Byte offsets of its fields. */
export const THREAD_EXC_FLAG = 0;
export const THREAD_STACK_GUARD = 8;

/** The instruction (for a function's entry block) that gives `state` the block's address. Its pointer is in a pthread slot
 * at scr_thread_slot bytes from the thread pointer; where the runtime could not confirm that layout the offset is 0, and
 * scr_thread_state_find (scr_alloc.c) answers another place to load it from, changing no other register. The address can't
 * change while compiled code runs, so LLVM merges these after inlining and drops unused ones. */
export function threadStateLine(state: string): string {
  const code = ["adrp x16, _scr_thread_slot@PAGE", "ldr x16, [x16, _scr_thread_slot@PAGEOFF]", "mrs x17, TPIDRRO_EL0",
    "and x17, x17, #0xfffffffffffffff8", "cbnz x16, 1f", "bl _scr_thread_state_find", "1: ldr x16, [x17, x16]"];
  return `${state} = call ptr asm "${code.join("\\0A")}", "={x16},~{x17},~{lr},~{cc}"() nounwind memory(none)`;
}
