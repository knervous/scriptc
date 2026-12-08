/// <reference lib="webworker" />
// A worker the page starts (the native run): it reads a database the page wrote, the main process's egen: handler
// answers its fetch, and it hashes a text as content-addressed storage does.
declare const self: DedicatedWorkerGlobalScope;

async function hashed(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

self.onmessage = (event: MessageEvent<string>) => {
  const request = indexedDB.open(event.data);
  request.onsuccess = () => {
    const read = request.result.transaction("kv").objectStore("kv").get("from");
    read.onsuccess = async () => {
      const echo = await fetch("egen://echo/worker", { method: "POST", body: JSON.stringify({ n: 3 }) });
      self.postMessage(`${String(read.result)} ${echo.status} ${await echo.text()} ${await hashed("abc")}`);
    };
  };
};
export {};
