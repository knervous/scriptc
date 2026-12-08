// @needs-jsdom: the page's XMLHttpRequest
// XMLHttpRequest over data: URLs (no server): its states, events, response types, and the errors of a wrong state.
function ask(type: XMLHttpRequestResponseType, url: string): Promise<string> {
  return new Promise((resolve) => {
    const x = new XMLHttpRequest();
    const seen: string[] = [];
    x.onreadystatechange = () => { seen.push(`state${x.readyState}`); };
    x.addEventListener("load", (e) => { seen.push(`${e.type} ${e.loaded}`); });
    x.onloadend = () => {
      const r: unknown = x.response;
      const text = type === "arraybuffer" ? `bytes ${new Uint8Array(r as ArrayBuffer).join(",")}` : r instanceof Blob ? `blob ${r.size} ${r.type}` : JSON.stringify(r);
      resolve(`${x.status} ${x.getResponseHeader("Content-Type")} ${text} [${seen.join(" ")}]`);
    };
    x.open("GET", url);
    x.responseType = type;
    x.send();
  });
}
async function main(): Promise<void> {
  console.log(await ask("", "data:text/plain,hello"));
  console.log(await ask("json", "data:application/json,[1,2]"));
  console.log(await ask("arraybuffer", "data:application/x-bytes;base64,AP+A"));
  console.log(await ask("blob", "data:text/css,a{}"));
  const x = new XMLHttpRequest();
  console.log(x.readyState, XMLHttpRequest.DONE, x.status, JSON.stringify(x.responseText), x instanceof XMLHttpRequest);
  try { x.send(); } catch (e) { console.log((e as Error).name); }
  const blob = await (await fetch("data:text/plain,abc")).blob();
  console.log(blob.size, blob.type, await blob.text());
}
void main();
export {};
