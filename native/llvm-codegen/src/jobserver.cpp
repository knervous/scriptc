#include "jobserver.h"

#include <algorithm>
#include <atomic>
#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <mutex>
#include <string>
#include <thread>

#ifndef _WIN32
#include <cerrno>
#include <fcntl.h>
#include <sys/stat.h>
#include <unistd.h>
#endif

namespace scriptc {
namespace {

constexpr int ImplicitSlot = -1;
constexpr int NoJobserver = -2;

// The fifo the environment's jobserver names, or "" when it names none or
// names another form (the descriptor pair of make 4.3 and older, Windows'
// semaphores). The last such flag of a variable counts.
std::string jobserverFifo() {
  for (const char *Name : {"CARGO_MAKEFLAGS", "MAKEFLAGS", "MFLAGS"}) {
    const char *Flags = std::getenv(Name);
    if (Flags == nullptr)
      continue;
    std::string Auth;
    bool Found = false;
    for (const char *At = std::strstr(Flags, "--jobserver-"); At != nullptr;
         At = std::strstr(At + 1, "--jobserver-")) {
      const char *Value = nullptr;
      if (std::strncmp(At, "--jobserver-auth=", 17) == 0)
        Value = At + 17;
      else if (std::strncmp(At, "--jobserver-fds=", 16) == 0)
        Value = At + 16;
      if (Value == nullptr)
        continue;
      const char *End = Value;
      while (*End != '\0' && *End != ' ' && *End != '\t')
        ++End;
      Auth.assign(Value, End);
      Found = true;
    }
    if (Found)
      return Auth.rfind("fifo:", 0) == 0 ? Auth.substr(5) : std::string();
  }
  return {};
}

// A process that gives a byte back takes none for YieldTime, so another
// process can take it first (scripts/jobserver.mjs does the same): without
// that, a pool whose tasks end and start again would keep its slots to the
// end of its work, however long others wait.
constexpr auto YieldTime = std::chrono::milliseconds(5);

struct Jobserver {
  int Fd = -1;
  std::atomic<bool> ImplicitFree{true};
  // steady_clock nanoseconds of the last byte given back.
  std::atomic<long long> GaveAt{0};
};

long long steadyNow() {
  return std::chrono::duration_cast<std::chrono::nanoseconds>(
             std::chrono::steady_clock::now().time_since_epoch())
      .count();
}

Jobserver &jobserver() {
  static Jobserver *Instance = [] {
    auto *J = new Jobserver;
#ifndef _WIN32
    std::string Path = jobserverFifo();
    struct stat Info;
    if (!Path.empty() && ::stat(Path.c_str(), &Info) == 0 && S_ISFIFO(Info.st_mode))
      // Read and write on one descriptor: the fifo never reads as ended.
      J->Fd = ::open(Path.c_str(), O_RDWR | O_NONBLOCK | O_CLOEXEC);
#endif
    return J;
  }();
  return *Instance;
}

} // namespace

JobSlot::JobSlot() : Token(NoJobserver) {
#ifndef _WIN32
  Jobserver &J = jobserver();
  if (J.Fd < 0)
    return;
  // The fifo cannot say that a byte arrived without giving it, so a waiting
  // task polls: soon at first, then every 50 ms.
  auto Delay = std::chrono::milliseconds(1);
  for (;;) {
    bool Free = true;
    if (J.ImplicitFree.compare_exchange_strong(Free, false)) {
      Token = ImplicitSlot;
      return;
    }
    long long Yield = J.GaveAt.load() + std::chrono::nanoseconds(YieldTime).count() - steadyNow();
    if (Yield > 0) {
      std::this_thread::sleep_for(std::chrono::nanoseconds(Yield));
      continue;
    }
    unsigned char Byte;
    ssize_t Read = ::read(J.Fd, &Byte, 1);
    if (Read == 1) {
      Token = Byte;
      return;
    }
    if (Read < 0 && errno == EINTR)
      continue;
    // A fifo that fails (it cannot end while this descriptor is open) limits
    // nothing more.
    if (Read == 0 || (errno != EAGAIN && errno != EWOULDBLOCK))
      return;
    std::this_thread::sleep_for(Delay);
    Delay = std::min(Delay * 2, std::chrono::milliseconds(50));
  }
#endif
}

JobSlot::~JobSlot() {
#ifndef _WIN32
  if (Token == ImplicitSlot) {
    jobserver().ImplicitFree.store(true);
  } else if (Token >= 0) {
    unsigned char Byte = static_cast<unsigned char>(Token);
    while (::write(jobserver().Fd, &Byte, 1) < 0 && errno == EINTR) {
    }
    jobserver().GaveAt.store(steadyNow());
  }
#endif
}

struct LaneTrace::State {
  std::atomic<unsigned> Now{0}, Peak{0};
};

LaneTrace::LaneTrace(const char *Pool, unsigned Threads, unsigned Tasks)
    : Pool(Pool), Threads(Threads), Tasks(Tasks),
      S(std::getenv("SCRIPTC_LLVM_TRACE_LANES") != nullptr ? new State : nullptr) {}

LaneTrace::~LaneTrace() {
  if (S == nullptr)
    return;
  if (FILE *Out = std::fopen(std::getenv("SCRIPTC_LLVM_TRACE_LANES"), "a")) {
    std::fprintf(Out, "%s lanes %u of %u threads, %u tasks, jobserver %s\n", Pool,
                 S->Peak.load(), Threads, Tasks, jobserver().Fd >= 0 ? "yes" : "no");
    std::fclose(Out);
  }
  delete S;
}

void LaneTrace::enter() {
  if (S == nullptr)
    return;
  unsigned Now = ++S->Now, Peak = S->Peak.load();
  while (Now > Peak && !S->Peak.compare_exchange_weak(Peak, Now)) {
  }
}

void LaneTrace::leave() {
  if (S != nullptr)
    --S->Now;
}

void forgetJobserver() {
#ifndef _WIN32
  for (const char *Name : {"CARGO_MAKEFLAGS", "MAKEFLAGS", "MFLAGS"})
    ::unsetenv(Name);
#endif
}

} // namespace scriptc
