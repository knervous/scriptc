// Typed arrays the program hands the host, against what the platform keeps of them: a Blob and a posted message take
// the bytes as they were at the call (a later write to the array does not reach them), a decode reads them as they
// are now.
async function main(): Promise<void> {
  const a = new Uint8Array([104, 105]);
  const blob = new Blob([a]);
  a[0] = 72;
  console.log("blob", await blob.text(), "decode", new TextDecoder().decode(a));

  const big = new Uint8Array(1 << 20);
  big[0] = 1;
  big[big.length - 1] = 2;
  const bigBlob = new Blob([big]);
  big[0] = 9;
  const back = new Uint8Array(await bigBlob.arrayBuffer());
  console.log("big", back.length, back[0], back[back.length - 1]);

  const channel = new MessageChannel();
  const m = new Uint8Array([1, 2, 3]);
  const got = new Promise<string>((resolve) => {
    channel.port2.onmessage = (event: MessageEvent) => resolve(Array.from(event.data as Uint8Array).join(","));
  });
  channel.port1.postMessage(m);
  m[0] = 9;
  console.log("message", await got);
  channel.port1.close();
  channel.port2.close();
}

main().then(() => window.close(), (e: unknown) => {
  console.log("failed", String(e));
  window.close();
});
