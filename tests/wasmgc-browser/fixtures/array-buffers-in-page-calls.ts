// @native-any-only: a compiled ArrayBuffer in a page-typed list is refused at run time without it
// An ArrayBuffer handed to the page's own calls counts as its bytes, as a typed array or a DataView does.
const made = new Uint8Array([120, 104, 101, 108, 108, 111]).buffer.slice(1) as ArrayBuffer;
const hex = (b: ArrayBuffer): string => [...new Uint8Array(b)].map((v) => v.toString(16).padStart(2, "0")).join("").slice(0, 16);

async function main(): Promise<void> {
  console.log("digest", hex(await crypto.subtle.digest("SHA-256", made)), hex(await crypto.subtle.digest("SHA-256", new DataView(made, 1, 3))));
  console.log("blob", await new Blob([made, "-", new Uint8Array(made, 1, 2)]).text());
  console.log("response", await new Response(made).text(), await new Response(new DataView(made, 1, 3)).text());
  const file = new File([made, "!"], "a.txt", { type: "text/plain", lastModified: 12 });
  console.log("file", await file.text(), file.name, file.size, file.type, file.lastModified, file instanceof Blob);
  console.log("request", await new Request("https://example.com/", { method: "POST", body: made }).text());
  console.log("decoder", new TextDecoder().decode(made));
}
void main();
