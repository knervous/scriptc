#pragma once

namespace scriptc {

// A client of the GNU make jobserver, so the helper's partition pools share a
// machine with make, cargo and the repository's tools (scripts/jobserver.mjs
// is the same client in JavaScript). The jobserver is the fifo form that GNU
// make 4.4 and cargo pass, `--jobserver-auth=fifo:PATH` in the first of
// CARGO_MAKEFLAGS, MAKEFLAGS and MFLAGS that names one. A pool keeps its
// threads (--jobs); each of its tasks holds a JobSlot while it runs: the
// process's implicit slot, or a byte read from the fifo and written back when
// the task ends. Without a jobserver, or with one this client cannot open, a
// JobSlot never waits, as before.
//
// LLVM's own client (ThreadPoolStrategy::UseJobserver) is not used: it sizes a
// pool to the slots free when the process first asks, drains the fifo to count
// them, and never grows, so a build that starts on a busy machine keeps one
// thread to the end, and one on an idle machine ignores --jobs.
class JobSlot {
public:
  // Waits for a slot.
  JobSlot();
  // Gives the slot back.
  ~JobSlot();
  JobSlot(const JobSlot &) = delete;
  JobSlot &operator=(const JobSlot &) = delete;

private:
  // The byte read from the fifo, ImplicitSlot, or NoJobserver.
  int Token;
};

// Counts the tasks of one pool running at once, for SCRIPTC_LLVM_TRACE_LANES:
// when that names a file, the pool appends one line to it as it ends (the most
// tasks at once, its threads and its tasks).
class LaneTrace {
public:
  LaneTrace(const char *Pool, unsigned Threads, unsigned Tasks);
  ~LaneTrace();
  void enter();
  void leave();

private:
  const char *Pool;
  unsigned Threads, Tasks;
  struct State;
  State *S;
};

// Takes the jobserver out of this process's environment before any pool asks
// for it: a resident code generation server answers many builds and follows
// none of their jobservers.
void forgetJobserver();

} // namespace scriptc
