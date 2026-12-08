// The utility process of ipc.cjs: echoes what its parent posts, and what arrives on a MessagePort it is handed (the
// renderer's direct channel, MessageChannelMain).
process.parentPort.on("message", (e) => {
  if (e.ports?.length) {
    const port = e.ports[0];
    port.on("message", (m) => port.postMessage(m.data));
    port.start();
    return;
  }
  process.parentPort.postMessage(e.data);
});
