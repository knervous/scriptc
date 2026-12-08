// A utility process: counts letters.
process.parentPort.on("message", (event) => {
  const counts: Record<string, number> = {};
  for (const ch of String(event.data).toLowerCase()) if (ch >= "a" && ch <= "z") counts[ch] = (counts[ch] ?? 0) + 1;
  process.parentPort.postMessage(counts);
});
