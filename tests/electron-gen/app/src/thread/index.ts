// A worker thread of the main process: the distinct words, longest first.
import { parentPort } from "node:worker_threads";

// Codecs held as untyped values, as a UMD package holds them. Nothing in main does that, so the native link takes
// the runtime's part for it from the worker's own needs. The web lane's codecs have no methods there yet.
const codecs: { encoder: any; decoder: any } = { encoder: new TextEncoder(), decoder: new TextDecoder() };

parentPort!.on("message", (text: string) => {
  const copy = process.env.EGEN_NATIVE ? codecs.decoder.decode(codecs.encoder.encode(text)) as string : text;
  const words = [...new Set(copy.split(/[^A-Za-z]+/).filter(Boolean))];
  words.sort((a, b) => b.length - a.length || (a < b ? -1 : 1));
  parentPort!.postMessage(words.slice(0, 3));
});
