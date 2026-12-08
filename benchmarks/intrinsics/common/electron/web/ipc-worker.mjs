// ipc.mjs's module Worker: echoes buffers (copied or transferred back), or answers a SharedArrayBuffer flag.
self.onmessage = ({ data }) => {
  if (data.flag) {
    const f = data.flag;
    for (;;) {
      Atomics.wait(f, 0, 0);
      if (Atomics.load(f, 1) === 1) return;
      Atomics.store(f, 0, 0);
      Atomics.notify(f, 0);
    }
  }
  if (data.transfer) self.postMessage(data.b, [data.b.buffer]); else self.postMessage(data.b);
};
